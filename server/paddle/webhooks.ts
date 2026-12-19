import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  getPaddleSandboxConfig, paddleEntityId as isId, paddleObject as asObject,
  paddleReadEnvelope, paddleRequest, paddleRpc, type PaddleSandboxConfig,
} from './client.ts';
import {
  matchesTransaction, paddleDisputeBlocksRestore, paddleDisputeEvidence, paddleTimestamp as timestamp, samePaddleInstant,
  type PaddleDisputeEvidence,
} from './disputes.ts';
import { sandboxUpgradePermit, paddleUpgradeLaboratoryEnabled, paddleQuoteOrigin } from './quoteLaboratory.ts';

const maxBodyBytes = 128 * 1024;
const supported = new Set([
  'transaction.completed', 'transaction.paid', 'transaction.payment_failed', 'transaction.past_due', 'transaction.canceled',
  'subscription.created', 'subscription.activated', 'subscription.updated', 'subscription.past_due', 'subscription.paused',
  'subscription.resumed', 'subscription.canceled', 'adjustment.created', 'adjustment.updated',
]);

type Entity = Record<string, unknown>;
type Source = 'transaction' | 'subscription' | 'adjustment';
type PaymentState = 'pending' | 'paid' | 'credited' | 'failed' | 'canceled' | 'revoked' | 'noop';
const upgradeEvents = new Set(['transaction.completed', 'transaction.paid', 'transaction.payment_failed']);
interface BillingPeriod {
  periodStartsAt: string;
  periodEndsAt: string;
}
interface Item {
  priceId: string;
  productId: string;
  currency: 'USD';
  interval: 'month' | 'year';
  frequency: 1;
  quantity: 1;
  unitAmountCents: number;
}
interface CreditSettlement {
  subtotalCents: number;
  taxCents: number;
  creditCents: number;
  capturedCents: 0;
}
interface UpgradeSettlement {
  sourceProductId?: string;
  sourceUnitAmountCents?: number;
  creditStartsAt?: string;
  newSubtotalCents?: number;
  newTaxCents?: number;
  sourcePriceId: string;
  remainingTimeCreditCents: number;
  newProratedChargeCents: number;
  subtotalCents: number;
  grossTaxCents: number;
  taxCents: number;
  existingCreditCents: number;
  capturedCents: number;
}
interface Snapshot extends Partial<Item>, Partial<BillingPeriod> {
  source: Source;
  paymentState: PaymentState;
  providerUpdatedAt?: string;
  subscriptionUpdatedAt?: string;
  subscriptionPeriodStartsAt?: string;
  subscriptionPeriodEndsAt?: string;
  transactionId?: string;
  transactionOrigin?: 'api' | 'subscription_recurring' | 'subscription_update';
  subscriptionId?: string;
  customerId?: string;
  checkoutId?: string;
  adjustmentId?: string;
  subscriptionStatus?: string;
  subscriptionCanceledAt?: string;
  scheduledCancelAt?: string | null;
  paymentRevoked?: boolean;
  creditSettlement?: CreditSettlement;
  upgradeIntentId?: string;
  upgradeSettlement?: UpgradeSettlement;
  disputeEvidence?: PaddleDisputeEvidence;
  refundRevokes?: boolean;
}
interface Notification {
  id: string;
  type: string;
  entityId: string;
  occurredAt: string;
  entityUpdatedAt?: string;
  source: Source;
  reconcile: boolean;
  transactionId?: string;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class InvalidNotification extends Error {}
class OversizedNotification extends Error {}
class ReconciliationPending extends Error {}

async function readBody(request: Request) {
  if (Number(request.headers.get('Content-Length')) > maxBodyBytes) throw new OversizedNotification();
  if (!request.body) throw new InvalidNotification();
  const reader = request.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBodyBytes) {
        // The stream may already be closed by the function runtime.
        void reader.cancel().catch(() => undefined);
        throw new OversizedNotification();
      }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks, size);
}

export function validPaddleSignature(header: string, raw: Uint8Array, secret: string, nowMs: number) {
  if (header.length > 1024) return false;
  const parts = header.split(';').map(part => part.trim());
  const clocks = parts.filter(part => part.startsWith('ts='));
  const ts = clocks.length === 1 ? clocks[0].slice(3) : '';
  if (!/^\d{1,12}$/.test(ts) || Math.abs(nowMs / 1000 - Number(ts)) > 5) return false;
  const expected = createHmac('sha256', secret).update(`${ts}:`).update(raw).digest();
  // A destination may supply multiple h1 values during secret rotation.
  return parts.filter(part => /^h1=[0-9a-f]{64}$/i.test(part)).some(part =>
    timingSafeEqual(expected, Buffer.from(part.slice(3), 'hex')));
}

function notification(raw: Uint8Array, permit: ReturnType<typeof sandboxUpgradePermit>): Notification {
  let value: Entity;
  try { value = asObject(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw))); }
  catch { throw new InvalidNotification(); }
  const { event_id: id, event_type: type, occurred_at: occurredAt } = value;
  const data = asObject(value.data);
  if (!isId(id, 'evt') || typeof type !== 'string' || !/^(transaction|subscription|adjustment)\.[a-z_]{1,40}$/.test(type) ||
    !timestamp(occurredAt)) {
    throw new InvalidNotification();
  }
  if (permit && value.notification_id !== undefined && !isId(value.notification_id, 'ntf')) throw new InvalidNotification();
  const source = type.split('.')[0] as Source;
  if (!isId(data.id, { transaction: 'txn', subscription: 'sub', adjustment: 'adj' }[source])) throw new InvalidNotification();
  if (permit && upgradeEvents.has(type) && (data.origin !== 'subscription_update' ||
      data.subscription_id !== permit.subscription || asObject(data.custom_data).calori_upgrade_intent_id !== permit.intent)) {
    throw new InvalidNotification();
  }
  const reconcile = supported.has(type);
  if (!reconcile) return { id, type, entityId: data.id, occurredAt, source, reconcile };
  const transactionId = source === 'adjustment' ? data.transaction_id : undefined;
  if (source === 'adjustment' && !isId(transactionId, 'txn')) throw new InvalidNotification();
  const entityUpdatedAt = timestamp(data.updated_at) ? data.updated_at : undefined;
  return { id, type, entityId: data.id, occurredAt, entityUpdatedAt, source, reconcile, transactionId: transactionId as string | undefined };
}

function amount(value: unknown, signed = false) {
  if (typeof value !== 'string' || !(signed ? /^-?\d{1,12}$/ : /^\d{1,12}$/).test(value)) return undefined;
  return Number(value);
}

function singleItem(value: unknown): Item | undefined {
  if (!Array.isArray(value) || value.length !== 1) return undefined;
  const item = asObject(value[0]), price = asObject(item.price);
  const money = asObject(price.unit_price), cycle = asObject(price.billing_cycle);
  const unitAmountCents = amount(money.amount);
  if (item.quantity !== 1 || !isId(price.id, 'pri') || !isId(price.product_id, 'pro') ||
    money.currency_code !== 'USD' || !unitAmountCents || cycle.frequency !== 1 || price.type !== 'standard' ||
    (cycle.interval !== 'month' && cycle.interval !== 'year') || price.trial_period !== null ||
    !Array.isArray(price.unit_price_overrides) || price.unit_price_overrides.length > 0) return undefined;
  return { priceId: price.id, productId: price.product_id, currency: 'USD', interval: cycle.interval, frequency: 1, quantity: 1, unitAmountCents };
}

function billingPeriod(value: unknown): BillingPeriod | undefined {
  const { starts_at: periodStartsAt, ends_at: periodEndsAt } = asObject(value);
  if (!timestamp(periodStartsAt) || !timestamp(periodEndsAt) || Date.parse(periodEndsAt) <= Date.parse(periodStartsAt)) return undefined;
  return { periodStartsAt, periodEndsAt };
}

function checkoutRef(value: Entity): string | undefined {
  const ref = asObject(value.custom_data).calori_checkout_id;
  return typeof ref === 'string' && uuid.test(ref) ? ref : undefined;
}

// The report uses the same canonical financial checks without passing through delivery or RPCs.
export { billingPeriod, matchesTransaction, paymentReversed, singleItem, verifiedCapture, verifiedCredit };

export function isReconciledPaddleEvent(type: string) {
  return supported.has(type);
}

function verifiedCapture(value: Entity, unitAmountCents: number): boolean {
  const totals = asObject(asObject(value.details).totals);
  const total = amount(totals.grand_total);
  if (total === undefined || total < unitAmountCents || totals.balance !== '0' || totals.discount !== '0' ||
    totals.credit !== '0' || totals.currency_code !== value.currency_code ||
    !Array.isArray(value.payments)) return false;
  const captured = value.payments.map(asObject).filter(entry => entry.status === 'captured');
  return captured.reduce((sum, payment) => sum + (amount(payment.amount) ?? 0), 0) === total;
}

function verifiedCredit(value: Entity, item: Item): CreditSettlement | undefined {
  const details = asObject(value.details);
  const gross = asObject(details.totals);
  const lines = details.line_items;
  const line = asObject(Array.isArray(lines) && lines.length === 1 ? lines[0] : undefined);
  const lineTotals = asObject(line.totals);
  const subtotalCents = amount(lineTotals.subtotal);
  const taxCents = amount(lineTotals.tax);
  const pricedTotal = amount(lineTotals.total);
  const creditCents = amount(gross.credit);

  // The same recurring line can carry tax-inclusive or tax-exclusive unit pricing.
  if (!isId(line.id, 'txnitm') || line.price_id !== item.priceId || line.quantity !== item.quantity ||
    subtotalCents === undefined || taxCents === undefined || pricedTotal === undefined || creditCents === undefined ||
    (item.unitAmountCents !== subtotalCents && item.unitAmountCents !== pricedTotal) ||
    pricedTotal !== subtotalCents + taxCents || creditCents !== pricedTotal ||
    gross.currency_code !== item.currency || gross.subtotal !== lineTotals.subtotal ||
    gross.tax !== lineTotals.tax || gross.total !== lineTotals.total || lineTotals.discount !== '0' || gross.discount !== '0' ||
    gross.grand_total !== '0' || gross.grand_total_tax !== '0' || gross.balance !== '0' || gross.credit_to_balance !== '0' ||
    !Array.isArray(value.payments) || value.payments.length !== 0) return undefined;

  return { subtotalCents, taxCents, creditCents, capturedCents: 0 };
}

function taxInclusiveTotals(value: unknown, signed = false) {
  const fields = asObject(value);
  const subtotal = amount(fields.subtotal, signed), tax = amount(fields.tax, signed), total = amount(fields.total, signed);
  if (subtotal === undefined || tax === undefined || total === undefined || subtotal + tax !== total) {
    throw new ReconciliationPending();
  }
  return { subtotal, tax, total };
}

function sameTotals(left: ReturnType<typeof taxInclusiveTotals>, right: ReturnType<typeof taxInclusiveTotals>) {
  return left.subtotal === right.subtotal && left.tax === right.tax;
}

function verifyUpgradeSettlement(transaction: Entity, target: Item, sandbox: boolean): UpgradeSettlement {
  const { totals: rawTotals, line_items: rawLines } = asObject(transaction.details);
  const totals = asObject(rawTotals);
  const money = taxInclusiveTotals(totals);
  const lines = Array.isArray(rawLines) ? rawLines.map(asObject) : [];
  const ids = new Set(lines.map(line => line.id));
  if (lines.length !== 2 || ids.size !== lines.length || lines.some(line =>
    !isId(line.id, 'txnitm') || !isId(line.price_id, 'pri') || line.quantity !== (sandbox && line.price_id !== target.priceId ? -1 : 1) ||
    asObject(line.totals).discount !== '0')) throw new ReconciliationPending();

  const destination = lines.find(line => line.price_id === target.priceId);
  const original = lines.find(line => line.price_id !== target.priceId);
  if (!destination || !original || !isId(original.price_id, 'pri')) throw new ReconciliationPending();
  const charge = taxInclusiveTotals(destination.totals);
  const credit = taxInclusiveTotals(original.totals, true);
  if (charge.total <= 0 || credit.subtotal > 0 || credit.tax > 0 ||
    charge.subtotal + credit.subtotal !== money.subtotal || charge.tax + credit.tax !== money.tax) {
    throw new ReconciliationPending();
  }

  const existingCreditCents = amount(totals.credit);
  const capturedCents = amount(totals.grand_total);
  const taxCents = amount(totals.grand_total_tax);
  if (totals.currency_code !== target.currency || totals.discount !== '0' || totals.balance !== '0' ||
    totals.credit_to_balance !== '0' || existingCreditCents === undefined || capturedCents === undefined ||
    taxCents === undefined || money.total - existingCreditCents !== capturedCents ||
    taxCents > capturedCents || taxCents > money.tax || (existingCreditCents === 0 && taxCents !== money.tax) ||
    !Array.isArray(transaction.adjustments) || transaction.adjustments.length > 0 ||
    !Array.isArray(transaction.payments)) throw new ReconciliationPending();

  const payments = transaction.payments.map(asObject);
  if (capturedCents === 0 ? payments.length !== 0
    : payments.length !== 1 || payments[0].status !== 'captured' || amount(payments[0].amount) !== capturedCents) {
    throw new ReconciliationPending();
  }
  return {
    ...(sandbox ? { newSubtotalCents: charge.subtotal, newTaxCents: charge.tax } : {}),
    sourcePriceId: original.price_id, remainingTimeCreditCents: -credit.total, newProratedChargeCents: charge.total,
    subtotalCents: money.subtotal, grossTaxCents: money.tax, taxCents, existingCreditCents, capturedCents,
  };
}

function paymentReversed(transaction: Entity, item: Item, adjustments: Entity[]) {
  const approved = adjustments.filter(adjustment => matchesTransaction(adjustment, transaction))
    .filter(adjustment => adjustment.status === 'approved');
  if (approved.some(adjustment => adjustment.action === 'chargeback')) return true;
  const refunds = approved.filter(adjustment => adjustment.action === 'refund');
  if (!refunds.length) return false;

  // Calori sells one recurring item per transaction. Paddle's priced line is the
  // source of truth for the original amount and tax, including inclusive prices.
  const details = asObject(transaction.details), paidTotals = asObject(details.totals);
  const lines = details.line_items;
  const line = asObject(Array.isArray(lines) && lines.length === 1 ? lines[0] : undefined);
  const paid = taxInclusiveTotals(line.totals);
  if (!isId(line.id, 'txnitm') || line.price_id !== item.priceId || line.quantity !== item.quantity ||
    paid.total !== amount(paidTotals.grand_total) || paid.tax !== amount(paidTotals.grand_total_tax) ||
    !verifiedCapture(transaction, item.unitAmountCents)) throw new ReconciliationPending();

  const amounts = new Map<string, ReturnType<typeof taxInclusiveTotals>>();
  let subtotal = 0, tax = 0;
  for (const refund of refunds) {
    const refunded = taxInclusiveTotals(refund.totals);
    if (asObject(refund.totals).currency_code !== item.currency) throw new ReconciliationPending();
    const entries = refund.items;
    if (Array.isArray(entries) && entries.length === 1) {
      const entry = asObject(entries[0]);
      if (entry.item_id !== line.id || !sameTotals(refunded, taxInclusiveTotals(entry.totals))) {
        throw new ReconciliationPending();
      }
    } else if (refund.type !== 'full' || !sameTotals(refunded, paid) ||
      (entries != null && (!Array.isArray(entries) || entries.length !== 0))) {
      // A documented full adjustment may omit items. Its amounts can only be
      // attributed to the paid line when they match the entire transaction.
      throw new ReconciliationPending();
    }
    const previous = amounts.get(refund.id);
    if (previous) {
      if (!sameTotals(refunded, previous)) throw new ReconciliationPending();
      continue;
    }
    amounts.set(refund.id, refunded);
    subtotal += refunded.subtotal;
    tax += refunded.tax;
    if (subtotal > paid.subtotal || tax > paid.tax) throw new ReconciliationPending();
  }
  return subtotal === paid.subtotal && tax === paid.tax;
}

function refundRevokes(transaction: Entity, item: Item, adjustments: Entity[]) {
  try {
    return paymentReversed(transaction, item, adjustments.filter(row => row.action === 'refund'));
  } catch (error) {
    if (!(error instanceof ReconciliationPending)) throw error;
    // A chargeback can already require revocation while refund attribution is uncertain.
    return false;
  }
}

function subscriptionMetadata(value: Entity, subscriptionId: string): Partial<Snapshot> | undefined {
  const customerId = value.customer_id, subscriptionUpdatedAt = value.updated_at, subscriptionStatus = value.status;
  if (value.id !== subscriptionId || !isId(customerId, 'ctm') || !timestamp(subscriptionUpdatedAt) ||
    typeof subscriptionStatus !== 'string' || !['active', 'past_due', 'canceled', 'paused', 'trialing'].includes(subscriptionStatus)) {
    throw new ReconciliationPending();
  }
  const item = singleItem(value.items), cycle = asObject(value.billing_cycle);
  if (!item || value.currency_code !== item.currency || cycle.interval !== item.interval || cycle.frequency !== item.frequency ||
    value.collection_mode !== 'automatic' || value.discount != null) return undefined;
  const pending = asObject(value.scheduled_change);
  const scheduledCancelAt = pending.action === 'cancel' ? pending.effective_at : null;
  if (scheduledCancelAt !== null && !timestamp(scheduledCancelAt)) throw new ReconciliationPending();
  const period = billingPeriod(value.current_billing_period);
  const calendar = period && {
    subscriptionPeriodStartsAt: period.periodStartsAt,
    subscriptionPeriodEndsAt: period.periodEndsAt,
  };
  return { ...item, ...calendar, customerId, subscriptionId, subscriptionStatus,
    subscriptionUpdatedAt, scheduledCancelAt, checkoutId: checkoutRef(value) };
}

function noop(source: Source): Snapshot { return { source, paymentState: 'noop' }; }

type ProviderRead = (path: string) => Promise<Entity>;

function requireCurrentVersion(entity: Entity, floor?: string) {
  if (!timestamp(entity.updated_at) || (floor && Date.parse(entity.updated_at) < Date.parse(floor))) {
    throw new ReconciliationPending();
  }
  return entity.updated_at;
}

// A Sandbox update may describe the entire cycle on the transaction and
// separate effective windows on the debit and credit. Match by price, never order.
function proratedUpdate(transaction: Entity, cycle: BillingPeriod) {
  const items = transaction.items;
  const lines = asObject(transaction.details).line_items;
  if (!Array.isArray(items) || items.length !== 2 || !Array.isArray(lines) || lines.length !== 2) {
    throw new ReconciliationPending();
  }
  const part = (quantity: 1 | -1) => {
    const row = asObject(items.find((value: unknown) => asObject(value).quantity === quantity));
    const item = singleItem([{ ...row, quantity: Math.abs(quantity) }]);
    const line = asObject(lines.find((value: unknown) => asObject(value).quantity === quantity));
    const a = asObject(row.proration), b = asObject(line.proration);
    const period = billingPeriod(a.billing_period), detail = billingPeriod(b.billing_period);
    if (!item || line.price_id !== item.priceId || (row.price_id !== undefined && row.price_id !== item.priceId) ||
        typeof a.rate !== 'string' || !/^0[.]\d+$/.test(a.rate) || !(Number(a.rate) > 0 && Number(a.rate) < 1) ||
        a.rate !== b.rate || !period || !detail ||
        !samePaddleInstant(period.periodStartsAt, detail.periodStartsAt) ||
        !samePaddleInstant(period.periodEndsAt, detail.periodEndsAt) ||
        !samePaddleInstant(period.periodEndsAt, cycle.periodEndsAt) ||
        Date.parse(period.periodStartsAt) < Date.parse(cycle.periodStartsAt)) throw new ReconciliationPending();
    return { item, period, rate: a.rate };
  };
  const debit = part(1), credit = part(-1);
  // Paddle stamped these independently (3 ms apart in 2E.6).
  if (debit.item.priceId === credit.item.priceId || debit.item.interval !== credit.item.interval ||
      debit.rate !== credit.rate ||
      Math.abs(Date.parse(debit.period.periodStartsAt) - Date.parse(credit.period.periodStartsAt)) > 1000) {
    throw new ReconciliationPending();
  }
  return { debit, credit };
}

// An omitted expansion is not evidence of zero adjustments. Require an
// exhaustive empty page scoped to the canonical customer and transaction.
async function emptyAdjustments(permit: NonNullable<ReturnType<typeof sandboxUpgradePermit>>,
  transactionId: string, customerId: string) {
  const params = new URLSearchParams({ customer_id: customerId, transaction_id: transactionId, per_page: '20' });
  const page = await paddleReadEnvelope(permit, '/adjustments?' + params);
  if (!Array.isArray(page.data) || page.data.length || asObject(asObject(page.meta).pagination).has_more !== false) {
    throw new ReconciliationPending();
  }
  return page.data;
}

async function reconcileUpgrade(event: Notification, read: ProviderRead, permit: ReturnType<typeof sandboxUpgradePermit>): Promise<Snapshot> {
  const transactionId = event.entityId;
  const transaction = await read(`/transactions/${transactionId}?include=adjustments`);
  const { customer_id: customerId, subscription_id: subscriptionId } = transaction;
  const intent = asObject(transaction.custom_data).calori_upgrade_intent_id;
  const cycle = billingPeriod(transaction.billing_period);
  if (!cycle) throw new ReconciliationPending();
  const parts = permit && Array.isArray(transaction.items) && transaction.items.length === 2
    ? proratedUpdate(transaction, cycle) : undefined;
  if (permit && !parts && Array.isArray(transaction.items) && transaction.items.some(item => asObject(item).proration != null)) {
    throw new ReconciliationPending();
  }
  const target = parts?.debit.item ?? singleItem(transaction.items);
  const period = parts?.debit.period ?? cycle;
  if (transaction.id !== transactionId || transaction.origin !== 'subscription_update' ||
    !isId(customerId, 'ctm') || !isId(subscriptionId, 'sub') ||
    typeof intent !== 'string' || !uuid.test(intent) || !target ||
    transaction.currency_code !== target.currency || transaction.collection_mode !== 'automatic' || transaction.discount_id != null) {
    throw new ReconciliationPending();
  }
  if (permit && (permit.intent !== intent || permit.subscription !== subscriptionId)) throw new ReconciliationPending();
  const providerUpdatedAt = requireCurrentVersion(transaction, event.entityUpdatedAt);
  const subscription = await read(`/subscriptions/${subscriptionId}`);
  const sub = subscriptionMetadata(subscription, subscriptionId);
  const canonicalPeriod = billingPeriod(subscription.current_billing_period);
  if (!sub || sub.customerId !== customerId || sub.subscriptionStatus !== 'active' || sub.interval !== target.interval ||
    subscription.scheduled_change !== null || !canonicalPeriod ||
    (parts && !samePaddleInstant(cycle.periodStartsAt, canonicalPeriod.periodStartsAt)) ||
    !samePaddleInstant(subscription.next_billed_at, canonicalPeriod.periodEndsAt) ||
    !samePaddleInstant(period.periodEndsAt, canonicalPeriod.periodEndsAt) ||
    Date.parse(period.periodStartsAt) < Date.parse(canonicalPeriod.periodStartsAt)) {
    throw new ReconciliationPending();
  }
  const snapshot = {
    ...sub, ...target, ...period, source: 'transaction', paymentState: 'pending', transactionOrigin: 'subscription_update',
    transactionId, customerId, subscriptionId, providerUpdatedAt, upgradeIntentId: intent,
  } as const;
  if (event.type === 'transaction.completed') {
    if (permit && asObject(subscription.custom_data).calori_upgrade_intent_id !== intent) throw new ReconciliationPending();
    if (transaction.status !== 'completed' || sub.priceId !== target.priceId || sub.productId !== target.productId ||
      sub.unitAmountCents !== target.unitAmountCents) throw new ReconciliationPending();
    const adjustments = permit && parts && transaction.adjustments === undefined
      ? await emptyAdjustments(permit, transactionId, customerId) : transaction.adjustments;
    const settlement = verifyUpgradeSettlement({ ...transaction, adjustments }, target, !!permit);
    return { ...snapshot, paymentState: 'paid', upgradeSettlement: {
      ...settlement, ...(parts && { sourceProductId: parts.credit.item.productId,
        sourceUnitAmountCents: parts.credit.item.unitAmountCents, creditStartsAt: parts.credit.period.periodStartsAt }),
    } };
  }
  if (event.type === 'transaction.payment_failed' &&
    (transaction.status === 'past_due' || transaction.status === 'canceled')) {
    const attempts = Array.isArray(transaction.payments) ? transaction.payments.map(asObject) : [];
    if (sub.priceId === target.priceId || attempts.length === 0 ||
      attempts.some(attempt => !['error', 'canceled', 'dropped'].includes(String(attempt.status)))) {
      throw new ReconciliationPending();
    }
    return { ...snapshot, paymentState: 'failed' };
  }
  // A paid notification can arrive before the final transaction. A late failure
  // against a now-completed transaction also waits for the completed event.
  return snapshot;
}

export async function reconcilePaddleEvent(event: Notification, read: ProviderRead): Promise<Snapshot> {
  if (!event.reconcile) return noop(event.source);
  if (event.source === 'subscription') {
    const data = await read(`/subscriptions/${event.entityId}`);
    const providerUpdatedAt = requireCurrentVersion(data, event.entityUpdatedAt);
    const sub = subscriptionMetadata(data, event.entityId);
    if (!sub) return noop('subscription');
    const paymentState = data.status === 'canceled' || data.status === 'paused' ? 'canceled' : data.status === 'past_due' ? 'failed' : 'pending';
    return { ...sub, source: 'subscription', paymentState, providerUpdatedAt };
  }

  const transactionId = event.transactionId ?? event.entityId;
  const transaction = await read(`/transactions/${transactionId}?include=adjustments`);
  if (transaction.id !== transactionId) throw new ReconciliationPending();
  const providerUpdatedAt = requireCurrentVersion(transaction, event.source === 'transaction' ? event.entityUpdatedAt : undefined);
  const item = singleItem(transaction.items), origin = transaction.origin;
  if (!item || (origin !== 'api' && origin !== 'subscription_recurring') || transaction.currency_code !== item.currency ||
    transaction.collection_mode !== 'automatic' || transaction.discount_id != null) return noop(event.source);
  const customerId = isId(transaction.customer_id, 'ctm') ? transaction.customer_id : undefined;
  const subscriptionId = isId(transaction.subscription_id, 'sub') ? transaction.subscription_id : undefined;
  const transactionPeriod = billingPeriod(transaction.billing_period);
  const snapshot = { ...item, ...transactionPeriod, source: event.source, transactionId, transactionOrigin: origin,
    customerId, subscriptionId, providerUpdatedAt, checkoutId: checkoutRef(transaction) } as const;
  const adjustments = Array.isArray(transaction.adjustments) ? transaction.adjustments.map(asObject) : [];
  if (event.source === 'adjustment') {
    const adjustment = adjustments.find(entry => matchesTransaction(entry, transaction, event.entityId));
    if (!adjustment) throw new ReconciliationPending();
    const adjustedAt = requireCurrentVersion(adjustment, event.entityUpdatedAt);
    const revocation = adjustment.status === 'approved' && (adjustment.action === 'refund' || adjustment.action === 'chargeback');
    if (!customerId || !subscriptionId || transaction.status !== 'completed') {
      if (revocation) throw new ReconciliationPending();
      return noop('adjustment');
    }
    const disputeEvidence = paddleDisputeEvidence(transaction, adjustments);
    disputeEvidence.complete &&= verifiedCapture(transaction, item.unitAmountCents);
    const adjustmentSnapshot: Snapshot = { ...snapshot, source: 'adjustment', paymentState: 'noop',
      adjustmentId: event.entityId, providerUpdatedAt: adjustedAt, disputeEvidence };
    if (revocation && paymentReversed(transaction, item, adjustments)) {
      return { ...adjustmentSnapshot, paymentState: 'revoked', refundRevokes: refundRevokes(transaction, item, adjustments) };
    }
    const reversalEvent = adjustment.action === 'chargeback_reverse' ||
      (adjustment.action === 'chargeback' && adjustment.status === 'reversed');
    if (!reversalEvent || paddleDisputeBlocksRestore(disputeEvidence)) return adjustmentSnapshot;
    const subscription = await read(`/subscriptions/${subscriptionId}`);
    const sub = subscriptionMetadata(subscription, subscriptionId);
    if (!sub || sub.customerId !== customerId || sub.priceId !== item.priceId || sub.productId !== item.productId ||
      sub.unitAmountCents !== item.unitAmountCents || sub.interval !== item.interval) return adjustmentSnapshot;
    // An initial checkout can lack billing_period. Paddle's first billed cycle is
    // the only acceptable fallback and SQL must still match the original payment.
    const canonicalPeriod = billingPeriod(subscription.current_billing_period);
    const paidPeriod = transactionPeriod ?? (origin === 'api' && canonicalPeriod && timestamp(subscription.first_billed_at) &&
      Date.parse(canonicalPeriod.periodStartsAt) === Date.parse(subscription.first_billed_at) ? canonicalPeriod : undefined);
    return { ...sub, ...adjustmentSnapshot, ...paidPeriod };
  }

  if (transaction.status === 'canceled') return { ...snapshot, paymentState: 'canceled' };
  if (transaction.status !== 'completed') {
    if (event.type === 'transaction.completed') throw new ReconciliationPending();
    const latest = Array.isArray(transaction.payments) ? asObject(transaction.payments[0]) : {};
    const failed = transaction.status === 'past_due' || (event.type === 'transaction.payment_failed' &&
      ['error', 'canceled', 'dropped'].some(status => status === latest.status));
    return { ...snapshot, paymentState: failed ? 'failed' : 'pending' };
  }
  if (event.type !== 'transaction.completed') return { ...snapshot, paymentState: 'pending' };

  const cash = verifiedCapture(transaction, item.unitAmountCents);
  const credit = !cash && origin === 'subscription_recurring' && transactionPeriod ? verifiedCredit(transaction, item) : undefined;
  if (!customerId || !subscriptionId || (!cash && !credit)) throw new ReconciliationPending();
  const subscription = await read(`/subscriptions/${subscriptionId}`);
  const sub = subscriptionMetadata(subscription, subscriptionId);
  if (!sub || sub.customerId !== customerId || sub.priceId !== item.priceId || sub.productId !== item.productId ||
    sub.unitAmountCents !== item.unitAmountCents || sub.interval !== item.interval) return noop('transaction');
  if (credit && adjustments.some(entry => matchesTransaction(entry, transaction) &&
      entry.status === 'approved' && (entry.action === 'chargeback' || entry.action === 'refund'))) return noop('transaction');
  const paymentRevoked = cash && paymentReversed(transaction, item, adjustments);
  const revocationEvidence = paymentRevoked && {
    disputeEvidence: paddleDisputeEvidence(transaction, adjustments),
    refundRevokes: refundRevokes(transaction, item, adjustments),
  };
  if (credit && transactionPeriod && sub.subscriptionStatus === 'canceled') {
    const canceledAt = subscription.canceled_at;
    if (!timestamp(canceledAt) || !sub.subscriptionUpdatedAt ||
      Date.parse(canceledAt) > Date.parse(sub.subscriptionUpdatedAt)) throw new ReconciliationPending();
    const canceledTime = Date.parse(canceledAt);
    const startsAt = Date.parse(transactionPeriod.periodStartsAt);
    const eventTime = Date.parse(event.occurredAt);
    if (startsAt >= canceledTime || eventTime < startsAt || eventTime > canceledTime) {
      return noop('transaction');
    }
    // A canceled subscription can have no current billing period. Return the historical
    // credited transaction period without substituting it into the provider's calendar.
    return { ...sub, ...snapshot, ...transactionPeriod, paymentState: 'credited', creditSettlement: credit,
      subscriptionCanceledAt: canceledAt };
  }
  if (sub.subscriptionStatus !== 'active' && sub.subscriptionStatus !== 'past_due') {
    // Paddle can clear the calendar on cancellation or pause. A verified
    // reversal can still revoke the exact recorded payment without granting access.
    if (paymentRevoked && (sub.subscriptionStatus === 'canceled' || sub.subscriptionStatus === 'paused')) {
      return { ...sub, ...snapshot, ...revocationEvidence, paymentState: 'revoked' };
    }
    return noop('transaction');
  }
  const canonicalPeriod = billingPeriod(subscription.current_billing_period);
  if (!canonicalPeriod) throw new ReconciliationPending();
  if (origin === 'subscription_recurring' && !transactionPeriod) throw new ReconciliationPending();
  if (!transactionPeriod) {
    if (!timestamp(subscription.first_billed_at)) throw new ReconciliationPending();
    if (Date.parse(canonicalPeriod.periodStartsAt) !== Date.parse(subscription.first_billed_at)) return noop('transaction');
  }
  // Paddle can move the next billing date again after a capture. The current
  // cycle's start identifies the payment that can replace preceding coverage.
  const paidPeriod = transactionPeriod ?? canonicalPeriod;
  const cycleStart = Date.parse(canonicalPeriod.periodStartsAt);
  const paidStart = Date.parse(paidPeriod.periodStartsAt);
  if (paidStart > cycleStart) throw new ReconciliationPending();
  if (origin === 'api' && paidStart === cycleStart && Date.parse(paidPeriod.periodEndsAt) !== Date.parse(canonicalPeriod.periodEndsAt) &&
    (!timestamp(subscription.first_billed_at) || Date.parse(subscription.first_billed_at) !== paidStart)) return noop('transaction');
  return credit
    ? { ...sub, ...snapshot, ...paidPeriod, paymentState: 'credited', creditSettlement: credit }
    : { ...sub, ...snapshot, ...paidPeriod, ...revocationEvidence, paymentState: 'paid', paymentRevoked };
}

interface WebhookDependencies {
  getConfig: () => PaddleSandboxConfig | null;
  read: (config: PaddleSandboxConfig, path: string) => Promise<Entity>;
  rpc: (name: string, parameters: Entity) => Promise<unknown>;
  now: () => number;
}
const defaults: WebhookDependencies = { getConfig: getPaddleSandboxConfig, read: paddleRequest, rpc: paddleRpc, now: Date.now };
const respond = (status: number, code: string) => Response.json({ code }, {
  status, headers: { 'Cache-Control': 'no-store', ...(status === 503 ? { 'Retry-After': '30' } : {}) },
});

interface SignedWebhookDelivery {
  webhookSecret: string;
  read: ProviderRead;
  rpc: WebhookDependencies['rpc'];
  now: WebhookDependencies['now'];
}

async function processVerifiedEvent(event: Notification, dependencies: SignedWebhookDelivery,
  simulatedUpgrade: boolean, permit: ReturnType<typeof sandboxUpgradePermit>) {
  const recorded = asObject(await dependencies.rpc('record_paddle_event', {
    p_event_id: event.id, p_event_type: event.type, p_occurred_at: event.occurredAt, p_entity_id: event.entityId,
  }));
  if (recorded.status === 'duplicate') return respond(200, 'accepted');
  if (recorded.status !== 'pending') return respond(503, 'try_again');
  const snapshot = simulatedUpgrade || permit ? await reconcileUpgrade(event, dependencies.read, permit)
    : await reconcilePaddleEvent(event, dependencies.read);
  const applyRpc = permit ? 'apply_paddle_sandbox_upgrade' : simulatedUpgrade ? 'apply_paddle_upgrade_event' : 'apply_paddle_event';
  const applied = asObject(await dependencies.rpc(applyRpc, { p_event_id: event.id, p_snapshot: snapshot }));
  return applied.status === 'applied' || applied.status === 'duplicate' || applied.status === 'ignored'
    ? respond(200, 'accepted') : respond(503, 'try_again');
}

// Only the loopback runner supplies a durable inbox. No raw payload or signature is queued.
export function upgradeInboxHandlers(permit: NonNullable<ReturnType<typeof sandboxUpgradePermit>>,
  persist: (event: Notification) => void) {
  const dependencies = {
    webhookSecret: permit.webhookSecret, read: (path: string) => paddleRequest({ apiKey: permit.apiKey }, path, { method: 'GET' }),
    rpc: defaults.rpc, now: defaults.now,
  };
  return {
    fetch(request: Request) {
      if (request.method !== 'POST') return respond(405, 'method_not_allowed');
      if (request.url !== paddleQuoteOrigin + '/api/commercial/paddle/webhook') return respond(404, 'not_available');
      return deliverSignedPaddleEvent(request, dependencies, false, permit, persist);
    },
    async process(event: Notification) {
      return (await processVerifiedEvent(event, dependencies, false, permit)).status === 200;
    },
  };
}

async function deliverSignedPaddleEvent(request: Request, dependencies: SignedWebhookDelivery, simulatedUpgrade = false,
  permit: ReturnType<typeof sandboxUpgradePermit> = null, persist?: (event: Notification) => void) {
  const signature = request.headers.get('Paddle-Signature');
  if (!signature) return respond(401, 'invalid_signature');
  try {
    const receivedAt = dependencies.now();
    const raw = await readBody(request);
    if (!validPaddleSignature(signature, raw, dependencies.webhookSecret, receivedAt)) return respond(401, 'invalid_signature');
    const event = notification(raw, permit);
    if ((simulatedUpgrade || permit) && !upgradeEvents.has(event.type)) return respond(200, 'accepted');
    if (permit && persist) {
      persist(event);
      return respond(200, 'accepted');
    }
    return await processVerifiedEvent(event, dependencies, simulatedUpgrade, permit);
  } catch (error) {
    if (error instanceof InvalidNotification) return respond(400, 'invalid_notification');
    if (error instanceof OversizedNotification) return respond(413, 'notification_too_large');
    // Leave the durable event pending on canonical read / DB failures for Paddle redelivery.
    return respond(503, 'try_again');
  }
}

export async function handlePaddleWebhook(request: Request, dependencies = defaults): Promise<Response> {
  if (request.method !== 'POST') return respond(405, 'method_not_allowed');
  const permit = sandboxUpgradePermit();
  if (permit) {
    if (request.url !== paddleQuoteOrigin + '/api/commercial/paddle/webhook') return respond(404, 'not_available');
    return deliverSignedPaddleEvent(request, {
      webhookSecret: permit.webhookSecret, read: path => paddleRequest({ apiKey: permit.apiKey }, path, { method: 'GET' }),
      rpc: dependencies.rpc, now: dependencies.now,
    }, false, permit);
  }
  const config = dependencies.getConfig();
  if (!config) return respond(404, 'not_available');
  return deliverSignedPaddleEvent(request, {
    webhookSecret: config.webhookSecret, read: path => dependencies.read(config, path),
    rpc: dependencies.rpc, now: dependencies.now,
  });
}

/** The upgrade simulator invokes this in-process. The mounted Paddle webhook never uses it. */
export async function handleSimulatedPaddleUpgradeWebhook(
  request: Request, dependencies: SignedWebhookDelivery & { enabled?: () => boolean },
): Promise<Response> {
  if (request.method !== 'POST') return respond(405, 'method_not_allowed');
  if (!(dependencies.enabled ?? paddleUpgradeLaboratoryEnabled)() || dependencies.webhookSecret.length < 32 ||
    request.url !== paddleQuoteOrigin + '/api/commercial/paddle/webhook') return respond(404, 'not_available');
  return deliverSignedPaddleEvent(request, dependencies, true);
}
