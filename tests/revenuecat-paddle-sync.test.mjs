import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const localDatabase = 'http://127.0.0.1:54321';
const configPath = new URL('../src/lib/supabaseConfig.ts', import.meta.url).href;
const fixture = registerHooks({
  load(url, context, next) {
    if (url === configPath) return {
      format: 'module', shortCircuit: true,
      source: `export let supabaseUrl = ${JSON.stringify(localDatabase)};
        export const supabasePublishableKey = 'fixture';
        export const setFixtureUrl = value => { supabaseUrl = value; };`,
    };
    return next(url, context);
  },
});
const { setFixtureUrl } = await import(configPath);
const { getRevenueCatPaddleKey, syncRevenueCatPaddleSubscription } = await import('../server/paddle/revenuecatSync.ts');
fixture.deregister();

const sdkKey = 'pdl_invented.public-key_test';
const webhookSecret = 'pdl_ntfset_fictitious_webhook_signing_key';
const appUserId = 'bac0849b-2d56-48cb-b083-ae6f452ea07d';
const otherUserId = 'efac8718-ad71-4e27-9599-06e55bf9474a';
const subscriptionId = 'sub_' + 's'.repeat(26);
const otherSubscriptionId = 'sub_' + 'o'.repeat(26);
const priceId = 'pri_' + 'p'.repeat(26);
const leaseToken = '453667a1-46dd-4ffd-b743-5ffc89c6b486';
const laterLease = '57cf5510-1100-48b4-b23f-2be22147de14';
const job = { status: 'claimed', environment: 'sandbox', subscriptionId, appUserId, priceId, leaseToken };

const environment = {
  VERCEL: undefined, VERCEL_ENV: undefined,
  CALORI_COMMERCIAL_REQUIRE_SCHEMA: 'true', CALORI_PADDLE_ENVIRONMENT: 'sandbox',
  CALORI_PADDLE_LAB_ACK: 'synthetic-only', CALORI_REVENUECAT_PADDLE_SANDBOX_ACK: 'synthetic-only',
  CALORI_REVENUECAT_PADDLE_SDK_KEY: sdkKey, CALORI_PADDLE_SANDBOX_SALES: 'false',
};

function setEnvironment(values) {
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
}

function customer({ id = appUserId, price = priceId, store = 'paddle', sandbox = true } = {}) {
  return Response.json({ subscriber: {
    original_app_user_id: id,
    management_url: 'https://example.invalid/portal?token=invented-session',
    subscriptions: { [price]: { store, is_sandbox: sandbox } },
  } });
}

function worker({ claim = job, response = customer, settlement = 'synced' } = {}) {
  const calls = [];
  const requests = [];
  return {
    calls, requests,
    run: (key = sdkKey, target = subscriptionId) => syncRevenueCatPaddleSubscription(key, target, async (name, parameters) => {
      calls.push({ name, parameters });
      if (name === 'claim_revenuecat_paddle_sync') return claim;
      assert.equal(name, 'settle_revenuecat_paddle_sync');
      return { status: settlement };
    }, async (url, options) => {
      requests.push({ url, options });
      return response();
    }),
  };
}

function claimCall(id = subscriptionId) {
  return { name: 'claim_revenuecat_paddle_sync', parameters: { p_subscription_id: id } };
}

function settleCall(outcome, token = leaseToken) {
  return { name: 'settle_revenuecat_paddle_sync', parameters: {
    p_subscription_id: subscriptionId, p_lease_token: token, p_outcome: outcome,
  } };
}

test('RevenueCat requires the local Sandbox opt-ins and accepts only its Paddle SDK key', t => {
  const original = Object.fromEntries(Object.keys(environment).map(name => [name, process.env[name]]));
  t.after(() => {
    setEnvironment(original);
    setFixtureUrl(localDatabase);
  });

  setEnvironment(environment);
  assert.equal(getRevenueCatPaddleKey(), sdkKey, 'sync works with sales disabled');
  for (const overrides of [
    { VERCEL: '1' }, { VERCEL_ENV: 'preview' },
    { CALORI_COMMERCIAL_REQUIRE_SCHEMA: undefined }, { CALORI_PADDLE_ENVIRONMENT: 'production' },
    { CALORI_PADDLE_LAB_ACK: undefined }, { CALORI_REVENUECAT_PADDLE_SANDBOX_ACK: undefined },
    ...['pdl_sdbx_apikey_invented', 'pdl_live_apikey_invented', webhookSecret, 'sk_invented', 'test_invented', 'pdl_'].map(
      key => ({ CALORI_REVENUECAT_PADDLE_SDK_KEY: key }),
    ),
  ]) {
    setEnvironment({ ...environment, ...overrides });
    assert.equal(getRevenueCatPaddleKey(), null, `${Object.keys(overrides)[0]} must fail closed`);
  }
  setEnvironment(environment);
  setFixtureUrl('https://production.example.invalid');
  assert.equal(getRevenueCatPaddleKey(), null);
});

test('posts the exact bound identity and subscription to RevenueCat and settles only a sanitized outcome', async () => {
  const driver = worker();
  assert.equal(await driver.run(), 'synced');
  assert.deepEqual(driver.calls, [claimCall(), settleCall('synced')]);
  assert.equal(driver.requests.length, 1);

  const [{ url, options }] = driver.requests;
  assert.equal(url, 'https://api.revenuecat.com/v1/receipts');
  assert.equal(options.method, 'POST');
  assert.equal(options.redirect, 'error');
  assert.equal(options.cache, 'no-store');
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(options.headers, {
    Authorization: `Bearer ${sdkKey}`, 'Content-Type': 'application/json', 'X-Platform': 'paddle',
  });
  assert.deepEqual(JSON.parse(options.body), { app_user_id: appUserId, fetch_token: subscriptionId });
});

test('invalid keys and invalid requested IDs fail before claiming a job', async () => {
  for (const [key, target] of [
    ['pdl_sdbx_apikey_invented', subscriptionId], ['pdl_live_apikey_invented', subscriptionId], [webhookSecret, subscriptionId],
    ['sk_invented', subscriptionId], [sdkKey, 'txn_' + 't'.repeat(26)], [sdkKey, 'sub_invalid'],
  ]) {
    const driver = worker();
    await assert.rejects(driver.run(key, target), { message: 'Invalid RevenueCat Sandbox configuration' });
    assert.deepEqual(driver.calls, []);
    assert.deepEqual(driver.requests, []);
  }
});

test('jobs outside the requested Sandbox subscription or without a valid binding never reach RevenueCat', async () => {
  for (const override of [
    { status: 'pending' }, { environment: 'production' }, { subscriptionId: otherSubscriptionId },
    { appUserId: 'someone@example.invalid' }, { priceId: 'pro_not_a_price' }, { leaseToken: '' },
  ]) {
    const driver = worker({ claim: { ...job, ...override } });
    await assert.rejects(driver.run(), { message: 'Invalid RevenueCat Sandbox job' });
    assert.deepEqual(driver.calls, [claimCall()]);
    assert.deepEqual(driver.requests, []);
  }
});

test('a 200 response must confirm the same identified customer, Paddle price and Sandbox environment', async () => {
  for (const response of [
    () => customer({ id: otherUserId }),
    () => customer({ price: 'pri_' + 'q'.repeat(26) }),
    () => customer({ store: 'app_store' }),
    () => customer({ sandbox: false }),
    () => customer({ sandbox: 'true' }),
    () => new Response('not JSON', { status: 200 }),
  ]) {
    const driver = worker({ response, settlement: 'retry' });
    assert.equal(await driver.run(), 'retry');
    assert.deepEqual(driver.calls, [claimCall(), settleCall('invalid_response')]);
  }
});

test('network failures, temporary status codes and provider rejection record only known outcomes', async () => {
  for (const status of [408, 429, 503, 401, 409]) {
    let bodyDiscarded = false;
    const driver = worker({ settlement: 'retry', response: () => new Response(new ReadableStream({
      cancel() { bodyDiscarded = true; },
    }), { status }) });
    assert.equal(await driver.run(), 'retry');
    assert.ok(bodyDiscarded);
    const outcome = [408, 429, 503].includes(status) ? 'temporary_error' : 'provider_rejected';
    assert.deepEqual(driver.calls, [claimCall(), settleCall(outcome)]);
  }

  const driver = worker({ settlement: 'retry', response: () => { throw new Error('invented private transport detail'); } });
  assert.equal(await driver.run(), 'retry');
  assert.deepEqual(driver.calls, [claimCall(), settleCall('temporary_error')]);
});

test('retry sends the same binding with its new lease, and a completed replay makes no provider request', async () => {
  const attempts = [job, { ...job, leaseToken: laterLease }, { status: 'empty' }];
  const calls = [];
  const posted = [];
  const rpc = async (name, parameters) => {
    calls.push({ name, parameters });
    if (name === 'claim_revenuecat_paddle_sync') return attempts.shift();
    assert.equal(name, 'settle_revenuecat_paddle_sync');
    return { status: posted.length === 1 ? 'retry' : 'synced' };
  };
  const request = async (url, options) => {
    posted.push(options.body);
    return posted.length === 1 ? new Response(null, { status: 503 }) : customer();
  };

  assert.equal(await syncRevenueCatPaddleSubscription(sdkKey, undefined, rpc, request), 'retry');
  assert.equal(await syncRevenueCatPaddleSubscription(sdkKey, subscriptionId, rpc, request), 'synced');
  assert.equal(await syncRevenueCatPaddleSubscription(sdkKey, subscriptionId, rpc, request), 'empty');
  assert.equal(posted.length, 2);
  assert.equal(posted[0], posted[1]);
  assert.deepEqual(calls, [
    claimCall(null), settleCall('temporary_error'), claimCall(), settleCall('synced', laterLease), claimCall(),
  ]);
});

test('a stale lease is not reported as synced even when RevenueCat accepted the receipt', async () => {
  const driver = worker({ settlement: 'stale' });
  assert.equal(await driver.run(), 'stale');
  assert.deepEqual(driver.calls, [claimCall(), settleCall('synced')]);
});
