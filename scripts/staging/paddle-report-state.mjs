import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, rename, unlink } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { outsideGit } from './target.mjs';

const windows = process.platform === 'win32';
const version = 1;
const maxFindings = 5_000;
const maxBytes = 2 * 1024 * 1024;
const maxWindowMs = 7 * 24 * 60 * 60 * 1_000;
const noFollow = constants.O_NOFOLLOW ?? 0;
const sources = new Set(['http://127.0.0.1:54321', 'http://127.0.0.1:56321']);
const severityByCode = Object.freeze({
  missing_coverage: 'high', invalid_coverage: 'high', missing_renewal: 'high', credit_mismatch: 'high',
  pending_event: 'medium', missing_event: 'medium', price_mismatch: 'high', period_mismatch: 'high',
  adjustment_unapplied: 'high', dispute_pending: 'high', ambiguous_binding: 'high', revenuecat_mismatch: 'medium',
  chargeback_active: 'high', reversal_confirmed: 'medium', revocation_other: 'high',
  coverage_potentially_restorable: 'medium', coverage_restore_blocked: 'high', dispute_evidence_insufficient: 'high',
  provider_unverified: 'medium', provider_not_found: 'medium', subscription_state_mismatch: 'high',
});
const recoveries = new Set(['review', 'provider_redelivery', 'check_existing_recovery', 'needs_development']);

function invalidState() {
  return new Error('Invalid Paddle report state. Preserve the file and inspect it before resuming.');
}

function exactKeys(value, keys) {
  return value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function isoTimestamp(value) {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function findingIdentity({ code, reference }) {
  return JSON.stringify([code, reference]);
}

function cleanFindings(values, tracked) {
  if (!Array.isArray(values) || values.length > maxFindings) throw invalidState();
  const identities = new Set();
  const fields = ['code', 'severity', 'recovery', 'reference'];
  if (tracked) fields.push('firstSeen', 'lastSeen');
  return Array.from(values, value => {
    if (!exactKeys(value, fields)) throw invalidState();
    const { code, severity, recovery, reference, firstSeen, lastSeen } = value;
    if (typeof code !== 'string' || !Object.hasOwn(severityByCode, code) || severityByCode[code] !== severity ||
        !recoveries.has(recovery) || (reference !== null && (typeof reference !== 'string' || reference.length !== 30 ||
          !/^(txn|sub|adj|evt)_[a-z0-9]{26}$/.test(reference)))) throw invalidState();
    const identity = findingIdentity(value);
    if (identities.has(identity)) throw invalidState();
    identities.add(identity);
    if (!tracked) return { code, severity, recovery, reference };
    if (!isoTimestamp(firstSeen) || !isoTimestamp(lastSeen) || firstSeen > lastSeen) throw invalidState();
    return { code, severity, recovery, reference, firstSeen, lastSeen };
  });
}

function cleanReport(report, initialFrom, confirmedThrough) {
  if (!exactKeys(report, ['schemaVersion', 'scope', 'complete', 'findings']) || report.schemaVersion !== 1 ||
      typeof report.complete !== 'boolean' || !exactKeys(report.scope, ['from', 'to'])) throw invalidState();
  const { from, to } = report.scope;
  if (!isoTimestamp(from) || !isoTimestamp(to) || from < initialFrom || from >= to ||
      Date.parse(to) - Date.parse(from) > maxWindowMs || (report.complete && (!confirmedThrough || confirmedThrough < to))) {
    throw invalidState();
  }
  return { schemaVersion: 1, scope: { from, to }, complete: report.complete, findings: cleanFindings(report.findings, false) };
}

function cleanState(next, scope, previous) {
  if (!exactKeys(next, ['initialFrom', 'confirmedThrough', 'findings', 'lastReport'])) throw invalidState();
  const { initialFrom, confirmedThrough } = next;
  if (!isoTimestamp(initialFrom) || (confirmedThrough !== null &&
      (!isoTimestamp(confirmedThrough) || confirmedThrough < initialFrom))) throw invalidState();
  const findings = cleanFindings(next.findings, true);
  const lastReport = next.lastReport === null ? null : cleanReport(next.lastReport, initialFrom, confirmedThrough);
  if (lastReport === null && (confirmedThrough !== null || findings.length)) throw invalidState();
  if (previous !== undefined) {
    const priorCursor = previous?.confirmedThrough ?? null;
    if ((previous && previous.initialFrom !== initialFrom) ||
        (priorCursor && (!confirmedThrough || confirmedThrough < priorCursor)) ||
        (confirmedThrough !== priorCursor && (!lastReport?.complete || lastReport.scope.to !== confirmedThrough ||
          lastReport.scope.from > (priorCursor ?? initialFrom)))) throw invalidState();
    if (previous?.findings.length) {
      const updated = new Map(findings.map(finding => [findingIdentity(finding), finding]));
      for (const prior of previous.findings) {
        const finding = updated.get(findingIdentity(prior));
        if (!finding || finding.firstSeen !== prior.firstSeen || finding.lastSeen < prior.lastSeen) throw invalidState();
      }
    }
  }
  return { version, scope, initialFrom, confirmedThrough, findings, lastReport };
}

function sameFile(a, b) {
  return a !== null && b !== null && a.dev === b.dev && a.ino === b.ino;
}

async function pathInfo(path) {
  try {
    return await lstat(path, { bigint: true });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

function owned(info) {
  return windows || (info.uid === BigInt(process.getuid()) && (info.mode & 0o077n) === 0n);
}

function verifyFile(info) {
  if (!info.isFile() || info.nlink !== 1n || !owned(info)) throw invalidState();
}

async function prepareDirectory(directory) {
  if (typeof directory !== 'string' || !isAbsolute(directory)) throw new Error('Use an absolute Paddle report state path.');
  const path = resolve(directory);
  if (windows) {
    const suffix = path.slice(2);
    if (!/^[a-z]:\\/i.test(path) || /[<>:"|?*]/.test(suffix) ||
        Array.from(suffix).some(character => character.charCodeAt(0) < 32)) {
      throw new Error('Use a local drive path for Paddle report state.');
    }
  }
  const root = parse(path).root;
  const components = relative(root, path).split(sep).filter(Boolean);
  const prefixes = components.map((_, index) => join(root, ...components.slice(0, index + 1)));
  async function missingDirectories() {
    const missing = [];
    for (const prefix of prefixes) {
      const info = await pathInfo(prefix);
      if (!info) missing.push(prefix);
      else if (!info.isDirectory()) throw new Error('Paddle report state directory must not use symlinks or junctions.');
    }
    return missing;
  }
  const missing = await missingDirectories();
  outsideGit(path);
  for (const prefix of missing) {
    try {
      await mkdir(prefix, { mode: 0o700 });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    const info = await pathInfo(prefix);
    if (!info?.isDirectory()) throw new Error('Paddle report state directory must not use symlinks or junctions.');
  }
  const initial = await pathInfo(path);
  async function verifyDirectory() {
    if ((await missingDirectories()).length) throw invalidState();
    const current = await pathInfo(path);
    if (!sameFile(initial, current) || !current.isDirectory() || !owned(current) || relative(path, await realpath(path))) {
      throw new Error('Paddle report state requires a private directory without path redirects.');
    }
    outsideGit(path);
  }
  await verifyDirectory();
  return { path, verifyDirectory };
}

async function readState(path, scope) {
  const info = await pathInfo(path);
  if (!info) return { state: null, info: null };
  verifyFile(info);
  if (info.size > BigInt(maxBytes)) throw invalidState();
  const file = await open(path, constants.O_RDONLY | noFollow);
  let parsed;
  try {
    if (!sameFile(info, await file.stat({ bigint: true }))) throw invalidState();
    const bytes = Buffer.alloc(Number(info.size) + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(bytes, length, bytes.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length !== Number(info.size)) throw invalidState();
    try {
      parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)));
    } catch {
      throw invalidState();
    }
  } finally {
    await file.close();
  }
  if (!exactKeys(parsed, ['version', 'scope', 'initialFrom', 'confirmedThrough', 'findings', 'lastReport']) ||
      parsed.version !== version || parsed.scope !== scope) throw invalidState();
  const { version: _version, scope: _scope, ...data } = parsed;
  return { state: cleanState(data, scope), info };
}

async function removeOwned(path, info) {
  const current = await pathInfo(path);
  if (!sameFile(info, current)) throw invalidState();
  verifyFile(current);
  await unlink(path);
}

async function syncDirectory(path) {
  // Windows permits flushing the file; Node cannot open a directory there for fsync.
  if (windows) return;
  const directory = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | noFollow);
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}

export async function withPaddleReportState(directory, { owner, source }, callback) {
  if (typeof owner !== 'string' || owner.length !== 36 ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(owner) || !sources.has(source)) {
    throw new Error('Invalid local Paddle report scope.');
  }
  const scope = createHash('sha256').update(JSON.stringify(['paddle-report', 'sandbox', source, owner.toLowerCase()])).digest('hex');
  const { path, verifyDirectory } = await prepareDirectory(directory);
  const statePath = join(path, `paddle-report-${scope}.json`);
  const lockPath = join(path, `paddle-report-${scope}.lock`);
  let lock;
  try {
    lock = await open(lockPath, 'wx', 0o600);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('Paddle report state is locked. Verify the recorded local process before removing a stale lock.');
  }
  let lockInfo;
  try {
    try {
      lockInfo = await lock.stat({ bigint: true });
      await lock.writeFile(JSON.stringify({ version, hostname: hostname(), pid: process.pid, createdAt: new Date().toISOString() }) + '\n');
      await lock.sync();
    } finally {
      await lock.close();
    }
    await verifyDirectory();
    let { state, info } = await readState(statePath, scope);
    let pending = null;
    let accepting = true;

    async function persist(next) {
      const clean = cleanState(next, scope, state);
      const buffer = Buffer.from(JSON.stringify(clean) + '\n');
      if (buffer.length > maxBytes) throw invalidState();
      await verifyDirectory();
      const temporaryPath = join(path, `paddle-report-${scope}.${randomUUID()}.tmp`);
      const temporary = await open(temporaryPath, 'wx', 0o600);
      let temporaryInfo;
      let renamed = false;
      try {
        try {
          temporaryInfo = await temporary.stat({ bigint: true });
          await temporary.writeFile(buffer);
          await temporary.sync();
        } finally {
          await temporary.close();
        }
        await verifyDirectory();
        if (!sameFile(lockInfo, await pathInfo(lockPath))) throw invalidState();
        const current = await pathInfo(statePath);
        if (current) verifyFile(current);
        if ((info || current) && (!sameFile(info, current) || info.mtimeNs !== current.mtimeNs || info.size !== current.size)) {
          throw invalidState();
        }
        await rename(temporaryPath, statePath);
        renamed = true;
        info = await pathInfo(statePath);
        if (!sameFile(info, temporaryInfo)) throw invalidState();
        state = clean;
        await syncDirectory(path);
        return structuredClone(clean);
      } finally {
        if (!renamed && temporaryInfo) await removeOwned(temporaryPath, temporaryInfo);
      }
    }

    async function save(next) {
      if (!accepting || pending) throw new Error('Paddle report state save requires its active exclusive lock.');
      pending = persist(next);
      try {
        return await pending;
      } finally {
        pending = null;
      }
    }

    try {
      return await callback({ state: structuredClone(state), save });
    } finally {
      accepting = false;
      if (pending) await pending;
    }
  } finally {
    if (lockInfo) {
      await verifyDirectory();
      await removeOwned(lockPath, lockInfo);
    }
  }
}
