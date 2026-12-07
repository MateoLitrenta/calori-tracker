import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const database = 'http://127.0.0.1:54321';
const app = 'http://127.0.0.1:4230';
const sandbox = 'https://sandbox-api.paddle.com';
const configPath = new URL('../src/lib/supabaseConfig.ts', import.meta.url).href;
const local = registerHooks({
  load(url, context, next) {
    if (url === configPath) return {
      format: 'module', shortCircuit: true,
      source: 'export let supabaseUrl = ' + JSON.stringify(database)
        + '; export function setSupabaseUrl(value) { supabaseUrl = value; } export const supabasePublishableKey = "fixture";',
    };
    return next(url, context);
  },
});
const { default: checkout } = await import('../api/commercial/checkout.ts');
const { default: portal } = await import('../api/commercial/portal.ts');
const { default: webhook } = await import('../api/commercial/paddle/webhook.ts');
const { getPaddleSandboxConfig } = await import('../server/paddle/client.ts');
const { setSupabaseUrl } = await import(configPath);
local.deregister();

const environment = {
  CALORI_COMMERCIAL_REQUIRE_SCHEMA: 'true', CALORI_PADDLE_ENVIRONMENT: 'sandbox',
  CALORI_PADDLE_SANDBOX_SALES: 'true', CALORI_PADDLE_LAB_ACK: 'synthetic-only',
  CALORI_PADDLE_API_KEY: 'pdl_sdbx_fixture', CALORI_PADDLE_CLIENT_TOKEN: 'test_fixture',
  CALORI_PADDLE_WEBHOOK_SECRET: 'pdl_ntfset_fixture', SUPABASE_AI_SECRET_KEY: 'sb_secret_fixture',
};
const owner = '107e172b-bcd0-4ba4-90fa-52107af22e4d';
const other = 'efac8718-ad71-4e27-9599-06e55bf9474a';
const reference = 'bac0849b-2d56-48cb-b083-ae6f452ea07d';
const checkoutId = '453667a1-46dd-4ffd-b743-5ffc89c6b486';
const entity = (prefix, c) => prefix + '_' + c.repeat(26);
const customerId = entity('ctm', 'c');
const addressId = entity('add', 'a');
const transactionId = entity('txn', 't');
const subscriptionId = entity('sub', 'u');
const expiresAt = Math.floor(Date.now() / 1000) + 600;

test('the separate loopback database requires explicit Sandbox opt-in and never accepts Vercel or remote URLs', t => {
  fixture(t);
  const key = 'CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL';
  const original = [process.env[key], process.env.VERCEL];
  t.after(() => {
    setSupabaseUrl(database);
    for (const [name, value] of [[key, original[0]], ['VERCEL', original[1]]]) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  delete process.env[key];
  const alternate = 'http://127.0.0.1:56321';
  setSupabaseUrl(alternate);
  assert.equal(getPaddleSandboxConfig(), null);
  process.env[key] = alternate;
  assert.ok(getPaddleSandboxConfig());
  process.env.VERCEL = '1';
  assert.equal(getPaddleSandboxConfig(), null);
  delete process.env.VERCEL;
  for (const url of ['http://127.0.0.1:56322', 'http://localhost:56321', 'https://a.supabase.co']) {
    setSupabaseUrl(url);
    process.env[key] = url;
    assert.equal(getPaddleSandboxConfig(), null);
  }
});

test('the actual Sandbox configuration preserves punctuation in an invented webhook signing key', async t => {
  fixture(t);
  const punctuation = Array.from({ length: 94 }, (_, index) => String.fromCharCode(33 + index))
    .filter(character => !/[A-Za-z0-9]/.test(character)).join('');
  const key = 'pdl_ntfset_invented' + punctuation + 'example';
  process.env.CALORI_PADDLE_WEBHOOK_SECRET = key;
  assert.equal(getPaddleSandboxConfig()?.webhookSecret, key);
  const timestamp = Math.floor(Date.now() / 1000);
  const original = '{ "synthetic": "á" }\n';
  const digest = createHmac('sha256', key).update(timestamp + ':' + original).digest('hex');
  const send = body => webhook.fetch(new Request(app + '/api/commercial/paddle/webhook', {
    method: 'POST', body, headers: { 'Paddle-Signature': 'ts=' + timestamp + ';h1=' + digest },
  }));
  // The original reaches payload validation. Changing a single byte fails authentication.
  assert.equal((await send(original)).status, 400);
  assert.equal((await send(original.trim())).status, 401);

  for (const unsafe of ['pdl_ntfset_', ' ' + key, key + '\n', 'pdl_ntfset_invented key']) {
    process.env.CALORI_PADDLE_WEBHOOK_SECRET = unsafe;
    assert.equal(getPaddleSandboxConfig(), null);
  }
});

function bearer(id) {
  const payload = Buffer.from(JSON.stringify({
    sub: id, iss: database + '/auth/v1', aud: 'authenticated', role: 'authenticated',
    exp: expiresAt,
  })).toString('base64url');
  return 'Bearer e30.' + payload + '.fixture';
}

function post(path, data = {}, actor = owner, origin = app) {
  return new Request(app + '/api/commercial/' + path + '?lang=en', {
    method: 'POST',
    headers: { Origin: origin, Authorization: bearer(actor), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

function fixture(t, { plan = 'pro', interval = 'month', amount = 499, existing = false } = {}) {
  const original = Object.keys(environment).map(key => [key, process.env[key]]);
  Object.assign(process.env, environment);
  t.after(() => {
    for (const [key, value] of original) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const price = {
    id: entity('pri', plan === 'pro' ? interval === 'month' ? 'p' : 'q' : interval === 'month' ? 'w' : 'y'),
    product_id: entity('pro', plan === 'pro' ? 'm' : 'n'),
    status: 'active', trial_period: null, unit_price_overrides: [], quantity: { minimum: 1, maximum: 1 },
    billing_cycle: { interval, frequency: 1 }, unit_price: { amount: String(amount), currency_code: 'USD' },
  };
  const transaction = {
    id: transactionId, status: existing ? 'billed' : 'ready', customer_id: customerId, address_id: addressId, subscription_id: null,
    collection_mode: 'automatic', currency_code: 'USD', discount_id: null,
    items: [{ quantity: 1, price }],
  };
  const requests = [];
  const data = {
    reservation: existing ? 'resume' : 'reserved', catalogReady: true,
    internalPriceId: plan + '-' + interval + '-usd-v2', attach: true, transactionStatus: 201, billingStatus: 200,
    sent: null, price, transaction, requests, reserved: null, portalBody: null, providerFailure: false,
    portalUrl: 'https://sandbox-customer-portal.paddle.com/cpl_fixture?action=overview&token=fixture',
  };
  t.mock.method(globalThis, 'fetch', async (raw, init) => {
    const url = new URL(raw);
    const path = url.pathname;
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push(init.method + ' ' + url.origin + path);
    if (url.origin === database) {
      if (path === '/auth/v1/user') {
        const auth = init.headers.Authorization;
        return auth === bearer(owner) ? Response.json({ id: owner })
          : auth === bearer(other) ? Response.json({ id: other }) : new Response(null, { status: 401 });
      }
      assert.equal(init.headers.apikey, environment.SUPABASE_AI_SECRET_KEY);
      if (path.endsWith('/paddle_sandbox_catalog_ready')) return Response.json(data.catalogReady);
      if (path.endsWith('/reserve_paddle_checkout')) {
        data.reserved = body;
        return Response.json({
          status: data.reservation, checkoutId, appUserId: reference, productId: price.product_id,
          priceId: price.id, internalPriceId: data.internalPriceId, amountCents: amount, currency: 'USD', market: 'GLOBAL', interval,
          customerId: existing ? customerId : null, transactionId: existing ? transactionId : null,
        });
      }
      if (path.endsWith('/get_paddle_customer')) {
        return Response.json(body.p_user_id === owner ? { customerId, subscriptionId } : null);
      }
      if (path.endsWith('/attach_paddle_checkout')) return Response.json(data.attach);
      if (path.endsWith('/bind_paddle_customer') || path.endsWith('/release_paddle_checkout')) return Response.json(true);
    }
    if (url.origin === sandbox) {
      assert.equal(init.headers.Authorization, 'Bearer ' + environment.CALORI_PADDLE_API_KEY);
      assert.equal(init.redirect, 'error');
      if (path.startsWith('/prices/')) return Response.json({ data: price });
      if (path === '/customers' && url.searchParams.has('email')) {
        assert.equal(url.searchParams.get('email'), 'calori-' + reference + '@example.com');
        return Response.json({ data: [] });
      }
      if (path === '/customers') {
        assert.deepEqual(body, { email: 'calori-' + reference + '@example.com', name: 'Calori Sandbox', marketing_consent: false });
        return Response.json({ data: { ...body, id: customerId, status: 'active' } });
      }
      if (path === '/customers/' + customerId + '/addresses') {
        if (!body) return Response.json({ data: [] });
        assert.deepEqual(body, { description: 'Calori Sandbox', country_code: 'US', postal_code: '10001' });
        return Response.json({ data: { ...body, customer_id: customerId, status: 'active', id: addressId } });
      }
      if (path === '/transactions') {
        data.sent = body;
        if (data.providerFailure) throw new Error('Fixture lost the response');
        return Response.json({ data: transaction }, { status: data.transactionStatus });
      }
      if (path === '/transactions/' + transactionId) {
        if (init.method !== 'PATCH') return Response.json({ data: transaction });
        assert.deepEqual(body, { status: 'billed' });
        if (data.billingStatus === 200) transaction.status = 'billed';
        return Response.json({ data: transaction }, { status: data.billingStatus });
      }
      if (path === '/customers/' + customerId + '/portal-sessions') {
        data.portalBody = body;
        return Response.json({ data: { customer_id: customerId, urls: { general: { overview: data.portalUrl } } } });
      }
    }
    assert.fail('Unexpected network request ' + path);
  });
  return data;
}

for (const [plan, interval, amount] of [
  ['pro', 'month', 499], ['pro', 'year', 3593], ['ultra', 'month', 999], ['ultra', 'year', 7193],
]) {
  test('opens exactly one Sandbox catalog item for ' + plan + '/' + interval, async t => {
    const data = fixture(t, { plan, interval, amount });
    const response = await checkout.fetch(post('checkout', { plan, interval }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { transactionId, clientToken: 'test_fixture', environment: 'sandbox' });
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(data.reserved, { p_user_id: owner, p_plan: plan, p_interval: interval, p_market: 'GLOBAL' });
    assert.deepEqual(data.sent, {
      items: [{ price_id: data.price.id, quantity: 1 }], customer_id: customerId, address_id: addressId, collection_mode: 'automatic',
      currency_code: 'USD', custom_data: { calori_checkout_id: checkoutId },
    });
    assert.ok(data.requests.at(-2).endsWith('/attach_paddle_checkout'));
    assert.equal(data.requests.at(-1), 'PATCH ' + sandbox + '/transactions/' + transactionId);
    assert.equal(data.transaction.status, 'billed');
  });
}

test('rejects tampered selection and cross-origin requests before an RPC or provider write', async t => {
  const data = fixture(t);
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month', price: 1 }))).status, 400);
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month' }, owner, 'https://other.test'))).status, 403);
  assert.equal((await checkout.fetch(new Request(app + '/api/commercial/checkout', {
    method: 'POST', headers: { Origin: app, 'Content-Type': 'application/json' }, body: '{}',
  }))).status, 401);
  assert.equal(data.requests.some(request => request.includes('/rpc/')), false);
});

test('blocks sales by default and refuses non-Sandbox credentials even in the lab', async t => {
  const data = fixture(t);
  process.env.CALORI_PADDLE_SANDBOX_SALES = 'false';
  assert.equal(getPaddleSandboxConfig()?.salesEnabled, false);
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month' }))).status, 503);
  process.env.CALORI_PADDLE_API_KEY = 'pdl_live_fixture';
  assert.equal(getPaddleSandboxConfig(), null);
  assert.equal(data.requests.some(request => request.includes('/rpc/')), false);
});

test('absent approved Sandbox mapping blocks an offer before any reservation or provider call', async t => {
  const data = fixture(t);
  data.catalogReady = false;
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month' }))).status, 503);
  assert.equal(data.reserved, null);
  assert.equal(data.requests.some(request => request.includes(sandbox)), false);
});

test('an open historical checkout stays on its old offer and is not returned as the new offer', async t => {
  const data = fixture(t, { existing: true, amount: 399 });
  data.internalPriceId = 'pro-month-usd-v1';
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month' }))).status, 503);
  assert.equal(data.requests.some(request => request.includes(sandbox)), false);
  assert.equal(data.requests.some(request => request.endsWith('/release_paddle_checkout')), false);
});

test('resumes the same abandoned billed transaction and blocks a second subscription', async t => {
  const data = fixture(t, { existing: true });
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month' }))).status, 200);
  assert.equal(data.sent, null);
  data.transaction.status = 'paid';
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month' }))).status, 409);
  data.reservation = 'subscription_exists';
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month' }))).status, 409);
});

test('a ready transaction stays private until Paddle locks it as billed', async t => {
  const data = fixture(t, { existing: true });
  data.transaction.status = 'ready';
  data.billingStatus = 422;
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month' }))).status, 503);
  assert.equal(data.sent, null);
  assert.equal(data.requests.some(request => request.endsWith('/release_paddle_checkout')), false);
  data.billingStatus = 200;
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month' }))).status, 200);
  assert.equal(data.transaction.status, 'billed');
});

test('rejects a changed catalog price before opening a checkout', async t => {
  const data = fixture(t);
  data.price.unit_price.amount = '1';
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month' }))).status, 503);
  assert.equal(data.sent, null);
  assert.ok(data.requests.at(-1).endsWith('/release_paddle_checkout'));
});

test('releases definitive provider rejection and holds uncertain writes or attachment failure', async t => {
  const data = fixture(t);
  data.transactionStatus = 422;
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month' }))).status, 503);
  assert.ok(data.requests.at(-1).endsWith('/release_paddle_checkout'));
  data.requests.length = 0;
  data.providerFailure = true;
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month' }))).status, 503);
  assert.equal(data.requests.some(request => request.endsWith('/release_paddle_checkout')), false);
  data.requests.length = 0;
  data.providerFailure = false;
  data.transactionStatus = 201;
  data.attach = false;
  assert.equal((await checkout.fetch(post('checkout', { plan: 'pro', interval: 'month' }))).status, 503);
  assert.ok(data.requests.at(-1).endsWith('/attach_paddle_checkout'));
});

test('only grants the authenticated account its temporary Sandbox portal URL', async t => {
  const data = fixture(t);
  assert.equal((await portal.fetch(post('portal', { customerId }, other))).status, 404);
  assert.equal(data.portalBody, null);
  const response = await portal.fetch(post('portal', { customerId: 'unrelated' }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { url: data.portalUrl });
  assert.deepEqual(data.portalBody, { subscription_ids: [subscriptionId] });
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
  data.portalUrl = 'https://customer-portal.paddle.com/cpl_fixture?token=fixture';
  assert.equal((await portal.fetch(post('portal'))).status, 503);
});
