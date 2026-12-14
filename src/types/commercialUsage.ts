import type { CommercialEntitlements, CommercialPlanSummary } from './commercial.ts';

export interface UsageBucket {
  limit: number;
  used: number;
  remaining: number;
}

export interface CommercialUsage {
  daily: UsageBucket;
  monthly: UsageBucket;
  photoDaily: UsageBucket;
  audioDaily: UsageBucket;
  nextDailyReset: string;
  nextMonthlyReset: string;
}

export interface ActiveCommercialStatus {
  enabled: true;
  entitlements: CommercialEntitlements & { enabled: true; catalog: CommercialPlanSummary[] };
  usage: CommercialUsage;
  paddleSandbox?: { checkout: boolean; portal: boolean; quote?: boolean; upgrade?: boolean };
}

export type CommercialStatus = { enabled: false } | ActiveCommercialStatus;
