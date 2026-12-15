import { createHash, randomBytes } from 'node:crypto';
import type { CommercialQuote, CommercialQuoteMoney } from '../../src/types/commercialQuote.ts';
import { getCommercialStatus } from '../commercial.ts';
import { paddleEntityId, paddleObject, paddleRpc } from './client.ts';
import {
  buildPaddleQuote, readPaddleQuoteBinding, verifiedPaddleQuoteExpiry, verifyPaddleQuoteToken,
  type PaddleQuoteProvider,
} from './quote.ts';
import { paddleTimestamp } from './disputes.ts';

const sourceOffer = 'pro-month-usd-v1';
const targetOffer = 'ultra-month-usd-v2';
// The Sandbox v2 offer documented and verified in phases 1 and 2A.
export const sandboxMonthlyTargetPrice = 'pri_01m990atr6n35ys32efntgknrp';
const targetProduct = 'pro_01m91jh8gf275kgb2pn28fycyp';
const minimumBeforeRenewalMs = 30 * 60_000;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const unavailable = { status: 'unavailable', reason: 'not_eligible' } as const;

export interface SandboxMonthlyScope {
  ownerId: string;
  customerId: string;
  subscriptionId: string;
}

type SandboxQuote = Extract<CommercialQuote, { status: 'preview' }> & { source: 'paddle_preview' };
type Money = { [Key in keyof CommercialQuoteMoney]: number };
export interface SandboxMonthlyTerms {
  source: 'paddle_preview';
  currency: 'USD';
  subscriptionId: string;
  customerId: string;
  membershipId: string;
  sourcePriceId: string;
  targetPriceId: string;
  sourceProductId: string;
  targetProductId: string;
  sourceInternalPriceId: typeof sourceOffer;
  targetInternalPriceId: typeof targetOffer;
  periodStartsAt: string;
  periodEndsAt: string;
  providerUpdatedAt: string;
  quoteExpiresAt: string;
  acceptedAt: string;
  money: Money;
}

export interface SandboxMonthlyGrant {
  status: 'claimed';
  intentId: string;
  subscriptionId: string;
  targetPriceId: string;
}

type DispatchStatus = 'acknowledged' | 'rejected' | 'ambiguous';
interface Dependencies {
  rpc: typeof paddleRpc;
  status: typeof getCommercialStatus;
  provider: () => PaddleQuoteProvider;
  now: () => number;
}

export function createSandboxMonthlyUpgrade(scope: SandboxMonthlyScope, dependencies: Dependencies) {
  if (!uuid.test(scope.ownerId) || !paddleEntityId(scope.customerId, 'ctm') ||
    !paddleEntityId(scope.subscriptionId, 'sub')) throw new Error('Invalid Sandbox scope');
  const secret = randomBytes(32).toString('hex');
  const owner = scope.ownerId;

  async function prepare() {
    const selection = { plan: 'ultra', interval: 'month' } as const;
    const [status, rawBinding] = await Promise.all([
      dependencies.status(owner, 'es'),
      dependencies.rpc('read_paddle_quote_context', { p_user_id: owner, p_plan: 'ultra', p_interval: 'month' }),
    ]);
    const binding = readPaddleQuoteBinding(rawBinding);
    const now = dependencies.now();
    if (!binding || binding.ownerId !== owner || binding.customerId !== scope.customerId ||
      binding.subscriptionId !== scope.subscriptionId || !binding.membershipId ||
      binding.historical?.internalPriceId !== sourceOffer || binding.source?.internalPriceId !== sourceOffer ||
      binding.historical.amountCents !== 399 || binding.source.plan !== 'pro' || binding.source.interval !== 'month' ||
      binding.target?.internalPriceId !== targetOffer || binding.target.plan !== 'ultra' ||
      binding.target.interval !== 'month' || binding.target.amountCents !== 999 ||
      binding.target.priceId !== sandboxMonthlyTargetPrice || binding.target.productId !== targetProduct ||
      !binding.billingPeriodStartsAt || !binding.billingPeriodEndsAt ||
      Date.parse(binding.billingPeriodEndsAt) - now <= minimumBeforeRenewalMs) return null;

    const provider = dependencies.provider();
    if (provider.source !== 'paddle_preview') return null;
    let providerUpdatedAt: unknown;
    const quote = await buildPaddleQuote({
      ownerId: owner, selection, status, binding, now, secret,
      provider: {
        source: provider.source,
        async readSubscription(id) {
          const canonical = await provider.readSubscription(id);
          providerUpdatedAt = paddleObject(canonical).updated_at;
          return canonical;
        },
        previewSubscription: (id, request) => provider.previewSubscription(id, request),
      },
    });
    if (quote.status !== 'preview' || quote.source !== 'paddle_preview' ||
      !Object.values(quote.money).every(amount => amount !== null && Number.isSafeInteger(amount) && amount >= 0) ||
      !paddleTimestamp(providerUpdatedAt)) return null;
    return {
      quote: quote as SandboxQuote,
      terms: {
        source: 'paddle_preview', currency: quote.currency, subscriptionId: scope.subscriptionId,
        customerId: scope.customerId, membershipId: binding.membershipId,
        sourcePriceId: binding.source.priceId, targetPriceId: binding.target.priceId,
        sourceProductId: binding.source.productId, targetProductId: binding.target.productId,
        sourceInternalPriceId: sourceOffer, targetInternalPriceId: targetOffer,
        periodStartsAt: binding.billingPeriodStartsAt, periodEndsAt: binding.billingPeriodEndsAt,
        providerUpdatedAt, money: quote.money as Money,
      } as const,
    };
  }

  async function record(intentId: string, status: DispatchStatus | 'not_sent') {
    try {
      const result = paddleObject(await dependencies.rpc('record_paddle_sandbox_monthly_upgrade', {
        p_user_id: owner, p_intent_id: intentId, p_outcome: status,
      }));
      return result.status === status;
    } catch {
      return false; // The claim stays durable even if the outcome cannot be recorded.
    }
  }

  return {
    async quote() {
      return (await prepare())?.quote ?? unavailable;
    },
    async confirm(token: string, intentId: string,
      dispatch: (grant: SandboxMonthlyGrant) => Promise<{ status: DispatchStatus }>) {
      if (!uuid.test(intentId)) return { status: 'blocked' } as const;
      const acceptedAt = dependencies.now();
      const expiry = verifiedPaddleQuoteExpiry(token, secret);
      if (expiry === null) return { status: 'quote_changed' } as const;
      if (expiry <= acceptedAt) return { status: 'quote_expired' } as const;
      const fresh = await prepare();
      const now = dependencies.now();
      if (expiry <= now) return { status: 'quote_expired' } as const;
      if (!fresh || verifyPaddleQuoteToken(token, fresh.quote.quoteToken, secret, now) !== 'valid') {
        return { status: 'quote_changed' } as const;
      }
      const terms: SandboxMonthlyTerms = {
        ...fresh.terms, acceptedAt: new Date(acceptedAt).toISOString(), quoteExpiresAt: new Date(expiry).toISOString(),
      };
      let grant: Record<string, unknown>;
      try {
        grant = paddleObject(await dependencies.rpc('claim_paddle_sandbox_monthly_upgrade', {
          p_user_id: owner, p_intent_id: intentId,
          p_quote_fingerprint: createHash('sha256').update(token).digest('hex'), p_terms: terms,
        }));
      } catch {
        return { status: 'claim_unconfirmed', intentId } as const;
      }
      if (grant.status !== 'claimed') return { status: 'blocked' } as const;
      if (grant.intentId !== intentId || grant.subscriptionId !== scope.subscriptionId ||
        grant.targetPriceId !== sandboxMonthlyTargetPrice) return { status: 'claim_unconfirmed', intentId } as const;
      const dispatchAt = dependencies.now();
      if (expiry <= dispatchAt || Date.parse(terms.periodEndsAt) - dispatchAt <= minimumBeforeRenewalMs) {
        return { status: 'not_sent', intentId, journaled: await record(intentId, 'not_sent') } as const;
      }
      let outcome: DispatchStatus = 'ambiguous';
      const claimed: SandboxMonthlyGrant = {
        status: 'claimed', intentId, subscriptionId: scope.subscriptionId, targetPriceId: sandboxMonthlyTargetPrice,
      };
      try { outcome = (await dispatch(claimed)).status; }
      catch { /* The provider may have received the write. Never retry. */ }
      return { status: outcome, intentId, journaled: await record(intentId, outcome) };
    },
  };
}
