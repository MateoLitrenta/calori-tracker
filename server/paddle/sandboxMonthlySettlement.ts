import type { CommercialQuoteMoney } from '../../src/types/commercialQuote.ts';
import { paddleEntityId as isId, paddleObject as object } from './client.ts';
import { paddleTimestamp as timestamp, paddleTimestampNanos as nanos, samePaddleInstant as sameInstant } from './disputes.ts';
import type { SandboxMonthlyTerms } from './sandboxMonthlyUpgrade.ts';
import { billingPeriod, singleItem, validPaddleSignature } from './webhooks.ts';

interface SignedNotification {
  raw: string | Uint8Array;
  signature: string;
  secret: string;
  receivedAtMs: number;
}

export interface PaddleSandboxMonthlySettlementOptions {
  transactionId: string | null;
  dispatchedAt: string;
  notification?: SignedNotification;
  /** Set only after a separately authorized canonical adjustment check. */
  noAdjustmentsConfirmed?: boolean;
}

type EvidenceStatus = 'verified_evidence' | 'pending' | 'rejected' | 'review_required';
type NotificationStatus = 'verified' | 'not_provided' | 'invalid';
type SettlementMethod = 'capture' | 'capture_and_credit' | 'credit';
type Reason = 'terms' | 'subscription' | 'transaction' | 'waiting_for_transaction' | 'waiting_for_completion' |
  'period' | 'adjustments' | 'proration' | 'amounts' | 'payments' | 'notification' | 'payment_rejected' | 'settlement';

export interface PaddleSandboxMonthlySettlementReview {
  status: EvidenceStatus;
  reason: Reason;
  notification: NotificationStatus;
  settlement: SettlementMethod | null;
  money: CommercialQuoteMoney | null;
}

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const quoteLifetimeNanos = 120_000_000_000n;
const seenPaymentFailure = new Set(['error', 'dropped', 'canceled']);
const pendingTransaction = new Set(['draft', 'ready', 'billed', 'paid']);
const finiteCents = (amount: unknown): amount is number => typeof amount === 'number' && Number.isSafeInteger(amount) &&
  amount >= 0 && amount < 1_000_000_000_000;

function currencyAmount(value: unknown, signed = false) {
  if (typeof value !== 'string' || !(signed ? /^-?\d{1,12}$/ : /^\d{1,12}$/).test(value)) return null;
  return Number(value);
}

function result(status: EvidenceStatus, reason: Reason, notification: NotificationStatus = 'not_provided',
  settlement: SettlementMethod | null = null, money: CommercialQuoteMoney | null = null): PaddleSandboxMonthlySettlementReview {
  return { status, reason, notification, settlement, money };
}

function validTerms(terms: SandboxMonthlyTerms, dispatchedAt: string) {
  if (!terms?.money) return false;
  const { money, periodStartsAt, periodEndsAt, acceptedAt, quoteExpiresAt, providerUpdatedAt } = terms;
  const { remainingTimeCreditCents, newProratedChargeCents, dueTodayCents, existingCreditCents, taxCents, nextChargeCents } = money;
  return terms.source === 'paddle_preview' && terms.currency === 'USD' && uuid.test(terms.membershipId) &&
    isId(terms.subscriptionId, 'sub') && isId(terms.customerId, 'ctm') &&
    isId(terms.sourcePriceId, 'pri') && isId(terms.targetPriceId, 'pri') && terms.sourcePriceId !== terms.targetPriceId &&
    isId(terms.sourceProductId, 'pro') && isId(terms.targetProductId, 'pro') && terms.sourceProductId !== terms.targetProductId &&
    terms.sourceInternalPriceId === 'pro-month-usd-v1' && terms.targetInternalPriceId === 'ultra-month-usd-v2' &&
    [periodStartsAt, periodEndsAt, acceptedAt, quoteExpiresAt, providerUpdatedAt, dispatchedAt].every(timestamp) &&
    nanos(periodStartsAt) <= nanos(acceptedAt) && nanos(providerUpdatedAt) <= nanos(acceptedAt) &&
    nanos(acceptedAt) <= nanos(dispatchedAt) && nanos(dispatchedAt) < nanos(quoteExpiresAt) &&
    nanos(quoteExpiresAt) <= nanos(periodEndsAt) && nanos(quoteExpiresAt) - nanos(acceptedAt) <= quoteLifetimeNanos &&
    finiteCents(remainingTimeCreditCents) && finiteCents(newProratedChargeCents) &&
    finiteCents(dueTodayCents) && finiteCents(existingCreditCents) && finiteCents(taxCents) && finiteCents(nextChargeCents) &&
    newProratedChargeCents > remainingTimeCreditCents && nextChargeCents > 0 && taxCents <= dueTodayCents &&
    newProratedChargeCents - remainingTimeCreditCents === dueTodayCents + existingCreditCents;
}

function subscriptionPrice(value: ReturnType<typeof object>, terms: SandboxMonthlyTerms, dispatchedAt: string) {
  const { id, customer_id, status, currency_code, collection_mode, discount, scheduled_change, updated_at, next_billed_at } = value;
  const item = singleItem(value.items), cycle = object(value.billing_cycle), period = billingPeriod(value.current_billing_period);
  if (id !== terms.subscriptionId || customer_id !== terms.customerId || status !== 'active' || currency_code !== 'USD' ||
    collection_mode !== 'automatic' || discount !== null || scheduled_change !== null || !period || !item ||
    cycle.interval !== 'month' || cycle.frequency !== 1 || item.interval !== 'month' ||
    !sameInstant(period.periodStartsAt, terms.periodStartsAt) || !sameInstant(period.periodEndsAt, terms.periodEndsAt) ||
    !sameInstant(next_billed_at, terms.periodEndsAt) || !timestamp(updated_at) || nanos(updated_at) < nanos(terms.providerUpdatedAt)) return null;
  if (item.priceId === terms.sourcePriceId && item.productId === terms.sourceProductId && item.unitAmountCents === 399) return 'source';
  if (item.priceId === terms.targetPriceId && item.productId === terms.targetProductId && item.unitAmountCents === 999 &&
    nanos(updated_at) >= nanos(dispatchedAt) && nanos(updated_at) > nanos(terms.providerUpdatedAt)) return 'target';
  return null;
}

function prorationPeriod(value: unknown, terms: SandboxMonthlyTerms, dispatchedAt: string) {
  const period = billingPeriod(value);
  // Keep the known end and dispatch window. Paddle can use different start instants
  // for the header, charge and credit lines within that window.
  return !!period && sameInstant(period.periodEndsAt, terms.periodEndsAt) &&
    nanos(period.periodStartsAt) >= nanos(dispatchedAt) && nanos(period.periodStartsAt) <= nanos(terms.quoteExpiresAt);
}

function lineTotals(value: unknown, signed = false) {
  const totals = object(value);
  const subtotal = currencyAmount(totals.subtotal, signed), tax = currencyAmount(totals.tax, signed);
  const total = currencyAmount(totals.total, signed);
  if (subtotal === null || tax === null || total === null || currencyAmount(totals.discount) !== 0 || subtotal + tax !== total) return null;
  return { subtotal, tax, total };
}

function notificationStatus(value: SignedNotification | undefined, type: string, transaction: ReturnType<typeof object>,
  dispatchedAt: string): NotificationStatus {
  if (!value) return 'not_provided';
  const raw = typeof value.raw === 'string' ? Buffer.from(value.raw, 'utf8') : value.raw;
  if (!(raw instanceof Uint8Array) || raw.byteLength > 256 * 1024 || typeof value.signature !== 'string' ||
    typeof value.secret !== 'string' || value.secret.length === 0 || !Number.isSafeInteger(value.receivedAtMs) ||
    !validPaddleSignature(value.signature, raw, value.secret, value.receivedAtMs)) return 'invalid';
  try {
    const event = object(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)));
    const data = object(event.data);
    return isId(event.event_id, 'evt') && isId(event.notification_id, 'ntf') && event.event_type === type &&
      data.id === transaction.id && data.subscription_id === transaction.subscription_id && data.customer_id === transaction.customer_id &&
      data.origin === 'subscription_update' && data.currency_code === 'USD' && data.status === transaction.status &&
      timestamp(event.occurred_at) && timestamp(data.updated_at) && timestamp(transaction.created_at) && timestamp(transaction.updated_at) &&
      nanos(event.occurred_at) >= nanos(dispatchedAt) && nanos(event.occurred_at) >= nanos(data.updated_at) &&
      Date.parse(event.occurred_at) <= value.receivedAtMs && nanos(data.updated_at) >= nanos(transaction.created_at) &&
      nanos(data.updated_at) <= nanos(transaction.updated_at) ? 'verified' : 'invalid';
  } catch {
    return 'invalid';
  }
}

/** Compare only operator-selected Sandbox evidence. This reviewer never dispatches or grants coverage. */
export function reviewPaddleSandboxMonthlySettlement(terms: SandboxMonthlyTerms, subscription: unknown,
  rawTransaction: unknown, options: PaddleSandboxMonthlySettlementOptions): PaddleSandboxMonthlySettlementReview {
  const { transactionId, dispatchedAt, notification } = options;
  if (!validTerms(terms, dispatchedAt)) return result('review_required', 'terms');
  const current = subscriptionPrice(object(subscription), terms, dispatchedAt);
  if (!current) return result('review_required', 'subscription');
  if (rawTransaction === null && transactionId === null) {
    return notification ? result('review_required', 'notification', 'invalid') : result('pending', 'waiting_for_transaction');
  }
  const transaction = object(rawTransaction);
  const { created_at, updated_at, status } = transaction;
  if (!isId(transactionId, 'txn') || transaction.id !== transactionId || transaction.subscription_id !== terms.subscriptionId ||
    transaction.customer_id !== terms.customerId || transaction.origin !== 'subscription_update' || transaction.currency_code !== 'USD' ||
    transaction.collection_mode !== 'automatic' || transaction.discount_id !== null || !timestamp(created_at) || !timestamp(updated_at) ||
    nanos(created_at) < nanos(dispatchedAt) || nanos(created_at) > nanos(terms.quoteExpiresAt) || nanos(updated_at) < nanos(created_at)) {
    return result('review_required', 'transaction');
  }
  if (typeof status === 'string' && pendingTransaction.has(status)) {
    if (!notification) return result('pending', 'waiting_for_completion');
    const event = status === 'paid' ? notificationStatus(notification, 'transaction.paid', transaction, dispatchedAt) : 'invalid';
    return event === 'invalid' ? result('review_required', 'notification', event) : result('pending', 'waiting_for_completion', event);
  }
  if (status !== 'completed' && status !== 'past_due' && status !== 'canceled') return result('review_required', 'transaction');
  if (current !== (status === 'completed' ? 'target' : 'source')) return result('review_required', 'subscription');
  if (!prorationPeriod(transaction.billing_period, terms, dispatchedAt)) return result('review_required', 'period');
  // With no related adjustments Paddle may omit this field, even with include=adjustments.
  const { adjustments } = transaction;
  if (!(Array.isArray(adjustments) ? adjustments.length === 0 : adjustments === undefined && options.noAdjustmentsConfirmed === true)) {
    return result('review_required', 'adjustments');
  }

  const details = object(transaction.details), totals = object(details.totals);
  const lines = Array.isArray(details.line_items) ? details.line_items.map(object) : [];
  const chargeLine = lines.find(line => line.price_id === terms.targetPriceId);
  const creditLine = lines.find(line => line.price_id === terms.sourcePriceId);
  if (lines.length !== 2 || !chargeLine || !creditLine || chargeLine.quantity !== 1 || creditLine.quantity !== -1 ||
    !isId(chargeLine.id, 'txnitm') || !isId(creditLine.id, 'txnitm') || chargeLine.id === creditLine.id ||
    object(chargeLine.product).id !== terms.targetProductId || object(creditLine.product).id !== terms.sourceProductId ||
    lines.some(line => {
      const { rate, billing_period } = object(line.proration);
      return typeof rate !== 'string' || !/^(?:0(?:\.\d{1,12})?|1(?:\.0{1,12})?)$/.test(rate) || Number(rate) <= 0 ||
        !prorationPeriod(billing_period, terms, dispatchedAt);
    })) return result('review_required', 'proration');

  const charge = lineTotals(chargeLine.totals), credit = lineTotals(creditLine.totals, true), net = lineTotals(totals);
  const { money } = terms;
  const applied = currencyAmount(totals.credit), gross = currencyAmount(totals.grand_total), tax = currencyAmount(totals.grand_total_tax);
  if (!charge || !credit || !net || credit.subtotal > 0 || credit.tax > 0 ||
    charge.total !== money.newProratedChargeCents || -credit.total !== money.remainingTimeCreditCents ||
    charge.subtotal + credit.subtotal !== net.subtotal || charge.tax + credit.tax !== net.tax || totals.currency_code !== 'USD' ||
    currencyAmount(totals.credit_to_balance) !== 0 || applied === null || applied !== money.existingCreditCents ||
    gross === null || gross !== net.total - applied || gross !== money.dueTodayCents || tax === null ||
    tax !== money.taxCents || tax > net.tax || (applied === 0 && tax !== net.tax)) return result('review_required', 'amounts');

  if (!Array.isArray(transaction.payments)) return result('review_required', 'payments');
  const payments = transaction.payments.map(object);
  if (status !== 'completed') {
    if (gross <= 0 || currencyAmount(totals.balance) !== gross || !payments.length ||
      payments.some(payment => typeof payment.status !== 'string' || !seenPaymentFailure.has(payment.status) || payment.captured_at !== null) ||
      !payments.some(payment => payment.status === 'error' && typeof payment.error_code === 'string' && payment.error_code.length > 0 &&
        currencyAmount(payment.amount) === gross)) return result('review_required', 'payments');
    const event = notificationStatus(notification, 'transaction.payment_failed', transaction, dispatchedAt);
    return event === 'invalid' ? result('review_required', 'notification', event) : result('rejected', 'payment_rejected', event);
  }

  const captured = payments[0];
  if (currencyAmount(totals.balance) !== 0 || (gross === 0 ? applied <= 0 || payments.length !== 0 :
    payments.length !== 1 || captured.status !== 'captured' || currencyAmount(captured.amount) !== gross ||
    captured.error_code !== null || !timestamp(captured.captured_at) || nanos(captured.captured_at) < nanos(created_at) ||
    nanos(captured.captured_at) > nanos(updated_at))) return result('review_required', 'payments');
  const event = notificationStatus(notification, 'transaction.completed', transaction, dispatchedAt);
  if (event === 'invalid') return result('review_required', 'notification', event);
  const settlement = gross === 0 ? 'credit' : applied === 0 ? 'capture' : 'capture_and_credit';
  return result('verified_evidence', 'settlement', event, settlement, {
    remainingTimeCreditCents: Math.abs(credit.total), newProratedChargeCents: charge.total, taxCents: tax,
    existingCreditCents: applied, dueTodayCents: gross,
    // The accepted next charge remains a preview, not part of this settlement.
    nextChargeCents: null,
  });
}
