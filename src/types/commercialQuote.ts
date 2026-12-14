import type { BillingPeriod, CommercialPlanSummary, CommercialPrice, PlanId } from './commercial.ts';

export type CommercialQuoteSelection =
  | { plan: Exclude<PlanId, 'free'>; interval: BillingPeriod }
  | { plan: 'free'; interval: null };

export type CommercialQuoteTransition = 'upgrade' | 'downgrade' | 'interval_change' | 'plan_and_interval' | 'cancel' | 'purchase';
export type CommercialQuotePreviewSource = 'paddle_simulated' | 'paddle_preview';

export interface CommercialQuotePlan extends CommercialPlanSummary {
  interval: BillingPeriod | null;
  price: CommercialPrice | null;
}

export interface CommercialQuoteMoney {
  remainingTimeCreditCents: number | null;
  newProratedChargeCents: number | null;
  taxCents: number | null;
  existingCreditCents: number | null;
  dueTodayCents: number | null;
  nextChargeCents: number | null;
}

export interface CommercialQuoteQuotaBucket {
  used: number;
  currentLimit: number;
  projectedLimit: number;
  projectedRemaining: number;
}

export type CommercialQuoteQuota = Record<'daily' | 'monthly' | 'photoDaily' | 'audioDaily', CommercialQuoteQuotaBucket>;

interface CommercialAvailableQuote {
  transition: CommercialQuoteTransition;
  current: CommercialQuotePlan;
  target: CommercialQuotePlan;
  currency: 'USD';
  money: CommercialQuoteMoney;
  coverage: { startsAt: string; endsAt: string } | null;
  billingCycle: { startsAt: string; endsAt: string; renewsAt: string } | null;
  historicalPrice: CommercialPrice | null;
  effectiveAt: string | null;
  renewsAt: string | null;
  expiresAt: string;
  quota: CommercialQuoteQuota;
}

export type CommercialQuote =
  | ({ status: 'preview'; source: CommercialQuotePreviewSource; quoteToken: string } & CommercialAvailableQuote)
  | ({ status: 'projection'; source: 'policy'; quoteToken: null } & CommercialAvailableQuote)
  | { status: 'unavailable'; reason: 'same_selection' | 'not_eligible' | 'review_required' };
