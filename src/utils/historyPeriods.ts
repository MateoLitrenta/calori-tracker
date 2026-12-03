import { addDays, addMonths, endOfMonth, format, startOfMonth, startOfISOWeek, subDays, subMonths } from 'date-fns';
import { formatHomeDate, homeDateLocale } from '../i18n/home.ts';
import { homeHistory } from '../i18n/homeHistory.ts';
import type { Language } from '../i18n/language.ts';

export type HistoryPeriod = 'day' | 'week' | 'month' | 'year';
export interface HistoryInterval {
  key: string;
  label: string;
  shortLabel: string;
  secondaryLabel: string;
  dates: string[];
}

// Presentation ranges only. Energy totals and averages remain in aggregateEnergy.
// Keep the existing horizon: Monday-aligned trailing year, 12 months, 2 years.
export function buildHistoryPeriods(today: Date, language: Language = 'es') {
  const locale = homeDateLocale[language];
  const copy = homeHistory[language];
  const stamp = (date: Date) => format(date, 'yyyy-MM-dd');
  const range = (start: Date, end: Date) => {
    const dates: string[] = [];
    for (let date = start; date <= end; date = addDays(date, 1)) dates.push(stamp(date));
    return dates;
  };
  const start = startOfISOWeek(subDays(today, 364));
  const weeks: HistoryInterval[] = [];
  const columns: (string | null)[][] = [];
  for (let date = start; date <= today; date = addDays(date, 7)) {
    const end = addDays(date, 6);
    const dates = range(date, end);
    weeks.push({ key: dates[0], dates,
      label: `${formatHomeDate(language, dates[0], 'short')} – ${formatHomeDate(language, dates[6], 'short')}`,
      shortLabel: formatHomeDate(language, dates[0], 'compact'), secondaryLabel: format(date, 'yyyy') });
    columns.push(dates.map(day => day <= stamp(today) ? day : null));
  }
  const monthLabels: { label: string; colIndex: number }[] = [];
  // Align each label with the week containing the first day of that month.
  columns.forEach((week, colIndex) => {
    const firstOfMonth = week.find(day => day?.endsWith('-01'));
    if (firstOfMonth) monthLabels.push({ label: format(new Date(firstOfMonth + 'T12:00:00'), 'MMM', { locale }), colIndex });
  });
  const months: HistoryInterval[] = [];
  const firstMonth = subMonths(startOfMonth(today), 11);
  for (let index = 0; index < 12; index++) {
    const date = addMonths(firstMonth, index);
    const dates = range(date, endOfMonth(date));
    months.push({ key: dates[0], dates, label: format(date, 'MMMM yyyy', { locale }),
      shortLabel: format(date, 'MMMM', { locale }), secondaryLabel: format(date, 'yyyy') });
  }
  const years = [today.getFullYear() - 1, today.getFullYear()].map(year => {
    const dates = range(new Date(year, 0, 1), new Date(year, 11, 31));
    return { key: dates[0], dates, label: String(year), shortLabel: String(year),
      secondaryLabel: year === today.getFullYear() ? copy.currentYear : copy.calendarYear };
  });
  return { columns, monthLabels, week: weeks, month: months, year: years };
}
