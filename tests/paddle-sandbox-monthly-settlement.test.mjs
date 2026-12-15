import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { reviewPaddleSandboxMonthlySettlement } from '../server/paddle/sandboxMonthlySettlement.ts';
import { fakePaddleId, sandboxMonthlyPreviewFixture } from './fixtures/paddle-sandbox-monthly-preview.mjs';

const transactionId = fakePaddleId('txn', 't');
const dispatchedAt = '2026-12-14T23:43:59.260000Z';
const createdAt = '2026-12-14T23:43:59.290000Z';
const capturedAt = '2026-12-14T23:44:01.010000Z';
const updatedAt = '2026-12-14T23:44:02.000000Z';
const privateFixture = 'synthetic payment details that must never be returned';

function settlementFixture() {
  const { binding, canonical, preview } = sandboxMonthlyPreviewFixture();
  const { source, target, subscriptionId, customerId, membershipId, periodStartsAt, periodEndsAt, providerUpdatedAt } = binding;
  const { billing_period, details } = structuredClone(preview.immediate_transaction);
  const subscription = { ...canonical, items: preview.items, updated_at: updatedAt };
  details.line_items = details.line_items.map((line, index) => ({
    ...line, id: fakePaddleId('txnitm', index === 0 ? 'a' : 'b'),
    product: { id: index === 0 ? target.productId : source.productId, name: privateFixture },
  }));
  details.totals.balance = '0';
  const transaction = {
    id: transactionId, subscription_id: subscriptionId, customer_id: customerId, origin: 'subscription_update',
    status: 'completed', currency_code: 'USD', discount_id: null, collection_mode: 'automatic',
    created_at: createdAt, updated_at: updatedAt, billing_period, details, adjustments: [],
    payments: [{ status: 'captured', amount: '460', captured_at: capturedAt, error_code: null, method_details: privateFixture }],
  };
  const terms = {
    source: 'paddle_preview', currency: 'USD', subscriptionId, customerId, membershipId,
    sourcePriceId: source.priceId, targetPriceId: target.priceId, sourceProductId: source.productId, targetProductId: target.productId,
    sourceInternalPriceId: source.internalPriceId, targetInternalPriceId: target.internalPriceId,
    periodStartsAt, periodEndsAt, providerUpdatedAt, quoteExpiresAt: '2026-12-14T23:45:58.255533Z',
    acceptedAt: '2026-12-14T23:43:59.255000Z',
    money: { remainingTimeCreditCents: 305, newProratedChargeCents: 765, taxCents: 39, existingCreditCents: 0,
      dueTodayCents: 460, nextChargeCents: 1088 },
  };
  return { terms, canonical, subscription, transaction, options: { dispatchedAt, transactionId } };
}

function review({ terms, subscription, transaction, options }) {
  return reviewPaddleSandboxMonthlySettlement(terms, subscription, transaction, options);
}

function signedNotification(transaction, changes = {}) {
  const ts = Math.floor(Date.parse(updatedAt) / 1000) + 1;
  const secret = 'synthetic test notification secret';
  const raw = JSON.stringify({
    event_id: fakePaddleId('evt', 'e'), notification_id: fakePaddleId('ntf', 'n'),
    event_type: 'transaction.completed', occurred_at: '2026-12-14T23:44:02.500000Z', data: transaction, ...changes,
  });
  const hmac = createHmac('sha256', secret).update(`${ts}:${raw}`).digest('hex');
  return { raw, secret, signature: `ts=${ts};h1=${hmac}`, receivedAtMs: ts * 1000 };
}

test('a selected real-contract capture corroborates settlement without implying webhook verification or next billing', () => {
  const fixture = settlementFixture();
  const snapshot = structuredClone(fixture);
  const result = review(fixture);
  assert.deepEqual(result, {
    status: 'verified_evidence', reason: 'settlement', notification: 'not_provided', settlement: 'capture',
    money: { ...fixture.terms.money, nextChargeCents: null },
  });
  assert.deepEqual(fixture, snapshot);
  for (const privateValue of [privateFixture, transactionId, fixture.terms.customerId, fixture.terms.membershipId]) {
    assert.equal(JSON.stringify(result).includes(privateValue), false);
  }
});

test('a fresh, signed transaction.completed notification corroborates the same canonical transaction', () => {
  const fixture = settlementFixture();
  fixture.options.notification = signedNotification(fixture.transaction);
  assert.equal(review(fixture).notification, 'verified');
  assert.equal(review(fixture).status, 'verified_evidence');

  for (const mutate of [
    value => { value.signature = 'bogus'; },
    value => { value.raw += '\n'; },
    value => { value.receivedAtMs += 6000; },
    value => { Object.assign(value, signedNotification(fixture.transaction, { event_type: 'transaction.paid' })); },
    value => { Object.assign(value, signedNotification({ ...fixture.transaction, id: fakePaddleId('txn', 'o') })); },
    value => { Object.assign(value, signedNotification(fixture.transaction, { occurred_at: '2026-12-14T23:40:00Z' })); },
  ]) {
    const notification = signedNotification(fixture.transaction);
    mutate(notification);
    assert.deepEqual(review({ ...fixture, options: { ...fixture.options, notification } }), {
      status: 'review_required', reason: 'notification', notification: 'invalid', settlement: null, money: null,
    });
  }
});

test('an absent candidate or an early paid transaction stays pending', () => {
  const fixture = settlementFixture();
  assert.equal(review({ ...fixture, transaction: null, options: { ...fixture.options, transactionId: null } }).status, 'pending');
  fixture.transaction.status = 'paid';
  assert.equal(review(fixture).status, 'pending');
  fixture.options.notification = signedNotification(fixture.transaction, { event_type: 'transaction.paid' });
  assert.equal(review(fixture).status, 'pending');
  assert.equal(review(fixture).notification, 'verified');
});

test('a proved failed attempt retains the historical price and reports rejection', () => {
  const fixture = settlementFixture();
  fixture.subscription = fixture.canonical;
  fixture.transaction.status = 'past_due';
  fixture.transaction.details.totals.balance = '460';
  fixture.transaction.payments[0] = { status: 'error', error_code: 'declined', amount: '460', captured_at: null };
  assert.equal(review(fixture).status, 'rejected');
  fixture.options.notification = signedNotification(fixture.transaction, { event_type: 'transaction.payment_failed' });
  assert.equal(review(fixture).notification, 'verified');
  fixture.transaction.payments = [];
  assert.equal(review(fixture).status, 'review_required');
});

test('separates applied credit from signed unused-time credit and captured cash', () => {
  const fixture = settlementFixture();
  const { money } = fixture.terms;
  const { totals } = fixture.transaction.details;
  money.existingCreditCents = 25;
  money.dueTodayCents = 435;
  money.taxCents = 37;
  Object.assign(totals, { credit: '25', grand_total: '435', grand_total_tax: '37' });
  fixture.transaction.payments[0].amount = '435';
  assert.equal(review(fixture).settlement, 'capture_and_credit');
  Object.assign(money, { existingCreditCents: 460, dueTodayCents: 0, taxCents: 0 });
  Object.assign(totals, { credit: '460', grand_total: '0', grand_total_tax: '0' });
  fixture.transaction.payments = [];
  assert.equal(review(fixture).settlement, 'credit');
  totals.credit_to_balance = '460';
  assert.equal(review(fixture).status, 'review_required');
});

test('canonical identities, selected attempt, cycle, proration and monetary contradictions fail closed', () => {
  for (const corrupt of [
    fixture => { fixture.terms.source = 'paddle_simulated'; },
    fixture => { delete fixture.terms.money; },
    fixture => { fixture.terms.sourceInternalPriceId = 'pro-month-usd-v2'; },
    fixture => { fixture.terms.quoteExpiresAt = '2026-12-14T23:47:58.255533Z'; },
    fixture => { fixture.options.dispatchedAt = fixture.terms.quoteExpiresAt; },
    fixture => { fixture.options.transactionId = fakePaddleId('txn', 'o'); },
    fixture => { fixture.subscription.customer_id = fakePaddleId('ctm', 'o'); },
    fixture => { fixture.subscription.updated_at = fixture.terms.providerUpdatedAt; },
    fixture => { fixture.subscription.next_billed_at = '2027-01-06T18:47:00Z'; },
    fixture => { fixture.subscription.items[0].price.unit_price.amount = '1000'; },
    fixture => { fixture.transaction.customer_id = fakePaddleId('ctm', 'o'); },
    fixture => { fixture.transaction.origin = 'subscription_recurring'; },
    fixture => { fixture.transaction.created_at = fixture.terms.acceptedAt; },
    fixture => { fixture.transaction.currency_code = 'EUR'; },
    fixture => { fixture.transaction.billing_period.ends_at = '2027-01-06T18:47:00Z'; },
    fixture => { fixture.transaction.details.line_items[1].quantity = 1; },
    fixture => { fixture.transaction.details.line_items[1].price_id = fixture.terms.targetPriceId; },
    fixture => { fixture.transaction.details.line_items[1].product.id = fixture.terms.targetProductId; },
    fixture => { fixture.transaction.details.line_items[1].proration = null; },
    fixture => { fixture.transaction.details.line_items[1].totals.discount = '1'; },
    fixture => { fixture.transaction.details.line_items[1].totals.tax = '24'; },
    fixture => { Object.assign(fixture.transaction.details.totals, { subtotal: '420', tax: '40' }); },
    fixture => { fixture.transaction.details.totals.balance = '1'; },
    fixture => { fixture.transaction.payments[0].amount = '459'; },
    fixture => { fixture.transaction.payments[0].captured_at = fixture.terms.acceptedAt; },
    fixture => { fixture.transaction.payments.push(fixture.transaction.payments[0]); },
    fixture => { fixture.transaction.adjustments.push({ id: fakePaddleId('adj', 'a') }); },
  ]) {
    const fixture = settlementFixture();
    corrupt(fixture);
    assert.equal(review(fixture).status, 'review_required', corrupt.toString());
    assert.equal(review(fixture).money, null);
  }
});

test('a missing embedded adjustment list requires independent evidence', () => {
  const fixture = settlementFixture();
  delete fixture.transaction.adjustments;
  assert.equal(review(fixture).reason, 'adjustments');
  fixture.options.noAdjustmentsConfirmed = true;
  assert.equal(review(fixture).status, 'verified_evidence');
  fixture.transaction.adjustments = [{ id: fakePaddleId('adj', 'a') }];
  assert.equal(review(fixture).status, 'review_required');
});
