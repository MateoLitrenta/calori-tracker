import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const origin = 'https://sandbox-api.paddle.com';
const localOrigin = 'http://127.0.0.1:54321';
const account = '00000000-0000-4000-8000-000000000001';
const appUserId = '00000000-0000-4000-8000-000000000002';
const id = (prefix, letter) => prefix + '_' + letter.repeat(26);
const customer = id('ctm', 'c');
const other = id('ctm', 'b');
const txn = id('txn', 't');
const nextTxn = id('txn', 'u');
const sub = id('sub', 's');
const evt = id('evt', 'e');
const config = { apiKey: 'pdl_sdbx_fixture' };
const from = new Date(Date.now() - 2 * 86_400_000).toISOString();
const to = new Date(Date.now() - 1000).toISOString();
const occurredAt = new Date(Date.now() - 86_400_000).toISOString();
const local = { transactionIds: [], subscriptionIds: [] };
const configPath = new URL('../src/lib/supabaseConfig.ts', import.meta.url).href;
const hooks = registerHooks({
  load(url, context, next) {
    if (url !== configPath) return next(url, context);
    return {
      format: 'module', shortCircuit: true,
      source: 'export const supabaseUrl = "' + localOrigin + '"; export const supabasePublishableKey = "fixture";',
    };
  },
});
const { getPaddleReportConfig, readPaddleReportProvider } = await import('../server/paddle/reportProvider.ts');
const { runPaddleSandboxReport } = await import('../scripts/staging/report-paddle-sandbox.mjs');
const { buildPaddleReconciliationReport } = await import('../server/paddle/reconciliationReport.ts');
hooks.deregister();

function page(data = [], next) {
  return Response.json({ data, meta: { pagination: { has_more: Boolean(next), next } } });
}
function reads(t, respond) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    const url = new URL(target);
    const method = options?.method;
    calls.push({ url, method });
    assert.equal(url.origin, origin);
    assert.equal(method, 'GET');
    assert.equal(options.redirect, 'error');
    return respond(url);
  });
  return calls;
}
function env(t, values) {
  const keys = Object.keys(values);
  const before = keys.map(key => process.env[key]);
  keys.forEach(key => {
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  });
  t.after(() => keys.forEach((key, index) => {
    if (before[index] === undefined) delete process.env[key];
    else process.env[key] = before[index];
  }));
}
const reportEnv = {
  VERCEL: undefined,
  VERCEL_ENV: undefined,
  CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL: undefined,
  CALORI_COMMERCIAL_REQUIRE_SCHEMA: 'true',
  CALORI_PADDLE_ENVIRONMENT: 'sandbox',
  CALORI_PADDLE_LAB_ACK: 'synthetic-only',
  CALORI_PADDLE_SANDBOX_SALES: 'false',
  CALORI_PADDLE_REPORT_API_KEY: config.apiKey,
  CALORI_PADDLE_CLIENT_TOKEN: undefined,
  CALORI_PADDLE_WEBHOOK_SECRET: undefined,
  SUPABASE_AI_SECRET_KEY: 'sb_secret_fixture_only',
};

test('Paddle report requires its sandbox read key and sales disabled', t => {
  env(t, reportEnv);
  assert.deepEqual(getPaddleReportConfig(), config);
  for (const override of [
    { CALORI_PADDLE_SANDBOX_SALES: 'true' },
    { CALORI_PADDLE_REPORT_API_KEY: 'pdl_live_fixture' },
    { VERCEL: '1' },
    { CALORI_PADDLE_LAB_ACK: undefined },
  ]) {
    for (const [key, value] of Object.entries(override)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
      assert.equal(getPaddleReportConfig(), null);
      if (reportEnv[key] === undefined) delete process.env[key];
      else process.env[key] = reportEnv[key];
    }
  }
});

test('Paddle report rebuilds a paginated query and handles 429 and transient failure on GET only', async t => {
  const waits = [];
  let firstPageAttempts = 0;
  let subAttempts = 0;
  const calls = reads(t, url => {
    if (url.pathname === '/transactions') {
      assert.equal(url.searchParams.get('customer_id'), customer);
      if (url.searchParams.has('after')) {
        assert.equal(url.searchParams.get('after'), txn);
        return page([{ id: nextTxn, customer_id: customer }]);
      }
      if (++firstPageAttempts === 1) return new Response(null, { status: 429, headers: { 'Retry-After': '2' } });
      return page([{ id: txn, customer_id: customer }], origin + '/transactions?after=' + txn + '&customer_id=' + other);
    }
    if (url.pathname === '/events') {
      assert.equal(url.searchParams.get('filter'), customer);
      return page([{ event_id: evt, event_type: 'transaction.completed', occurred_at: occurredAt,
        data: { id: txn, customer_id: customer, private_card_fixture: 'discard me' } }]);
    }
    if (url.pathname.startsWith('/transactions/')) {
      assert.equal(url.searchParams.get('include'), 'adjustments');
      return Response.json({ data: { id: url.pathname.split('/').pop(), customer_id: customer, subscription_id: sub, adjustments: [] } });
    }
    assert.equal(url.pathname, '/subscriptions/' + sub);
    if (++subAttempts === 1) return new Response(null, { status: 503 });
    return Response.json({ data: { id: sub, customer_id: customer } });
  });
  const report = await readPaddleReportProvider(config, customer, from, to, local, { wait: async ms => { waits.push(ms); } });
  assert.equal(report.complete, true);
  assert.deepEqual(report.transactions.map(tx => tx.id).sort(), [txn, nextTxn].sort());
  assert.equal(report.subscriptions.length, 1);
  assert.equal(report.events.length, 1);
  assert.doesNotMatch(JSON.stringify(report.events), /private_card_fixture|discard me/);
  assert.deepEqual(waits.sort((a, b) => a - b), [250, 2000]);
  assert.ok(calls.every(call => call.method === 'GET'));
});

test('Paddle report marks incomplete reads and never follows an external cursor or a long cooldown', async t => {
  const calls = reads(t, url => {
    if (url.pathname === '/transactions') {
      return page([{ id: txn, customer_id: customer }], 'https://outside.invalid/transactions?after=' + txn);
    }
    return new Response(null, { status: 429, headers: { 'Retry-After': '120' } });
  });
  const waits = [];
  const report = await readPaddleReportProvider(config, customer, from, to, local, { wait: async ms => { waits.push(ms); } });
  assert.equal(report.complete, false);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.url.origin === origin));
  assert.deepEqual(waits, []);
});

test('Paddle report resolves an adjustment for an older transaction and verifies its canonical owner', async t => {
  const adj = id('adj', 'a');
  const calls = reads(t, url => {
    if (url.pathname === '/transactions') return page();
    if (url.pathname === '/events') {
      return page([{ event_id: evt, event_type: 'adjustment.updated', occurred_at: occurredAt,
        data: { id: adj, customer_id: customer, transaction_id: txn, subscription_id: sub } }]);
    }
    if (url.pathname === '/transactions/' + txn) {
      return Response.json({ data: { id: txn, customer_id: customer, subscription_id: sub } });
    }
    if (url.pathname === '/adjustments') {
      assert.equal(url.searchParams.get('transaction_id'), txn);
      assert.equal(url.searchParams.get('customer_id'), customer);
      return page([{ id: adj, transaction_id: txn, subscription_id: sub, customer_id: customer }]);
    }
    assert.equal(url.pathname, '/subscriptions/' + sub);
    return Response.json({ data: { id: sub, customer_id: other, secret_fixture: 'never include' } });
  });
  const report = await readPaddleReportProvider(config, customer, from, to, local);
  assert.equal(report.complete, false);
  assert.equal(report.transactions[0].adjustments[0].id, adj);
  assert.deepEqual(report.subscriptions, [{ id: sub, ownership_mismatch: true }]);
  assert.deepEqual(report.events, []);
  assert.doesNotMatch(JSON.stringify(report), new RegExp(other + '|secret_fixture'));
  assert.equal(calls.length, 5);
});

test('Paddle event reads compensate for the exclusive lower bound and retain the exact local window', async t => {
  reads(t, url => {
    if (url.pathname === '/transactions') return page();
    assert.equal(url.pathname, '/events');
    const previous = new Date(Date.parse(from) - 1).toISOString();
    assert.equal(url.searchParams.get('from'), previous);
    assert.equal(url.searchParams.get('to'), to);
    return page([previous, from, to].map((time, index) => ({
      event_id: id('evt', ['a', 'b', 'c'][index]), event_type: 'transaction.completed', occurred_at: time,
      data: { id: txn, customer_id: customer },
    })));
  });
  // The detail request below can fail. The exact owner in the event remains evidence.
  const report = await readPaddleReportProvider(config, customer, from, to, local);
  assert.deepEqual(report.events.map(event => event.occurred_at), [from]);
});

test('a canonical detail 404 is distinguished from a transient failure and cannot certify the window', async t => {
  const calls = reads(t, url => {
    if (url.pathname === '/transactions' || url.pathname === '/events') return page();
    if (url.pathname === '/transactions/' + txn) {
      return Response.json({ internal_message: 'private_fixture_not_for_report' }, { status: 404 });
    }
    assert.equal(url.pathname, '/subscriptions/' + sub);
    return new Response(null, { status: 503 });
  });
  const provider = await readPaddleReportProvider(config, customer, from, to, {
    transactionIds: [txn], subscriptionIds: [sub],
  }, { wait: async () => {} });
  assert.equal(provider.complete, false);
  assert.deepEqual(provider.transactions, [{ id: txn, lookup_status: 'not_found' }]);
  assert.deepEqual(provider.subscriptions, []);
  assert.equal(calls.filter(call => call.url.pathname === '/transactions/' + txn).length, 1);
  const report = buildPaddleReconciliationReport({
    account: { userId: account, customerId: customer, appUserId },
    prices: [], checkouts: [], subscriptions: [], payments: [], coverages: [], events: [], revenueCat: [],
  }, provider, { from, to });
  assert.equal(report.complete, false);
  assert.ok(report.findings.some(finding => finding.code === 'provider_not_found' && finding.reference === txn));
  assert.ok(!report.findings.some(finding => finding.reference === sub));
  assert.doesNotMatch(JSON.stringify(report), /private_fixture/);
});

test('Paddle report command calls only the fixed read-only RPC and detects a changing ledger', async t => {
  env(t, reportEnv);
  const snapshot = {
    account: { userId: account, customerId: customer, appUserId },
    prices: [], checkouts: [], subscriptions: [], payments: [], coverages: [], events: [], revenueCat: [],
  };
  const rpcCalls = [];
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    const url = new URL(target);
    rpcCalls.push({ url, method: options.method, params: JSON.parse(options.body) });
    assert.equal(url.href, localOrigin + '/rest/v1/rpc/read_paddle_report_snapshot');
    const result = structuredClone(snapshot);
    if (rpcCalls.length === 4) result.checkouts.push({ transactionId: txn, internalPriceId: 'changed' });
    return Response.json(result);
  });
  const args = [account, from, to, '--ack-local-sandbox'];
  const read = async () => ({ transactions: [], subscriptions: [], events: [], complete: true });
  const clean = await runPaddleSandboxReport(args, { read });
  assert.equal(clean.complete, true);
  assert.deepEqual(clean.findings, []);
  await assert.rejects(runPaddleSandboxReport(args, { read }), /ledger changed/);
  assert.equal(rpcCalls.length, 4);
  assert.ok(rpcCalls.every(call => call.method === 'POST' && call.params.p_user_id === account));
  assert.doesNotMatch(JSON.stringify(clean), new RegExp([account, customer, appUserId].join('|')));
});

test('an owned transaction never attests the owner of its subscription to the local reader', async t => {
  env(t, reportEnv);
  const ids = [];
  const report = await runPaddleSandboxReport([account, from, to, '--ack-local-sandbox'], {
    rpc: async (name, params) => {
      assert.equal(name, 'read_paddle_report_snapshot');
      ids.push(params.p_entity_ids);
      return {
        account: { userId: account, customerId: customer, appUserId },
        prices: [], checkouts: [], subscriptions: [], payments: [], coverages: [], events: [], revenueCat: [],
      };
    },
    read: async () => ({
      transactions: [{ id: txn, customer_id: customer, subscription_id: sub }],
      subscriptions: [{ id: sub, ownership_mismatch: true }], events: [], complete: false,
    }),
  });
  assert.deepEqual(ids, [[], [txn]]);
  assert.equal(report.complete, false);
  assert.ok(report.findings.some(finding => finding.code === 'ambiguous_binding' && finding.reference === sub));
});
