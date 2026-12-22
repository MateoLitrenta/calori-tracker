import type { UserProfile } from '../types/index.ts';
import type { dailyEnergy } from './helpers.ts';
import { targetsOn } from './personalTargets.ts';

// Provisional presentation policy only. NUT.2 already validated the target.
export const insightPolicy = {
  alignedPercent: 5, moderatePercent: 10, minimumCoverage: 0.5, lowIntakeRatio: 0.5,
} as const;
type EnergyDay = ReturnType<typeof dailyEnergy> & { date: string; meals: number };
type Reason = 'pending' | 'missing' | 'unknown' | 'activity' | 'partial' | 'single' | 'ongoing'
  | 'sparse' | 'noTarget' | 'variable' | 'aligned' | 'moderate' | 'considerable';

function verifiedTarget(profile: UserProfile, day: EnergyDay, today: string) {
  if (profile.targetStatus !== 'ready' || day.target === null || day.target <= 0) return null;
  const history = profile.targetHistory;
  if (targetsOn(history, day.date).calories !== undefined || day.date === today) return day.target;
  // currentProfile in the RPC is a live read. Only a later captured priorProfile
  // allows profileOn and the weight resolver to rewind all automatic inputs.
  if (!history?.some(row => row.day > day.date && row.priorProfile)) return null;
  return day.target;
}

export function interpretEnergy(profile: UserProfile, energy: EnergyDay[], elapsed: number, today: string) {
  const food = energy.filter(d => d.meals);
  const valid = food.filter(d => d.balance !== null && d.consumed !== null);
  const goals = valid.flatMap(d => {
    const goal = verifiedTarget(profile, d, today);
    return goal === null ? [] : [{ goal, intake: d.consumed! }];
  });
  const { alignedPercent, moderatePercent, minimumCoverage, lowIntakeRatio } = insightPolicy;
  const count = valid.length;
  const intake = valid.reduce((n,d) => n + d.consumed!, 0);
  const expenditure = valid.reduce((n,d) => n + d.expenditure, 0);
  const total = goals.reduce((n,d) => n + d.goal, 0);
  const evaluable = count > 0 && goals.length === count && total > 0;
  const difference = evaluable ? (intake - total) / count : null;
  const percent = evaluable ? Math.abs(intake - total) * 100 / total : null;
  const within = goals.filter(d => Math.abs(d.intake - d.goal) * 100 <= alignedPercent * d.goal).length;
  const large = (sign: number) => goals.some(d => sign * (d.intake - d.goal) * 100 > moderatePercent * d.goal);
  const low = valid.some(d => d.consumed! <= lowIntakeRatio * (verifiedTarget(profile, d, today) ?? d.expenditure));
  const coverage = {
    elapsed, energy: energy.length, food: food.length, meals: food.reduce((n,d) => n + d.meals, 0),
    valid: count, goals: goals.length, within, zero: valid.filter(d => d.consumed === 0).length,
    unknown: food.filter(d => d.consumed === null).length,
  };
  const reason: Reason = !food.length ? 'missing'
    : coverage.unknown ? 'unknown'
    : count !== food.length ? 'activity'
    : low ? coverage.meals === food.length ? 'single' : 'partial'
    : food.some(d => d.date === today) ? 'ongoing'
    : count < elapsed * minimumCoverage ? 'sparse'
    : percent === null ? 'noTarget'
    : large(1) && large(-1) ? 'variable'
    : percent <= alignedPercent ? 'aligned' : percent <= moderatePercent ? 'moderate' : 'considerable';
  const tone = reason === 'aligned' || reason === 'moderate' || reason === 'considerable' ? reason : 'neutral';
  return {
    balance: count ? (intake - expenditure) / count : null,
    consumed: count ? intake / count : null, expenditure: count ? expenditure / count : null,
    target: evaluable ? total / count : null, difference,
    absolute: difference === null ? null : Math.abs(difference), percent, coverage,
    reason: reason as Reason, tone: tone as 'neutral' | 'aligned' | 'moderate' | 'considerable',
    insufficient: tone === 'neutral',
  };
}

export type EnergyInsight = ReturnType<typeof interpretEnergy>;

export function confirmedInsight(value: EnergyInsight, pending: boolean): EnergyInsight {
  return pending ? { ...value, insufficient: true, tone: 'neutral', reason: 'pending' } : value;
}
