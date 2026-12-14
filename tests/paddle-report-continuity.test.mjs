import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { lstat, mkdtemp, readdir, readFile, realpath, rm, unlink, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { hostname, tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import test from 'node:test';

const owner = '00000000-0000-4000-8000-000000000001';
const otherOwner = '00000000-0000-4000-8000-000000000002';
const customer = 'ctm_' + 'c'.repeat(26);
const appUserId = '00000000-0000-4000-8000-000000000003';
const localOrigin = 'http://127.0.0.1:54321';
const sandboxOrigin = 'https://sandbox-api.paddle.com';
const ack = '--ack-local-sandbox';
const privateFixture = 'private-fixture-never-persist';
const alternateLocalOrigin = 'http://127.0.0.1:56321';
const transactionId = 'txn_' + 't'.repeat(26);
const eventId = 'evt_' + 'e'.repeat(26);
const finding = { code: 'pending_event', severity: 'medium', recovery: 'provider_redelivery', reference: eventId };
const secondFinding = { code: 'missing_renewal', severity: 'high', recovery: 'review', reference: transactionId };
const epoch = Math.floor(Date.now() / 60_000) * 60_000 - 72 * 60 * 60_000;

const configPath = new URL('../src/lib/supabaseConfig.ts', import.meta.url).href;
const hook = registerHooks({
  load(url, context, next) {
    if (url !== configPath) return next(url, context);
    return {
      format: 'module', shortCircuit: true,
      source: `export const supabaseUrl = '${localOrigin}'; export const supabasePublishableKey = 'fixture';`,
    };
  },
});
const { continuePaddleReport, runPaddleReportContinuity } =
  await import('../scripts/staging/continue-paddle-sandbox-report.mjs');
hook.deregister();

function time(offsetMinutes) {
  return new Date(epoch + offsetMinutes * 60_000).toISOString();
}

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

async function tempState(t) {
  const base = await realpath(resolve(tmpdir()));
  const prefix = join(base, 'calori-paddle-report-continuity-');
  const directory = await mkdtemp(prefix);
  assert.ok(directory.startsWith(base + sep) && directory.startsWith(prefix));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

async function checkpoint(directory) {
  const names = await readdir(directory);
  assert.equal(names.length, 1);
  assert.match(names[0], /^paddle-report-[0-9a-f]{64}\.json$/);
  const path = join(directory, names[0]);
  const raw = await readFile(path, 'utf8');
  return { path, raw, value: JSON.parse(raw) };
}

function scope(from, to, findings = [], complete = true) {
  return { schemaVersion: 1, scope: { from, to }, complete, findings };
}

function setReportEnvironment(t, override = {}) {
  const values = {
    VERCEL: undefined,
    VERCEL_ENV: undefined,
    CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL: undefined,
    CALORI_COMMERCIAL_REQUIRE_SCHEMA: 'true',
    CALORI_PADDLE_ENVIRONMENT: 'sandbox',
    CALORI_PADDLE_LAB_ACK: 'synthetic-only',
    CALORI_PADDLE_SANDBOX_SALES: 'false',
    CALORI_PADDLE_REPORT_API_KEY: 'pdl_sdbx_continuity_fixture',
    SUPABASE_AI_SECRET_KEY: 'sb_secret_continuity_fixture',
    ...override,
  };
  const entries = Object.entries(values);
  const previous = Object.fromEntries(entries.map(([name]) => [name, process.env[name]]));
  const set = ([name, value]) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };
  entries.forEach(set);
  t.after(() => Object.entries(previous).forEach(set));
}

function options(directory, overrides = {}) {
  return { directory, owner, source: localOrigin, initialFrom: time(0), ...overrides };
}

const nowAt = minute => () => Date.parse(time(minute));
const expectedFinding = (record, first, last = first) => ({ ...record, firstSeen: time(first), lastSeen: time(last) });

test('first run records a checkpoint and repeating a confirmed window does not reread or duplicate findings', async t => {
  const directory = await tempState(t);
  const stateOptions = options(directory);
  let reads = 0;
  const report = async window => {
    reads++;
    assert.deepEqual(window, { from: time(0), to: time(60) });
    return scope(window.from, window.to, [finding]);
  };
  const first = await continuePaddleReport(stateOptions, { report, now: nowAt(60) });
  assert.equal(first.status, 'confirmed');
  assert.equal(first.confirmedThrough, time(60));
  assert.deepEqual(first.unresolvedFindings, [expectedFinding(finding, 60)]);
  const saved = await checkpoint(directory);
  assert.equal(saved.value.initialFrom, time(0));
  assert.equal(saved.value.confirmedThrough, time(60));
  assert.doesNotMatch(saved.raw, new RegExp([owner, customer, appUserId].join('|')));
  const repeat = await continuePaddleReport(stateOptions, { report, now: nowAt(60) });
  assert.equal(repeat.status, 'caught_up');
  assert.equal(repeat.confirmedThrough, first.confirmedThrough);
  assert.deepEqual(repeat.windowReport, first.windowReport);
  assert.deepEqual(repeat.unresolvedFindings, first.unresolvedFindings);
  assert.equal(reads, 1);
  assert.equal((await checkpoint(directory)).raw, saved.raw);
});

test('a later run overlaps the previous checkpoint by fifteen minutes and advances at most one day', async t => {
  const directory = await tempState(t);
  const stateOptions = options(directory);
  const seenWindows = [];
  const report = async window => {
    seenWindows.push(window);
    return scope(window.from, window.to, [finding]);
  };
  const first = await continuePaddleReport(stateOptions, { report, now: nowAt(3000) });
  assert.equal(first.confirmedThrough, time(1440));
  const second = await continuePaddleReport(stateOptions, { report, now: nowAt(3000) });
  assert.equal(second.confirmedThrough, time(2880));
  assert.deepEqual(seenWindows, [
    { from: time(0), to: time(1440) },
    { from: time(1425), to: time(2880) },
  ]);
  assert.deepEqual(second.unresolvedFindings, [expectedFinding(finding, 1440, 2880)]);
});

test('a thrown report leaves an initial seed and can resume from the same lower bound', async t => {
  const directory = await tempState(t);
  const stateOptions = options(directory);
  let failedWindow;
  await assert.rejects(continuePaddleReport(stateOptions, {
    now: nowAt(60),
    report: async window => {
      failedWindow = window;
      throw new Error('fixture interruption');
    },
  }));
  const saved = await checkpoint(directory);
  assert.equal(saved.value.initialFrom, time(0));
  assert.equal(saved.value.confirmedThrough, null);
  const resumed = await continuePaddleReport(stateOptions, {
    now: nowAt(60),
    report: async window => {
      assert.deepEqual(window, failedWindow);
      return scope(window.from, window.to);
    },
  });
  assert.equal(resumed.status, 'confirmed');
  assert.equal(resumed.confirmedThrough, time(60));
});

test('partial findings survive a retry and later quiet windows do not resolve them', async t => {
  const directory = await tempState(t);
  const stateOptions = options(directory);
  await continuePaddleReport(stateOptions, {
    now: nowAt(60),
    report: async ({ from, to }) => scope(from, to, [finding]),
  });
  const partial = await continuePaddleReport(stateOptions, {
    now: nowAt(120),
    report: async ({ from, to }) => scope(from, to, [secondFinding], false),
  });
  assert.equal(partial.status, 'partial');
  assert.equal(partial.confirmedThrough, time(60));
  assert.ok(partial.unresolvedFindings.some(entry => entry.reference === transactionId));
  const stored = await checkpoint(directory);
  assert.equal(stored.value.confirmedThrough, time(60));
  assert.ok(stored.value.findings.some(entry => entry.reference === transactionId));
  const resumed = await continuePaddleReport(stateOptions, {
    now: nowAt(180),
    report: async window => {
      assert.deepEqual(window, { from: time(45), to: time(120) });
      return scope(window.from, window.to, [secondFinding]);
    },
  });
  assert.equal(resumed.status, 'confirmed');
  assert.equal(resumed.confirmedThrough, time(120));
  assert.equal(resumed.unresolvedFindings.length, 2);
  const later = await continuePaddleReport(stateOptions, {
    now: nowAt(180),
    report: async window => {
      assert.deepEqual(window, { from: time(105), to: time(180) });
      return scope(window.from, window.to);
    },
  });
  assert.equal(later.confirmedThrough, time(180));
  assert.deepEqual(later.unresolvedFindings, resumed.unresolvedFindings);
});

test('corrupt checkpoints, incompatible versions and changed anchors stop before the reader', async t => {
  const directory = await tempState(t);
  const stateOptions = options(directory);
  await continuePaddleReport(stateOptions, {
    now: nowAt(60),
    report: async ({ from, to }) => scope(from, to, [finding]),
  });
  const baseline = await checkpoint(directory);
  let reads = 0;
  const report = async ({ from, to }) => {
    reads++;
    return scope(from, to);
  };
  for (const invalid of [
    '{',
    JSON.stringify({ ...baseline.value, version: baseline.value.version + 1 }),
    JSON.stringify({ ...baseline.value, scope: '0'.repeat(64) }),
  ]) {
    await writeFile(baseline.path, invalid);
    await assert.rejects(continuePaddleReport(stateOptions, { report, now: nowAt(120) }));
    assert.equal(await readFile(baseline.path, 'utf8'), invalid);
  }
  await writeFile(baseline.path, baseline.raw);
  await assert.rejects(continuePaddleReport({ ...stateOptions, initialFrom: time(30) }, { report, now: nowAt(120) }));
  assert.equal(await readFile(baseline.path, 'utf8'), baseline.raw);
  assert.equal(reads, 0);
});

test('accounts and local sources each get independent cursors and findings in the same directory', async t => {
  const directory = await tempState(t);
  const first = await continuePaddleReport(options(directory), {
    now: nowAt(60),
    report: async ({ from, to }) => scope(from, to, [finding]),
  });
  assert.equal(first.confirmedThrough, time(60));
  for (const isolatedScope of [{ owner: otherOwner }, { source: alternateLocalOrigin }]) {
    const isolated = await continuePaddleReport(options(directory, isolatedScope), {
      now: nowAt(120),
      report: async window => {
        assert.deepEqual(window, { from: time(0), to: time(120) });
        return scope(window.from, window.to);
      },
    });
    assert.equal(isolated.confirmedThrough, time(120));
    assert.deepEqual(isolated.unresolvedFindings, []);
  }
  const names = await readdir(directory);
  assert.equal(names.length, 3);
  for (const name of names) assert.match(name, /^paddle-report-[0-9a-f]{64}\.json$/);
});

test('a competing invocation cannot read the same scope while its report is in flight', async t => {
  const directory = await tempState(t);
  const stateOptions = options(directory);
  const started = deferred();
  const release = deferred();
  let reads = 0;
  const first = continuePaddleReport(stateOptions, {
    now: nowAt(60),
    report: async ({ from, to }) => {
      started.resolve();
      await release.promise;
      return scope(from, to, [finding]);
    },
  });
  try {
    // Propagate a preflight rejection even if it occurs before the callback starts.
    await Promise.race([started.promise, first]);
    await assert.rejects(continuePaddleReport(stateOptions, {
      now: nowAt(60),
      report: async ({ from, to }) => {
        reads++;
        return scope(from, to);
      },
    }));
  } finally {
    release.resolve();
  }
  const result = await first;
  assert.equal(result.confirmedThrough, time(60));
  assert.equal(reads, 0);
  assert.equal((await checkpoint(directory)).value.confirmedThrough, time(60));
});

test('a clock rollback to the confirmed cursor still refuses a pending later window', async t => {
  const directory = await tempState(t);
  const stateOptions = options(directory);
  await continuePaddleReport(stateOptions, {
    now: nowAt(60),
    report: async ({ from, to }) => scope(from, to, [finding]),
  });
  await continuePaddleReport(stateOptions, {
    now: nowAt(120),
    report: async ({ from, to }) => scope(from, to, [secondFinding], false),
  });
  const saved = await checkpoint(directory);
  let reads = 0;
  await assert.rejects(continuePaddleReport(stateOptions, {
    now: nowAt(60),
    report: async ({ from, to }) => {
      reads++;
      return scope(from, to);
    },
  }), /clock.*pending window/i);
  assert.equal(reads, 0);
  assert.equal((await checkpoint(directory)).raw, saved.raw);
});

test('abrupt process loss leaves the checkpoint intact and requires verified lock removal to resume', async t => {
  const directory = await tempState(t);
  const stateOptions = options(directory);
  await continuePaddleReport(stateOptions, {
    now: nowAt(60),
    report: async ({ from, to }) => scope(from, to, [finding]),
  });
  const saved = await checkpoint(directory);
  const lockPath = saved.path.replace(/\.json$/, '.lock');
  const store = new URL('../scripts/staging/paddle-report-state.mjs', import.meta.url).href;
  const child = spawn(process.execPath, ['--input-type=module', '--eval', `
    import { withPaddleReportState } from ${JSON.stringify(store)};
    const [directory, owner, source] = process.argv.slice(1);
    await withPaddleReportState(directory, { owner, source }, async ({ state }) => {
      if (!state?.confirmedThrough) throw new Error('Missing fixture checkpoint');
      process.stdout.write('lock-held\\n');
      await new Promise(done => setTimeout(done, 15_000));
    });
  `, directory, owner, localOrigin], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  const closed = once(child, 'close');
  try {
    const [ready] = await Promise.race([
      once(child.stdout, 'data', { signal: AbortSignal.timeout(5_000) }),
      closed.then(() => { throw new Error('The fixture child exited before acquiring its lock'); }),
    ]);
    assert.equal(ready.toString().trim(), 'lock-held');
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await closed;
  }
  assert.notEqual(child.exitCode ?? child.signalCode, null);
  assert.equal(await readFile(saved.path, 'utf8'), saved.raw);
  let reads = 0;
  const resume = async window => {
    reads++;
    assert.deepEqual(window, { from: time(45), to: time(120) });
    return scope(window.from, window.to);
  };
  const lock = await readFile(lockPath, 'utf8');
  await assert.rejects(continuePaddleReport(stateOptions, { report: resume, now: nowAt(120) }), /locked/i);
  assert.equal(reads, 0);
  assert.equal(await readFile(lockPath, 'utf8'), lock);
  assert.equal(await readFile(saved.path, 'utf8'), saved.raw);

  const info = await lstat(lockPath);
  assert.ok(info.isFile() && info.nlink === 1);
  const lockOwner = JSON.parse(lock);
  assert.equal(lockOwner.pid, child.pid);
  assert.equal(lockOwner.hostname, hostname());
  await unlink(lockPath);
  const resumed = await continuePaddleReport(stateOptions, { report: resume, now: nowAt(120) });
  assert.equal(reads, 1);
  assert.equal(resumed.confirmedThrough, time(120));
  assert.deepEqual(resumed.unresolvedFindings, [expectedFinding(finding, 60)]);
});

test('a Sandbox 429 retains pending findings and uses only the read-only ledger RPC and provider GETs', async t => {
  setReportEnvironment(t);
  const directory = await tempState(t);
  const newEventId = 'evt_' + 'n'.repeat(26);
  const ledger = {
    account: { userId: owner, customerId: customer, appUserId, email: privateFixture + '@example.test' },
    prices: [], checkouts: [], subscriptions: [], payments: [], coverages: [], revenueCat: [],
    events: [
      { eventId, entityId: transactionId, eventType: 'transaction.completed', occurredAt: time(55),
        outcome: null, recoveryOutcome: null },
      { eventId: newEventId, entityId: transactionId, eventType: 'transaction.completed', occurredAt: time(80),
        outcome: null, recoveryOutcome: null },
    ],
  };
  const originalLedger = structuredClone(ledger);
  const calls = [];
  let rateLimited = false;
  t.mock.method(globalThis, 'fetch', async (target, request) => {
    const url = new URL(target);
    calls.push({ origin: url.origin, path: url.pathname, method: request.method });
    if (url.origin === localOrigin) {
      assert.equal(url.pathname, '/rest/v1/rpc/read_paddle_report_snapshot');
      assert.equal(request.method, 'POST');
      const params = JSON.parse(request.body);
      assert.equal(params.p_user_id, owner);
      assert.deepEqual(params.p_entity_ids, []);
      return Response.json({
        ...ledger,
        events: ledger.events.filter(event => params.p_from <= event.occurredAt && event.occurredAt < params.p_to),
      });
    }
    assert.equal(url.origin, sandboxOrigin);
    assert.equal(request.method, 'GET');
    assert.equal(request.redirect, 'error');
    assert.ok(['/transactions', '/events'].includes(url.pathname));
    if (rateLimited) {
      assert.equal(url.pathname, '/transactions');
      return new Response(null, { status: 429, headers: { 'Retry-After': '60' } });
    }
    return Response.json({ data: [], meta: { pagination: { has_more: false } } });
  });
  const args = [owner, time(0), directory, ack];
  const first = await runPaddleReportContinuity(args, { now: nowAt(60) });
  assert.equal(first.status, 'confirmed');
  assert.equal(first.confirmedThrough, time(60));
  assert.ok(first.unresolvedFindings.some(row => row.reference === eventId));

  calls.length = 0;
  rateLimited = true;
  const partial = await runPaddleReportContinuity(args, { now: nowAt(120) });
  assert.equal(partial.status, 'partial');
  assert.equal(partial.confirmedThrough, time(60));
  assert.ok(partial.unresolvedFindings.some(row => row.code === 'pending_event' && row.reference === eventId));
  assert.ok(partial.unresolvedFindings.some(row => row.code === 'pending_event' && row.reference === newEventId));
  assert.deepEqual(calls.filter(call => call.origin === sandboxOrigin), [
    { origin: sandboxOrigin, path: '/transactions', method: 'GET' },
  ]);
  assert.equal(calls.filter(call => call.origin === localOrigin).length, 2);

  rateLimited = false;
  const resumed = await runPaddleReportContinuity(args, { now: nowAt(180) });
  assert.equal(resumed.status, 'confirmed');
  assert.equal(resumed.confirmedThrough, time(120));
  assert.deepEqual(resumed.windowReport.scope, partial.windowReport.scope);
  assert.deepEqual(ledger, originalLedger);
  const saved = await checkpoint(directory);
  for (const exposed of [saved.raw, JSON.stringify(resumed)]) {
    assert.doesNotMatch(exposed, new RegExp([owner, customer, appUserId, privateFixture, 'pdl_sdbx_', 'sb_secret_'].join('|')));
  }
});
