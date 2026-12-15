import { createHmac, timingSafeEqual } from 'node:crypto';
import { sameCommercialOffer } from '../../src/lib/commercialOffers.ts';
import type { BillingPeriod, CommercialPrice } from '../../src/types/commercial.ts';
import type { CommercialStatus } from '../../src/types/commercialUsage.ts';
import type {
  CommercialQuote, CommercialQuoteMoney, CommercialQuotePlan, CommercialQuotePreviewSource,
  CommercialQuoteQuota, CommercialQuoteSelection, CommercialQuoteTransition,
} from '../../src/types/commercialQuote.ts';
import { paddleEntityId as isId, paddleObject as object } from './client.ts';
import { paddleTimestamp, paddleTimestampNanos, samePaddleInstant as sameInstant } from './disputes.ts';
import { billingPeriod, singleItem } from './webhooks.ts';

type Entity = Record<string, unknown>;
type PaidPlan = 'pro' | 'ultra';
interface PriceBinding {
  productId: string;
  priceId: string;
  internalPriceId: string;
  plan: PaidPlan;
  interval: BillingPeriod;
  currency: 'USD';
  market: 'GLOBAL';
  amountCents: number;
  version: number;
  effectiveFrom: string;
}

export interface PaddleQuoteBinding {
  ownerId: string;
  environment: 'sandbox';
  subscriptionId: string | null;
  customerId: string | null;
  membershipId: string | null;
  periodStartsAt: string | null;
  periodEndsAt: string | null;
  billingPeriodStartsAt: string | null;
  billingPeriodEndsAt: string | null;
  providerUpdatedAt: string | null;
  historical: PriceBinding | null;
  source: PriceBinding | null;
  target: PriceBinding | null;
}

export interface PaddleQuotePreviewRequest {
  method: 'PATCH';
  path: `/subscriptions/${string}/preview`;
  body: {
    items: [{ price_id: string; quantity: 1 }];
    proration_billing_mode: 'prorated_immediately';
    on_payment_failure: 'prevent_change';
  };
}

// These fields describe the operation the provider actually sent. A transport
// must attach them locally, outside the response body returned by Paddle.
interface PaddleQuotePreviewResponse extends Pick<PaddleQuotePreviewRequest, 'method' | 'path'> {
  environment: 'sandbox';
  data: unknown;
}

export interface PaddleQuoteProvider {
  source: CommercialQuotePreviewSource;
  readSubscription: (id: string) => Promise<unknown>;
  previewSubscription: (id: string, preview: PaddleQuotePreviewRequest) => Promise<PaddleQuotePreviewResponse>;
}

const quoteTtlMs = 120_000;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const bucketNames = ['daily', 'monthly', 'photoDaily', 'audioDaily'] as const;
const natural = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const validUuid = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);

function priceBinding(value: unknown): PriceBinding | null {
  const { productId, priceId, internalPriceId, plan, interval, currency, market, amountCents, version, effectiveFrom } = object(value);
  if (!isId(productId, 'pro') || !isId(priceId, 'pri') || (plan !== 'pro' && plan !== 'ultra') ||
    (interval !== 'month' && interval !== 'year') || currency !== 'USD' || market !== 'GLOBAL' ||
    !natural(amountCents) || amountCents < 1 || amountCents > 999_999_999_999 || !natural(version) || version < 1 ||
    typeof internalPriceId !== 'string' || internalPriceId.length === 0 || internalPriceId.length > 96 ||
    !paddleTimestamp(effectiveFrom)) return null;
  return { productId, priceId, internalPriceId, plan, interval, currency, market, amountCents, version, effectiveFrom };
}

export function readPaddleQuoteBinding(value: unknown): PaddleQuoteBinding | null {
  const context = object(value);
  const { ownerId, environment, subscriptionId, customerId, membershipId, periodStartsAt, periodEndsAt, providerUpdatedAt } = context;
  if (context.status !== 'eligible' || environment !== 'sandbox' || !validUuid(ownerId)) return null;
  const source = priceBinding(context.source), target = priceBinding(context.target);
  if ((!source && context.source !== null) || (!target && context.target !== null)) return null;
  // 013 only returns paid coverage whose dates exactly match the stored provider cycle.
  // A partial 015 response cannot use that older contract.
  const hasBillingCycle = ['billingPeriodStartsAt', 'billingPeriodEndsAt', 'historical'].some(key => Object.hasOwn(context, key));
  const billingPeriodStartsAt = hasBillingCycle ? context.billingPeriodStartsAt : periodStartsAt;
  const billingPeriodEndsAt = hasBillingCycle ? context.billingPeriodEndsAt : periodEndsAt;
  const historical = hasBillingCycle ? priceBinding(context.historical) : source;
  if (source) {
    if (!isId(subscriptionId, 'sub') || !isId(customerId, 'ctm') || !validUuid(membershipId) ||
      !paddleTimestamp(periodStartsAt) || !paddleTimestamp(periodEndsAt) || !paddleTimestamp(providerUpdatedAt) ||
      !paddleTimestamp(billingPeriodStartsAt) || !paddleTimestamp(billingPeriodEndsAt) || !historical ||
      paddleTimestampNanos(periodStartsAt) >= paddleTimestampNanos(periodEndsAt) ||
      paddleTimestampNanos(billingPeriodStartsAt) > paddleTimestampNanos(periodStartsAt) ||
      !sameInstant(billingPeriodEndsAt, periodEndsAt) || historical.interval !== source.interval) return null;
    const aligned = sameInstant(billingPeriodStartsAt, periodStartsAt);
    if (aligned ? !samePriceVersion(historical, source) : source.plan !== 'ultra' || historical.plan !== 'pro') return null;
    return { ownerId, environment, subscriptionId, customerId, membershipId, periodStartsAt, periodEndsAt,
      billingPeriodStartsAt, billingPeriodEndsAt, providerUpdatedAt, historical, source, target };
  }
  if (subscriptionId !== null || membershipId !== null || periodStartsAt !== null || periodEndsAt !== null ||
    billingPeriodStartsAt !== null || billingPeriodEndsAt !== null || (hasBillingCycle && context.historical !== null) ||
    providerUpdatedAt !== null || (customerId !== null && !isId(customerId, 'ctm'))) return null;
  return { ownerId, environment, subscriptionId, customerId, membershipId, periodStartsAt, periodEndsAt,
    billingPeriodStartsAt, billingPeriodEndsAt, providerUpdatedAt, historical: null, source, target };
}

function publicPrice(binding: PriceBinding): CommercialPrice {
  const { internalPriceId: id, plan, interval: billingPeriod, currency, market, amountCents, version, effectiveFrom } = binding;
  return { id, plan, billingPeriod, currency, market, amountCents, version, effectiveFrom };
}

function samePriceVersion(a: PriceBinding, b: PriceBinding) {
  return a.internalPriceId === b.internalPriceId && a.priceId === b.priceId && a.productId === b.productId &&
    a.version === b.version && sameInstant(a.effectiveFrom, b.effectiveFrom) &&
    sameCommercialOffer(publicPrice(a), publicPrice(b));
}

function targetOffer(binding: PriceBinding | null, selection: CommercialQuoteSelection, prices: CommercialPrice[], now: number) {
  if (selection.plan === 'free') return binding === null ? null : undefined;
  if (!binding || Date.parse(binding.effectiveFrom) > now || binding.plan !== selection.plan || binding.interval !== selection.interval) return undefined;
  const price = publicPrice(binding);
  const matches = prices.filter(candidate => candidate.plan === price.plan && candidate.billingPeriod === price.billingPeriod &&
    candidate.market === price.market && candidate.currency === price.currency);
  if (matches.length !== 1) return undefined;
  const [offer] = matches;
  return offer.id === price.id && offer.version === price.version && sameInstant(offer.effectiveFrom, price.effectiveFrom) &&
    sameCommercialOffer(offer, price) ? price : undefined;
}

function policy(current: CommercialQuotePlan, target: CommercialQuotePlan): CommercialQuoteTransition | null {
  if (current.plan === target.plan && current.interval === target.interval) return null;
  if (current.plan === 'free') return 'purchase';
  if (target.plan === 'free') return 'cancel';
  if (current.plan === target.plan) return 'interval_change';
  if (current.interval !== target.interval) return 'plan_and_interval';
  return current.plan === 'pro' && target.plan === 'ultra' ? 'upgrade' : 'downgrade';
}

function verifiedBillingCycle(value: Entity, binding: PaddleQuoteBinding, price: PriceBinding,
  subscriptionId: unknown, verifiedUpdatedAt: unknown) {
  const item = singleItem(value.items), cycle = object(value.billing_cycle);
  const period = billingPeriod(value.current_billing_period);
  const renewal = value.next_billed_at;
  if (period && paddleTimestamp(renewal) && subscriptionId === binding.subscriptionId && value.customer_id === binding.customerId &&
    value.status === 'active' && value.currency_code === price.currency && value.collection_mode === 'automatic' &&
    value.scheduled_change === null && value.discount === null && cycle.interval === price.interval && cycle.frequency === 1 &&
    paddleTimestamp(value.updated_at) && paddleTimestamp(verifiedUpdatedAt) &&
    paddleTimestampNanos(value.updated_at) >= paddleTimestampNanos(verifiedUpdatedAt) &&
    sameInstant(period.periodStartsAt, binding.billingPeriodStartsAt) && sameInstant(period.periodEndsAt, binding.billingPeriodEndsAt) &&
    sameInstant(renewal, period.periodEndsAt) && sameInstant(renewal, binding.periodEndsAt) &&
    item?.priceId === price.priceId && item.productId === price.productId && item.interval === price.interval &&
    item.unitAmountCents === price.amountCents) {
    return { startsAt: period.periodStartsAt, endsAt: period.periodEndsAt, renewsAt: renewal };
  }
  return null;
}

function currencyAmount(value: unknown, signed = false) {
  if (typeof value !== 'string' || !(signed ? /^-?\d{1,12}$/ : /^\d{1,12}$/).test(value)) return null;
  return Number(value);
}

function summaryAmount(value: unknown, signed = false) {
  const item = object(value);
  return item.currency_code === 'USD' ? currencyAmount(item.amount, signed) : null;
}

function signedLineTotals(value: unknown, expectedPrice: string, originalPrice?: string) {
  if (!Array.isArray(value) || value.length === 0 || value.length > (originalPrice ? 2 : 1)) return null;
  const lines = new Map<string, { subtotal: number; tax: number; total: number }>();
  for (const entry of value) {
    const line = object(entry), priceId = line.price_id;
    if (!isId(priceId, 'pri') || lines.has(priceId)) return null;
    const quantity = priceId === expectedPrice ? 1 : priceId === originalPrice ? -1 : 0;
    if (quantity === 0 || line.quantity !== quantity) return null;
    const amounts = object(line.totals);
    const subtotal = currencyAmount(amounts.subtotal, quantity === -1);
    const tax = currencyAmount(amounts.tax, quantity === -1);
    const total = currencyAmount(amounts.total, quantity === -1);
    if (subtotal === null || tax === null || total === null || currencyAmount(amounts.discount) !== 0 ||
      subtotal * quantity < 0 || tax * quantity < 0 || subtotal + tax !== total) return null;
    lines.set(priceId, { subtotal, tax, total });
  }
  const charge = lines.get(expectedPrice);
  if (!charge) return null;
  const credit = originalPrice ? lines.get(originalPrice) : undefined;
  return {
    subtotal: charge.subtotal + (credit?.subtotal ?? 0), tax: charge.tax + (credit?.tax ?? 0),
    charge: charge.total, credit: credit?.total ?? 0,
    split: { newSubtotalCents: charge.subtotal, newTaxCents: charge.tax,
      oldSubtotalCents: Math.abs(credit?.subtotal ?? 0), oldTaxCents: Math.abs(credit?.tax ?? 0) },
  };
}

function transactionTotals(value: unknown, expectedPrice: string, originalPrice?: string) {
  const transaction = object(value), details = object(transaction.details), totals = object(details.totals);
  const period = billingPeriod(transaction.billing_period);
  const lines = signedLineTotals(details.line_items, expectedPrice, originalPrice);
  if (!period || !lines || totals.currency_code !== 'USD') return null;
  const subtotal = currencyAmount(totals.subtotal), tax = currencyAmount(totals.tax);
  const total = currencyAmount(totals.total), existingCredit = currencyAmount(totals.credit);
  const grandTotal = currencyAmount(totals.grand_total), netTax = currencyAmount(totals.grand_total_tax);
  if (subtotal === null || tax === null || total === null || existingCredit === null || grandTotal === null || netTax === null ||
    currencyAmount(totals.discount) !== 0 || currencyAmount(totals.credit_to_balance) !== 0 ||
    lines.subtotal !== subtotal || lines.tax !== tax || subtotal + tax !== total ||
    total - existingCredit !== grandTotal || currencyAmount(totals.balance) !== grandTotal ||
    netTax > tax || netTax > grandTotal || (existingCredit === 0 && netTax !== tax)) return null;
  return { split: lines.split, period, total, due: grandTotal, existingCredit, netTax, lineCharge: lines.charge, lineCredit: lines.credit };
}

function previewAmounts(preview: Entity, canonical: Entity, source: PriceBinding, target: PriceBinding,
  binding: PaddleQuoteBinding, now: number) {
  const identity = Object.hasOwn(preview, 'id') ? preview.id : canonical.id;
  const cycle = verifiedBillingCycle(preview, binding, target, identity, canonical.updated_at);
  if (!cycle) return null;
  const immediate = transactionTotals(preview.immediate_transaction, target.priceId, source.priceId);
  const next = transactionTotals(preview.next_transaction, target.priceId);
  const summary = object(preview.update_summary);
  const credit = summaryAmount(summary.credit, true), charge = summaryAmount(summary.charge);
  const result = summaryAmount(summary.result);
  if (!immediate || !next || credit === null || charge === null || credit > 0 || charge <= 0 ||
    credit !== immediate.lineCredit || charge !== immediate.lineCharge ||
    object(summary.result).action !== 'charge' || result !== charge + credit || result !== immediate.total ||
    !sameInstant(immediate.period.periodEndsAt, cycle.endsAt) ||
    Date.parse(immediate.period.periodStartsAt) < Date.parse(binding.periodStartsAt ?? '') ||
    Math.abs(Date.parse(immediate.period.periodStartsAt) - now) > quoteTtlMs ||
    !sameInstant(next.period.periodStartsAt, cycle.renewsAt)) return null;
  return {
    money: {
      remainingTimeCreditCents: Math.abs(credit), newProratedChargeCents: charge,
      taxCents: immediate.netTax, existingCreditCents: immediate.existingCredit,
      dueTodayCents: immediate.due, nextChargeCents: next.due,
    },
    split: immediate.split, effectiveAt: immediate.period.periodStartsAt,
    renewsAt: next.period.periodStartsAt,
    nextPeriodEndsAt: next.period.periodEndsAt,
  };
}

const emptyAmounts: CommercialQuoteMoney = {
  remainingTimeCreditCents: null, newProratedChargeCents: null, taxCents: null,
  existingCreditCents: null, dueTodayCents: null, nextChargeCents: null,
};

const authenticatedDigest = (secret: string, input: unknown) =>
  createHmac('sha256', secret).update(JSON.stringify(input)).digest('base64url');

function signQuote(secret: string, expiresAt: number, scope: unknown) {
  const fingerprint = authenticatedDigest(secret, ['calori:paddle:quote:terms:v1', scope]);
  const signature = authenticatedDigest(secret, ['calori:paddle:quote:signature:v1', expiresAt, fingerprint]);
  return `v1.${expiresAt}.${fingerprint}.${signature}`;
}

function parseSignedQuote(token: string, secret: string) {
  const match = /^v1\.([1-9]\d{0,14})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return null;
  const [, expiry, fingerprint, signature] = match, expiresAt = Number(expiry);
  const expected = authenticatedDigest(secret, ['calori:paddle:quote:signature:v1', expiresAt, fingerprint]);
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected)) ? { expiresAt, fingerprint } : null;
}

export function verifiedPaddleQuoteExpiry(token: string, secret: string) {
  return parseSignedQuote(token, secret)?.expiresAt ?? null;
}

/** Compare the accepted token against terms fetched again for the same authenticated request. */
export function verifyPaddleQuoteToken(token: string, currentToken: string, secret: string, now: number) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32 || !natural(now)) return 'invalid';
  const accepted = parseSignedQuote(token, secret), current = parseSignedQuote(currentToken, secret);
  if (!accepted || !current) return 'invalid';
  if (now >= accepted.expiresAt || now >= current.expiresAt) return 'expired';
  return timingSafeEqual(Buffer.from(accepted.fingerprint), Buffer.from(current.fingerprint)) ? 'valid' : 'changed';
}

export async function buildPaddleQuote({
  ownerId, selection, status, binding, now, secret, provider, onVerifiedPreview,
}: {
  ownerId: string;
  selection: CommercialQuoteSelection;
  status: CommercialStatus;
  binding: PaddleQuoteBinding | null;
  now: number;
  secret: string;
  provider: PaddleQuoteProvider;
  onVerifiedPreview?: (split: NonNullable<ReturnType<typeof previewAmounts>>['split'], metadata: unknown) => void;
}): Promise<CommercialQuote> {
  if (!status.enabled || (binding && (binding.ownerId !== ownerId || binding.environment !== 'sandbox')) || !natural(now)) {
    return { status: 'unavailable', reason: 'not_eligible' };
  }
  const { entitlements, usage } = status;
  const subscription = entitlements.subscription;
  const currentPlan = entitlements.catalog.find(plan => plan.plan === entitlements.plan);
  const targetPlan = entitlements.catalog.find(plan => plan.plan === selection.plan);
  if (!currentPlan || !targetPlan) return { status: 'unavailable', reason: 'not_eligible' };
  const currentInterval = currentPlan.plan === 'free' ? null : subscription?.billingPeriod ?? null;
  if (currentPlan.plan === selection.plan && currentInterval === selection.interval) {
    return { status: 'unavailable', reason: 'same_selection' };
  }
  if (!binding) return { status: 'unavailable', reason: 'not_eligible' };
  const targetPrice = targetOffer(binding.target, selection, entitlements.prices, now);
  if (targetPrice === undefined) return { status: 'unavailable', reason: 'not_eligible' };
  const original = binding.source, offer = binding.target;
  const paidEnd = binding.periodEndsAt ? Date.parse(binding.periodEndsAt) : null;
  if (original) {
    if (!subscription || subscription.source !== 'web' || subscription.status !== 'active' || !subscription.autoRenew ||
      subscription.cancelAtPeriodEnd || subscription.id !== binding.membershipId || subscription.plan !== original.plan ||
      subscription.plan !== currentPlan.plan || subscription.billingPeriod !== original.interval ||
      subscription.priceId !== original.internalPriceId || Date.parse(original.effectiveFrom) > now ||
      !sameInstant(subscription.periodStartsAt, binding.periodStartsAt) || !sameInstant(subscription.periodEndsAt, binding.periodEndsAt) ||
      Date.parse(subscription.periodStartsAt) > now || paidEnd === null || paidEnd <= now ||
      (offer !== null && offer.priceId === original.priceId)) return { status: 'unavailable', reason: 'not_eligible' };
  } else if (entitlements.plan !== 'free' ||
    (subscription && !['expired', 'cancelled', 'refunded'].includes(subscription.status))) {
    return { status: 'unavailable', reason: 'not_eligible' };
  }

  const current = { ...currentPlan, interval: currentInterval, price: original && publicPrice(original) };
  const target = { ...targetPlan, interval: selection.interval, price: targetPrice };
  const transition = policy(current, target);
  if (!transition) return { status: 'unavailable', reason: 'same_selection' };
  const quota = Object.fromEntries(bucketNames.map(name => [name, {
    used: usage[name].used, currentLimit: current.limits[name], projectedLimit: target.limits[name],
    projectedRemaining: Math.max(0, target.limits[name] - usage[name].used),
  }])) as CommercialQuoteQuota;
  const expiresAt = Math.min(now + quoteTtlMs, paidEnd ?? Infinity);
  const expiresDate = new Date(expiresAt);
  if (!Number.isFinite(expiresDate.getTime())) return { status: 'unavailable', reason: 'review_required' };
  try {
    let canonical: Entity | null = null;
    let billingCycle: ReturnType<typeof verifiedBillingCycle> = null;
    const subscriptionId = binding.subscriptionId;
    if (subscriptionId && original) {
      canonical = object(await provider.readSubscription(subscriptionId));
      billingCycle = verifiedBillingCycle(canonical, binding, original, canonical.id, binding.providerUpdatedAt);
      if (!billingCycle) return { status: 'unavailable', reason: 'not_eligible' };
    }
    const coverage = binding.periodStartsAt && binding.periodEndsAt
      ? { startsAt: binding.periodStartsAt, endsAt: binding.periodEndsAt } : null;
    const common = { transition, current, target, currency: 'USD' as const, expiresAt: expiresDate.toISOString(), quota,
      coverage, billingCycle, historicalPrice: binding.historical && publicPrice(binding.historical) };
    if (transition !== 'upgrade') {
      return {
        ...common, status: 'projection', source: 'policy', quoteToken: null,
        money: { ...emptyAmounts, dueTodayCents: transition === 'purchase' ? null : 0 },
        effectiveAt: billingCycle?.renewsAt ?? null, renewsAt: transition === 'cancel' ? null : billingCycle?.renewsAt ?? null,
      };
    }
    if (!subscriptionId || !original || !offer || !canonical || Buffer.byteLength(secret) < 32 ||
      (provider.source !== 'paddle_preview' && provider.source !== 'paddle_simulated')) {
      return { status: 'unavailable', reason: 'review_required' };
    }
    const previewPath = `/subscriptions/${subscriptionId}/preview` as const;
    const result = await provider.previewSubscription(subscriptionId, {
      method: 'PATCH',
      path: previewPath,
      body: {
        items: [{ price_id: offer.priceId, quantity: 1 }],
        proration_billing_mode: 'prorated_immediately',
        on_payment_failure: 'prevent_change',
      },
    });
    if (result.environment !== binding.environment || result.method !== 'PATCH' || result.path !== previewPath) {
      return { status: 'unavailable', reason: 'review_required' };
    }
    const amounts = previewAmounts(object(result.data), canonical, original, offer, binding, now);
    if (!amounts) return { status: 'unavailable', reason: 'review_required' };
    const { renewsAt, effectiveAt, money, nextPeriodEndsAt } = amounts;
    // Bind only stable terms. The preview starts when recalculated, and quota use may change
    // independently of price. A future confirmation must still read the live account and quota.
    const quoteToken = signQuote(secret, expiresAt, [
      binding.environment, ownerId, binding.membershipId, subscriptionId, binding.customerId,
      coverage, billingCycle, binding.historical, canonical.updated_at, original, offer, provider.source,
      renewsAt, nextPeriodEndsAt, money, amounts.split,
    ]);
    onVerifiedPreview?.(amounts.split, canonical.custom_data);
    return { ...common, status: 'preview', source: provider.source, money, effectiveAt, renewsAt, quoteToken };
  } catch {
    return { status: 'unavailable', reason: 'review_required' };
  }
}
