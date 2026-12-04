import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { handlePaddleWebhook } from '../server/paddle/webhooks.ts';

const id = (prefix, symbol) => `${prefix}_${symbol.repeat(26)}`;
const transactionId = id('txn', 't');
const subscriptionId = id('sub', 's');
const customerId = id('ctm', 'c');
const adjustmentId = id('adj', 'r');
const checkoutId = '00000000-0000-4000-a000-000000000007';
const eventId = id('evt', 'e');
const now = Date.parse('2026-12-04T14:15:00.000Z');
const happenedAt = '2026-12-04T14:12:24.111111Z';
const subUpdatedAt = '2026-12-04T14:12:23.222222Z';
const starts = '2026-12-04T14:12:22.333333Z';
const monthEnd = '2027-01-04T14:12:22.333333Z';
const yearEnd = '2027-12-04T14:12:22.333333Z';
const secret = 'pdl_ntfset_synthetic_webhook_test';
const privateMarker = 'Never retain this synthetic billing address';

function providerRecords(variant = {}) {
  const { interval = 'month', cents = 399, plan = 'pro' } = variant;
  const cycle = { interval, frequency: 1 };
  const period = { starts_at: starts, ends_at: interval === 'year' ? yearEnd : monthEnd };
  const item = { quantity: 1, price: {
    id: id('pri', { 'pro-month': 'a', 'pro-year': 'b', 'ultra-month': 'c', 'ultra-year': 'd' }[`${plan}-${interval}`]),
    product_id: id('pro', plan === 'pro' ? 'p' : 'u'), billing_cycle: cycle, trial_period: null,
    type: 'standard', unit_price: { amount: String(cents), currency_code: 'USD' }, unit_price_overrides: [],
  } };
  const captured = String(cents + 40);
  return {
    transaction: {
      id: transactionId, updated_at: happenedAt, collection_mode: 'automatic', origin: 'api', status: 'completed',
      subscription_id: subscriptionId, customer_id: customerId, currency_code: 'USD', discount_id: null,
      custom_data: { calori_checkout_id: checkoutId, private_note: privateMarker },
      items: [item], billing_period: null, billing_details: { address: privateMarker },
      payments: [{ status: 'captured', amount: captured, card: { last4: '4242' } }],
      details: { totals: { balance: '0', grand_total: captured, currency_code: 'USD', discount: '0', credit: '0' } },
    },
    subscription: {
      id: subscriptionId, updated_at: subUpdatedAt, status: 'active', collection_mode: 'automatic',
      customer_id: customerId, currency_code: 'USD', discount: null,
      items: [structuredClone(item)], current_billing_period: period, first_billed_at: starts, billing_cycle: cycle,
    },
  };
}

function event(type = 'transaction.completed') {
  const prefix = type.split('.')[0];
  const entityId = { transaction: transactionId, subscription: subscriptionId, adjustment: adjustmentId }[prefix];
  return { event_id: eventId, event_type: type, occurred_at: happenedAt,
    data: { id: entityId, transaction_id: transactionId, status: 'completed', details: privateMarker } };
}

function signed(body, { time = now, key = secret, raw = body } = {}) {
  const ts = Math.floor(time / 1000);
  const digest = createHmac('sha256', key).update(`${ts}:`).update(raw).digest('hex');
  return `ts=${ts};h1=${digest}`;
}

function request(body, signature, settings = {}) {
  return new Request('http://127.0.0.1:4230/api/commercial/paddle/webhook', {
    method: 'POST', headers: { 'Paddle-Signature': signature, ...settings }, body,
  });
}

function lab(variant) {
  const provider = providerRecords(variant);
  const calls = [];
  const result = { record: 'pending', apply: 'applied' };
  const dependencies = {
    getConfig: () => ({ webhookSecret: secret, salesEnabled: false }), now: () => now,
    read: async (config, path) => {
      assert.equal(config.salesEnabled, false);
      calls.push({ path });
      if (provider.error) throw new Error(privateMarker);
      if (path === `/transactions/${transactionId}?include=adjustments`) return provider.transaction;
      if (path === `/subscriptions/${subscriptionId}`) return provider.subscription;
      throw new Error('Unexpected canonical path');
    },
    rpc: async (name, params) => {
      calls.push({ name, params });
      if (name === 'record_paddle_event') return { status: result.record };
      if (name === 'apply_paddle_event') return { status: result.apply };
      throw new Error('Unexpected inbox call');
    },
  };
  return { provider, calls, dependencies, result, async post(payload = event(), settings = {}) {
    const body = settings.body ?? JSON.stringify(payload, null, 2);
    return handlePaddleWebhook(request(body, settings.signature ?? signed(body, settings)), dependencies);
  }, snapshot: () => calls.findLast(call => call.name === 'apply_paddle_event')?.params.p_snapshot };
}

test('Paddle verifies original UTF-8 bytes, requires a fresh signature and never calls dependencies on forgery', async () => {
  const fixture = lab();
  const payload = event();
  payload.data.details = 'Renovación de suscripción · synthetic';
  const formatted = JSON.stringify(payload, null, 2);
  const unformatted = JSON.stringify(payload);
  assert.equal((await fixture.post(payload, { raw: unformatted })).status, 401);
  assert.equal((await fixture.post(payload, { key: 'different_notification_secret' })).status, 401);
  assert.equal((await fixture.post(payload, { time: now - 6000 })).status, 401);
  assert.equal((await fixture.post(payload, { time: now + 6000 })).status, 401);
  assert.equal((await fixture.post(payload, { signature: `ts=${Math.floor(now / 1000)};${signed(formatted)}` })).status, 401);
  assert.equal((await fixture.post(payload, { signature: 'ts=1;h1=short' })).status, 401);
  assert.equal(fixture.calls.length, 0);
  const response = await fixture.post(payload, { signature: `${signed(formatted)};h1=${'0'.repeat(64)}` });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('Paddle rejects off, invalid, malformed and oversized deliveries without requests or writes', async () => {
  const fixture = lab();
  assert.equal((await handlePaddleWebhook(new Request('http://127.0.0.1'), fixture.dependencies)).status, 405);
  const body = JSON.stringify(event());
  assert.equal((await handlePaddleWebhook(request(body, signed(body)), { ...fixture.dependencies, getConfig: () => null })).status, 404);
  assert.equal((await fixture.post(event(), { body: 'invalid json' })).status, 400);
  assert.equal((await fixture.post({ ...event(), data: { id: id('sub', 's') } })).status, 400);
  assert.equal((await fixture.post({ ...event(), occurred_at: 'not a date' })).status, 400);
  assert.equal((await fixture.post(event(), { body: 'x'.repeat(131073) })).status, 413);
  assert.equal((await handlePaddleWebhook(request(body, signed(body), { 'Content-Length': '131073' }), fixture.dependencies)).status, 413);
  assert.deepEqual(fixture.calls, []);
});

test('Paddle records verified events before doing canonical reads and acknowledges completed duplicates', async () => {
  const fixture = lab();
  assert.equal((await fixture.post()).status, 200);
  assert.deepEqual(fixture.calls.map(call => call.name ?? call.path), [
    'record_paddle_event', `/transactions/${transactionId}?include=adjustments`, `/subscriptions/${subscriptionId}`, 'apply_paddle_event',
  ]);
  assert.deepEqual(fixture.calls[0].params, { p_event_id: eventId, p_event_type: 'transaction.completed', p_occurred_at: happenedAt, p_entity_id: transactionId });
  assert.doesNotMatch(JSON.stringify(fixture.calls), new RegExp(`${privateMarker}|4242|card`));
  const before = fixture.calls.length;
  fixture.result.record = 'duplicate';
  assert.equal((await fixture.post()).status, 200);
  assert.deepEqual(fixture.calls.slice(before).map(call => call.name), ['record_paddle_event']);
});

test('Paddle retries temporary provider and persistence failures without acknowledging an unfinished event', async () => {
  const fixture = lab();
  fixture.provider.error = true;
  const first = await fixture.post();
  assert.equal(first.status, 503);
  assert.equal(first.headers.get('Retry-After'), '30');
  assert.equal(fixture.snapshot(), undefined);
  fixture.provider.error = false;
  fixture.result.apply = 'retry';
  assert.equal((await fixture.post()).status, 503);
  fixture.result.apply = 'applied';
  assert.equal((await fixture.post()).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'paid');
});

test('Paddle retries when the canonical read is stale relative to the signed event', async () => {
  const fixture = lab();
  const payload = event();
  payload.data.updated_at = '2026-12-04T14:12:25.111111Z';
  assert.equal((await fixture.post(payload)).status, 503);
  assert.equal(fixture.snapshot(), undefined);
  fixture.provider.transaction.updated_at = payload.data.updated_at;
  fixture.provider.transaction.status = 'paid';
  assert.equal((await fixture.post(payload)).status, 503);
  fixture.provider.transaction.status = 'completed';
  assert.equal((await fixture.post(payload)).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'paid');
});

test('Paddle authorizes four normalized price variants only after a captured, completed canonical transaction', async () => {
  for (const [plan, interval, cents] of [['pro', 'month', 399], ['pro', 'year', 1699], ['ultra', 'month', 599], ['ultra', 'year', 2299]]) {
    const fixture = lab({ plan, interval, cents });
    assert.equal((await fixture.post()).status, 200);
    const snapshot = fixture.snapshot();
    assert.equal(snapshot.paymentState, 'paid');
    assert.equal(snapshot.checkoutId, checkoutId);
    assert.equal(snapshot.transactionId, transactionId);
    assert.equal(snapshot.customerId, customerId);
    assert.equal(snapshot.unitAmountCents, cents);
    assert.equal(snapshot.interval, interval);
    assert.equal(snapshot.periodEndsAt, interval === 'year' ? yearEnd : monthEnd);
    assert.equal(snapshot.subscriptionUpdatedAt, subUpdatedAt);
    assert.equal(snapshot.providerUpdatedAt, happenedAt);
  }
});

test('Paddle pending, declined and abandoned checkouts cannot grant even if notification status claims completion', async () => {
  for (const [status, latest, type, expected] of [
    ['paid', 'captured', 'transaction.paid', 'pending'], ['draft', 'created', 'transaction.payment_failed', 'pending'],
    ['ready', 'error', 'transaction.payment_failed', 'failed'], ['past_due', 'error', 'transaction.past_due', 'failed'],
    ['canceled', 'error', 'transaction.canceled', 'canceled'],
  ]) {
    const fixture = lab();
    fixture.provider.transaction.status = status;
    fixture.provider.transaction.payments[0].status = latest;
    assert.equal((await fixture.post(event(type))).status, 200);
    assert.equal(fixture.snapshot().paymentState, expected);
    assert.equal(fixture.calls.some(call => call.path?.startsWith('/subscriptions/')), false);
  }
});

test('Paddle reconciliation rejects unauthorised product shape, currency, commercial terms and identity', async () => {
  for (const update of [
    provider => { provider.transaction.origin = 'web'; },
    provider => { provider.transaction.items.push({ ...provider.transaction.items[0] }); },
    provider => { provider.transaction.items[0].quantity = 2; },
    provider => { provider.transaction.items[0].price.trial_period = { interval: 'month', frequency: 1 }; },
    provider => { provider.transaction.items[0].price.unit_price_overrides = [{ country_codes: ['US'] }]; },
    provider => { provider.transaction.currency_code = 'EUR'; },
    provider => { provider.transaction.discount_id = id('dsc', 'd'); },
    provider => { provider.subscription.customer_id = id('ctm', 'x'); },
    provider => { provider.subscription.items[0].price.product_id = id('pro', 'x'); },
  ]) {
    const fixture = lab();
    update(fixture.provider);
    assert.equal((await fixture.post()).status, 200);
    assert.equal(fixture.snapshot().paymentState, 'noop');
  }
  const fixture = lab();
  fixture.provider.transaction.payments[0].status = 'authorized';
  assert.equal((await fixture.post()).status, 503);
  assert.equal(fixture.snapshot(), undefined);
  fixture.provider.transaction.payments[0].status = 'captured';
  fixture.provider.transaction.details.totals.grand_total = '1';
  fixture.provider.transaction.payments[0].amount = '1';
  assert.equal((await fixture.post()).status, 503);
  assert.equal(fixture.snapshot(), undefined);
});

test('Paddle uses canonical billing periods for renewal and ignores a prior paid period delivered later', async () => {
  const laterStart = monthEnd;
  const laterEnd = '2027-02-04T14:12:22.333333Z';
  const fixture = lab();
  fixture.provider.transaction.origin = 'subscription_recurring';
  fixture.provider.transaction.billing_period = { starts_at: laterStart, ends_at: laterEnd };
  assert.equal((await fixture.post()).status, 503);
  fixture.provider.subscription.current_billing_period = { starts_at: laterStart, ends_at: laterEnd };
  assert.equal((await fixture.post()).status, 200);
  assert.equal(fixture.snapshot().transactionOrigin, 'subscription_recurring');
  assert.equal(fixture.snapshot().paymentState, 'paid');
  assert.equal(fixture.snapshot().periodEndsAt, laterEnd);
  fixture.provider.transaction.billing_period = { starts_at: starts, ends_at: monthEnd };
  assert.equal((await fixture.post()).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'noop');
});

test('Paddle subscription lifecycle follows the canonical status and never creates paid evidence', async () => {
  const fixture = lab();
  fixture.provider.subscription.scheduled_change = { action: 'cancel', effective_at: monthEnd };
  assert.equal((await fixture.post(event('subscription.updated'))).status, 200);
  assert.equal(fixture.snapshot().scheduledCancelAt, monthEnd);
  assert.equal(fixture.snapshot().paymentState, 'pending');
  fixture.provider.subscription.status = 'canceled';
  fixture.provider.subscription.current_billing_period = null;
  assert.equal((await fixture.post(event('subscription.activated'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'canceled');
  assert.equal(fixture.snapshot().subscriptionStatus, 'canceled');
  assert.equal(fixture.snapshot().transactionId, undefined);
});

test('Paddle revokes only canonical approved full refunds and chargebacks tied to the payment', async () => {
  const fixture = lab();
  const adjustment = {
    id: adjustmentId, action: 'refund', type: 'full', status: 'pending_approval', updated_at: happenedAt,
    transaction_id: transactionId, customer_id: customerId, subscription_id: subscriptionId, currency_code: 'USD',
  };
  fixture.provider.transaction.adjustments = [adjustment];
  assert.equal((await fixture.post(event('adjustment.created'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'noop');
  adjustment.status = 'approved';
  assert.equal((await fixture.post(event('adjustment.updated'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'revoked');
  assert.equal(fixture.snapshot().adjustmentId, adjustmentId);
  assert.equal((await fixture.post()).status, 200);
  assert.equal(fixture.snapshot().paymentRevoked, true);
  adjustment.type = 'partial';
  assert.equal((await fixture.post(event('adjustment.updated'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'noop');
  adjustment.action = 'chargeback';
  assert.equal((await fixture.post(event('adjustment.updated'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'revoked');
  adjustment.customer_id = id('ctm', 'x');
  assert.equal((await fixture.post(event('adjustment.updated'))).status, 503);
});

test('Paddle signed delivery drives only the bound owner through the proposed database functions', async t => {
  const db = await PGlite.create();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
  `);
  for (const file of ['001_catalog.sql', '004_paddle_checkout.sql', '005_paddle_events.sql']) {
    await db.exec(await readFile(new URL(`../supabase/proposals/commercial-v7-a/${file}`, import.meta.url), 'utf8'));
  }
  const fixture = lab();
  const owner = '00000000-0000-4000-8000-000000000001';
  const other = '00000000-0000-4000-8000-000000000002';
  const price = fixture.provider.transaction.items[0].price;
  await db.query(`insert into auth.users (id, email) values ($1, 'calori-staging-a@example.test'), ($2, 'calori-staging-b@example.test')`, [owner, other]);
  await db.exec('update commercial_private.settings set enabled = true;');
  await db.query(`insert into commercial_private.paddle_prices (environment, internal_price_id, product_id, price_id)
    values ('sandbox', 'pro-month-usd-v1', $1, $2)`, [price.product_id, price.id]);
  const { rows: [dates] } = await db.query(`select (now() - interval '2 minutes') as start,
    (now() - interval '2 minutes' + interval '1 month') as finish`);
  const period = { starts_at: dates.start.toISOString(), ends_at: dates.finish.toISOString() };
  fixture.provider.subscription.current_billing_period = period;
  fixture.provider.subscription.first_billed_at = period.starts_at;

  await db.exec('set role service_role;');
  const selected = async (sql, values) => (await db.query(sql, values)).rows[0].result;
  const reserve = user => selected(`select public.reserve_paddle_checkout($1,'pro','month','GLOBAL') as result`, [user]);
  const reservation = await reserve(owner);
  assert.equal(reservation.status, 'reserved');
  const otherReservation = await reserve(other);
  assert.equal(otherReservation.status, 'reserved');
  assert.equal(await selected('select public.bind_paddle_customer($1,$2) as result', [reservation.checkoutId, customerId]), true);
  assert.equal(await selected('select public.attach_paddle_checkout($1,$2,$3) as result', [reservation.checkoutId, customerId, transactionId]), true);
  // A custom-data value, even inside an authentic event, cannot substitute for the persisted transaction binding.
  fixture.provider.transaction.custom_data.calori_checkout_id = otherReservation.checkoutId;
  const dependencies = { ...fixture.dependencies, rpc: async (name, params) => {
    if (name === 'record_paddle_event') return selected('select public.record_paddle_event($1,$2,$3,$4) as result',
      [params.p_event_id, params.p_event_type, params.p_occurred_at, params.p_entity_id]);
    assert.equal(name, 'apply_paddle_event');
    return selected('select public.apply_paddle_event($1,$2::jsonb) as result', [params.p_event_id, JSON.stringify(params.p_snapshot)]);
  } };
  const send = (payload, key = secret) => {
    const body = JSON.stringify(payload);
    return handlePaddleWebhook(request(body, signed(body, { key })), dependencies);
  };
  const plan = async user => (await selected('select public.get_commercial_entitlements($1) as result', [user])).plan;
  assert.equal(await plan(owner), 'free');
  assert.equal((await send(event(), 'other-synthetic-signing-key')).status, 401);
  assert.equal(await plan(owner), 'free');
  assert.equal((await send(event())).status, 200);
  assert.equal(await plan(owner), 'pro');
  assert.equal(await plan(other), 'free');
  const reads = fixture.calls.length;
  assert.equal((await send(event())).status, 200);
  assert.equal(fixture.calls.length, reads);

  fixture.provider.transaction.adjustments = [{ id: adjustmentId, action: 'refund', status: 'approved', type: 'full',
    transaction_id: transactionId, customer_id: customerId, subscription_id: subscriptionId, currency_code: 'USD', updated_at: happenedAt }];
  assert.equal((await send({ ...event('adjustment.updated'), event_id: id('evt', 'r') })).status, 200);
  assert.equal(await plan(owner), 'free');
  assert.equal(await plan(other), 'free');
});
