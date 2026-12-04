import type { CommercialEntitlements } from './commercial.ts';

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

export type CommercialStatus = { enabled: false } | {
  enabled: true;
  entitlements: CommercialEntitlements & { enabled: true };
  usage: CommercialUsage;
};
