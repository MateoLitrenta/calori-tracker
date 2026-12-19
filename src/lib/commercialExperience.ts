import { createContext, useContext } from 'react';
import { commercialPlanOrder, type CommercialPlanSummary } from '../types/commercial.ts';
import type { ActiveCommercialStatus } from '../types/commercialUsage.ts';
import { isCommercialError, type CommercialErrorCode } from '../i18n/commercial.ts';
import type { CommercialStatusResource } from './commercialStatusStore.ts';

export type CommercialFeature = 'coach' | 'mealEstimate' | 'workoutEstimate' | 'dictation' | 'goals' | 'analysisDays';
type CommercialModality = 'text' | 'image' | 'audio';
type Context = { feature: CommercialFeature; modality?: CommercialModality; analysisDays?: number };
export type CommercialIssue = Context & { code: CommercialErrorCode; retryAt?: number; provisional?: boolean };

export const CommercialExperience = createContext<{
  resource: CommercialStatusResource;
  openPlans: () => void;
} | null>(null);
export const useCommercialExperience = () => useContext(CommercialExperience);

export function hasPaddleSandboxPortal(status: ActiveCommercialStatus) {
  return status.paddleSandbox?.quote !== true && status.paddleSandbox?.portal === true && status.entitlements.subscription?.source === 'web';
}

export function hasPaddleSandboxQuote(status: ActiveCommercialStatus) {
  if (status.paddleSandbox?.quote !== true) return false;
  const { plan, subscription } = status.entitlements;
  if (plan === 'free') return subscription === null || ['expired', 'cancelled', 'refunded'].includes(subscription.status);
  return subscription?.source === 'web' && subscription.status === 'active' && subscription.plan === plan;
}

export function commercialIssueFrom(error: unknown, context: Context): CommercialIssue | null {
  if (!(error instanceof Error) || !('code' in error) || !isCommercialError(error.code)) return null;
  const seconds = 'retryAfterSeconds' in error ? error.retryAfterSeconds : undefined;
  return { ...context, code: error.code, retryAt: typeof seconds === 'number' && seconds > 0 && Number.isFinite(seconds)
    ? Date.now() + seconds * 1000 : undefined };
}

export function commercialFeatureIssue(status: ActiveCommercialStatus | undefined, context: Context): CommercialIssue | null {
  if (!status) return null;
  const supported = context.feature === 'analysisDays'
    ? status.entitlements.capabilities.analysisDays.includes(context.analysisDays ?? 7)
    : status.entitlements.capabilities[context.feature];
  return supported ? null : { ...context, code: 'commercial_feature_unavailable', provisional: true };
}

function isUpgradeRelevant(issue: CommercialIssue, plan: CommercialPlanSummary, current: CommercialPlanSummary) {
  const modalityLimit = issue.modality === 'audio' ? 'audioDaily' : 'photoDaily';
  switch (issue.code) {
    case 'commercial_daily_limit': return plan.limits.daily > current.limits.daily;
    case 'commercial_monthly_limit': return plan.limits.monthly > current.limits.monthly;
    case 'commercial_modality_limit': return plan.limits[modalityLimit] > current.limits[modalityLimit];
    case 'commercial_active_goal_limit': return plan.limits.activeGoals > current.limits.activeGoals;
    case 'commercial_feature_unavailable':
      return issue.feature === 'analysisDays' ? plan.capabilities.analysisDays.includes(issue.analysisDays ?? 7)
        : plan.capabilities[issue.feature];
    default: return false;
  }
}

export function nextCommercialPlan(issue: CommercialIssue, status: ActiveCommercialStatus | undefined) {
  if (!status) return undefined;
  const { plan, catalog } = status.entitlements;
  const current = catalog.find(item => item.plan === plan);
  if (!current) return undefined;
  const higher = commercialPlanOrder.slice(commercialPlanOrder.indexOf(plan) + 1);
  return catalog.find(item => higher.includes(item.plan) && isUpgradeRelevant(issue, item, current))?.plan;
}

export function commercialUsageReset(issue: CommercialIssue, status: ActiveCommercialStatus | undefined) {
  if (issue.retryAt !== undefined && issue.retryAt <= Date.now()) return undefined;
  const snapshotReset = issue.code === 'commercial_monthly_limit' ? status?.usage.nextMonthlyReset
    : issue.code === 'commercial_daily_limit' || issue.code === 'commercial_modality_limit' ? status?.usage.nextDailyReset
      : undefined;
  if (snapshotReset && Date.parse(snapshotReset) > Date.now()) return snapshotReset;
  if (issue.code === 'commercial_monthly_limit' || issue.code === 'commercial_daily_limit'
    || issue.code === 'commercial_modality_limit') return issue.retryAt;
  return undefined;
}
