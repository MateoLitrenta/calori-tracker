export const commercialPlanOrder = ['free', 'pro', 'ultra'] as const;
export type PlanId = typeof commercialPlanOrder[number];
export type BillingPeriod = 'month' | 'year';
export type SubscriptionStatus = 'pending' | 'active' | 'past_due' | 'cancelled' | 'expired' | 'refunded';
export type SubscriptionSource = 'manual' | 'web' | 'apple' | 'google';

export interface CommercialLimits {
  daily: number;
  monthly: number;
  photoDaily: number;
  audioDaily: number;
  activeGoals: number;
}

export interface CommercialCapabilities {
  coach: boolean;
  mealEstimate: boolean;
  workoutEstimate: boolean;
  dictation: boolean;
  analysisDays: number[];
  planning: 'none' | 'basic' | 'advanced';
  goals: boolean;
}

export interface CommercialPlanSummary {
  plan: PlanId;
  limits: CommercialLimits;
  capabilities: CommercialCapabilities;
}

export interface CommercialPrice {
  id: string;
  plan: PlanId;
  billingPeriod: BillingPeriod;
  currency: string;
  market: string;
  amountCents: number;
  version: number;
  effectiveFrom: string;
}

export interface CommercialSubscription {
  id: string;
  plan: Exclude<PlanId, 'free'>;
  priceId: string;
  billingPeriod: BillingPeriod;
  status: SubscriptionStatus;
  source: SubscriptionSource;
  periodStartsAt: string;
  periodEndsAt: string;
  autoRenew: boolean;
  cancelAtPeriodEnd: boolean;
}

export interface CommercialEntitlements {
  enabled: boolean;
  plan: PlanId;
  subscription: CommercialSubscription | null;
  limits: CommercialLimits;
  capabilities: CommercialCapabilities;
  prices: CommercialPrice[];
}
