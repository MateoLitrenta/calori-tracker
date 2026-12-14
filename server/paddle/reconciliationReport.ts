import { paddleEntityId as isId, paddleObject as object } from './client.ts';
import { paddleChargebackPair, paddleDisputeBlocksRestore, paddleDisputeEvidence } from './disputes.ts';
import { billingPeriod, isReconciledPaddleEvent, matchesTransaction, paymentReversed, singleItem,
  verifiedCapture, verifiedCredit } from './webhooks.ts';

type Entity = Record<string, unknown>;
export interface ReportWindow { from: string; to: string }
export interface LocalPaddleReport {
  account: { userId: string; customerId: string; appUserId: string };
  prices: { internalPriceId: string; priceId: string; productId: string; amountCents: number; currency: string; interval: string }[];
  checkouts: { transactionId: string; internalPriceId: string }[];
  subscriptions: { subscriptionId: string; customerId: string; internalPriceId: string; status: string;
    periodStartsAt: string | null; periodEndsAt: string | null }[];
  payments: { transactionId: string; subscriptionId: string; customerId: string; internalPriceId: string; membershipId: string;
    kind: string; subtotalCents: number | null; taxCents: number | null; creditCents: number | null;
    capturedCents: number | null; supersededAt: string | null }[];
  coverages: { id: string; subscriptionId: string; internalPriceId: string; status: string; periodStartsAt: string; periodEndsAt: string }[];
  disputes?: { transactionId: string; cause: 'chargeback' | 'refund' | 'ambiguous'; chargebackId: string | null;
    reversalId: string | null; restoredAt: string | null; cancelAt: string | null; agreementUpdatedAt: string;
    competingCoverage: boolean }[];
  events: { eventId: string; entityId: string; eventType: string; occurredAt: string; outcome: string | null;
    recoveryOutcome: string | null }[];
  revenueCat: { subscriptionId: string; appUserId: string; internalPriceId: string; syncedAt: string | null; lastError: string | null }[];
}
export interface PaddleReportProvider {
  transactions: Entity[];
  subscriptions: Entity[];
  events: Entity[];
  complete: boolean;
}

const classifications = {
  missing_coverage: 'high',
  invalid_coverage: 'high',
  missing_renewal: 'high',
  credit_mismatch: 'high',
  pending_event: 'medium',
  missing_event: 'medium',
  price_mismatch: 'high',
  period_mismatch: 'high',
  adjustment_unapplied: 'high',
  dispute_pending: 'high',
  chargeback_active: 'high',
  reversal_confirmed: 'medium',
  revocation_other: 'high',
  coverage_potentially_restorable: 'medium',
  coverage_restore_blocked: 'high',
  dispute_evidence_insufficient: 'high',
  ambiguous_binding: 'high',
  revenuecat_mismatch: 'medium',
  provider_unverified: 'medium',
  provider_not_found: 'medium',
  subscription_state_mismatch: 'high',
} as const;
type Code = keyof typeof classifications;
type Recovery = 'review' | 'provider_redelivery' | 'check_existing_recovery' | 'needs_development';
interface Finding { code: Code; severity: 'high' | 'medium'; recovery: Recovery; reference: string | null }

const milliseconds = (value: unknown) => typeof value === 'string' ? Date.parse(value) : NaN;
const sameInstant = (a: unknown, b: unknown) => (a == null && b == null) || milliseconds(a) === milliseconds(b);
const activeAt = (cover: LocalPaddleReport['coverages'][number], now: number) =>
  (cover.status === 'active' || cover.status === 'past_due') &&
  milliseconds(cover.periodStartsAt) <= now && now < milliseconds(cover.periodEndsAt);
const bound = (id: unknown) => ['txn', 'sub', 'adj', 'evt'].some(prefix => isId(id, prefix));

export function validatePaddleReportWindow({ from, to }: ReportWindow) {
  const fmt = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/;
  const start = milliseconds(from), end = milliseconds(to);
  if (![from, to].every(s => typeof s === 'string' && fmt.test(s)) ||
      !(end > start && end - start <= 7 * 24 * 60 * 60 * 1000)) throw new Error('Invalid Paddle report window');
  const scope = { from: new Date(start).toISOString(), to: new Date(end).toISOString() };
  const normalized = (value: string) => value.length === 20 ? value.slice(0, -1) + '.000Z' : value;
  if (normalized(from) !== scope.from || normalized(to) !== scope.to) throw new Error('Invalid Paddle report dates');
  return scope;
}

/** Pure comparison. Requires canonical Sandbox data already scoped to one local synthetic account. */
export function buildPaddleReconciliationReport(local: LocalPaddleReport, provider: PaddleReportProvider, window: ReportWindow,
  observedAt = Date.now()) {
  const scope = validatePaddleReportWindow(window);
  const start = milliseconds(scope.from), end = milliseconds(scope.to);
  const { customerId, appUserId } = local.account;
  if (!isId(customerId, 'ctm')) throw new Error('Invalid Sandbox reporting account');
  const findings = new Map<string, Finding>();
  const confirmedReversals = new Map<string, string>();
  const potentialRestorations = new Set<string>();
  let complete = provider.complete;
  function add(code: Code, id?: unknown, recovery: Recovery = 'review') {
    const reference = bound(id) ? id as string : null;
    findings.set(code + ':' + reference, { code, reference, severity: classifications[code], recovery });
  }
  function unverified(id?: unknown) {
    complete = false;
    add('provider_unverified', id);
  }
  if (!complete) unverified();

  function ownedIndex(values: Entity[], prefix: 'txn' | 'sub') {
    const entries = new Map<string, Entity>();
    const ambiguous = new Set<string>();
    for (const value of values) {
      const id = value.id;
      if (!isId(id, prefix)) { unverified(); continue; }
      if (value.lookup_status === 'not_found') {
        add('provider_not_found', id);
        complete = false;
        continue;
      }
      if (value.customer_id !== customerId || entries.has(id)) {
        entries.delete(id);
        ambiguous.add(id);
        add('ambiguous_binding', id);
        complete = false;
      } else if (!ambiguous.has(id)) entries.set(id, value);
    }
    return entries;
  }
  const transactions = ownedIndex(provider.transactions, 'txn');
  const subscriptions = ownedIndex(provider.subscriptions, 'sub');
  const agreements = new Map(local.subscriptions.map(row => [row.subscriptionId, row]));
  const payments = new Map(local.payments.map(row => [row.transactionId, row]));
  const checkouts = new Map(local.checkouts.map(row => [row.transactionId, row]));
  const coverages = new Map(local.coverages.map(row => [row.id, row]));
  const disputes = new Map(local.disputes?.map(row => [row.transactionId, row]));
  const prices = new Map(local.prices.map(row => [row.internalPriceId, row]));
  const externalPrices = new Map(local.prices.map(row => [row.priceId, row]));
  const sync = new Map(local.revenueCat.map(row => [row.subscriptionId, row]));
  const eventIndex = new Map(local.events.map(row => [row.eventId, row]));
  const ownedReferences = new Set([...transactions.keys(), ...subscriptions.keys()]);

  function priceMatches(row: ReturnType<typeof prices.get>, item: ReturnType<typeof singleItem>) {
    return !!item && !!row && row.priceId === item.priceId && row.productId === item.productId &&
      row.amountCents === item.unitAmountCents && row.currency === item.currency && row.interval === item.interval;
  }

  for (const [id, subscription] of subscriptions) {
    const agreement = agreements.get(id);
    if (!agreement) continue;
    const item = singleItem(subscription.items);
    if (agreement.customerId !== customerId) add('ambiguous_binding', id);
    else if (!priceMatches(prices.get(agreement.internalPriceId), item) ||
      item?.interval !== object(subscription.billing_cycle).interval || subscription.currency_code !== item?.currency) {
      add('price_mismatch', id);
    }
    const calendar = billingPeriod(subscription.current_billing_period);
    if (!calendar && subscription.current_billing_period != null) unverified(id);
    if (!sameInstant(agreement.periodStartsAt, calendar?.periodStartsAt) ||
        !sameInstant(agreement.periodEndsAt, calendar?.periodEndsAt)) add('period_mismatch', id);
    if (agreement.status !== subscription.status) add('subscription_state_mismatch', id);
  }

  for (const [id, transaction] of transactions) {
    const payment = payments.get(id);
    const checkout = checkouts.get(id);
    const subscriptionId = transaction.subscription_id;
    const subscription = isId(subscriptionId, 'sub') ? subscriptions.get(subscriptionId) : undefined;
    const coverage = payment && coverages.get(payment.membershipId);
    const item = singleItem(transaction.items);
    const origin = transaction.origin;

    if (payment && (payment.customerId !== customerId || payment.subscriptionId !== subscriptionId ||
        (coverage && coverage.subscriptionId !== subscriptionId))) {
      add('ambiguous_binding', id);
      continue;
    }
    if (transaction.status !== 'completed') {
      if (coverage && activeAt(coverage, end)) add('invalid_coverage', id);
      continue;
    }
    const boundPrice = payment?.internalPriceId ?? checkout?.internalPriceId;
    if (!item || transaction.currency_code !== item.currency ||
        !priceMatches(boundPrice ? prices.get(boundPrice) : externalPrices.get(item.priceId), item) ||
        (coverage && coverage.internalPriceId !== payment?.internalPriceId)) {
      add('price_mismatch', id);
      continue;
    }
    if ((origin !== 'api' && origin !== 'subscription_recurring') || transaction.collection_mode !== 'automatic' ||
        transaction.discount_id != null || !isId(subscriptionId, 'sub') || !Array.isArray(transaction.adjustments)) {
      unverified(id);
      continue;
    }
    const txAdjustments = transaction.adjustments.map(object);
    const localDispute = disputes.get(id);
    const concernsDispute = localDispute || txAdjustments.some(adjustment => typeof adjustment.action === 'string' &&
      adjustment.action.startsWith('chargeback'));
    if (txAdjustments.some(adjustment => !matchesTransaction(adjustment, transaction))) {
      add('ambiguous_binding', id);
      if (concernsDispute) add('dispute_evidence_insufficient', id);
      unverified(id);
      continue;
    }
    for (const adjustment of txAdjustments) ownedReferences.add(adjustment.id as string);
    const cash = verifiedCapture(transaction, item.unitAmountCents);
    const credit = origin === 'subscription_recurring' ? verifiedCredit(transaction, item) : undefined;
    if (!cash && !credit) {
      if (payment?.kind === 'credit' || Number(object(object(transaction.details).totals).credit) > 0) {
        add('credit_mismatch', id);
      }
      if (coverage && activeAt(coverage, end)) add('invalid_coverage', id);
      unverified(id);
      continue;
    }

    const approvedAdjustments = txAdjustments.filter(adjustment => adjustment.status === 'approved');
    const calendar = billingPeriod(subscription?.current_billing_period);
    const period = billingPeriod(transaction.billing_period) ?? (
      transaction.billing_period == null && origin === 'api' && calendar &&
      sameInstant(calendar.periodStartsAt, subscription?.first_billed_at) ? calendar : undefined
    );
    const refundRevoked = cash && approvedAdjustments.some(adjustment => adjustment.action === 'refund') &&
      fullRefundRevokes(transaction, item, txAdjustments, id);
    if (refundRevoked || localDispute?.cause === 'refund') add('revocation_other', id);
    if (localDispute?.cause === 'ambiguous') add('dispute_evidence_insufficient', id);
    if (concernsDispute) {
      const evidence = paddleDisputeEvidence(transaction, txAdjustments);
      for (const adjustment of evidence.adjustments) {
        if (adjustment.action === 'chargeback' && adjustment.status === 'approved') {
          add('chargeback_active', adjustment.id);
        } else if ((adjustment.action === 'chargeback' && adjustment.status === 'pending_approval') ||
            (adjustment.action === 'chargeback_warning' && ['pending_approval', 'approved'].includes(adjustment.status))) {
          add('dispute_pending', adjustment.id);
        }
      }
      const pair = paddleChargebackPair(evidence);
      if (pair) confirmedReversals.set(id, pair.reversalId);
      const hasReversal = txAdjustments.some(row => row.action === 'chargeback_reverse' ||
        (row.action === 'chargeback' && row.status === 'reversed'));
      if (!evidence.complete || (hasReversal && !pair)) add('dispute_evidence_insufficient', id);
      if (hasReversal || pair) {
        const agreement = agreements.get(subscriptionId);
        const providerChange = object(subscription?.scheduled_change);
        const canceled = agreement?.status === 'canceled' || subscription?.status === 'canceled' ||
          milliseconds(localDispute?.cancelAt) <= observedAt ||
          (providerChange.action === 'cancel' && milliseconds(providerChange.effective_at) <= observedAt);
        const overlappingCancellation = coverage && (milliseconds(localDispute?.cancelAt) < milliseconds(coverage.periodEndsAt) ||
          (providerChange.action === 'cancel' && milliseconds(providerChange.effective_at) < milliseconds(coverage.periodEndsAt)));
        const anotherCoverage = localDispute?.competingCoverage || local.coverages.some(row =>
          row.id !== coverage?.id && ['active', 'past_due'].includes(row.status));
        if (canceled || refundRevoked || coverage?.status === 'cancelled') add('revocation_other', id);
        const blocked = !!credit || (payment !== undefined && payment.kind !== 'cash') || localDispute?.cause === 'refund' ||
          !!payment?.supersededAt || anotherCoverage || canceled || overlappingCancellation ||
          (!!coverage && (milliseconds(coverage.periodEndsAt) <= observedAt ||
            ['cancelled', 'expired'].includes(coverage.status))) ||
          (pair ? paddleDisputeBlocksRestore(evidence) : refundRevoked);
        if (blocked) {
          add('coverage_restore_blocked', id);
        } else if (pair && !localDispute?.restoredAt) {
          if (localDispute?.cause === 'chargeback' && localDispute.chargebackId === pair.chargebackId &&
              localDispute.competingCoverage === false &&
              cash && payment?.kind === 'cash' && agreement?.status === 'active' && subscription?.status === 'active' &&
              calendar && period && coverage?.status === 'refunded' &&
              sameInstant(period.periodStartsAt, coverage.periodStartsAt) &&
              sameInstant(period.periodEndsAt, coverage.periodEndsAt) &&
              sameInstant(calendar.periodStartsAt, coverage.periodStartsAt) &&
              milliseconds(calendar.periodEndsAt) > observedAt &&
              milliseconds(subscription.updated_at) >= milliseconds(localDispute.agreementUpdatedAt) &&
              (providerChange.action !== 'cancel' || Number.isFinite(milliseconds(providerChange.effective_at))) &&
              milliseconds(coverage.periodStartsAt) <= observedAt && observedAt < milliseconds(coverage.periodEndsAt)) {
            potentialRestorations.add(id);
          } else {
            add('dispute_evidence_insufficient', id);
          }
        }
      }
    }
    let reversed = false;
    try { reversed = cash && paymentReversed(transaction, item, txAdjustments); }
    catch { unverified(id); continue; }
    if (credit && approvedAdjustments.some(adj => ['refund', 'chargeback', 'credit_reverse'].includes(String(adj.action)))) {
      add('credit_mismatch', id, 'needs_development');
      unverified(id);
      continue;
    }
    if (reversed && coverage && coverage.status !== 'refunded') {
      const affected = approvedAdjustments.filter(adj => adj.action === 'refund' || adj.action === 'chargeback');
      for (const adjustment of affected) add('adjustment_unapplied', adjustment.id, 'check_existing_recovery');
      if (activeAt(coverage, end)) add('invalid_coverage', id);
    }
    if (payment && (credit ? payment.kind !== 'credit' || payment.subtotalCents !== credit.subtotalCents ||
        payment.taxCents !== credit.taxCents || payment.creditCents !== credit.creditCents || payment.capturedCents !== 0
      : payment.kind !== 'cash')) add('credit_mismatch', id);

    if (!period) { unverified(id); continue; }
    if (coverage && (!sameInstant(coverage.periodStartsAt, period.periodStartsAt) ||
        !sameInstant(coverage.periodEndsAt, period.periodEndsAt))) add('period_mismatch', id);

    if (!coverage && (!reversed || payment)) {
      const expected = origin === 'api' ? checkouts.has(id) : agreements.has(subscriptionId);
      if (!expected) add('ambiguous_binding', id);
      if (credit) add('credit_mismatch', id, 'check_existing_recovery');
      add(origin === 'subscription_recurring' ? 'missing_renewal' : 'missing_coverage', id,
        origin === 'subscription_recurring' && expected ? 'check_existing_recovery' : 'review');
    }
    if (coverage && activeAt(coverage, end) && (payment?.supersededAt && milliseconds(payment.supersededAt) <= end ||
        (subscription?.status === 'canceled' && milliseconds(subscription.canceled_at) <= end))) {
      add('invalid_coverage', id);
    }
  }

  function fullRefundRevokes(transaction: Entity, item: NonNullable<ReturnType<typeof singleItem>>,
    adjustments: Entity[], id: string) {
    try {
      return paymentReversed(transaction, item, adjustments.filter(adjustment => adjustment.action === 'refund'));
    } catch {
      unverified(id);
      return false;
    }
  }

  const byCoverage = new Map(local.payments.map(row => [row.membershipId, row]));
  for (const coverage of local.coverages) {
    const payment = byCoverage.get(coverage.id);
    if (!payment) {
      add('invalid_coverage', coverage.subscriptionId);
      continue;
    }
    if (!transactions.has(payment.transactionId)) unverified(payment.transactionId);

    if (activeAt(coverage, end) && agreements.get(coverage.subscriptionId)?.status === 'active') {
      const link = sync.get(coverage.subscriptionId);
      if (!link?.syncedAt || link.lastError || link.appUserId !== appUserId ||
          link.internalPriceId !== coverage.internalPriceId) add('revenuecat_mismatch', coverage.subscriptionId);
    }
  }
  for (const payment of local.payments) {
    if (!coverages.has(payment.membershipId)) add('invalid_coverage', payment.transactionId);
    if (!transactions.has(payment.transactionId)) unverified(payment.transactionId);
  }

  function reportPending(event: LocalPaddleReport['events'][number]) {
    if (event.outcome !== null || event.recoveryOutcome === 'applied') return;
    const tx = transactions.get(event.entityId);
    const item = singleItem(tx?.items);
    const creditMayRecover = event.eventType === 'transaction.completed' && !!tx && !!item &&
      tx.status === 'completed' && tx.origin === 'subscription_recurring' && !!verifiedCredit(tx, item);
    add('pending_event', event.eventId, creditMayRecover ? 'check_existing_recovery' : 'provider_redelivery');
  }
  for (const event of local.events) reportPending(event);
  const seenEvents = new Map<string, string>();
  const ambiguousEvents = new Set<string>();
  for (const event of provider.events) {
    const id = event.event_id;
    const data = object(event.data);
    const time = milliseconds(event.occurred_at);
    if (!isId(id, 'evt') || typeof event.event_type !== 'string' || !isReconciledPaddleEvent(event.event_type) ||
        !(time >= start && time < end) || typeof data.id !== 'string' || !bound(data.id) ||
        (data.customer_id !== customerId && !ownedReferences.has(data.id)) || ambiguousEvents.has(id)) continue;
    if (data.customer_id !== undefined && data.customer_id !== customerId) {
      add('ambiguous_binding', id);
      ambiguousEvents.add(id);
      findings.delete('missing_event:' + id);
      complete = false;
      continue;
    }
    const identity = [event.event_type, data.id, time].join('/');
    const prior = seenEvents.get(id);
    if (prior !== undefined && prior !== identity) {
      add('ambiguous_binding', id);
      ambiguousEvents.add(id);
      findings.delete('missing_event:' + id);
      complete = false;
      continue;
    }
    seenEvents.set(id, identity);
    const recorded = eventIndex.get(id);
    if (!recorded) add('missing_event', id, 'provider_redelivery');
    else if (recorded.entityId !== data.id || recorded.eventType !== event.event_type ||
        milliseconds(recorded.occurredAt) !== time) {
      add('ambiguous_binding', id);
      complete = false;
    }
  }

  for (const [id, reversalId] of confirmedReversals) {
    if (complete) add('reversal_confirmed', reversalId);
    else add('dispute_evidence_insufficient', id);
  }
  if (complete) for (const id of potentialRestorations) add('coverage_potentially_restorable', id);
  return {
    schemaVersion: 1, scope, complete,
    findings: [...findings.values()].sort((a, b) =>
      Number(b.severity === 'high') - Number(a.severity === 'high') ||
      a.code.localeCompare(b.code) || (a.reference ?? '').localeCompare(b.reference ?? '')),
  };
}
