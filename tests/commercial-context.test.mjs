import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commercialFeatureIssue, commercialIssueFrom, commercialUsageReset, nextCommercialPlan } from '../src/lib/commercialExperience.ts';

const access = { coach: false, dictation: false, goals: false, mealEstimate: true, workoutEstimate: false, analysisDays: [] };
const paid = { ...access, coach: true, dictation: true, goals: true, workoutEstimate: true };
const catalog = [
  { plan: 'free', capabilities: access, limits: { daily: 1, monthly: 10, photoDaily: 1, audioDaily: 0, activeGoals: 0 } },
  { plan: 'pro', capabilities: { ...paid, analysisDays: [7] }, limits: { daily: 2, monthly: 20, photoDaily: 1, audioDaily: 1, activeGoals: 2 } },
  { plan: 'ultra', capabilities: { ...paid, analysisDays: [7, 14, 30] }, limits: { daily: 3, monthly: 30, photoDaily: 2, audioDaily: 2, activeGoals: 4 } },
];
const status = index => ({ enabled: true, entitlements: { ...catalog[index], catalog },
  usage: { nextDailyReset: '2070-03-02T00:00:00Z', nextMonthlyReset: '2070-04-01T00:00:00Z' } });

test('a restriction is contextual and points only to a plan that includes a capability', () => {
  assert.equal(commercialFeatureIssue(undefined, { feature: 'coach' }), null);
  assert.equal(commercialFeatureIssue(status(0), { feature: 'mealEstimate' }), null);
  const coach = commercialFeatureIssue(status(0), { feature: 'coach' });
  assert.equal(nextCommercialPlan(coach, status(0)), 'pro');
  const period = commercialFeatureIssue(status(1), { feature: 'analysisDays', analysisDays: 14 });
  assert.equal(nextCommercialPlan(period, status(1)), 'ultra');
  assert.equal(commercialFeatureIssue(status(2), { feature: 'analysisDays', analysisDays: 14 }), null);
});

test('quota guidance checks the relevant entitlement and preserves reset times', () => {
  const server = Object.assign(new Error('request denied'), { code: 'commercial_modality_limit', retryAfterSeconds: 300 });
  const photo = commercialIssueFrom(server, { feature: 'mealEstimate', modality: 'image' });
  assert.equal(nextCommercialPlan(photo, status(0)), 'ultra', 'Pro does not raise this fixture’s photo allowance');
  assert.equal(nextCommercialPlan(photo, status(2)), undefined);
  assert.equal(commercialUsageReset(photo, status(0)), '2070-03-02T00:00:00Z');
  assert.equal(commercialUsageReset({ ...photo, code: 'commercial_monthly_limit' }, status(0)), '2070-04-01T00:00:00Z');
  assert.equal(commercialIssueFrom(new Error('unexpected response'), { feature: 'coach' }), null);
  assert.ok(commercialUsageReset(photo) > Date.now());
});
