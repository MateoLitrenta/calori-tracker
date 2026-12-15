// Sandbox 2E.6. Rebuild the retained financial fields using disposable catalog IDs.
import { id } from '../helpers/paddle-quote-db.mjs';

export const quotedAt = Date.parse('2026-12-15T19:47:08.386Z');
export const cycle = { starts_at: '2026-12-05T18:47:00Z', ends_at: '2027-01-05T18:47:00Z' };
export const amounts = {
  newSubtotalCents: 675, newTaxCents: 60, oldSubtotalCents: 270, oldTaxCents: 24,
  remainingTimeCreditCents: 294, newProratedChargeCents: 735, taxCents: 36,
  existingCreditCents: 0, dueTodayCents: 441, nextChargeCents: 1088,
};

export function settlementFixture(a, intent) {
  const billing_cycle = { interval: 'month', frequency: 1 };
  const common = { customer_id: a.customerId, currency_code: 'USD', collection_mode: 'automatic',
    custom_data: { calori_upgrade_intent_id: intent } };
  function part(key, quantity, starts_at, subtotal, tax, total) {
    const price = { id: a[key + 'PaddlePriceId'], product_id: a[key + 'ProductId'], type: 'standard',
      unit_price: { amount: String(a[key + 'UnitAmountCents']), currency_code: 'USD' },
      billing_cycle, trial_period: null, unit_price_overrides: [] };
    const proration = { rate: '0.67608', billing_period: { starts_at, ends_at: cycle.ends_at } };
    return {
      item: { price, quantity, proration },
      line: { id: id('txnitm', quantity + 2), price_id: price.id, quantity, proration: structuredClone(proration),
        totals: { subtotal, tax, total, discount: '0' } },
    };
  }
  const charge = part('target', 1, '2026-12-15T19:47:08.771Z', '675', '60', '735');
  const credit = part('source', -1, '2026-12-15T19:47:08.768Z', '-270', '-24', '-294');
  const subscription = { ...common, id: a.subscriptionId, status: 'active', updated_at: '2026-12-15T19:47:08.823Z',
    billing_cycle, scheduled_change: null, discount: null, current_billing_period: { ...cycle },
    next_billed_at: cycle.ends_at, items: [{ quantity: 1, price: structuredClone(charge.item.price) }] };
  const transaction = { ...common, id: id('txn', 300), origin: 'subscription_update', subscription_id: subscription.id,
    status: 'completed', updated_at: '2026-12-15T19:47:13.247817Z', billing_period: { ...cycle },
    discount_id: null, items: [charge.item, credit.item], payments: [{ status: 'captured', amount: '441' }],
    details: { line_items: [charge.line, credit.line], totals: { subtotal: '405', tax: '36', total: '441',
      grand_total: '441', grand_total_tax: '36', credit: '0', credit_to_balance: '0', balance: '0',
      currency_code: 'USD', discount: '0' } } };
  function event(n, type, occurred, updated) {
    return { event_id: id('evt', n), event_type: 'transaction.' + type, occurred_at: occurred,
      data: { id: transaction.id, origin: transaction.origin, subscription_id: subscription.id,
        custom_data: common.custom_data, updated_at: updated } };
  }
  return { transaction, subscription, events: [
    event(301, 'paid', '2026-12-15T19:47:12.252433Z', '2026-12-15T19:47:12.238931222Z'),
    event(302, 'completed', '2026-12-15T19:47:13.258084Z', '2026-12-15T19:47:13.247817229Z'),
  ] };
}
