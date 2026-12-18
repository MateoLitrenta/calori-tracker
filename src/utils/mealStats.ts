import type { DailyRecordsMap } from '../types';
import { completeIntake } from './helpers.ts';
import { subDays, parseISO, format } from 'date-fns';

/** Food statistics count meal records, never inferred intake from activity. */
export function calculateMealStats(records: DailyRecordsMap, today: string) {
  const dates = Object.keys(records).filter(date => date <= today && records[date].meals.length > 0);
  const totals = dates.map(date => completeIntake(records[date])).filter(value => value !== null);
  const calories = totals.reduce((sum, value) => sum + value, 0);
  const previous = (date: string) => format(subDays(parseISO(date), 1), 'yyyy-MM-dd');
  const registered = new Set(dates);
  let cursor = registered.has(today) ? today : previous(today);
  let currentStreak = 0;
  while (registered.has(cursor)) {
    currentStreak++;
    cursor = previous(cursor);
  }
  return { registeredDays: dates.length,
    avgCalories: totals.length ? Math.round(calories / totals.length) : null, currentStreak };
}
