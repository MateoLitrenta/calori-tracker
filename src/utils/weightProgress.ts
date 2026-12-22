import type { UserProfile } from '../types/index.ts';
import { coachDates } from './coachDates.ts';
import { latestWeightMeasurement, profileOn } from './profileWeight.ts';
import { targetsOn, targetMax } from './personalTargets.ts';

export type WeightDay = {
  date: string;
  weight: number | null;
  mean: number | null;
  coverage: number;
  target: number | null;
};

type Trend = 'toward' | 'away' | 'stable' | 'insufficient' | 'neutral' | 'pending';
const valid = (value?: number): value is number => Number.isFinite(value) && value! > 0;

function compare(previous: WeightDay, last: WeightDay, target: number): Trend {
  if (last.mean === null || previous.mean === null) return 'insufficient';
  // One display increment, not a physiological tolerance.
  const delta = Math.abs(last.mean - target) - Math.abs(previous.mean - target);
  if (Math.abs(delta) < .1 - 1e-10) return 'stable';
  return delta < 0 ? 'toward' : 'away';
}

export function weightProgress(profile: UserProfile, dates: string[], pending: ReadonlySet<string>) {
  const start = dates[0], end = dates.at(-1)!;
  const records = profile.records;
  const history = profile.targetStatus === 'ready' ? profile.targetHistory : undefined;
  const targetAt = (date: string) => {
    const value = targetsOn(history, date).weight;
    return valid(value) && value <= targetMax.weight ? value : null;
  };
  const measurement = (date: string) => {
    const r = records[date];
    return r?.dateStr === date && valid(r.weight) ? r.weight : null;
  };
  const sample = (date: string): WeightDay => {
    const values = coachDates(date).map(measurement).filter(v => v !== null);
    const mean = values.length < 3 ? null : values.reduce((sum, v) => sum + v, 0) / values.length;
    return { date, weight: measurement(date), mean, coverage: values.length, target: targetAt(date) };
  };
  const days = dates.map(sample);
  const measured = days.filter(d => d.weight !== null);
  const last = measured.at(-1);
  const prior = !last ? latestWeightMeasurement(records, end) : undefined;
  const change = measured.length < 2 ? null : last!.weight! - measured[0].weight!;
  const target = targetAt(end);
  const rows = history?.filter(r => r.day <= end) ?? [];
  const mode = profileOn(profile, end).goal;
  // A default profile without a dated goal is not a weight target.
  const maintenance = mode === 'Mantenimiento' && (target !== null ||
    rows.some(r => (r.priorProfile?.goal ?? r.priorGoal) && (r.priorProfile?.goal ?? r.priorGoal) !== mode));
  let since: string | undefined;
  if (target !== null || maintenance) {
    // Same target across unrelated profile / macro revisions. A removal and
    // later reactivation, even at the same kg, starts a new segment.
    for (const row of rows) {
      if ((row.values.weight ?? null) !== target) break;
      since = row.day;
      const before = row.priorProfile?.goal ?? row.priorGoal;
      if (before && before !== mode) break;
    }
  }
  const initial = since && last ? Object.keys(records)
    .filter(d => d >= since! && d <= last.date && measurement(d) !== null &&
      /^\d{4}-\d\d-\d\d$/.test(d) && coachDates(d, 1)[0] === d)
    .sort()[0] : undefined;
  const baseline = initial ? measurement(initial) : null;
  const reference = target ?? (maintenance ? baseline : null);
  const current = last && since && last.date >= since ? last.weight : null;
  const window = last && coachDates(last.date, 14);
  const dirty = pending.has('*') || [...pending].some(d => d <= end &&
    (d >= start || (since && d >= since) || (window && d >= window[0])));
  const difference = current !== null && reference !== null ? current - reference : null;
  const ratio = !dirty && !maintenance && baseline !== null && target !== null &&
    baseline !== target && current !== null ? (current - baseline) / (target - baseline) : null;
  let trend: Trend = 'neutral';
  if (dirty) trend = 'pending';
  else if (reference !== null && last && window && since) {
    trend = window[0] < since || !coachDates(end).includes(last.date)
      ? 'insufficient' : compare(sample(window[6]), last, reference);
    if (trend === 'toward' && ratio !== null && ratio > 1) trend = 'neutral';
  }
  return { days, count: measured.length, last, prior, change, trend, dirty,
    reference, maintenance, difference, initial, baseline, ratio };
}

// Input is the chronological, one-row-per-civil-day series through cutoff.
// Use the goal valid at each month's cutoff, never an average of goals.
export function monthlyWeights(days: readonly WeightDay[]) {
  const groups = new Map<string, WeightDay[]>();
  for (const day of days) {
    const key = day.date.slice(0, 7);
    const rows = groups.get(key) ?? [];
    rows.push(day);
    groups.set(key, rows);
  }
  return Array.from(groups.values(), rows => {
    const closing = rows.at(-1)!;
    const samples = rows.filter(d => valid(d.weight ?? undefined));
    return {
      date: samples.at(-1)?.date ?? closing.date,
      weight: samples.length ? samples.reduce((sum, d) => sum + d.weight!, 0) / samples.length : null,
      coverage: samples.length, elapsed: rows.length, mean: null, target: closing.target,
      changed: rows.some(d => d.target !== closing.target),
    };
  });
}
