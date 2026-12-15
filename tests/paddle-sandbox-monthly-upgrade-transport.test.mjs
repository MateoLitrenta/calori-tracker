import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { fakePaddleId, sandboxMonthlyPreviewFixture } from './fixtures/paddle-sandbox-monthly-preview.mjs';

const sandboxOrigin = 'https://sandbox-api.paddle.com';
const configURL = new URL('../src/lib/supabaseConfig.ts', import.meta.url).href;
const hooks = registerHooks({
  load(url, context, next) {
    if (url !== configURL) return next(url, context);
    return {
      format: 'module', shortCircuit: true,
      source: 'export const supabaseUrl = "http://127.0.0.1:56321"; export const supabasePublishableKey = "fixture";',
    };
  },
});
const { buildPaddleQuote, readPaddleQuoteBinding } = await import('../server/paddle/quote.ts');
const {
  createPaddleSandboxMonthlyPreview, createPaddleSandboxMonthlyRecovery, dispatchPaddleSandboxMonthlyUpdate,
  PaddleSandboxUpgradeScopeError, preparePaddleSandboxMonthlyUpdate,
} = await import('../server/paddle/sandboxMonthlyUpgradeTransport.ts');
hooks.deregister();

const sample = sandboxMonthlyPreviewFixture();
const { subscriptionId, customerId, target: { priceId: targetPriceId } } = sample.binding;
const subscriptionPath = `/subscriptions/${subscriptionId}`;
const previewPath = `${subscriptionPath}/preview`;
const transactionId = fakePaddleId('txn', 't');
const transactionPath = `/transactions/${transactionId}?include=adjustments`;
const readKey = 'pdl_sdbx_fixture_read';
const writeKey = 'pdl_sdbx_fixture_write';
const previewScope = { apiKey: readKey, subscriptionId, customerId, targetPriceId };
const updateScope = { subscriptionId, targetPriceId };
const recoveryScope = { apiKey: readKey, subscriptionId, transactionId };
const expectedBody = {
  items: [{ price_id: targetPriceId, quantity: 1 }],
  proration_billing_mode: 'prorated_immediately',
  on_payment_failure: 'prevent_change',
};
const expectedPreview = { method: 'PATCH', path: previewPath, body: expectedBody };
const grant = (n) => ({ ...updateScope, intentId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, status: 'claimed' });
const data = (value) => Response.json({ data: value });
const acceptedUpdate = { id: subscriptionId, items: [{ quantity: 1, price: { id: targetPriceId } }] };

function laboratory(t, overrides = {}) {
  const vars = {
    VERCEL: undefined, VERCEL_ENV: undefined, CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL: 'http://127.0.0.1:56321',
    CALORI_COMMERCIAL_REQUIRE_SCHEMA: 'true', CALORI_PADDLE_ENVIRONMENT: 'sandbox',
    CALORI_PADDLE_LAB_ACK: 'synthetic-only', CALORI_PADDLE_SANDBOX_SALES: 'false', ...overrides,
  };
  const entries = Object.entries(vars);
  const previous = entries.map(([key]) => [key, process.env[key]]);
  for (const [key, value] of entries) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

function fetchTrace(t, respond, apiKey = readKey) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (target, init) => {
    const url = new URL(target);
    assert.equal(url.origin, sandboxOrigin);
    assert.equal(url.hash, '');
    assert.equal(init.redirect, 'error');
    assert.equal(init.cache, 'no-store');
    const headers = new Headers(init.headers);
    assert.equal(headers.get('Authorization'), `Bearer ${apiKey}`);
    assert.equal(headers.get('Paddle-Version'), '1');
    assert.equal(headers.get('Content-Type'), 'application/json');
    const call = { path: url.pathname + url.search, method: init.method, body: init.body && JSON.parse(init.body) };
    calls.push(call);
    return respond(call, init.signal);
  });
  return calls;
}

test('the private real quote transport sends only its canonical GET and exact Sandbox preview', async (t) => {
  laboratory(t);
  const calls = fetchTrace(t, ({ path }) => {
    if (path === subscriptionPath) return data(sample.canonical);
    assert.equal(path, previewPath);
    return data(sample.preview);
  });
  const provider = createPaddleSandboxMonthlyPreview(previewScope);
  const binding = readPaddleQuoteBinding(sample.binding);
  const result = await buildPaddleQuote({
    provider, binding, ownerId: binding.ownerId, status: sample.status, selection: { plan: 'ultra', interval: 'month' },
    now: Date.parse(sample.observedAt), secret: 'fixture-only-monthly-transport-quote-secret',
  });
  assert.equal(result.status, 'preview');
  assert.equal(result.source, 'paddle_preview');
  assert.equal(result.money.dueTodayCents, 460);
  assert.deepEqual(calls, [
    { path: subscriptionPath, method: 'GET', body: undefined },
    { path: previewPath, method: 'PATCH', body: expectedBody },
  ]);
  await assert.rejects(provider.readSubscription(subscriptionId), PaddleSandboxUpgradeScopeError);
  await assert.rejects(provider.previewSubscription(subscriptionId, expectedPreview), PaddleSandboxUpgradeScopeError);
  assert.equal(calls.length, 2);
});

test('preview provenance requires the verified account and request before any PATCH', async (t) => {
  laboratory(t);
  const otherSubscription = fakePaddleId('sub', 'x');
  const calls = fetchTrace(t, () => data(sample.canonical));
  const provider = createPaddleSandboxMonthlyPreview(previewScope);
  await assert.rejects(provider.readSubscription(otherSubscription), PaddleSandboxUpgradeScopeError);
  await assert.rejects(provider.previewSubscription(subscriptionId, expectedPreview), PaddleSandboxUpgradeScopeError);
  await provider.readSubscription(subscriptionId);
  for (const invalid of [
    { ...expectedPreview, method: 'GET' },
    { ...expectedPreview, path: subscriptionPath },
    { ...expectedPreview, path: `/subscriptions/${otherSubscription}/preview` },
    { ...expectedPreview, path: sandboxOrigin + previewPath },
    { ...expectedPreview, body: { ...expectedBody, custom_data: {} } },
    { ...expectedPreview, body: { ...expectedBody, on_payment_failure: 'apply_change' } },
    { ...expectedPreview, body: { ...expectedBody, proration_billing_mode: 'do_not_bill' } },
    { ...expectedPreview, body: { ...expectedBody, items: [{ price_id: targetPriceId, quantity: 2 }] } },
    { ...expectedPreview, body: { ...expectedBody, items: [{ price_id: fakePaddleId('pri', 'x'), quantity: 1 }] } },
  ]) {
    await assert.rejects(provider.previewSubscription(subscriptionId, invalid), PaddleSandboxUpgradeScopeError);
  }
  assert.deepEqual(calls, [{ path: subscriptionPath, method: 'GET', body: undefined }]);
});

test('a Paddle response belonging to another customer cannot supply preview evidence', async (t) => {
  laboratory(t);
  const otherCustomer = fakePaddleId('ctm', 'x');
  const calls = fetchTrace(t, ({ path }) => {
    return path === subscriptionPath ? data(sample.canonical) : data({ ...sample.preview, customer_id: otherCustomer });
  });
  const unrelated = createPaddleSandboxMonthlyPreview({ ...previewScope, customerId: otherCustomer });
  await assert.rejects(unrelated.readSubscription(subscriptionId), { message: 'Paddle request failed', status: 0 });
  await assert.rejects(unrelated.previewSubscription(subscriptionId, expectedPreview), PaddleSandboxUpgradeScopeError);
  const provider = createPaddleSandboxMonthlyPreview(previewScope);
  await provider.readSubscription(subscriptionId);
  await assert.rejects(provider.previewSubscription(subscriptionId, expectedPreview), { message: 'Paddle request failed', status: 0 });
  assert.deepEqual(calls.map(({ method }) => method), ['GET', 'GET', 'PATCH']);
});

test('a non-Paddle Sandbox key and a non-laboratory environment fail before networking', async (t) => {
  laboratory(t);
  const calls = fetchTrace(t, () => assert.fail('An unapproved context reached the network'));
  const liveKey = 'pdl_live_fixture';
  const provider = createPaddleSandboxMonthlyPreview(previewScope);
  await assert.rejects(createPaddleSandboxMonthlyPreview({ ...previewScope, apiKey: liveKey }).readSubscription(subscriptionId),
    PaddleSandboxUpgradeScopeError);
  for (const [key, value] of [
    ['VERCEL', '1'], ['VERCEL_ENV', 'preview'], ['CALORI_PADDLE_ENVIRONMENT', 'production'],
    ['CALORI_PADDLE_SANDBOX_SALES', 'true'], ['CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL', 'http://127.0.0.1:61234'],
  ]) {
    const previous = process.env[key];
    process.env[key] = value;
    await assert.rejects(provider.readSubscription(subscriptionId), PaddleSandboxUpgradeScopeError);
    await assert.rejects(dispatchPaddleSandboxMonthlyUpdate({ ...updateScope, apiKey: writeKey, grant: grant(1) }),
      PaddleSandboxUpgradeScopeError);
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
  assert.equal(calls.length, 0);
});

test('prepare is offline and write dispatch requires its matching claimed grant once', async (t) => {
  laboratory(t);
  const calls = fetchTrace(t, () => data(acceptedUpdate), writeKey);
  assert.deepEqual(preparePaddleSandboxMonthlyUpdate(updateScope), { method: 'PATCH', path: subscriptionPath, body: expectedBody });
  assert.throws(() => preparePaddleSandboxMonthlyUpdate({ ...updateScope, subscriptionId: '//unrelated.invalid' }),
    PaddleSandboxUpgradeScopeError);
  for (const invalid of [
    undefined,
    { ...grant(2), status: 'prepared' },
    { ...grant(2), intentId: 'any-intent' },
    { ...grant(2), subscriptionId: fakePaddleId('sub', 'x') },
    { ...grant(2), targetPriceId: fakePaddleId('pri', 'x') },
  ]) {
    await assert.rejects(dispatchPaddleSandboxMonthlyUpdate({ ...updateScope, apiKey: writeKey, grant: invalid }),
      PaddleSandboxUpgradeScopeError);
  }
  assert.deepEqual(calls, []);
  const first = dispatchPaddleSandboxMonthlyUpdate({ ...updateScope, apiKey: writeKey, grant: grant(2) });
  await assert.rejects(dispatchPaddleSandboxMonthlyUpdate({ ...updateScope, apiKey: writeKey, grant: { ...grant(2) } }),
    PaddleSandboxUpgradeScopeError);
  assert.deepEqual(await first, { status: 'acknowledged' });
  assert.deepEqual(calls, [{ path: subscriptionPath, method: 'PATCH', body: expectedBody }]);
});

test('dispatch classifies responses without retrying or disclosing provider error bodies', async (t) => {
  laboratory(t);
  const cases = [
    { response: () => Response.json({ error: 'private-message-fixture' }, { status: 400 }), status: 'rejected', httpStatus: 400 },
    { response: () => Response.json({ error: 'private-message-fixture' }, { status: 422 }), status: 'rejected', httpStatus: 422 },
    { response: () => new Response(null, { status: 409 }), status: 'ambiguous', httpStatus: 409 },
    { response: () => new Response(null, { status: 429 }), status: 'ambiguous', httpStatus: 429 },
    { response: () => new Response(null, { status: 503 }), status: 'ambiguous', httpStatus: 503 },
    { response: () => new Response('malformed json'), status: 'ambiguous', httpStatus: 0 },
    { response: () => data({ ...acceptedUpdate, id: fakePaddleId('sub', 'x') }), status: 'ambiguous', httpStatus: 0 },
    { response: () => data({ ...acceptedUpdate, items: [] }), status: 'ambiguous', httpStatus: 0 },
  ];
  for (const [index, { response, status, httpStatus }] of cases.entries()) {
    await t.test(`case ${index + 1}`, async (child) => {
      const calls = fetchTrace(child, response, writeKey);
      const result = await dispatchPaddleSandboxMonthlyUpdate({ ...updateScope, apiKey: writeKey, grant: grant(10 + index) });
      assert.deepEqual(result, { status, httpStatus });
      assert.deepEqual(calls, [{ path: subscriptionPath, method: 'PATCH', body: expectedBody }]);
    });
  }
});

test('a 25-second write timeout leaves an ambiguous grant and no second fetch', async (t) => {
  laboratory(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let signal;
  const calls = fetchTrace(t, (_call, abortSignal) => {
    signal = abortSignal;
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('private-timeout-fixture')), { once: true }));
  }, writeKey);
  const attempt = { ...updateScope, apiKey: writeKey, grant: grant(3) };
  const pending = dispatchPaddleSandboxMonthlyUpdate(attempt);
  t.mock.timers.tick(24_999);
  assert.equal(signal.aborted, false);
  t.mock.timers.tick(1);
  assert.equal(signal.aborted, true);
  assert.deepEqual(await pending, { status: 'ambiguous', httpStatus: 0 });
  await assert.rejects(dispatchPaddleSandboxMonthlyUpdate(attempt), PaddleSandboxUpgradeScopeError);
  assert.deepEqual(calls, [{ path: subscriptionPath, method: 'PATCH', body: expectedBody }]);
});

test('bounded recovery reads only an explicit transaction and the approved subscription', async (t) => {
  laboratory(t);
  const calls = fetchTrace(t, ({ path }) => path === subscriptionPath ? data(sample.canonical) : data({
    id: transactionId, subscription_id: subscriptionId, adjustments: [],
  }));
  assert.throws(() => createPaddleSandboxMonthlyRecovery({ ...recoveryScope, transactionId: 'txn_forged?all=true' }),
    PaddleSandboxUpgradeScopeError);
  const recovery = createPaddleSandboxMonthlyRecovery(recoveryScope);
  assert.equal((await recovery.readSubscription()).id, subscriptionId);
  assert.equal((await recovery.readTransaction()).id, transactionId);
  await assert.rejects(recovery.readSubscription(), PaddleSandboxUpgradeScopeError);
  await assert.rejects(recovery.readTransaction(), PaddleSandboxUpgradeScopeError);
  assert.deepEqual(calls, [
    { path: subscriptionPath, method: 'GET', body: undefined },
    { path: transactionPath, method: 'GET', body: undefined },
  ]);
});
