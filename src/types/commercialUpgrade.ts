import type { BillingPeriod } from './commercial.ts';

export interface CommercialUpgradeReference {
  intentId: string;
  interval: BillingPeriod;
}

export type CommercialUpgradeStatus = 'requested' | 'processing' | 'pending' | 'settled' | 'failed' | 'review_required';
export type CommercialUpgradeRejection = 'quote_expired' | 'quote_changed' | 'conflict' | 'unavailable';

export type CommercialUpgradeDecision =
  | { status: CommercialUpgradeStatus; intentId: string }
  | { status: CommercialUpgradeRejection };

export type CommercialUpgradeLookup = CommercialUpgradeDecision | { status: 'not_found'; intentId: string };
