import { coachDates } from './coachDates.ts';
import { aggregateCoachMetrics } from './coachCardMetrics.ts';
import { roundMacroGrams } from '../lib/mealMacros.ts';

export const targetMax = { calories: 100000, proteinG: 10000, carbsG: 10000, fatG: 10000,
  weight: 1000, water: 100000, steps: 1000000 };
export type TargetKey = keyof typeof targetMax;
export type Targets = Partial<Record<TargetKey, number>>;
type PriorProfile = Pick<import('../types/index.ts').UserProfile, 'age' | 'sex' | 'height' | 'weight' | 'goal'>;
export type Revision = { version: number; day: string; values: Targets; priorGoal?: string | null;
  priorProfile?: PriorProfile | null; currentProfile?: PriorProfile | null };
export const keys = Object.keys(targetMax) as TargetKey[];

export function parseTargets(input: unknown): Targets | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return;
  const result: Targets = {};
  for (const [field, value] of Object.entries(input)) {
    const key = field as TargetKey;
    const scale = key === 'weight' || key.endsWith('G') ? 10 : 1;
    if (!keys.includes(key) || typeof value !== 'number' || value <= 0 ||
        value > targetMax[key] || !Number.isInteger(value * scale)) return;
    result[key] = value;
  }
  return result;
}

export function targetsOn(revisions: Revision[] | undefined, date: string): Targets {
  return revisions?.find(row => row.day <= date)?.values ?? {};
}

export function macroWarning(values: Targets, calories: number | null) {
  if (calories === null) return false;
  const { proteinG, carbsG, fatG } = values;
  const kcal = 4 * ((proteinG ?? 0) + (carbsG ?? 0)) + 9 * (fatG ?? 0);
  // Allow rounding of whole grams and calories. Partial targets only imply a lower bound.
  return kcal > calories + 10 || (!!proteinG && !!carbsG && !!fatG && kcal < calories - 10);
}

export type WindowName = 'week' | 'month' | 'previousMonth' | 'rolling' | 'custom';
export function metricDates(today: string, period: WindowName, start = '', end = '') {
  const valid = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && coachDates(day, 1)[0] === day;
  if (!valid(today)) return [];
  const now = new Date(today + 'T12:00Z');
  if (period === 'week') return coachDates(today, 1 + (now.getUTCDay() + 6) % 7);
  if (period === 'rolling') return coachDates(today);
  if (period === 'month') return coachDates(today, now.getUTCDate());
  if (period === 'previousMonth') {
    now.setUTCDate(0);
    return coachDates(now.toISOString().slice(0, 10), now.getUTCDate());
  }
  if (!valid(start) || !valid(end) || end < start || start > today) return [];
  const last = end > today ? today : end;
  const count = (Date.parse(last) - Date.parse(start)) / 86400000 + 1;
  return count <= 366 ? coachDates(last, count) : [];
}

type Day = { date: string; calories: number | null; steps: number; mealCount: number;
  workoutCount: number; water: number; weight: number | null };
export function periodMetrics(history: Day[], dates: string[]) {
  const requested = new Set(dates);
  const indexed = new Map(history.map(d => [d.date, d]));
  const rows = [...requested].sort().flatMap(date => indexed.get(date) ?? []);
  const water = rows.filter(d => d.water > 0);
  const weights = rows.flatMap(d => d.weight && d.weight > 0 ? [d.weight] : []);
  return { ...aggregateCoachMetrics(rows), days: requested.size, complete: rows.length === requested.size,
    waterDays: water.length, averageWater: water.length ? Math.round(water.reduce((n,d) => n+d.water,0)/water.length) : null,
    measurements: weights.length, weightChange: weights.length > 1 ? roundMacroGrams(weights.at(-1)! - weights[0]) : null };
}
