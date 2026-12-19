import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { paddleChargebackPair } from '../server/paddle/disputes.ts';
import { recoverRecordedPaddleEvent } from '../server/paddle/recovery.ts';
import { handlePaddleWebhook, handleSimulatedPaddleUpgradeWebhook } from '../server/paddle/webhooks.ts';

const id = (prefix, symbol) => `${prefix}_${symbol.repeat(26)}`;
const transactionId = id('txn', 't');
const subscriptionId = id('sub', 's');
const customerId = id('ctm', 'c');
const adjustmentId = id('adj', 'r');
const lineItemId = id('txnitm', 'l');
const checkoutId = '00000000-0000-4000-a000-000000000007';
const upgradeIntentId = '00000000-0000-4000-a000-000000000008';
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
  const { interval = 'month', cents = 399, plan = 'pro', tax = 40 } = variant;
  const cycle = { interval, frequency: 1 };
  const period = { starts_at: starts, ends_at: interval === 'year' ? yearEnd : monthEnd };
  const item = { quantity: 1, price: {
    id: id('pri', { 'pro-month': 'a', 'pro-year': 'b', 'ultra-month': 'c', 'ultra-year': 'd' }[`${plan}-${interval}`]),
    product_id: id('pro', plan === 'pro' ? 'p' : 'u'), billing_cycle: cycle, trial_period: null,
    type: 'standard', unit_price: { amount: String(cents), currency_code: 'USD' }, unit_price_overrides: [],
  } };
  const captured = String(cents + tax);
  return {
    transaction: {
      id: transactionId, updated_at: happenedAt, collection_mode: 'automatic', origin: 'api', status: 'completed',
      subscription_id: subscriptionId, customer_id: customerId, currency_code: 'USD', discount_id: null,
      custom_data: { calori_checkout_id: checkoutId, private_note: privateMarker },
      items: [item], billing_period: null, billing_details: { address: privateMarker },
      payments: [{ status: 'captured', amount: captured, card: { last4: '4242' } }],
      details: {
        totals: { balance: '0', grand_total: captured, grand_total_tax: String(tax), currency_code: 'USD', discount: '0', credit: '0' },
        line_items: [{ id: lineItemId, quantity: 1, price_id: item.price.id,
          totals: { subtotal: String(cents), tax: String(tax), total: captured, discount: '0' } }],
      },
    },
    subscription: {
      id: subscriptionId, updated_at: subUpdatedAt, status: 'active', collection_mode: 'automatic',
      customer_id: customerId, currency_code: 'USD', discount: null,
      items: [structuredClone(item)], current_billing_period: period, first_billed_at: starts, billing_cycle: cycle,
    },
  };
}

function refund(subtotal = 399, tax = 40, overrides = {}) {
  const totals = { subtotal: String(subtotal), tax: String(tax), total: String(subtotal + tax) };
  return {
    id: adjustmentId, action: 'refund', type: 'partial', status: 'approved', updated_at: happenedAt,
    transaction_id: transactionId, customer_id: customerId, subscription_id: subscriptionId, currency_code: 'USD',
    items: [{ item_id: lineItemId, totals: { ...totals } }], totals: { ...totals, currency_code: 'USD' },
    ...overrides,
  };
}

function event(type = 'transaction.completed') {
  const prefix = type.split('.')[0];
  const entityId = { transaction: transactionId, subscription: subscriptionId, adjustment: adjustmentId }[prefix];
  return { event_id: eventId, event_type: type, occurred_at: happenedAt,
    data: { id: entityId, transaction_id: transactionId, status: 'completed', details: privateMarker } };
}

function disputeRecords() {
  const chargeback = refund(399, 40, { action: 'chargeback', created_at: subUpdatedAt });
  const reversal = refund(-399, -40, { id: id('adj', 'v'), action: 'chargeback_reverse', created_at: happenedAt });
  return { chargeback, reversal };
}

function disputeDelivery(entityId, symbol = 'v') {
  const payload = event('adjustment.updated');
  return { ...payload, event_id: id('evt', symbol), data: { ...payload.data, id: entityId } };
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
      if (path === `/transactions/${provider.transaction.id}?include=adjustments`) return provider.transaction;
      const adjustment = provider.transaction.adjustments?.find(entry => path === `/adjustments/${entry.id}`);
      if (adjustment) return adjustment;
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

function upgradeLab({ interval = 'month', existingCredit = 25 } = {}) {
  const original = providerRecords({ interval, cents: interval === 'month' ? 399 : 2999, plan: 'pro' }).subscription;
  const { transaction, subscription } = providerRecords({ interval, cents: interval === 'month' ? 999 : 7193, plan: 'ultra' });
  const endsAt = subscription.current_billing_period.ends_at;
  const credit = { subtotal: '-219', tax: '-22', total: '-241', discount: '0' };
  const charge = { subtotal: '548', tax: '55', total: '603', discount: '0' };
  const captured = 362 - existingCredit;
  const tax = Math.round(33 * captured / 362);
  Object.assign(original, { next_billed_at: endsAt, scheduled_change: null });
  Object.assign(subscription, { next_billed_at: endsAt, scheduled_change: null, updated_at: happenedAt });
  Object.assign(transaction, {
    origin: 'subscription_update', billing_period: { starts_at: happenedAt, ends_at: endsAt }, adjustments: [],
    custom_data: { calori_upgrade_intent_id: upgradeIntentId, private_note: privateMarker },
    payments: captured ? [{ status: 'captured', amount: String(captured), card: { last4: '4242' } }] : [],
    details: {
      totals: { subtotal: '329', tax: '33', total: '362', balance: '0', grand_total: String(captured),
        grand_total_tax: String(tax), currency_code: 'USD', discount: '0', credit: String(existingCredit), credit_to_balance: '0' },
      line_items: [
        { id: lineItemId, quantity: 1, price_id: transaction.items[0].price.id, totals: charge },
        { id: id('txnitm', 'o'), quantity: 1, price_id: original.items[0].price.id, totals: credit },
      ],
    },
  });
  const provider = { transaction, subscription };
  const calls = [];
  const result = { record: 'pending', apply: 'applied' };
  const dependencies = {
    enabled: () => true, webhookSecret: secret, now: () => now,
    read: async path => {
      calls.push({ path });
      if (path === `/transactions/${transactionId}?include=adjustments`) return provider.transaction;
      if (path === `/subscriptions/${subscriptionId}`) return provider.subscription;
      throw new Error('Unexpected simulated upgrade path');
    },
    rpc: async (name, params) => {
      calls.push({ name, params });
      if (name === 'record_paddle_event') return { status: result.record };
      if (name === 'apply_paddle_upgrade_event') return { status: result.apply };
      throw new Error('Unexpected simulated upgrade RPC');
    },
  };
  return { provider, original, calls, result, dependencies, captured, tax, async post(type = 'transaction.completed', settings = {}) {
    const payload = event(type);
    payload.data.updated_at = happenedAt;
    // Only the facts from the canonical lookup are allowed to decide coverage.
    payload.data.calori_upgrade_intent_id = checkoutId;
    payload.data.customer_id = id('ctm', 'f');
    payload.data.payments = [{ status: 'captured', amount: '0' }];
    const body = JSON.stringify(payload);
    return handleSimulatedPaddleUpgradeWebhook(request(body, settings.signature ?? signed(body, settings)), dependencies);
  }, snapshot: () => calls.findLast(call => call.name === 'apply_paddle_upgrade_event')?.params.p_snapshot };
}

test('simulated upgrade verifies signed evidence for cash, mixed and full-credit settlement', async t => {
  for (const [interval, existingCredit] of [['month', 0], ['month', 25], ['year', 362]]) {
    await t.test(`${interval} with ${existingCredit} simulated balance credit`, async () => {
      const fixture = upgradeLab({ interval, existingCredit });
      assert.equal((await fixture.post()).status, 200);
      const snapshot = fixture.snapshot();
      assert.equal(snapshot.paymentState, 'paid');
      assert.equal(snapshot.transactionOrigin, 'subscription_update');
      assert.equal(snapshot.upgradeIntentId, upgradeIntentId);
      assert.equal(snapshot.customerId, customerId);
      assert.equal(snapshot.subscriptionId, subscriptionId);
      assert.equal(snapshot.interval, interval);
      assert.equal(snapshot.periodStartsAt, happenedAt);
      assert.equal(snapshot.subscriptionPeriodStartsAt, starts);
      assert.equal(snapshot.periodEndsAt, interval === 'year' ? yearEnd : monthEnd);
      assert.equal(snapshot.subscriptionPeriodEndsAt, snapshot.periodEndsAt);
      assert.deepEqual(snapshot.upgradeSettlement, {
        sourcePriceId: fixture.original.items[0].price.id,
        remainingTimeCreditCents: 241, newProratedChargeCents: 603,
        subtotalCents: 329, grossTaxCents: 33, taxCents: fixture.tax,
        existingCreditCents: existingCredit, capturedCents: fixture.captured,
      });
      assert.doesNotMatch(JSON.stringify(fixture.calls), new RegExp(`${privateMarker}|4242|card`));
    });
  }
});

test('only the gated synthetic webhook reaches the upgrade SQL entry point', async () => {
  const fixture = upgradeLab();
  assert.equal((await fixture.post('transaction.completed', { key: 'wrong-secret' })).status, 401);
  assert.equal((await fixture.post('transaction.completed', { time: now - 6_000 })).status, 401);
  fixture.dependencies.enabled = () => false;
  assert.equal((await fixture.post()).status, 404);
  assert.deepEqual(fixture.calls, []);
  fixture.dependencies.enabled = () => true;
  assert.equal((await fixture.post('subscription.updated')).status, 200);
  assert.deepEqual(fixture.calls, []);
  const generic = lab();
  generic.provider.transaction = fixture.provider.transaction;
  assert.equal((await generic.post()).status, 200);
  assert.deepEqual(generic.snapshot(), { source: 'transaction', paymentState: 'noop' });
  assert.ok(!generic.calls.some(call => call.name === 'apply_paddle_upgrade_event'));
});

test('out-of-order, pending and failed notifications cannot claim a simulated settlement', async () => {
  const fixture = upgradeLab();
  const final = structuredClone(fixture.provider.transaction);
  const target = structuredClone(fixture.provider.subscription);
  fixture.provider.transaction.status = 'paid';
  fixture.provider.subscription = fixture.original;
  assert.equal((await fixture.post('transaction.paid')).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'pending');
  assert.ok(!fixture.snapshot().upgradeSettlement);
  assert.equal((await fixture.post()).status, 503);
  fixture.provider.transaction.status = 'past_due';
  fixture.provider.transaction.payments = [{ status: 'error', amount: '337' }];
  assert.equal((await fixture.post('transaction.payment_failed')).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'failed');
  assert.ok(!fixture.snapshot().upgradeSettlement);
  fixture.provider.subscription = target;
  assert.equal((await fixture.post('transaction.payment_failed')).status, 503);

  fixture.provider.transaction = final;
  fixture.provider.subscription = target;
  assert.equal((await fixture.post()).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'paid');
  assert.equal((await fixture.post('transaction.payment_failed')).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'pending');
  assert.equal((await fixture.post('transaction.paid')).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'pending');
  const callCount = fixture.calls.length;
  fixture.result.record = 'duplicate';
  assert.equal((await fixture.post()).status, 200);
  assert.equal(fixture.calls.length, callCount + 1);
  assert.equal(fixture.calls.at(-1).name, 'record_paddle_event');
});

test('inconsistent upgrade identity, timing or payment awaits reconciliation', async () => {
  for (const corrupt of [
    fixture => { fixture.provider.subscription.customer_id = id('ctm', 'b'); },
    fixture => { fixture.provider.transaction.custom_data.calori_upgrade_intent_id = 'wrong'; },
    fixture => { fixture.provider.subscription.next_billed_at = '2027-01-04T14:12:22.333334Z'; },
    fixture => { fixture.provider.transaction.billing_period.ends_at = '2027-01-04T14:12:22.333334Z'; },
    fixture => { fixture.provider.transaction.updated_at = starts; },
    fixture => { fixture.provider.transaction.details.totals.currency_code = 'EUR'; },
    fixture => { fixture.provider.transaction.details.totals.credit = '99'; },
    fixture => { fixture.provider.transaction.details.totals.balance = '1'; },
    fixture => { fixture.provider.transaction.details.totals.grand_total_tax = '40'; },
    fixture => { fixture.provider.transaction.details.line_items[1].totals.total = '-500'; },
    fixture => { fixture.provider.transaction.details.line_items[1].price_id = fixture.provider.subscription.items[0].price.id; },
    fixture => { fixture.provider.transaction.payments[0].amount = '338'; },
    fixture => { fixture.provider.transaction.payments[0].status = 'paid'; },
    fixture => { fixture.provider.transaction.adjustments = [refund()]; },
  ]) {
    const fixture = upgradeLab();
    corrupt(fixture);
    assert.equal((await fixture.post()).status, 503);
    assert.equal(fixture.snapshot(), undefined);
  }
});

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

test('Paddle journals owned chargebacks and warnings using only canonical fields', async () => {
  const fixture = lab();
  const { chargeback } = disputeRecords();
  const warning = refund(399, 40, { id: id('adj', 'w'), action: 'chargeback_warning',
    status: 'pending_approval', created_at: subUpdatedAt, reason: privateMarker });
  fixture.provider.transaction.adjustments = [chargeback, warning];
  assert.equal((await fixture.post(disputeDelivery(chargeback.id))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'revoked');
  assert.equal(fixture.snapshot().refundRevokes, false);
  assert.deepEqual(fixture.snapshot().disputeEvidence.payment,
    { lineId: lineItemId, subtotalCents: 399, taxCents: 40, totalCents: 439 });
  assert.deepEqual(fixture.snapshot().disputeEvidence.adjustments.map(({ action, status }) => [action, status]),
    [['chargeback', 'approved'], ['chargeback_warning', 'pending_approval']]);
  assert.equal((await fixture.post(disputeDelivery(warning.id, 'w'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'noop');
  assert.doesNotMatch(JSON.stringify(fixture.calls), new RegExp(`${privateMarker}|4242|card`));
});

test('Paddle verifies a full reverse against the original and reads the subscription for the original period', async () => {
  const fixture = lab();
  const { chargeback, reversal } = disputeRecords();
  chargeback.status = 'reversed';
  fixture.provider.transaction.adjustments = [chargeback, reversal];
  assert.equal((await fixture.post(disputeDelivery(reversal.id))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'noop');
  assert.deepEqual(paddleChargebackPair(fixture.snapshot().disputeEvidence),
    { chargebackId: chargeback.id, reversalId: reversal.id });
  assert.equal(fixture.snapshot().periodStartsAt, starts);
  assert.equal(fixture.snapshot().periodEndsAt, monthEnd);
  assert.equal(fixture.snapshot().subscriptionStatus, 'active');
  assert.deepEqual(fixture.calls.filter(call => call.path).map(call => call.path),
    [`/transactions/${transactionId}?include=adjustments`, `/subscriptions/${subscriptionId}`]);
  fixture.calls.length = 0;
  // Out-of-order delivery consults the current canonical status, regardless of the signed body.
  assert.equal((await fixture.post(disputeDelivery(chargeback.id, 'a'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'noop');
  assert.equal(fixture.snapshot().subscriptionStatus, 'active');
  assert.match(fixture.calls[2].path, /subscriptions/);
});

test('Paddle leaves mismatched and independently blocked reversals for manual review', async () => {
  for (const alter of [
    (chargeback, reversal) => { chargeback.status = 'approved'; return [chargeback, reversal]; },
    (chargeback, reversal) => [chargeback, { ...reversal, ...refund(-100, -10), id: reversal.id,
      action: reversal.action, created_at: reversal.created_at }],
    (chargeback, reversal) => { reversal.items[0].item_id = id('txnitm', 'x'); return [chargeback, reversal]; },
    (chargeback, reversal) => { chargeback.currency_code = 'EUR'; return [chargeback, reversal]; },
    (chargeback, reversal) => [chargeback, reversal, { ...chargeback, id: id('adj', 'b'), status: 'approved' }],
    (chargeback, reversal) => [chargeback, reversal, refund(399, 40, { id: id('adj', 'f'), created_at: happenedAt })],
    (chargeback, reversal) => [chargeback, reversal, { ...chargeback, id: id('adj', 'b'), customer_id: id('ctm', 'b') }],
  ]) {
    const fixture = lab();
    const { chargeback, reversal } = disputeRecords();
    chargeback.status = 'reversed';
    fixture.provider.transaction.adjustments = alter(chargeback, reversal);
    assert.equal((await fixture.post(disputeDelivery(reversal.id))).status, 200);
    assert.equal(fixture.snapshot().paymentState, 'noop');
    assert.equal(fixture.snapshot().subscriptionStatus, undefined);
    assert.equal(fixture.calls.filter(call => call.path).length, 1);
  }
});

test('Paddle never projects a payable restoration period from a newer unrelated subscription cycle', async () => {
  const fixture = lab();
  const { chargeback, reversal } = disputeRecords();
  chargeback.status = 'reversed';
  fixture.provider.transaction.adjustments = [chargeback, reversal];
  fixture.provider.subscription.current_billing_period = { starts_at: monthEnd, ends_at: '2027-02-04T14:12:22.333333Z' };
  assert.equal((await fixture.post(disputeDelivery(reversal.id))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'noop');
  assert.equal(fixture.snapshot().periodStartsAt, undefined);
  assert.equal(fixture.snapshot().subscriptionPeriodStartsAt, monthEnd);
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

test('Paddle uses canonical billing periods for renewal and preserves a prior capture as separate evidence', async () => {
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
  assert.equal(fixture.snapshot().paymentState, 'paid');
  assert.equal(fixture.snapshot().periodStartsAt, starts);
  assert.equal(fixture.snapshot().periodEndsAt, monthEnd);
  assert.equal(fixture.snapshot().subscriptionPeriodStartsAt, laterStart);
  assert.equal(fixture.snapshot().subscriptionPeriodEndsAt, laterEnd);
});

test('Paddle sends an advanced calendar separately and requires the matching captured cycle to renew', async () => {
  const fixture = lab();
  const advanced = '2026-12-04T14:52:00.000000Z';
  const next = '2027-01-04T14:52:00.000000Z';
  fixture.provider.subscription.current_billing_period = { starts_at: starts, ends_at: advanced };
  assert.equal((await fixture.post(event('subscription.updated'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'pending');
  assert.equal(fixture.snapshot().subscriptionPeriodEndsAt, advanced);
  assert.equal(fixture.snapshot().periodEndsAt, undefined);
  fixture.provider.transaction.origin = 'subscription_recurring';
  fixture.provider.transaction.billing_period = { starts_at: advanced, ends_at: next };
  assert.equal((await fixture.post()).status, 503);
  fixture.provider.subscription.current_billing_period = { starts_at: advanced, ends_at: next };
  fixture.provider.transaction.status = 'past_due';
  fixture.provider.transaction.payments[0].status = 'error';
  assert.equal((await fixture.post(event('transaction.payment_failed'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'failed');
  fixture.provider.transaction.status = 'completed';
  fixture.provider.transaction.payments[0].status = 'captured';
  assert.equal((await fixture.post()).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'paid');
  assert.equal(fixture.snapshot().periodStartsAt, advanced);
  assert.equal(fixture.snapshot().periodEndsAt, next);
  assert.equal(fixture.snapshot().subscriptionPeriodStartsAt, advanced);
  assert.equal(fixture.snapshot().subscriptionPeriodEndsAt, next);

  // Paddle advanced the next date again before delivery. The captured period
  // continues to end on the transaction's original date.
  const shortened = '2026-12-14T14:52:00.000000Z';
  fixture.provider.subscription.current_billing_period = { starts_at: advanced, ends_at: shortened };
  assert.equal((await fixture.post()).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'paid');
  assert.equal(fixture.snapshot().periodEndsAt, next);
  assert.equal(fixture.snapshot().subscriptionPeriodEndsAt, shortened);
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

test('Paddle reconciles approved full adjustments and chargebacks tied to the payment', async () => {
  const fixture = lab();
  const adjustment = refund(399, 40, { type: 'full', status: 'pending_approval' });
  fixture.provider.transaction.adjustments = [adjustment];
  assert.equal((await fixture.post(event('adjustment.created'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'noop');
  adjustment.status = 'approved';
  assert.equal((await fixture.post(event('adjustment.updated'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'revoked');
  assert.equal(fixture.snapshot().adjustmentId, adjustmentId);
  assert.equal((await fixture.post()).status, 200);
  assert.equal(fixture.snapshot().paymentRevoked, true);
  delete adjustment.items;
  assert.equal((await fixture.post(event('adjustment.updated'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'revoked');
  adjustment.action = 'chargeback';
  assert.equal((await fixture.post(event('adjustment.updated'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'revoked');
  adjustment.customer_id = id('ctm', 'x');
  assert.equal((await fixture.post(event('adjustment.updated'))).status, 503);
});

test('completed reconciliation can revoke a captured payment after cancellation clears the calendar', async () => {
  const fixture = lab();
  fixture.provider.transaction.billing_period = null;
  fixture.provider.transaction.adjustments = [refund(399, 40, { type: 'full' })];
  for (const status of ['canceled', 'paused']) {
    fixture.provider.subscription.status = status;
    fixture.provider.subscription.current_billing_period = null;
    assert.equal((await fixture.post()).status, 200);
    assert.equal(fixture.snapshot().paymentState, 'revoked');
    assert.equal(fixture.snapshot().transactionId, transactionId);
    assert.equal(fixture.snapshot().periodEndsAt, undefined);
    assert.equal(fixture.snapshot().subscriptionPeriodEndsAt, undefined);
  }
});

test('Paddle recognizes a USD 6.52 refund entered as partial when it covers the entire taxed Ultra charge', async () => {
  const fixture = lab({ plan: 'ultra', cents: 599, tax: 53 });
  fixture.provider.transaction.adjustments = [refund(599, 53)];
  const delivery = event('adjustment.updated');
  assert.equal((await fixture.post(delivery)).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'revoked');
  assert.equal(fixture.snapshot().adjustmentId, adjustmentId);
  assert.equal((await fixture.post()).status, 200);
  assert.equal(fixture.snapshot().paymentRevoked, true);
});

test('Paddle sums approved partial refunds in both paths and counts a repeated adjustment once', async () => {
  const fixture = lab({ plan: 'ultra', cents: 599, tax: 53 });
  const first = refund(300, 26);
  const second = refund(299, 27, { id: id('adj', 'b'), status: 'pending_approval' });
  const delivery = event('adjustment.updated');
  const secondDelivery = { ...delivery, event_id: id('evt', 'b'), data: { ...delivery.data, id: second.id } };
  fixture.provider.transaction.adjustments = [first, structuredClone(first), second];
  assert.equal((await fixture.post(delivery)).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'noop');
  assert.equal((await fixture.post()).status, 200);
  assert.equal(fixture.snapshot().paymentRevoked, false);
  for (const status of ['pending_approval', 'rejected']) {
    second.status = status;
    assert.equal((await fixture.post(secondDelivery)).status, 200);
    assert.equal(fixture.snapshot().paymentState, 'noop');
  }
  second.status = 'approved';
  // The first adjustment's delivery may arrive after the second was approved.
  assert.equal((await fixture.post(delivery)).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'revoked');
  assert.equal((await fixture.post(secondDelivery)).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'revoked');
  assert.equal((await fixture.post()).status, 200);
  assert.equal(fixture.snapshot().paymentRevoked, true);
});

test('Paddle does not use mislabeled refunds, unmatched lines or incompatible currency and tax totals as full evidence', async () => {
  const fixture = lab({ plan: 'ultra', cents: 599, tax: 53 });
  const partial = refund(599, 0, { type: 'full' });
  fixture.provider.transaction.adjustments = [partial];
  assert.equal((await fixture.post(event('adjustment.updated'))).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'noop');
  for (const change of [
    adjustment => { adjustment.items[0].item_id = id('txnitm', 'x'); },
    adjustment => { adjustment.items[0].totals.tax = '50'; },
    adjustment => { adjustment.totals.currency_code = 'EUR'; },
    adjustment => { adjustment.totals.total = '999'; },
  ]) {
    const invalid = refund(599, 53);
    change(invalid);
    fixture.provider.transaction.adjustments = [invalid];
    assert.equal((await fixture.post(event('adjustment.updated'))).status, 503);
    assert.equal((await fixture.post()).status, 503);
  }
  fixture.provider.transaction.adjustments = [refund(300, 26), refund(299, 27)];
  assert.equal((await fixture.post()).status, 503);
});

test('Paddle signed delivery and audited recovery update only the bound owner and corresponding paid period', async t => {
  const db = await PGlite.create();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
  `);
  for (const file of ['001_catalog.sql', '004_paddle_checkout.sql', '005_paddle_events.sql',
    '006_paddle_renewals.sql', '007_paddle_recovery.sql', '008_revenuecat_paddle.sql', '010_paddle_credit_renewal.sql',
    '011_paddle_report.sql', '012_paddle_disputes.sql']) {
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
    (now() - interval '2 minutes' + interval '1 month') as finish,
    (now() - interval '1 minute') as early_start,
    (now() - interval '1 minute' + interval '1 month') as early_finish`);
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
  const ignoredByPreviousVersion = new Set();
  const dependencies = { ...fixture.dependencies, rpc: async (name, params) => {
    if (name === 'record_paddle_event') return selected('select public.record_paddle_event($1,$2,$3,$4) as result',
      [params.p_event_id, params.p_event_type, params.p_occurred_at, params.p_entity_id]);
    if (name === 'get_paddle_recovery_event') return selected('select public.get_paddle_recovery_event($1) as result', [params.p_event_id]);
    if (name === 'recover_paddle_event') return selected('select public.recover_paddle_event($1,$2::jsonb) as result',
      [params.p_event_id, JSON.stringify(params.p_snapshot)]);
    assert.equal(name, 'apply_paddle_event');
    const snapshot = ignoredByPreviousVersion.has(params.p_event_id)
      ? { ...params.p_snapshot, paymentState: 'noop' } : params.p_snapshot;
    return selected('select public.apply_paddle_event($1,$2::jsonb) as result', [params.p_event_id, JSON.stringify(snapshot)]);
  } };
  const send = (payload, key = secret) => {
    const body = JSON.stringify(payload);
    return handlePaddleWebhook(request(body, signed(body, { key })), dependencies);
  };
  const entitlements = user => selected('select public.get_commercial_entitlements($1) as result', [user]);
  const plan = async user => (await entitlements(user)).plan;
  assert.equal(await plan(owner), 'free');
  assert.equal((await send(event(), 'other-synthetic-signing-key')).status, 401);
  assert.equal(await plan(owner), 'free');
  assert.equal((await send(event())).status, 200);
  assert.equal(await plan(owner), 'pro');
  assert.equal(await plan(other), 'free');
  const reads = fixture.calls.length;
  assert.equal((await send(event())).status, 200);
  assert.equal(fixture.calls.length, reads);

  // Exercise the signed webhook and both RPCs together, with the usual provider re-read.
  const { chargeback, reversal } = disputeRecords();
  chargeback.id = id('adj', 'q');
  fixture.provider.transaction.adjustments = [chargeback];
  const originalCoverage = (await entitlements(owner)).subscription;
  assert.equal((await send(disputeDelivery(chargeback.id, 'b'))).status, 200);
  assert.equal(await plan(owner), 'free');
  chargeback.status = 'reversed';
  chargeback.updated_at = '2026-12-04T14:12:25.111111Z';
  reversal.created_at = chargeback.updated_at;
  reversal.updated_at = chargeback.updated_at;
  fixture.provider.transaction.adjustments = [chargeback, reversal];
  assert.equal((await send(disputeDelivery(reversal.id, 'v'))).status, 200);
  assert.equal(await plan(owner), 'pro');
  assert.deepEqual((await entitlements(owner)).subscription, originalCoverage);
  assert.equal(await plan(other), 'free');
  delete fixture.provider.transaction.adjustments;

  const first = fixture.provider.transaction;
  const renewal = structuredClone(first);
  renewal.id = id('txn', 'n');
  renewal.origin = 'subscription_recurring';
  renewal.billing_period = { starts_at: dates.early_start.toISOString(), ends_at: dates.early_finish.toISOString() };
  const renewalLine = id('txnitm', 'n');
  renewal.details.line_items[0].id = renewalLine;
  fixture.provider.transaction = renewal;
  fixture.provider.subscription.updated_at = '2026-12-04T14:13:23.222222Z';
  fixture.provider.subscription.current_billing_period = renewal.billing_period;
  const renewalEvent = { ...event(), event_id: id('evt', 'n'), data: { id: renewal.id } };
  const oldRefundEvent = { ...event('adjustment.updated'), event_id: id('evt', 'r') };
  const recover = id => recoverRecordedPaddleEvent(id,
    path => dependencies.read(dependencies.getConfig(), path), dependencies.rpc);
  const checkRecovery = async (payload, paths) => {
    ignoredByPreviousVersion.add(payload.event_id);
    assert.equal((await send(payload)).status, 200);
    const before = fixture.calls.length;
    assert.equal((await send(payload)).status, 200);
    assert.equal(fixture.calls.length, before);
    assert.equal(await recover(payload.event_id), 'applied');
    assert.deepEqual(fixture.calls.slice(before).map(call => call.path), paths);
    assert.equal(await recover(payload.event_id), 'duplicate');
    assert.equal(fixture.calls.length, before + paths.length);
  };
  await checkRecovery(renewalEvent, [`/transactions/${renewal.id}?include=adjustments`, `/subscriptions/${subscriptionId}`]);
  assert.equal(Date.parse((await entitlements(owner)).subscription.periodStartsAt), dates.early_start.getTime());

  fixture.provider.transaction = first;
  first.adjustments = [refund()];
  await checkRecovery(oldRefundEvent, [`/adjustments/${adjustmentId}`, `/transactions/${transactionId}?include=adjustments`]);
  assert.equal(await plan(owner), 'pro');
  assert.equal(Date.parse((await entitlements(owner)).subscription.periodEndsAt), dates.early_finish.getTime());
  assert.equal(await plan(other), 'free');

  fixture.provider.transaction = renewal;
  const renewalRefund = refund(399, 40, { id: id('adj', 'n'), transaction_id: renewal.id });
  renewalRefund.items[0].item_id = renewalLine;
  renewal.adjustments = [renewalRefund];
  fixture.provider.subscription.status = 'canceled';
  fixture.provider.subscription.current_billing_period = null;
  renewal.billing_period = null;
  assert.equal((await send({ ...renewalEvent, event_id: id('evt', 'j') })).status, 200);
  assert.equal(await plan(owner), 'free');
  assert.equal((await send({ ...oldRefundEvent, event_id: id('evt', 'f'),
    data: { id: renewalRefund.id, transaction_id: renewal.id } })).status, 200);
  assert.equal(await plan(owner), 'free');
  assert.equal(await plan(other), 'free');
  await db.exec('reset role;');
  assert.equal(await selected('select count(*)::int as result from commercial_private.paddle_payments'), 2);
  const { rows: audit } = await db.query(`select e.event_type, e.outcome as signed_outcome, r.outcome as recovery_outcome
    from commercial_private.paddle_event_recoveries r join commercial_private.paddle_events e using (environment,event_id)
    order by r.id`);
  assert.deepEqual(audit, [
    { event_type: 'transaction.completed', signed_outcome: 'ignored', recovery_outcome: 'applied' },
    { event_type: 'adjustment.updated', signed_outcome: 'ignored', recovery_outcome: 'applied' },
  ]);
});

function creditedRenewal(transaction, period, symbol) {
  const credit = structuredClone(transaction);
  credit.id = id('txn', symbol);
  credit.origin = 'subscription_recurring';
  credit.billing_period = period;
  credit.payments = [];
  const line = credit.details.line_items[0];
  line.id = id('txnitm', symbol);
  const { subtotal, tax, total } = line.totals;
  credit.details.totals = {
    ...credit.details.totals, subtotal, tax, total, credit: total, credit_to_balance: '0', grand_total: '0', grand_total_tax: '0',
  };
  return credit;
}

test('a full credit must settle the exact recurring line in USD with no discount, refund or cash capture', async () => {
  const scenario = () => {
    const fixture = lab({ cents: 499, tax: 44 });
    fixture.provider.transaction = creditedRenewal(fixture.provider.transaction, fixture.provider.subscription.current_billing_period, 'c');
    const payload = { ...event(), data: { id: fixture.provider.transaction.id } };
    return { fixture, payload };
  };
  {
    const { fixture, payload } = scenario();
    assert.equal((await fixture.post(payload)).status, 200);
    assert.equal(fixture.snapshot().paymentState, 'credited');
    assert.deepEqual(fixture.snapshot().creditSettlement, { subtotalCents: 499, taxCents: 44, creditCents: 543, capturedCents: 0 });
  }
  for (const invalidate of [
    transaction => { transaction.origin = 'api'; },
    transaction => { transaction.billing_period = null; },
    transaction => { transaction.payments.push({ status: 'captured', amount: '1' }); },
    transaction => { transaction.details.totals.credit = '542'; },
    transaction => { transaction.details.totals.discount = '1'; },
    transaction => { transaction.details.totals.credit_to_balance = '1'; },
    transaction => { transaction.details.totals.grand_total_tax = '44'; },
    transaction => { transaction.details.totals.tax = '43'; },
    transaction => { transaction.details.totals.balance = '1'; },
    transaction => { transaction.details.totals.currency_code = 'EUR'; },
    transaction => { transaction.details.line_items[0].quantity = 2; },
  ]) {
    const { fixture, payload } = scenario();
    invalidate(fixture.provider.transaction);
    assert.equal((await fixture.post(payload)).status, 503);
    assert.equal(fixture.snapshot(), undefined);
  }
  {
    const { fixture, payload } = scenario();
    fixture.provider.transaction.adjustments = [refund(499,44,{ transaction_id: fixture.provider.transaction.id })];
    assert.equal((await fixture.post(payload)).status, 200);
    assert.equal(fixture.snapshot().paymentState, 'noop');
  }
});

test('a credited event without a current calendar records only a cycle before canonical cancellation', async () => {
  const fixture = lab({ cents: 499, tax: 44 });
  fixture.provider.transaction = creditedRenewal(fixture.provider.transaction, { starts_at: starts, ends_at: monthEnd }, 'c');
  const payload = { ...event(), data: { id: fixture.provider.transaction.id } };
  Object.assign(fixture.provider.subscription, {
    status: 'canceled', canceled_at: '2026-12-04T14:13:00.000Z', updated_at: '2026-12-04T14:13:01.000Z',
    current_billing_period: null,
  });
  assert.equal((await fixture.post(payload)).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'credited');
  assert.equal(fixture.snapshot().subscriptionCanceledAt, '2026-12-04T14:13:00.000Z');
  assert.equal(fixture.snapshot().subscriptionPeriodStartsAt, undefined);
  assert.equal(fixture.snapshot().periodEndsAt, monthEnd);
  assert.equal((await fixture.post({ ...payload, occurred_at: '2026-12-04T14:12:00.000Z' })).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'noop');
  fixture.provider.subscription.canceled_at = starts;
  assert.equal((await fixture.post(payload)).status, 200);
  assert.equal(fixture.snapshot().paymentState, 'noop');
  fixture.provider.subscription.canceled_at = '2026-12-04T14:13:02.000Z';
  assert.equal((await fixture.post(payload)).status, 503);
});

test('a signed credited renewal and audited historical replay protect cash, owner, cancellation and dedupe', async t => {
  const db = await PGlite.create();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users (id uuid primary key, email text);
  `);
  for (const file of ['001_catalog.sql', '004_paddle_checkout.sql', '005_paddle_events.sql', '006_paddle_renewals.sql',
    '007_paddle_recovery.sql', '008_revenuecat_paddle.sql', '009_approved_prices.sql', '010_paddle_credit_renewal.sql']) {
    await db.exec(await readFile(new URL(`../supabase/proposals/commercial-v7-a/${file}`, import.meta.url), 'utf8'));
  }
  const fixture = lab({ cents: 499, tax: 44 });
  const actor = '00000000-0000-4000-8000-000000000001';
  const control = '00000000-0000-4000-8000-000000000002';
  const { price } = fixture.provider.transaction.items[0];
  await db.query(`insert into auth.users(id,email) values ($1,'calori-staging-a@example.test'),($2,'calori-staging-b@example.test')`,
    [actor,control]);
  await db.query(`insert into commercial_private.paddle_prices values ('sandbox','pro-month-usd-v2',$1,$2)`, [price.product_id,price.id]);
  await db.exec('update commercial_private.settings set enabled = true');
  const { rows: [dates] } = await db.query(`select clock_timestamp()-interval '10 minutes' as first,
    clock_timestamp()-interval '8 minutes' as second,clock_timestamp()-interval '6 minutes' as third,
    clock_timestamp()-interval '2 minutes' as cancellation,
    clock_timestamp()-interval '10 minutes'+interval '1 month' as first_end,
    clock_timestamp()-interval '8 minutes'+interval '1 month' as second_end,
    clock_timestamp()-interval '6 minutes'+interval '1 month' as third_end`);
  const iso = Object.fromEntries(Object.entries(dates).map(([name,date]) => [name,date.toISOString()]));
  const selected = async (sql, values) => (await db.query(sql, values)).rows[0].result;
  const actorStatus = user => selected('select public.get_commercial_entitlements($1) as result',[user]);
  const read = path => fixture.dependencies.read(fixture.dependencies.getConfig(), path);
  const rpc = (name, params) => selected(
    `select public.${name}(${Object.keys(params).map((_,index) => '$'+(index+1)).join(',')}) as result`, Object.values(params),
  );
  const dependencies = { ...fixture.dependencies, rpc };
  const send = payload => {
    const body = JSON.stringify(payload);
    return handlePaddleWebhook(request(body,signed(body)),dependencies);
  };
  const payout = (symbol, occurredAt, entityId, type = 'transaction.completed') =>
    ({ event_id: id('evt',symbol), event_type: type, occurred_at: occurredAt, data: { id: entityId } });
  const period = (start,end) => ({ starts_at:iso[start], ends_at:iso[end] });
  const period1 = period('first','first_end'), period2 = period('second','second_end'), period3 = period('third','third_end');

  await db.exec('set role service_role');
  const reservation = await selected("select public.reserve_paddle_checkout($1,'pro','month','GLOBAL') as result",[actor]);
  assert.equal(reservation.internalPriceId,'pro-month-usd-v2');
  assert.equal(await selected('select public.bind_paddle_customer($1,$2) as result',[reservation.checkoutId,customerId]),true);
  assert.equal(await selected('select public.attach_paddle_checkout($1,$2,$3) as result',[reservation.checkoutId,customerId,transactionId]),true);
  const first = fixture.provider.transaction;
  fixture.provider.subscription.first_billed_at = iso.first;
  fixture.provider.subscription.updated_at = iso.first;
  fixture.provider.subscription.current_billing_period = period1;
  first.updated_at = iso.first;
  first.billing_period = period1;
  assert.equal((await send(payout('1',iso.first,first.id))).status,200);
  assert.equal((await actorStatus(actor)).plan,'pro');

  const second = creditedRenewal(first,period2,'2');
  second.updated_at = iso.second;
  fixture.provider.transaction = second;
  fixture.provider.subscription.updated_at = iso.second;
  fixture.provider.subscription.current_billing_period = period2;
  const creditedEvent = payout('2',iso.second,second.id);
  assert.equal((await send(creditedEvent)).status,200);
  assert.equal((await actorStatus(actor)).plan,'pro');
  assert.equal(Date.parse((await actorStatus(actor)).subscription.periodStartsAt),Date.parse(iso.second));
  assert.equal((await send(creditedEvent)).status,200);
  const sync = await selected('select public.claim_revenuecat_paddle_sync($1) as result',[subscriptionId]);
  assert.equal(sync.status,'claimed');
  assert.equal(sync.attempt,1);
  assert.equal(sync.appUserId,reservation.appUserId);
  assert.deepEqual(await selected('select public.settle_revenuecat_paddle_sync($1,$2,$3) as result',
    [subscriptionId,sync.leaseToken,'synced']),{status:'synced'});
  assert.deepEqual(await selected('select public.claim_revenuecat_paddle_sync($1) as result',[subscriptionId]),{status:'empty'});

  const third = creditedRenewal(first,period3,'3');
  third.updated_at = iso.third;
  fixture.provider.transaction = third;
  fixture.provider.subscription.updated_at = iso.third;
  fixture.provider.subscription.current_billing_period = period3;
  third.details.totals.credit = '542'; // Old behavior left the signed inbox pending before reconciliation.
  const pending = payout('3',iso.third,third.id);
  assert.equal((await send(pending)).status,503);
  const inadmissibleCashReplay = await rpc('recover_paddle_event',{
    p_event_id:pending.event_id,p_snapshot:JSON.stringify({
      source:'transaction',paymentState:'paid',transactionOrigin:'subscription_recurring',
      transactionId:third.id,providerUpdatedAt:iso.third,
    }),
  });
  assert.deepEqual(inadmissibleCashReplay,{status:'ineligible'});
  third.details.totals.credit = '543';
  Object.assign(fixture.provider.subscription,{
    status:'canceled',updated_at:iso.cancellation,canceled_at:iso.cancellation,current_billing_period:null,
  });
  assert.equal((await send(payout('4',iso.cancellation,subscriptionId,'subscription.canceled'))).status,200);
  assert.equal((await actorStatus(actor)).plan,'free');
  third.updated_at = new Date(dates.cancellation.getTime() + 1000).toISOString();
  assert.equal(await recoverRecordedPaddleEvent(pending.event_id,read,rpc),'applied');
  const beforeReplay = fixture.calls.length;
  assert.equal(await recoverRecordedPaddleEvent(pending.event_id,read,rpc),'duplicate');
  assert.equal((await send(pending)).status,200);
  assert.equal(fixture.calls.length,beforeReplay);
  assert.equal((await actorStatus(actor)).plan,'free');
  assert.equal((await actorStatus(control)).plan,'free');
  assert.deepEqual(await selected('select public.claim_revenuecat_paddle_sync($1) as result',[subscriptionId]),{status:'empty'});
  await db.exec('reset role');
  const { rows: settlements } = await db.query(`
    select p.settlement_kind, p.captured_amount_cents::int, p.credit_amount_cents::int,
           s.status, p.user_id, p.internal_price_id, (p.superseded_at is not null) as superseded
    from commercial_private.paddle_payments p join commercial_private.subscriptions s on p.membership_id=s.id
    order by s.period_starts_at
  `);
  assert.deepEqual(settlements,[
    {settlement_kind:'cash',captured_amount_cents:null,credit_amount_cents:null,status:'expired',user_id:actor,
      internal_price_id:'pro-month-usd-v2',superseded:true},
    {settlement_kind:'credit',captured_amount_cents:0,credit_amount_cents:543,status:'cancelled',user_id:actor,
      internal_price_id:'pro-month-usd-v2',superseded:false},
    {settlement_kind:'credit',captured_amount_cents:0,credit_amount_cents:543,status:'cancelled',user_id:actor,
      internal_price_id:'pro-month-usd-v2',superseded:false},
  ]);
  const { rows: audit } = await db.query(`
    select e.outcome as inbox_outcome,r.original_outcome,r.payment_state,r.outcome as reconciliation
    from commercial_private.paddle_event_recoveries r join commercial_private.paddle_events e using(environment,event_id)
  `);
  assert.deepEqual(audit,[{inbox_outcome:null,original_outcome:'pending',payment_state:'credited',reconciliation:'applied'}]);
  const agreement = await db.query('select provider_status,provider_period_starts_at,provider_period_ends_at from commercial_private.paddle_subscriptions');
  assert.deepEqual(agreement.rows,[{provider_status:'canceled',provider_period_starts_at:null,provider_period_ends_at:null}]);
});
