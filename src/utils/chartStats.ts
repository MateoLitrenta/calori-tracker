import { interpretEnergy, type EnergyInsight } from './energyInsight.ts';
import type { DailyRecordsMap, UserProfile } from '../types/index.ts';
import { effectiveWorkouts, aggregateEnergy, createWeightResolver, formatDateStr, hasEnergyData } from './helpers.ts';
import { dailyEnergy, getCaloriesIngested } from './helpers.ts';
import { hasChartRecord } from './chartDates.ts';
import { weightProgress } from './weightProgress.ts';
import { periodMetrics, targetsOn } from './personalTargets.ts';
import { calculateMealStats } from './mealStats.ts';
import { summarizeMealMacroDays } from '../lib/mealMacros.ts';

export type ChartPeriod = 'Semana' | 'Mes' | 'Año';

export interface ChartSummary {
  consumed: number | null;
  /** Estimated expenditure on the same dates as consumption and balance. */
  expenditure: number | null;
  /** Estimated expenditure across every date with an energy record. */
  energyExpenditure: number | null;
  balance: number | null;
  mealDays: number;
  energyDays: number;
  stepDays: number;
  steps: number | null;
  workoutCalories: number | null;
  workoutCount: number;
}

export interface ChartBucket {
  label: string;
  title: string;
  start: string;
  end: string;
  summary: ChartSummary;
  insight: EnergyInsight;
  macros: ReturnType<typeof summarizeMealMacroDays>;
}

const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const weekdayNames = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

const dateStr = (date: Date) => date.toISOString().slice(0, 10);
const moveDays = (date: Date, days: number) => new Date(Date.UTC(
  date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));

function periodRange(period: ChartPeriod, reference: Date) {
  const year = reference.getUTCFullYear();
  const month = reference.getUTCMonth();
  if (period === 'Semana') {
    const start = moveDays(reference, -((reference.getUTCDay() + 6) % 7));
    return { start, end: moveDays(start, 6) };
  }
  if (period === 'Mes') {
    return { start: new Date(Date.UTC(year, month, 1)), end: new Date(Date.UTC(year, month + 1, 0)) };
  }
  return { start: new Date(Date.UTC(year, 0, 1)), end: new Date(Date.UTC(year, 11, 31)) };
}

function rangeDates(start: Date, end: Date) {
  const dates: string[] = [];
  for (let date = start; date <= end; date = moveDays(date, 1)) dates.push(dateStr(date));
  return dates;
}

function summarize(records: DailyRecordsMap, dates: string[], profile: UserProfile, today: string,
  weightAt: ReturnType<typeof createWeightResolver>, pending: ReadonlySet<string>) {
  const energyDates = dates.filter(date => date <= today && hasEnergyData(records[date]));
  const mealDates = energyDates.filter(date => records[date].meals.length > 0);
  const stepDates = energyDates.filter(date => records[date].steps > 0);
  const meals = aggregateEnergy(records, mealDates, profile, today, weightAt);
  const energy = energyDates.map(date => ({
    ...dailyEnergy(profile, records[date], date, weightAt(date)), date, meals: records[date].meals.length,
  }));
  const valid = energy.every(day => day.activityValid && Number.isFinite(day.expenditure));
  const workoutCount = energyDates.reduce((sum, date) => sum + effectiveWorkouts(records[date]).length, 0);
  const summary: ChartSummary = {
    consumed: meals.days ? Math.round(meals.consumed / meals.days) : null,
    expenditure: meals.days ? Math.round(meals.expenditure / meals.days) : null,
    energyExpenditure: valid && energy.length
      ? Math.round(energy.reduce((sum, day) => sum + day.expenditure, 0) / energy.length) : null,
    balance: meals.averageBalance,
    mealDays: meals.days,
    energyDays: energyDates.length,
    stepDays: stepDates.length,
    steps: stepDates.length
      ? Math.round(stepDates.reduce((sum, date) => sum + records[date].steps, 0) / stepDates.length) : null,
    workoutCalories: valid && workoutCount
      ? Math.round(energy.reduce((sum, day) => sum + day.workouts, 0)) : null,
    workoutCount,
  };
  return { summary, insight: interpretEnergy(profile, energy, dates.filter(d => d <= today), today, pending) };
}

export function buildChartStats(profile: UserProfile, period: ChartPeriod, today = formatDateStr(new Date()),
  selected = today, pending: ReadonlySet<string> = new Set()) {
  // The cursor chooses the calendar page. Only the local clock can cut a page short.
  const referenceDate = selected > today ? today : selected;
  const reference = new Date(`${referenceDate}T00:00:00Z`);
  const { start, end } = periodRange(period, reference);
  const dates = rangeDates(start, end);
  const weightAt = createWeightResolver(profile);
  const { summary, insight } = summarize(profile.records, dates, profile, today, weightAt, pending);
  const buckets: ChartBucket[] = [];
  const addBucket = (label: string, title: string, bucketStart: Date, bucketEnd: Date) => {
    const days = rangeDates(bucketStart, bucketEnd);
    buckets.push({ label, title, start: dateStr(bucketStart), end: dateStr(bucketEnd),
      ...summarize(profile.records, days, profile, today, weightAt, pending),
      macros: summarizeMealMacroDays(days.filter(day => day <= today).map(day => profile.records[day]?.meals ?? [])) });
  };

  if (period === 'Semana') {
    for (let day = 0; day < 7; day++) {
      const date = moveDays(start, day);
      addBucket(weekdays[day], weekdayNames[day], date, date);
    }
  } else if (period === 'Mes') {
    for (let day = 1, week = 1; day <= end.getUTCDate(); day += 7, week++) {
      const bucketStart = moveDays(start, day - 1);
      const bucketEnd = moveDays(start, Math.min(day + 6, end.getUTCDate()) - 1);
      addBucket(`Sem ${week}`, `Semana ${week} · ${day}–${bucketEnd.getUTCDate()}`, bucketStart, bucketEnd);
    }
  } else {
    for (let month = 0; month < 12; month++) {
      addBucket(months[month], monthNames[month], new Date(Date.UTC(start.getUTCFullYear(), month, 1)),
        new Date(Date.UTC(start.getUTCFullYear(), month + 1, 0)));
    }
  }

  const previousRange = periodRange(period, moveDays(start, -1));
  const current = dateStr(end) >= today;
  const now = new Date(today + 'T00:00Z');
  // Civil cutoffs, including the last (still open) day of a current month.
  const equivalent = period === 'Semana' ? moveDays(now, -7)
    : new Date(Date.UTC(now.getUTCFullYear() - Number(period === 'Año'),
      now.getUTCMonth() - Number(period === 'Mes'), 1));
  let clipped = false;
  if (current && period !== 'Semana') {
    const last = new Date(Date.UTC(equivalent.getUTCFullYear(), equivalent.getUTCMonth() + 1, 0)).getUTCDate();
    clipped = now.getUTCDate() > last;
    equivalent.setUTCDate(Math.min(last, now.getUTCDate()));
  }
  const previousEnd = current ? equivalent : previousRange.end;
  const { summary: previous, insight: previousInsight } = summarize(profile.records,
    rangeDates(previousRange.start, previousEnd), profile, today, weightAt, pending);
  const minimum = insight.coverage.elapsed === 1 ? 1 : 2;
  const delta = (metric: 'consumed' | 'expenditure' | 'balance') =>
    Math.round(insight[metric]! - previousInsight[metric]!);
  const comparison = summary.mealDays >= minimum && previous.mealDays >= minimum
    ? { consumed: delta('consumed'), expenditure: delta('expenditure'), balance: delta('balance') }
    : null;
  const periodRecords = Object.fromEntries(dates.filter(date => date <= today && profile.records[date])
    .map(date => [date, profile.records[date]]));
  const elapsed = dates.filter(d => d <= today);
  const cutoff = elapsed.at(-1)!;
  const observed = elapsed.filter(day => hasChartRecord(profile.records[day]));
  const measurements = observed.filter(day => (profile.records[day]?.weight ?? 0) > 0);
  const observations = periodMetrics(observed.map(date => {
    const row = profile.records[date];
    return {date, weight:row?.weight ?? null, water:row?.water ?? 0, steps:row?.steps ?? 0,
      calories:row?.meals.length ? getCaloriesIngested(row) : null,
      mealCount:row?.meals.length ?? 0, workoutCount:effectiveWorkouts(row).length};
  }),elapsed);
  return { start: dateStr(start), end: dateStr(end), today, referenceDate, cutoff,
    weight: weightProgress(profile, elapsed, pending),
    lastRecorded: observed.at(-1), lastMeasurement: measurements.at(-1), buckets, summary, insight, comparison, previousInsight, clipped, observations,
    targets:profile.targetStatus && profile.targetStatus !== 'ready' ? {} : targetsOn(profile.targetHistory, cutoff),
    previousStart: dateStr(previousRange.start), previousEnd: dateStr(previousEnd), previousSummary: previous,
    currentStreak: calculateMealStats(periodRecords, cutoff).currentStreak };
}
