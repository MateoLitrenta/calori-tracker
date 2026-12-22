import type { UserProfile } from '../types/index.ts';
import type { dailyEnergy } from './helpers.ts';
import { targetsOn } from './personalTargets.ts';

// Provisional presentation policy only. NUT.2 already validated the target.
export const insightPolicy = {
  alignedPercent: 5, moderatePercent: 10, minimumCoverage: 0.5, lowIntakeRatio: 0.5, lowDayShare: 0.5,
} as const;
type EnergyDay = ReturnType<typeof dailyEnergy> & { date: string; meals: number };
type Reason = 'pending' | 'missing' | 'unknown' | 'activity' | 'partial' | 'single' | 'ongoing'
  | 'sparse' | 'noTarget' | 'variable' | 'aligned' | 'moderate' | 'considerable';

function verifiedTarget(profile: UserProfile, day: EnergyDay) {
  if (profile.targetStatus !== 'ready' || day.target === null || day.target <= 0) return null;
  const history = profile.targetHistory;
  if (targetsOn(history, day.date).calories !== undefined) return day.target;
  // currentProfile in the RPC is a live read. Only a later captured priorProfile
  // allows profileOn and the weight resolver to rewind all automatic inputs.
  if (!history?.some(row => row.day > day.date && row.priorProfile)) return null;
  return day.target;
}

/** Descriptive totals use all comparable observations. Only the goal cohort
 * requires a closed civil date, confirmed data and a verified daily target. */
export function interpretEnergy(profile: UserProfile, energy: EnergyDay[], dates: string[], today: string,
  pending: ReadonlySet<string>) {
  const food = energy.filter(d => d.meals);
  const valid = food.filter(d => d.balance !== null && d.consumed !== null);
  const count = valid.length;
  const intake = valid.reduce((n,d) => n + d.consumed!, 0);
  const expenditure = valid.reduce((n,d) => n + d.expenditure, 0);
  const closed = dates.filter(date => date < today);
  const isPending = (date: string) => pending.has('*') || pending.has(date);
  const confirmed = food.filter(d => d.date < today && !isPending(d.date));
  const comparable = confirmed.filter(d => d.balance !== null && d.consumed !== null);
  const goals = comparable.flatMap(d => {
    const goal = verifiedTarget(profile, d);
    return goal === null ? [] : [{ goal, intake: d.consumed!, meals: d.meals }];
  });

  // Never trim the low tail. Even an explicit zero contributes to the mean.
  const { alignedPercent, moderatePercent, minimumCoverage, lowIntakeRatio, lowDayShare } = insightPolicy;
  const total = goals.reduce((n,d) => n + d.goal, 0);
  const matched = goals.reduce((n,d) => n + d.intake, 0);
  const difference = total > 0 ? (matched - total) / goals.length : null;
  const percent = total > 0 ? Math.abs(matched - total) * 100 / total : null;
  const within = goals.filter(d => Math.abs(d.intake - d.goal) * 100 <= alignedPercent * d.goal).length;
  const large = (sign: number) => goals.some(d => sign * (d.intake - d.goal) * 100 > moderatePercent * d.goal);
  const low = goals.filter(d => d.intake <= lowIntakeRatio * d.goal).length;
  const unknown = confirmed.filter(d => d.consumed === null).length;
  const coverage = {
    elapsed: dates.length, energy: energy.length, food: food.length,
    meals: food.reduce((n,d) => n + d.meals, 0), valid: count,
    todayComparable: valid.some(d => d.date === today),
    today: food.some(d => d.date === today), closed: closed.length,
    missing: closed.filter(d => !isPending(d)).length - confirmed.length,
    pending: closed.filter(isPending).length, unknown,
    activity: confirmed.length - comparable.length - unknown,
    withoutGoal: comparable.length - goals.length, goals: goals.length, within, low,
    zero: goals.filter(d => d.intake === 0).length,
  };
  const reason: Reason = !food.length ? 'missing'
    : !goals.length && coverage.pending ? 'pending'
    : !confirmed.length && coverage.today ? 'ongoing'
    : !comparable.length && unknown ? 'unknown'
    : !comparable.length ? 'activity'
    : percent === null ? 'noTarget'
    : goals.length < closed.length * minimumCoverage ? 'sparse'
    : large(1) && large(-1) ? 'variable'
    : low >= goals.length * lowDayShare ? goals.every(d => d.meals === 1) ? 'single' : 'partial'
    : percent <= alignedPercent ? 'aligned' : percent <= moderatePercent ? 'moderate' : 'considerable';
  const tone = reason === 'aligned' || reason === 'moderate' || reason === 'considerable' ? reason : 'neutral';
  return {
    balance: count ? (intake - expenditure) / count : null,
    consumed: count ? intake / count : null, expenditure: count ? expenditure / count : null,
    goalIntake: goals.length ? matched / goals.length : null,
    target: goals.length ? total / goals.length : null, difference,
    absolute: difference === null ? null : Math.abs(difference), percent, coverage,
    reason: reason as Reason, tone: tone as 'neutral' | 'aligned' | 'moderate' | 'considerable',
    insufficient: tone === 'neutral',
  };
}

export type EnergyInsight = ReturnType<typeof interpretEnergy>;
