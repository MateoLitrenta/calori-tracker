import assert from 'node:assert/strict';
import test from 'node:test';
import { commercialReferencePlans, commercialReferencePrices } from '../src/lib/commercialReferenceCatalog.ts';
import { buildPaddleQuote, readPaddleQuoteBinding, verifyPaddleQuoteToken } from '../server/paddle/quote.ts';

const id = (prefix, value) => `${prefix}_${value.repeat(26)}`;
const userId = '00000000-0000-4000-8000-000000000001';
const otherId = '00000000-0000-4000-8000-000000000002';
const membershipId = '00000000-0000-4000-8000-000000000003';
const subscriptionId = id('sub', 's');
const customerId = id('ctm', 'c');
const now = Date.parse('2026-12-14T13:30:00Z');
const secret = 'synthetic-quote-test-private-key-only';
const cycle = {
  month: { start: '2026-12-01T00:00:00Z', end: '2027-01-01T00:00:00Z', next: '2027-02-01T00:00:00Z' },
  year: { start: '2026-01-01T00:00:00Z', end: '2027-01-01T00:00:00Z', next: '2028-01-01T00:00:00Z' },
};
const bucket = (limit, used) => ({ limit, used, remaining: Math.max(limit - used, 0) });
const prices = commercialReferencePrices.filter(row => row.plan !== 'free').map((price) => ({
  ...price, id: `${price.plan}-${price.billingPeriod}-usd-v2`, version: 2, effectiveFrom: '2026-11-01T00:00:00Z',
}));

function offer(plan, interval, historical = false) {
  const { id: internalPriceId, billingPeriod, ...price } = prices.find(row => row.plan === plan && row.billingPeriod === interval);
  const symbol = { pro: { month: 'p', year: 'r' }, ultra: { month: 'u', year: 'v' } }[plan][billingPeriod];
  return {
    ...price, internalPriceId, interval: billingPeriod, productId: id('pro', plan === 'pro' ? 'p' : 'u'),
    priceId: id('pri', symbol),
    ...(historical && {
      internalPriceId: internalPriceId.replace('-v2', '-v1'), version: 1, effectiveFrom: '2025-11-01T00:00:00Z',
      amountCents: { pro: { month: 399, year: 1699 }, ultra: { month: 599, year: 2299 } }[plan][interval],
      priceId: id('pri', { p: 'a', r: 'b', u: 'c', v: 'd' }[symbol]),
    }),
  };
}

function providerState(price, dates) {
  return {
    id: subscriptionId, customer_id: customerId, updated_at: '2026-12-13T00:00:00Z', status: 'active',
    currency_code: 'USD', collection_mode: 'automatic', discount: null, scheduled_change: null,
    next_billed_at: dates.end, current_billing_period: { starts_at: dates.start, ends_at: dates.end },
    billing_cycle: { interval: price.interval, frequency: 1 },
    items: [{ quantity: 1, price: {
      id: price.priceId, product_id: price.productId, type: 'standard',
      billing_cycle: { interval: price.interval, frequency: 1 }, trial_period: null, unit_price_overrides: [],
      unit_price: { amount: String(price.amountCents), currency_code: 'USD' },
    } }],
  };
}

function priceLine(priceId, quantity, subtotal, tax) {
  return { price_id: priceId, quantity, totals: {
    subtotal: String(subtotal), tax: String(tax), discount: '0', total: String(subtotal + tax),
  } };
}

function transaction({ start, end, lines, subtotal, tax, priorCredit, netTax }) {
  const total = subtotal + tax, due = total - priorCredit;
  return {
    billing_period: { starts_at: start, ends_at: end },
    details: {
      line_items: lines,
      totals: {
        currency_code: 'USD', subtotal: String(subtotal), tax: String(tax), total: String(total),
        discount: '0', credit_to_balance: '0', credit: String(priorCredit), grand_total: String(due),
        grand_total_tax: String(netTax), balance: String(due),
      },
    },
  };
}

function syntheticPreview(source, target, dates, { tax = 20, priorCredit = 25, uplift = 0 } = {}) {
  // These are provider fixture values, independent of the checkout catalogue.
  const credit = source.interval === 'year' ? 1500 : 160;
  const charge = (source.interval === 'year' ? 2500 : 399) + uplift;
  const creditTax = Math.round(credit / 11);
  const chargeTax = tax + creditTax;
  const amount = value => ({ amount: String(value), currency_code: 'USD' });
  return {
    ...providerState(target, dates),
    update_summary: {
      credit: amount(-credit), charge: amount(charge), result: { action: 'charge', ...amount(charge - credit) },
    },
    immediate_transaction: transaction({
      start: new Date(now).toISOString(), end: dates.end,
      lines: [priceLine(target.priceId, 1, charge - chargeTax, chargeTax),
        priceLine(source.priceId, -1, creditTax - credit, -creditTax)],
      subtotal: charge - credit - tax, tax, priorCredit, netTax: priorCredit === 0 ? tax : tax - 2,
    }),
    next_transaction: transaction({
      start: dates.end, end: dates.next, lines: [priceLine(target.priceId, 1, target.amountCents, 88)],
      subtotal: target.amountCents, tax: 88, priorCredit: 0, netTax: 88,
    }),
    private_DONT_EXPOSE: 'synthetic address and card data',
  };
}

function fixture(currentPlan = 'pro', interval = 'month', selection = { plan: 'ultra', interval }, values = {}) {
  const dates = cycle[interval];
  const source = currentPlan === 'free' ? null : offer(currentPlan, interval, true);
  const target = selection.plan === 'free' ? null : offer(selection.plan, selection.interval);
  const current = commercialReferencePlans.find(plan => plan.plan === currentPlan);
  const status = {
    enabled: true,
    entitlements: {
      ...current, enabled: true, catalog: commercialReferencePlans, prices,
      subscription: source && { id: membershipId, plan: currentPlan, priceId: source.internalPriceId,
        billingPeriod: interval, status: 'active', source: 'web', periodStartsAt: dates.start,
        periodEndsAt: dates.end, autoRenew: true, cancelAtPeriodEnd: false },
    },
    usage: {
      daily: bucket(current.limits.daily, 3), monthly: bucket(current.limits.monthly, 13),
      photoDaily: bucket(current.limits.photoDaily, 1), audioDaily: bucket(current.limits.audioDaily, 1),
    },
  };
  const binding = readPaddleQuoteBinding({
    status: 'eligible', ownerId: userId, environment: 'sandbox', customerId: source && customerId,
    membershipId: source && membershipId, subscriptionId: source && subscriptionId, providerUpdatedAt: source && '2026-12-13T00:00:00Z',
    periodStartsAt: source && dates.start, periodEndsAt: source && dates.end, source, target,
  });
  assert.ok(binding);
  const canonical = source && providerState(source, dates);
  const preview = source && target && syntheticPreview(source, target, dates, values);
  const calls = [];
  const provider = {
    source: 'paddle_simulated',
    async readSubscription(id) { calls.push(['GET', id]); return canonical; },
    async previewSubscription(id, request) {
      calls.push(['PREVIEW', id, request]);
      return { environment: 'sandbox', method: request.method, path: request.path, data: preview };
    },
  };
  return { input: { ownerId: userId, selection, status, binding, secret, now, provider }, canonical, preview, calls, source, target };
}

function splitCoverageFixture(interval, selection) {
  const scenario = fixture('ultra', interval, selection);
  const coverageStart = '2026-12-08T00:00:00.000001Z';
  const { binding, status } = scenario.input;
  const context = {
    ...binding, status: 'eligible', periodStartsAt: coverageStart, historical: offer('pro', interval, true),
  };
  scenario.input.binding = readPaddleQuoteBinding(context);
  assert.ok(scenario.input.binding);
  status.entitlements.subscription.periodStartsAt = coverageStart;
  return { ...scenario, context, coverageStart };
}

test('post-upgrade projections distinguish the established cycle, effective right, prices and potential application', async () => {
  const cases = [
    ['month', { plan: 'pro', interval: 'month' }, 'downgrade'],
    ['month', { plan: 'ultra', interval: 'year' }, 'interval_change'],
    ['year', { plan: 'ultra', interval: 'month' }, 'interval_change'],
    ['year', { plan: 'pro', interval: 'month' }, 'plan_and_interval'],
    ['month', { plan: 'free', interval: null }, 'cancel'],
  ];
  for (const [interval, selection, transition] of cases) {
    const { input, calls, source, coverageStart } = splitCoverageFixture(interval, selection);
    const quote = await buildPaddleQuote(input);
    const { start, end } = cycle[interval];
    assert.equal(quote.status, 'projection');
    assert.equal(quote.transition, transition);
    assert.equal(quote.source, 'policy');
    assert.equal(quote.quoteToken, null);
    assert.equal(quote.current.price.id, source.internalPriceId);
    assert.equal(quote.historicalPrice.id, offer('pro', interval, true).internalPriceId);
    assert.deepEqual(quote.billingCycle, { startsAt: start, endsAt: end, renewsAt: end });
    assert.deepEqual(quote.coverage, { startsAt: coverageStart, endsAt: end });
    assert.equal(quote.effectiveAt, end);
    assert.equal(quote.renewsAt, transition === 'cancel' ? null : end);
    assert.equal(quote.money.nextChargeCents, null);
    assert.equal(quote.quota.monthly.used, input.status.usage.monthly.used);
    assert.deepEqual(calls, [['GET', subscriptionId]]);
  }
});

test('incomplete split bindings, mismatched historical plans, and unverified provider dates fail closed', async () => {
  const selection = { plan: 'pro', interval: 'month' };
  const { input, canonical, context } = splitCoverageFixture('month', selection);
  const { historical, ...incomplete } = context;
  assert.equal(readPaddleQuoteBinding(incomplete), null);
  assert.equal(readPaddleQuoteBinding({ ...context, historical: { ...historical, interval: 'year' } }), null);
  assert.equal(readPaddleQuoteBinding({ ...context, historical: context.source }), null);
  assert.equal(readPaddleQuoteBinding({ ...context, billingPeriodStartsAt: '2026-12-09T00:00:00Z' }), null);
  assert.equal(readPaddleQuoteBinding({ ...context, billingPeriodEndsAt: '2027-01-02T00:00:00Z' }), null);
  assert.equal(readPaddleQuoteBinding({ ...context, periodEndsAt: '2027-01-01T00:00:00.000001Z' }), null);

  for (const bad of [
    { ...canonical, next_billed_at: null },
    { ...canonical, next_billed_at: '2027-01-01T00:00:00.000001Z' },
    { ...canonical, current_billing_period: { ...canonical.current_billing_period, starts_at: context.periodStartsAt } },
  ]) {
    const provider = { ...input.provider, readSubscription: async () => bad };
    assert.deepEqual(await buildPaddleQuote({ ...input, provider }), { status: 'unavailable', reason: 'not_eligible' });
  }
});

test('monthly upgrade reads historical Paddle terms and quotes only the approved target from the provider', async () => {
  const { input, calls, source, target } = fixture();
  const originalStatus = structuredClone(input.status);
  const originalBinding = structuredClone(input.binding);
  const quote = await buildPaddleQuote(input);
  assert.equal(quote.status, 'preview');
  assert.equal(quote.source, 'paddle_simulated');
  assert.equal(quote.transition, 'upgrade');
  assert.equal(quote.current.price.id, 'pro-month-usd-v1');
  assert.equal(quote.current.price.amountCents, 399);
  assert.equal(quote.target.price.id, 'ultra-month-usd-v2');
  assert.equal(quote.target.price.amountCents, 999);
  assert.equal(quote.renewsAt, cycle.month.end);
  assert.deepEqual(quote.money, {
    remainingTimeCreditCents: 160, newProratedChargeCents: 399, taxCents: 18,
    existingCreditCents: 25, dueTodayCents: 214, nextChargeCents: 1087,
  });
  assert.deepEqual(quote.quota.daily, { used: 3, currentLimit: 10, projectedLimit: 30, projectedRemaining: 27 });
  assert.deepEqual(quote.quota.monthly, { used: 13, currentLimit: 100, projectedLimit: 200, projectedRemaining: 187 });
  assert.deepEqual(input.status, originalStatus);
  assert.deepEqual(input.binding, originalBinding);
  assert.deepEqual(calls, [['GET', subscriptionId], ['PREVIEW', subscriptionId, {
    method: 'PATCH', path: `/subscriptions/${subscriptionId}/preview`,
    body: { items: [{ price_id: target.priceId, quantity: 1 }],
      proration_billing_mode: 'prorated_immediately', on_payment_failure: 'prevent_change' },
  }]]);
  for (const privateValue of [userId, customerId, subscriptionId, source.priceId, target.priceId, 'private_DONT_EXPOSE']) {
    assert.equal(JSON.stringify(quote).includes(privateValue), false);
  }
});

test('annual upgrade preserves annual terms and supports an upgrade settled entirely by available credit', async () => {
  const { input, preview } = fixture('pro', 'year', { plan: 'ultra', interval: 'year' }, { priorCredit: 1000 });
  preview.immediate_transaction.details.totals.grand_total_tax = '0';
  const quote = await buildPaddleQuote(input);
  assert.equal(quote.status, 'preview');
  assert.equal(quote.current.price.amountCents, 1699);
  assert.equal(quote.target.price.amountCents, 7193);
  assert.deepEqual(quote.money, {
    remainingTimeCreditCents: 1500, newProratedChargeCents: 2500, taxCents: 0,
    existingCreditCents: 1000, dueTodayCents: 0, nextChargeCents: 7281,
  });
});

test('downgrades, interval changes, compound changes and cancellations are only policy projections', async () => {
  for (const [current, interval, selection, transition] of [
    ['ultra', 'month', { plan: 'pro', interval: 'month' }, 'downgrade'],
    ['ultra', 'year', { plan: 'pro', interval: 'year' }, 'downgrade'],
    ['pro', 'month', { plan: 'pro', interval: 'year' }, 'interval_change'],
    ['ultra', 'year', { plan: 'ultra', interval: 'month' }, 'interval_change'],
    ['pro', 'month', { plan: 'ultra', interval: 'year' }, 'plan_and_interval'],
    ['ultra', 'year', { plan: 'pro', interval: 'month' }, 'plan_and_interval'],
    ['pro', 'month', { plan: 'free', interval: null }, 'cancel'],
  ]) {
    const { input, calls } = fixture(current, interval, selection);
    const quote = await buildPaddleQuote(input);
    assert.equal(quote.status, 'projection');
    assert.equal(quote.transition, transition);
    assert.equal(quote.source, 'policy');
    assert.equal(quote.effectiveAt, cycle[interval].end);
    assert.equal(quote.renewsAt, transition === 'cancel' ? null : cycle[interval].end);
    assert.equal(quote.money.dueTodayCents, 0);
    assert.equal(quote.money.nextChargeCents, null);
    assert.equal(quote.quoteToken, null);
    assert.equal(quote.quota.daily.used, 3);
    assert.equal(quote.quota.daily.projectedRemaining, Math.max(0, quote.target.limits.daily - 3));
    assert.deepEqual(calls, [['GET', subscriptionId]]);
  }
});

test('free to paid is a policy projection until a new payment is verified', async () => {
  const { input, calls } = fixture('free', 'month', { plan: 'pro', interval: 'month' });
  const quote = await buildPaddleQuote(input);
  assert.equal(quote.status, 'projection');
  assert.equal(quote.transition, 'purchase');
  assert.equal(quote.current.price, null);
  assert.equal(quote.target.price.amountCents, 499);
  assert.equal(quote.effectiveAt, null);
  assert.equal(quote.money.dueTodayCents, null);
  assert.equal(quote.quoteToken, null);
  assert.deepEqual(calls, []);
});

test('Free owners can quote a new purchase after terminal subscription history', async () => {
  const former = fixture('pro').input.status.entitlements.subscription;
  for (const state of ['expired', 'cancelled', 'refunded']) {
    const { input, calls } = fixture('free', 'month', { plan: 'pro', interval: 'month' });
    input.status.entitlements.subscription = { ...former, status: state };
    const quote = await buildPaddleQuote(input);
    assert.equal(quote.status, 'projection');
    assert.equal(quote.transition, 'purchase');
    assert.equal(quote.current.plan, 'free');
    assert.equal(quote.current.interval, null);
    assert.equal(quote.current.price, null);
    assert.deepEqual(await buildPaddleQuote({ ...input, binding: null, selection: { plan: 'free', interval: null } }),
      { status: 'unavailable', reason: 'same_selection' });
    assert.deepEqual(calls, []);
  }
  for (const state of ['pending', 'active', 'past_due']) {
    const { input, calls } = fixture('free', 'month', { plan: 'pro', interval: 'month' });
    input.status.entitlements.subscription = { ...former, status: state };
    assert.deepEqual(await buildPaddleQuote(input), { status: 'unavailable', reason: 'not_eligible' });
    assert.deepEqual(calls, []);
  }
});

test('same selection, stale catalogue and mismatched identity are blocked before the provider', async () => {
  const same = fixture('pro', 'month', { plan: 'pro', interval: 'month' });
  assert.deepEqual(await buildPaddleQuote(same.input), { status: 'unavailable', reason: 'same_selection' });
  assert.deepEqual(same.calls, []);
  for (const reject of [
    input => { input.ownerId = otherId; },
    input => { input.binding.target.amountCents = 1; },
    input => { input.binding.target.internalPriceId = 'obsolete-price'; },
    input => { input.binding.target.version = 1; },
    input => { input.binding.target.effectiveFrom = '2027-01-01T00:00:00Z'; },
    input => { input.binding.membershipId = otherId; },
    input => { input.status = { enabled: false }; },
    input => { input.status.entitlements = { ...input.status.entitlements,
      subscription: { ...input.status.entitlements.subscription, status: 'past_due' } }; },
    input => { input.status.entitlements = { ...input.status.entitlements,
      subscription: { ...input.status.entitlements.subscription, source: 'apple' } }; },
  ]) {
    const { input, calls } = fixture();
    reject(input);
    assert.deepEqual(await buildPaddleQuote(input), { status: 'unavailable', reason: 'not_eligible' });
    assert.deepEqual(calls, []);
  }
  const { input } = fixture();
  assert.equal(readPaddleQuoteBinding({ ...input.binding, status: 'eligible', environment: 'production' }), null);
  assert.equal(readPaddleQuoteBinding({ ...input.binding, status: 'eligible', subscriptionId: 'foreign' }), null);
});

test('canonical disagreement in owner, price, schedule, status or version prevents preview', async () => {
  for (const reject of [
    value => { value.customer_id = id('ctm', 'o'); },
    value => { value.id = id('sub', 'o'); },
    value => { value.items[0].price.id = id('pri', 'o'); },
    value => { value.scheduled_change = { action: 'cancel' }; },
    value => { value.status = 'past_due'; },
    value => { value.updated_at = '2026-12-12T00:00:00Z'; },
    value => { value.next_billed_at = '2027-01-03T00:00:00Z'; },
    value => { value.next_billed_at = '2027-01-01T00:00:00.000001Z'; },
  ]) {
    const { input, canonical, calls } = fixture();
    reject(canonical);
    assert.deepEqual(await buildPaddleQuote(input), { status: 'unavailable', reason: 'not_eligible' });
    assert.deepEqual(calls, [['GET', subscriptionId]]);
  }
});

test('incomplete or inconsistent monetary evidence is withheld instead of defaulting to zero', async () => {
  for (const reject of [
    preview => { delete preview.update_summary; },
    preview => { preview.update_summary.credit.amount = '100'; },
    preview => { preview.update_summary.result.amount = '238'; },
    preview => { preview.update_summary.charge.currency_code = 'EUR'; },
    preview => { preview.immediate_transaction.details.totals.tax = '1.2'; },
    preview => { preview.immediate_transaction.details.totals.credit = '0'; },
    preview => { preview.immediate_transaction.details.totals.balance = '213'; },
    preview => { preview.next_transaction = null; },
    preview => { preview.next_transaction.details.line_items[0].price_id = id('pri', 'o'); },
    preview => { preview.next_transaction.details.line_items.push({ quantity: 1 }); },
    preview => { preview.next_transaction.billing_period.starts_at = '2027-01-02T00:00:00Z'; },
    preview => { preview.immediate_transaction.billing_period.ends_at = '2027-01-03T00:00:00Z'; },
    preview => { preview.immediate_transaction.billing_period.starts_at = '2026-12-01T10:00:00Z'; },
    preview => { preview.customer_id = id('ctm', 'o'); },
  ]) {
    const { input, preview } = fixture();
    reject(preview);
    assert.deepEqual(await buildPaddleQuote(input), { status: 'unavailable', reason: 'review_required' });
  }
});

test('signed quote terms detect amount, ownership, source changes, tampering and expiry', async () => {
  const { input } = fixture();
  const quote = await buildPaddleQuote(input);
  assert.equal(quote.status, 'preview');
  assert.equal(verifyPaddleQuoteToken(quote.quoteToken, quote.quoteToken, secret, now + 100), 'valid');
  assert.equal(verifyPaddleQuoteToken(quote.quoteToken, quote.quoteToken, secret, Date.parse(quote.expiresAt)), 'expired');
  assert.equal(verifyPaddleQuoteToken(`${quote.quoteToken}-modified`, quote.quoteToken, secret, now), 'invalid');
  assert.equal(verifyPaddleQuoteToken(quote.quoteToken.replace('v1.', 'v1.0'), quote.quoteToken, secret, now), 'invalid');
  const changed = await buildPaddleQuote(fixture('pro', 'month', { plan: 'ultra', interval: 'month' }, { uplift: 1 }).input);
  assert.equal(verifyPaddleQuoteToken(quote.quoteToken, changed.quoteToken, secret, now), 'changed');
  const other = await buildPaddleQuote({ ...input, ownerId: otherId, binding: { ...input.binding, ownerId: otherId } });
  assert.equal(verifyPaddleQuoteToken(quote.quoteToken, other.quoteToken, secret, now), 'changed');
  const future = await buildPaddleQuote({ ...input, provider: { ...input.provider, source: 'paddle_preview' } });
  assert.equal(verifyPaddleQuoteToken(quote.quoteToken, future.quoteToken, secret, now), 'changed');
});
