import { commercialReferencePlans } from '../../src/lib/commercialReferenceCatalog.ts';

// Calori 7C.3 Fase 2A, Sandbox observation on 2026-12-14. Preserve the observed
// wire shape, UTC instants and amounts. All entity IDs and catalog activation dates are fixtures.
export const fakePaddleId = (prefix, letter) => `${prefix}_${letter.repeat(26)}`;
const ownerId = '00000000-0000-4000-8000-000000000001';
const membershipId = '00000000-0000-4000-8000-000000000002';
const subscriptionId = fakePaddleId('sub', 's');
const customerId = fakePaddleId('ctm', 'c');
const startsAt = '2026-12-05T18:47:00+00:00';
const endsAt = '2027-01-05T18:47:00+00:00';
const nextEndsAt = '2027-02-05T18:47:00+00:00';
const updatedAt = '2026-12-05T18:47:06.888000+00:00';
const effectiveAt = '2026-12-14T23:43:59.708000+00:00';
const observedAt = '2026-12-14T23:43:58.255533+00:00';
const period = (starts_at, ends_at) => ({ starts_at, ends_at });

function price(plan, letter, amountCents, version, effectiveFrom) {
  return {
    plan, amountCents, version, effectiveFrom, interval: 'month', currency: 'USD', market: 'GLOBAL',
    productId: fakePaddleId('pro', letter), priceId: fakePaddleId('pri', letter),
    internalPriceId: `${plan}-month-usd-v${version}`,
  };
}

function terms(price, updated_at) {
  return {
    customer_id: customerId, status: 'active', currency_code: 'USD', collection_mode: 'automatic',
    discount: null, scheduled_change: null, updated_at, next_billed_at: endsAt,
    billing_cycle: { interval: 'month', frequency: 1 }, current_billing_period: period(startsAt, endsAt),
    items: [{
      quantity: 1,
      price: {
        id: price.priceId, product_id: price.productId, type: 'standard', trial_period: null,
        billing_cycle: { interval: 'month', frequency: 1 },
        unit_price: { amount: String(price.amountCents), currency_code: 'USD' }, unit_price_overrides: [],
      },
    }],
  };
}

function line(price, quantity, subtotal, tax, total, proration = null) {
  return {
    price_id: price.priceId, quantity, proration,
    totals: { subtotal: String(subtotal), tax: String(tax), discount: '0', total: String(total) },
  };
}

function proratedFrom(start) {
  return { rate: '0.70305', billing_period: period(start, endsAt) };
}

function details(line_items, subtotal, tax, total) {
  return {
    line_items,
    totals: {
      subtotal: String(subtotal), tax: String(tax), discount: '0', total: String(total),
      credit: '0', credit_to_balance: '0', balance: String(total), grand_total: String(total),
      grand_total_tax: String(tax), currency_code: 'USD',
    },
  };
}

function getStatus(source, target) {
  const current = commercialReferencePlans.find((plan) => plan.plan === 'pro');
  return {
    enabled: true,
    entitlements: {
      ...current, enabled: true, catalog: commercialReferencePlans,
      prices: [{
        id: target.internalPriceId, plan: target.plan, billingPeriod: 'month', currency: 'USD', market: 'GLOBAL',
        amountCents: target.amountCents, version: target.version, effectiveFrom: target.effectiveFrom,
      }],
      subscription: {
        id: membershipId, plan: 'pro', source: 'web', status: 'active', billingPeriod: 'month',
        priceId: source.internalPriceId, periodStartsAt: startsAt, periodEndsAt: endsAt,
        autoRenew: true, cancelAtPeriodEnd: false,
      },
    },
    usage: {
      daily: { used: 0, limit: 10, remaining: 10 },
      monthly: { used: 1, limit: 100, remaining: 99 },
      audioDaily: { used: 0, limit: 3, remaining: 3 },
      photoDaily: { used: 0, limit: 2, remaining: 2 },
      nextDailyReset: '2026-12-15T00:00:00+00:00',
      nextMonthlyReset: '2027-01-01T00:00:00+00:00',
    },
  };
}

export function sandboxMonthlyPreviewFixture() {
  const source = price('pro', 'p', 399, 1, '2026-11-01T00:00:00Z');
  const target = price('ultra', 'u', 999, 2, '2026-12-07T00:00:00Z');
  const binding = {
    status: 'eligible', ownerId, environment: 'sandbox', subscriptionId, customerId, membershipId,
    periodStartsAt: startsAt, periodEndsAt: endsAt, billingPeriodStartsAt: startsAt, billingPeriodEndsAt: endsAt,
    providerUpdatedAt: updatedAt, historical: source, source, target,
  };
  const canonical = { ...terms(source, updatedAt), id: subscriptionId };
  const charge = line(target, 1, 702, 63, 765, proratedFrom('2026-12-14T23:43:59.278000+00:00'));
  const credit = line(source, -1, -281, -24, -305, proratedFrom('2026-12-14T23:43:59.273000+00:00'));
  const renewal = () => details([line(target, 1, 999, 89, 1088)], 999, 89, 1088);
  const preview = {
    ...terms(target, '2026-12-14T23:43:59.324000+00:00'),
    update_summary: {
      credit: { amount: '-305', currency_code: 'USD' },
      charge: { amount: '765', currency_code: 'USD' },
      result: { amount: '460', currency_code: 'USD', action: 'charge' },
    },
    immediate_transaction: { billing_period: period(effectiveAt, endsAt), details: details([charge, credit], 421, 39, 460) },
    next_transaction: { billing_period: period(endsAt, nextEndsAt), details: renewal() },
    recurring_transaction_details: renewal(),
  };
  return { binding, status: getStatus(source, target), canonical, preview, observedAt, effectiveAt, endsAt };
}
