import { createHash, createHmac, randomBytes } from 'node:crypto';
import type { BillingPeriod } from '../../src/types/commercial.ts';
import type { CommercialQuote } from '../../src/types/commercialQuote.ts';
import { paddleEntityId as isId, paddleObject as object, paddleRpc } from './client.ts';
import { paddleTimestamp } from './disputes.ts';
import type { PaddleQuoteBinding } from './quote.ts';
import { paddleQuoteOrigin } from './quoteLaboratory.ts';
import { simulatedPaddleProration } from './quoteSimulation.ts';
import { handleSimulatedPaddleUpgradeWebhook } from './webhooks.ts';

const secret = 'pdl_ntfset_simulated_' + randomBytes(32).toString('hex');
const moneyFields = ['remainingTimeCreditCents', 'newProratedChargeCents', 'taxCents', 'existingCreditCents',
  'dueTodayCents', 'nextChargeCents', 'newSubtotalCents', 'newTaxCents', 'oldSubtotalCents', 'oldTaxCents',
  'sourceUnitAmountCents', 'targetUnitAmountCents'] as const;
type UpgradeTerms = Record<typeof moneyFields[number], number> & {
  source: 'paddle_simulated'; currency: 'USD'; subscriptionId: string; customerId: string; membershipId: string;
  sourcePriceId: string; targetPriceId: string; sourcePaddlePriceId: string; targetPaddlePriceId: string;
  sourceProductId: string; targetProductId: string; providerUpdatedAt: string;
  periodStartsAt: string; periodEndsAt: string; effectiveAt: string; quoteExpiresAt: string;
};

export function acceptedSimulatedUpgrade(quote: CommercialQuote, binding: PaddleQuoteBinding | null,
  expiresAt: number, now: number): UpgradeTerms | null {
  if (quote.status !== 'preview' || quote.source !== 'paddle_simulated' || quote.transition !== 'upgrade' ||
      !binding?.source || !binding.target) return null;
  const split = simulatedPaddleProration(binding, now);
  if (!split || split.oldSubtotalCents + split.oldTaxCents !== quote.money.remainingTimeCreditCents ||
      split.newSubtotalCents + split.newTaxCents !== quote.money.newProratedChargeCents) return null;
  return readTerms(upgradeTerms(quote, binding, expiresAt, split));
}

export function upgradeTerms(quote: Extract<CommercialQuote, { status: 'preview' }>, binding: PaddleQuoteBinding,
  expiresAt: number, split: NonNullable<ReturnType<typeof simulatedPaddleProration>>) {
  if (!binding.source || !binding.target) return null;
  return {
    source: quote.source, currency: quote.currency, ...quote.money, ...split,
    subscriptionId: binding.subscriptionId, customerId: binding.customerId, membershipId: binding.membershipId,
    sourcePriceId: binding.source.internalPriceId, targetPriceId: binding.target.internalPriceId,
    sourcePaddlePriceId: binding.source.priceId, targetPaddlePriceId: binding.target.priceId,
    sourceProductId: binding.source.productId, targetProductId: binding.target.productId,
    sourceUnitAmountCents: binding.source.amountCents, targetUnitAmountCents: binding.target.amountCents,
    providerUpdatedAt: binding.providerUpdatedAt, periodStartsAt: binding.periodStartsAt, periodEndsAt: binding.periodEndsAt,
    effectiveAt: quote.effectiveAt, quoteExpiresAt: new Date(expiresAt).toISOString(),
  };
}

function readTerms(value: unknown): UpgradeTerms | null {
  const row = object(value);
  if (row.source !== 'paddle_simulated' || row.currency !== 'USD' ||
      !isId(row.subscriptionId, 'sub') || !isId(row.customerId, 'ctm') ||
      !isId(row.sourcePaddlePriceId, 'pri') || !isId(row.targetPaddlePriceId, 'pri') ||
      !isId(row.sourceProductId, 'pro') || !isId(row.targetProductId, 'pro') ||
      ![row.membershipId, row.sourcePriceId, row.targetPriceId].every(value => typeof value === 'string') ||
      ![row.providerUpdatedAt, row.periodStartsAt, row.periodEndsAt, row.effectiveAt, row.quoteExpiresAt].every(paddleTimestamp) ||
      !moneyFields.every(field => typeof row[field] === 'number' && Number.isSafeInteger(row[field]) &&
        row[field] >= 0 && row[field] < 1_000_000_000_000)) return null;
  return row as unknown as UpgradeTerms;
}

const lineId = (transactionId: string, side: string) =>
  'txnitm_' + createHash('sha256').update(transactionId + ':' + side).digest('hex').slice(0, 26);

function priceItem(priceId: string, productId: string, unitAmountCents: number, interval: BillingPeriod) {
  return { quantity: 1, price: {
    id: priceId, product_id: productId, billing_cycle: { interval, frequency: 1 },
    type: 'standard', trial_period: null, unit_price_overrides: [],
    unit_price: { amount: String(unitAmountCents), currency_code: 'USD' },
  } };
}

function line(id: string, priceId: string, subtotal: number, tax: number) {
  return { id, price_id: priceId, quantity: 1, totals: {
    subtotal: String(subtotal), tax: String(tax), total: String(subtotal + tax), discount: '0',
  } };
}

/** Redeliver an event for an already committed local simulator receipt. This adapter has no network transport. */
export async function deliverSimulatedUpgrade(receipt: Record<string, unknown>, rpc: typeof paddleRpc,
  now: () => number, enabled: () => boolean) {
  const terms = readTerms(receipt.terms);
  const { transactionId, eventId, pendingEventId, intentId, interval, receiptAt, receipt: result } = receipt;
  if (!terms || !isId(transactionId, 'txn') || !isId(eventId, 'evt') || !isId(pendingEventId, 'evt') ||
      typeof intentId !== 'string' || (interval !== 'month' && interval !== 'year') || !paddleTimestamp(receiptAt) ||
      (result !== 'settled' && result !== 'failed' && result !== 'pending')) return;

  const paid = result === 'settled';
  const event = { settled: 'transaction.completed', failed: 'transaction.payment_failed', pending: 'transaction.paid' }[result];
  const target = priceItem(terms.targetPaddlePriceId, terms.targetProductId, terms.targetUnitAmountCents, interval);
  const source = priceItem(terms.sourcePaddlePriceId, terms.sourceProductId, terms.sourceUnitAmountCents, interval);
  const subtotal = terms.newSubtotalCents - terms.oldSubtotalCents;
  const tax = terms.newTaxCents - terms.oldTaxCents;
  const transaction = {
    id: transactionId, origin: 'subscription_update', subscription_id: terms.subscriptionId, customer_id: terms.customerId,
    status: paid ? 'completed' : result === 'failed' ? 'past_due' : 'paid', updated_at: receiptAt,
    discount_id: null, collection_mode: 'automatic', currency_code: terms.currency,
    custom_data: { calori_upgrade_intent_id: intentId }, adjustments: [],
    billing_period: { starts_at: terms.effectiveAt, ends_at: terms.periodEndsAt }, items: [target],
    payments: paid ? (terms.dueTodayCents === 0 ? [] : [{ status: 'captured', amount: String(terms.dueTodayCents) }])
      : result === 'failed' ? [{ status: 'error', amount: String(terms.dueTodayCents) }] : [],
    details: {
      line_items: [
        line(lineId(transactionId, 'target'), terms.targetPaddlePriceId, terms.newSubtotalCents, terms.newTaxCents),
        line(lineId(transactionId, 'source'), terms.sourcePaddlePriceId, -terms.oldSubtotalCents, -terms.oldTaxCents),
      ],
      totals: { currency_code: terms.currency, subtotal: String(subtotal), tax: String(tax), total: String(subtotal + tax),
        credit: String(terms.existingCreditCents), grand_total: String(terms.dueTodayCents), grand_total_tax: String(terms.taxCents),
        balance: paid ? '0' : String(terms.dueTodayCents), discount: '0', credit_to_balance: '0' },
    },
  };
  const subscription = {
    id: terms.subscriptionId, customer_id: terms.customerId, updated_at: receiptAt, status: 'active',
    currency_code: terms.currency, collection_mode: 'automatic', discount: null, scheduled_change: null,
    billing_cycle: { interval, frequency: 1 }, next_billed_at: terms.periodEndsAt,
    current_billing_period: { starts_at: terms.periodStartsAt, ends_at: terms.periodEndsAt },
    items: [paid ? target : source],
  };
  const read = async (path: string) => {
    if (path === `/transactions/${transactionId}?include=adjustments`) return transaction;
    if (path === `/subscriptions/${terms.subscriptionId}`) return subscription;
    throw new Error('Unexpected synthetic upgrade read');
  };

  const body = JSON.stringify({ event_id: result === 'pending' ? pendingEventId : eventId,
    event_type: event, occurred_at: receiptAt, data: { id: transactionId, updated_at: receiptAt } });
  const timestamp = Math.floor(now() / 1000);
  const signature = createHmac('sha256', secret).update(`${timestamp}:${body}`).digest('hex');
  const signed = new Request(paddleQuoteOrigin + '/api/commercial/paddle/webhook', {
    method: 'POST', body, headers: { 'Paddle-Signature': `ts=${timestamp};h1=${signature}` },
  });
  const response = await handleSimulatedPaddleUpgradeWebhook(signed, { webhookSecret: secret, now, enabled, read, rpc });
  if (!response.ok) throw new Error('Synthetic receipt awaits webhook recovery');
}
