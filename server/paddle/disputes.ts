import { paddleEntityId as isId, paddleObject as object } from './client.ts';

type Entity = Record<string, unknown>;
const actions = ['chargeback', 'chargeback_reverse', 'chargeback_warning', 'chargeback_warning_reverse',
  'refund', 'credit', 'credit_reverse'] as const;
const statuses = ['pending_approval', 'approved', 'rejected', 'reversed'] as const;
const maxAdjustments = 100;
type Action = typeof actions[number];
type Status = typeof statuses[number];
type Money = { subtotalCents: number; taxCents: number; totalCents: number };
type PaidLine = Money & { lineId: string };
type Adjustment = { id: string; action: Action; status: Status; createdAt: string | null; updatedAt: string | null;
  lineId: string | null; subtotalCents: number | null; taxCents: number | null; totalCents: number | null };
export type PaddleDisputeEvidence = { complete: boolean; payment: PaidLine | null; adjustments: Adjustment[] };

export const paddleTimestamp = (value: unknown): value is string => typeof value === 'string' &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));

export function paddleTimestampNanos(value: string) {
  const fraction = /\.(\d{1,9})(?:Z|[+-]\d\d:\d\d)$/.exec(value)?.[1] ?? '';
  return BigInt(Date.parse(value)) * 1_000_000n + BigInt(fraction.padEnd(9, '0').slice(3));
}

export function samePaddleInstant(a: unknown, b: unknown) {
  return paddleTimestamp(a) && paddleTimestamp(b) && paddleTimestampNanos(a) === paddleTimestampNanos(b);
}

export function matchesTransaction(adjustment: Entity, transaction: Entity, adjustmentId?: string): adjustment is Entity & { id: string } {
  return isId(adjustment.id, 'adj') && (!adjustmentId || adjustment.id === adjustmentId) &&
    adjustment.transaction_id === transaction.id && adjustment.subscription_id === transaction.subscription_id &&
    adjustment.customer_id === transaction.customer_id && adjustment.currency_code === transaction.currency_code;
}

function member<T extends string>(choices: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && choices.some(choice => choice === value);
}

function integer(value: unknown) {
  return typeof value === 'string' && /^-?\d{1,12}$/.test(value) ? Number(value) : NaN;
}

function signedMoney(value: unknown, allowNegative: boolean): Money | null {
  const { subtotal, tax, total } = object(value);
  const subtotalCents = integer(subtotal), taxCents = integer(tax), totalCents = integer(total);
  const coherentSign = (subtotalCents >= 0 && taxCents >= 0) || (allowNegative && subtotalCents <= 0 && taxCents <= 0);
  return coherentSign && subtotalCents + taxCents === totalCents ? { subtotalCents, taxCents, totalCents } : null;
}

function sameMoney(a: Money, b: Money) {
  return a.subtotalCents === b.subtotalCents && a.taxCents === b.taxCents && a.totalCents === b.totalCents;
}

function readPaidLine(transaction: Entity): PaidLine | null {
  const { line_items: lines, totals: rawTotals } = object(transaction.details);
  const line = object(Array.isArray(lines) && lines.length === 1 ? lines[0] : undefined);
  const item = object(Array.isArray(transaction.items) && transaction.items.length === 1 ? transaction.items[0] : undefined);
  const totals = object(rawTotals), money = signedMoney(line.totals, false);
  if (!money || money.totalCents <= 0 || !isId(line.id, 'txnitm') || line.quantity !== 1 ||
      !isId(line.price_id, 'pri') || object(item.price).id !== line.price_id || item.quantity !== 1 ||
      transaction.currency_code !== 'USD' || totals.currency_code !== transaction.currency_code ||
      money.totalCents !== integer(totals.grand_total) || money.taxCents !== integer(totals.grand_total_tax)) return null;
  return { lineId: line.id, ...money };
}

function adjustmentMoney(adjustment: Entity, action: Action, line: PaidLine | null): PaidLine | null {
  if (!line || object(adjustment.totals).currency_code !== adjustment.currency_code) return null;
  const allowNegative = action.endsWith('_reverse');
  const money = signedMoney(adjustment.totals, allowNegative);
  if (!money) return null;
  const magnitude = { subtotalCents: Math.abs(money.subtotalCents), taxCents: Math.abs(money.taxCents), totalCents: Math.abs(money.totalCents) };
  if (magnitude.subtotalCents > line.subtotalCents || magnitude.taxCents > line.taxCents) return null;
  const items = adjustment.items;
  if (Array.isArray(items) && items.length === 1) {
    const entry = object(items[0]), lineMoney = signedMoney(entry.totals, allowNegative);
    if (entry.item_id !== line.lineId || !lineMoney || !sameMoney(money, lineMoney)) return null;
  } else if (adjustment.type !== 'full' || !sameMoney(magnitude, line) ||
      (items != null && (!Array.isArray(items) || items.length !== 0))) return null;
  return { lineId: line.lineId, ...magnitude };
}

/** Project only the bounded, owned financial evidence from Paddle's transaction detail. */
export function paddleDisputeEvidence(transaction: Entity, rawAdjustments: unknown): PaddleDisputeEvidence {
  const payment = readPaidLine(transaction);
  const evidence: PaddleDisputeEvidence = { complete: payment !== null, payment, adjustments: [] };
  if (!Array.isArray(rawAdjustments) || rawAdjustments.length > maxAdjustments ||
      !isId(transaction.id, 'txn') || !isId(transaction.customer_id, 'ctm') || !isId(transaction.subscription_id, 'sub')) {
    return { ...evidence, complete: false };
  }
  const seen = new Set<string>();
  for (const value of rawAdjustments) {
    const row = object(value);
    if (!matchesTransaction(row, transaction) || !member(actions, row.action) || !member(statuses, row.status) || seen.has(row.id)) {
      evidence.complete = false;
      continue;
    }
    seen.add(row.id);
    if (!paddleTimestamp(row.updated_at)) {
      evidence.complete = false;
      continue;
    }
    const updatedAt = row.updated_at;
    const createdAt = paddleTimestamp(row.created_at) && Date.parse(updatedAt) >= Date.parse(row.created_at) ? row.created_at : null;
    const money = adjustmentMoney(row, row.action, payment);
    if (!createdAt || (!money && row.status !== 'rejected')) {
      evidence.complete = false;
    }
    evidence.adjustments.push({ id: row.id, action: row.action, status: row.status, createdAt, updatedAt,
      lineId: money?.lineId ?? null, subtotalCents: money?.subtotalCents ?? null,
      taxCents: money?.taxCents ?? null, totalCents: money?.totalCents ?? null });
  }
  return evidence;
}

/** Paddle marks the original reversed, but documents no original-adjustment ID on the reversal. */
export function paddleChargebackPair(evidence: PaddleDisputeEvidence) {
  const { payment, adjustments } = evidence;
  if (!evidence.complete || !payment) return undefined;
  const original = adjustments.filter(row => row.action === 'chargeback' && row.status !== 'rejected');
  const reversals = adjustments.filter(row => row.action === 'chargeback_reverse' && row.status !== 'rejected');
  if (original.length !== 1 || reversals.length !== 1) return undefined;
  const [chargeback] = original, [reversal] = reversals;
  if (chargeback.status !== 'reversed' || reversal.status !== 'approved' || !chargeback.createdAt || !reversal.createdAt ||
      Date.parse(reversal.createdAt) < Date.parse(chargeback.createdAt) ||
      ![chargeback, reversal].every(row => row.lineId === payment.lineId && row.subtotalCents === payment.subtotalCents &&
        row.taxCents === payment.taxCents && row.totalCents === payment.totalCents)) return undefined;
  return { chargebackId: chargeback.id, reversalId: reversal.id };
}

export function paddleDisputeBlocksRestore(evidence: PaddleDisputeEvidence) {
  const pair = paddleChargebackPair(evidence);
  return !pair || evidence.adjustments.some(row => row.id !== pair.chargebackId && row.id !== pair.reversalId &&
    row.status !== 'rejected' && !(row.action === 'chargeback_warning' && row.status === 'pending_approval'));
}
