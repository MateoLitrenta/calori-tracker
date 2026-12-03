import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { energyBalanceLabel } from '../i18n/energy.ts';
import { insights } from '../i18n/insights.ts';
import { formatDate, formatNumber, translatePlural, type Language } from '../i18n/language.ts';
import type { ChartBucket, ChartPeriod } from './chartStats.ts';

const calendarDate = (date: string) => new Date(`${date}T00:00:00Z`);

export function chartPresentation(language: Language) {
  const copy = insights[language];
  const number = (value: number) => formatNumber(language, value === 0 ? 0 : value);
  const signed = (value: number) => formatNumber(language, value, { signDisplay: 'exceptZero' });
  const kcal = (value: number | null, balance = false, average = false) => value === null ? copy.empty
    : `${balance ? signed(value) : number(value)} ${average ? copy.unit.daily : copy.unit.kcal}`;
  const date = (value: string, includeYear = true) => language === 'es'
    ? format(parseISO(value), includeYear ? 'd MMM yyyy' : 'd MMM', { locale: es })
    : formatDate(language, calendarDate(value), {
      day: 'numeric', month: 'short', year: includeYear ? 'numeric' : undefined, timeZone: 'UTC',
    });
  const year = (value: string) => formatDate(language, calendarDate(value), { year: 'numeric', timeZone: 'UTC' });
  const range = (start: string, end: string, compact = false) => {
    const startYear = !compact || start.slice(0, 4) !== end.slice(0, 4);
    return `${date(start, startYear)} – ${date(end)}`;
  };
  const axisLabel = (bucket: ChartBucket, period: ChartPeriod) => {
    if (period === 'Mes') {
      if (bucket.start === bucket.end) return date(bucket.start, false);
      const firstDay = number(calendarDate(bucket.start).getUTCDate());
      const lastDay = number(calendarDate(bucket.end).getUTCDate());
      return language === 'es' ? `${firstDay}–${date(bucket.end, false)}` : `${date(bucket.start, false)}–${lastDay}`;
    }
    if (language === 'es') return bucket.label;
    const field = period === 'Semana' ? 'weekday' : 'month';
    return formatDate(language, calendarDate(bucket.start), { [field]: 'short', timeZone: 'UTC' });
  };
  const bucketTitle = (bucket: ChartBucket, period: ChartPeriod) => {
    if (period === 'Mes') return range(bucket.start, bucket.end);
    if (language === 'es') return bucket.title;
    const field = period === 'Semana' ? 'weekday' : 'month';
    return formatDate(language, calendarDate(bucket.start), { [field]: 'long', timeZone: 'UTC' });
  };
  return {
    number, signed, kcal, date, year, range, axisLabel, bucketTitle,
    balanceLabel: (value: number | null) => energyBalanceLabel(language, value),
    days: (value: number) => translatePlural(language, value, copy.days),
    mealDays: (value: number) => translatePlural(language, value, copy.mealDays),
    energyDays: (value: number) => translatePlural(language, value, copy.energyDays),
    stepDays: (value: number) => translatePlural(language, value, copy.stepDays),
  };
}
