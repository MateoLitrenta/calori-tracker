import { addMonths, parseISO, addDays } from 'date-fns';
import type { DailyRecord, DailyRecordsMap } from '../types/index.ts';
import { formatDateStr, hasEnergyData } from './helpers.ts';
import type { ChartPeriod } from './chartStats.ts';

// A zero meal, workout or macro is evidence. An otherwise empty day with
// the two default counters at zero has no observation in the daily schema.
export function hasChartRecord(row?: DailyRecord) {
  return !!row && (row.water > 0 || (Number.isFinite(row.weight) && row.weight! > 0) || hasEnergyData(row));
}

export function chartHistory(records: DailyRecordsMap, today: string) {
  let first = today;
  let latest: string | undefined;
  for (const [day, row] of Object.entries(records)) {
    if (day > today || !hasChartRecord(row) || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        !Number.isFinite(parseISO(day).getTime())) continue;
    if (day < first) first = day;
    if (!latest || day > latest) latest = day;
  }
  // Keep at least the calendar offered by Home and extend it to all loaded years.
  return { latest, min: Math.min(+first.slice(0, 4), +today.slice(0, 4) - 1) + '-01-01' };
}

export function shiftChartDate(day: string, period: ChartPeriod, count: number, min: string, today: string) {
  const date = parseISO(day);
  const moved = formatDateStr(period === 'Semana' ? addDays(date, count * 7)
    : addMonths(date, count * (period === 'Año' ? 12 : 1)));
  return moved < min ? min : moved > today ? today : moved;
}

export function chooseChartMonth(day: string, year: number, month: number, min: string, today: string) {
  const date = parseISO(day);
  return shiftChartDate(day, 'Mes', (year - date.getFullYear()) * 12 + month - date.getMonth(), min, today);
}
