import { useRef, useState } from 'react';
import { CalendarBlank, CaretLeft, CaretRight } from '@phosphor-icons/react';
import { formatDate, type Language } from '../i18n/language.ts';
import { home } from '../i18n/home.ts';
import { chartPresentation } from '../utils/chartPresentation.ts';
import { chooseChartMonth, shiftChartDate } from '../utils/chartDates.ts';
import type { ChartPeriod } from '../utils/chartStats.ts';
import HomeDatePicker from './HomeDatePicker';
import EntryFormShell from './EntryFormShell';

const controls = {
  es: {
    previous: { Semana: 'Semana anterior', Mes: 'Mes anterior', Año: 'Año anterior' },
    next: { Semana: 'Semana siguiente', Mes: 'Mes siguiente', Año: 'Año siguiente' },
    choose: { Semana: 'Elegir fecha', Mes: 'Elegir mes', Año: 'Elegir año' },
    cancel: 'Cancelar', previousYears: 'Años anteriores', nextYears: 'Años siguientes',
  },
  en: {
    previous: { Semana: 'Previous week', Mes: 'Previous month', Año: 'Previous year' },
    next: { Semana: 'Next week', Mes: 'Next month', Año: 'Next year' },
    choose: { Semana: 'Choose a date', Mes: 'Choose a month', Año: 'Choose a year' },
    cancel: 'Cancel', previousYears: 'Earlier years', nextYears: 'Later years',
  },
};

type Props = {
  language: Language;
  period: ChartPeriod;
  min: string;
  today: string;
  referenceDate: string;
  start: string;
  end: string;
  onDate: (date: string) => void;
};

function monthName(language: Language, year: number, month: number, full = false) {
  const name = formatDate(language, new Date(Date.UTC(year, month)), {
    month: full ? 'long' : 'short', year: full ? 'numeric' : undefined, timeZone: 'UTC',
  });
  return name[0].toUpperCase() + name.slice(1);
}

export default function ChartNavigator({ language, period, min, today, referenceDate, start, end, onDate }: Props) {
  const opener = useRef<HTMLButtonElement>(null);
  const [page, setPage] = useState<number | null>(null);
  const [year, month] = referenceDate.split('-').map(Number);
  const firstYear = Number(min.slice(0, 4)), lastYear = Number(today.slice(0, 4));
  const copy = controls[language];
  const current = end >= today;
  const label = period === 'Semana' ? chartPresentation(language).range(start, end, true)
    : period === 'Mes' ? monthName(language, year, month - 1, true) : String(year);
  const months = period === 'Mes';
  const pageSize = months ? 1 : 12;
  const close = () => setPage(null);
  const choose = (date: string) => { onDate(date); close(); };
  const shift = (direction: number) => onDate(shiftChartDate(referenceDate, period, direction, min, today));
  const open = () => setPage(period === 'Año' ? firstYear + 12 * Math.floor((year - firstYear) / 12) : year);
  return <div className="chart-navigator">
    <button type="button" aria-label={copy.previous[period]} disabled={start <= min} onClick={() => shift(-1)}>
      <CaretLeft size={19} aria-hidden="true" />
    </button>
    <button type="button" className="chart-anchor" ref={opener} aria-expanded={page !== null}
      aria-haspopup="dialog" aria-label={copy.choose[period] + ' · ' + label} onClick={open}>
      <CalendarBlank size={17} aria-hidden="true" /><span aria-live="polite">{label}</span>
    </button>
    <button type="button" aria-label={copy.next[period]} disabled={current} onClick={() => shift(1)}>
      <CaretRight size={19} aria-hidden="true" />
    </button>
    <button type="button" className="chart-today" disabled={current} onClick={() => onDate(today)}>{home[language].today}</button>
    {page !== null && (period === 'Semana'
      ? <HomeDatePicker selectedDateStr={referenceDate} today={today} language={language} onClose={close}
          history={{ min, start, end, cancel: copy.cancel }} restoreFocusTo={opener}
          onSelectDate={day => { onDate(day); return true; }} />
      : <EntryFormShell dailyEditor fitness dismissOnBackdrop language={language} title={copy.choose[period]}
          onClose={close} restoreFocusTo={opener} closeLabel={home[language].dateNavigation.close}>
        <div className="home-date-picker" data-chart-picker="period">
          { (months || lastYear - firstYear >= 12) && <div className="home-month-heading">
            <button type="button" aria-label={months ? copy.previous.Año : copy.previousYears}
              disabled={page <= firstYear} onClick={() => setPage(page - pageSize)}><CaretLeft size={20} aria-hidden="true" /></button>
            <h4 aria-live="polite">{months ? page : page + ' – ' + Math.min(lastYear, page + 11)}</h4>
            <button type="button" aria-label={months ? copy.next.Año : copy.nextYears}
              disabled={page + pageSize > lastYear} onClick={() => setPage(page + pageSize)}><CaretRight size={20} aria-hidden="true" /></button>
          </div>}
          <div className="chart-choices">
            {Array.from({ length: months ? 12 : Math.min(12, lastYear - page + 1) }, (_, i) => {
              const y = months ? page : page + i;
              const m = months ? i : month - 1;
              const key = months ? y + '-' + String(i + 1).padStart(2, '0') : String(y);
              const now = today.startsWith(key);
              return <button key={key} type="button" aria-pressed={referenceDate.startsWith(key)}
                aria-current={now ? 'date' : undefined} disabled={key > today}
                aria-label={months ? monthName(language, y, m, true) : key}
                onClick={() => choose(chooseChartMonth(referenceDate, y, m, min, today))}>
                {months ? monthName(language, y, m) : key}
              </button>;
            })}
          </div>
          <div className="home-calendar-footer">
            <button type="button" onClick={close}>{copy.cancel}</button>
            <button type="button" onClick={() => choose(today)}>{home[language].today}</button>
          </div>
        </div>
      </EntryFormShell>)}
  </div>;
}
