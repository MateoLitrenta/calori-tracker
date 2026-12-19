import type { PaddleQuoteBinding, PaddleQuoteProvider } from './quote.ts';

type Price = NonNullable<PaddleQuoteBinding['source']>;
const simulatedTax = (subtotal: number) => Math.round(subtotal / 10);

export function simulatedPaddleProration(binding: PaddleQuoteBinding, now: number) {
  if (!binding.source || !binding.target || !binding.billingPeriodStartsAt || !binding.billingPeriodEndsAt) return null;
  const start = Date.parse(binding.billingPeriodStartsAt), end = Date.parse(binding.billingPeriodEndsAt);
  const remaining = (end - now) / (end - start);
  if (!(remaining > 0 && remaining <= 1)) return null;
  const oldSubtotalCents = Math.round(binding.source.amountCents * remaining);
  const newSubtotalCents = Math.round(binding.target.amountCents * remaining);
  return { oldSubtotalCents, oldTaxCents: simulatedTax(oldSubtotalCents),
    newSubtotalCents, newTaxCents: simulatedTax(newSubtotalCents) };
}

function item(price: Price) {
  return { quantity: 1, price: {
    id: price.priceId, product_id: price.productId, type: 'standard', trial_period: null,
    billing_cycle: { interval: price.interval, frequency: 1 },
    unit_price: { amount: String(price.amountCents), currency_code: 'USD' }, unit_price_overrides: [],
  } };
}

function transaction(starts: string, ends: string, lines: {
  price: Price; quantity: 1 | -1; subtotal: number; tax: number;
}[], credit: number, rate: string | null = null) {
  const subtotal = lines.reduce((sum, line) => sum + line.subtotal, 0);
  const tax = lines.reduce((sum, line) => sum + line.tax, 0);
  const total = subtotal + tax;
  const balance = total - credit;
  return {
    billing_period: { starts_at: starts, ends_at: ends },
    details: {
      totals: {
        currency_code: 'USD', subtotal: String(subtotal), tax: String(tax), discount: '0', total: String(total),
        credit: String(credit), credit_to_balance: '0', grand_total: String(balance),
        grand_total_tax: String(Math.round(tax * balance / Math.max(total, 1))), balance: String(balance),
      },
      line_items: lines.map(line => ({
        price_id: line.price.priceId, quantity: line.quantity,
        totals: {
          subtotal: String(line.subtotal), tax: String(line.tax), discount: '0', total: String(line.subtotal + line.tax),
        },
        proration: rate === null ? null : { rate, billing_period: { starts_at: starts, ends_at: ends } },
      })),
    },
  };
}

/** In-process fixture. Its numbers and tax rate are synthetic and it has no network transport. */
export function simulatedPaddleQuoteProvider(binding: PaddleQuoteBinding | null, now: number): PaddleQuoteProvider {
  function subscription(id: string, price: Price) {
    if (!binding || id !== binding.subscriptionId || !binding.billingPeriodStartsAt || !binding.billingPeriodEndsAt) {
      throw new Error('Missing synthetic quote subscription');
    }
    return {
      customer_id: binding.customerId, status: 'active', currency_code: 'USD', collection_mode: 'automatic',
      discount: null, scheduled_change: null, updated_at: binding.providerUpdatedAt, next_billed_at: binding.billingPeriodEndsAt,
      billing_cycle: { interval: price.interval, frequency: 1 },
      current_billing_period: { starts_at: binding.billingPeriodStartsAt, ends_at: binding.billingPeriodEndsAt },
      items: [item(price)],
    };
  }
  return {
    source: 'paddle_simulated',
    async readSubscription(id) {
      if (!binding?.source) throw new Error('Missing synthetic quote price');
      return { ...subscription(id, binding.source), id };
    },
    async previewSubscription(id, request) {
      if (!binding?.source || !binding.target || !binding.billingPeriodStartsAt || !binding.billingPeriodEndsAt ||
        request.method !== 'PATCH' || request.path !== `/subscriptions/${id}/preview` ||
        request.body.proration_billing_mode !== 'prorated_immediately' || request.body.on_payment_failure !== 'prevent_change' ||
        request.body.items.length !== 1 || request.body.items[0].price_id !== binding.target.priceId || request.body.items[0].quantity !== 1) {
        throw new Error('Unexpected synthetic quote request');
      }
      const starts = Date.parse(binding.billingPeriodStartsAt), ends = Date.parse(binding.billingPeriodEndsAt);
      const split = simulatedPaddleProration(binding, now);
      if (!split) throw new Error('Synthetic quote outside the eligible period');
      const credit = split.oldSubtotalCents + split.oldTaxCents;
      const charge = split.newSubtotalCents + split.newTaxCents;
      const net = charge - credit;
      if (net <= 0) throw new Error('Synthetic quote outside the eligible period');
      const creditOnAccount = Math.min(net, binding.target.interval === 'year' ? 125 : 25);
      const next = transaction(binding.billingPeriodEndsAt, new Date(ends + (ends - starts)).toISOString(), [{
        price: binding.target, quantity: 1, subtotal: binding.target.amountCents, tax: simulatedTax(binding.target.amountCents),
      }], 0);
      return {
        environment: 'sandbox', method: request.method, path: request.path,
        data: {
          ...subscription(id, binding.target),
          update_summary: {
            credit: { currency_code: 'USD', amount: String(-credit) },
            charge: { currency_code: 'USD', amount: String(charge) },
            result: { currency_code: 'USD', action: 'charge', amount: String(net) },
          },
          immediate_transaction: transaction(new Date(now).toISOString(), binding.billingPeriodEndsAt, [
            { price: binding.target, quantity: 1, subtotal: split.newSubtotalCents, tax: split.newTaxCents },
            { price: binding.source, quantity: -1, subtotal: -split.oldSubtotalCents, tax: -split.oldTaxCents },
          ], creditOnAccount, ((ends - now) / (ends - starts)).toFixed(5)),
          next_transaction: next,
          recurring_transaction_details: next.details,
        },
      };
    },
  };
}
