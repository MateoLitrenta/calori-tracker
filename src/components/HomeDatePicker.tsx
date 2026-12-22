import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { addDays, format, parseISO, startOfISOWeek } from 'date-fns';
import { formatHomeDate, home } from '../i18n/home.ts';
import { interpolate, type Language } from '../i18n/language.ts';
import EntryFormShell from './EntryFormShell';
import { formatDateStr } from '../utils/helpers';
import { homeDateBounds, homeMonth, isHomeDate, moveHomeMonth } from '../utils/homeDateNavigation';
import './HomeDatePicker.css';

export default function HomeDatePicker({ selectedDateStr, history, today, onSelectDate, onClose, restoreFocusTo, language = 'es' }: {
  selectedDateStr: string;
  history?: { min: string; start: string; end: string; cancel: string };
  today: string;
  onSelectDate: (date: string) => boolean;
  onClose: () => void;
  restoreFocusTo?: RefObject<HTMLElement | null>;
  language?: Language;
}) {
  const { today: todayLabel, weekdays, dateNavigation: copy } = home[language];
  const min = history?.min ?? homeDateBounds(today).min;
  const initial = isHomeDate(selectedDateStr, today, min) ? selectedDateStr : today;
  const [cursor, setCursor] = useState(initial);
  const [blocked, setBlocked] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const focusRequest = useRef<string | null>(initial);
  const titleId = useId(), helpId = useId();
  const month = cursor.slice(0, 7);
  const weeks = homeMonth(cursor);
  const move = (date: string, focusDate = true) => {
    if (!isHomeDate(date, today, min)) return;
    setBlocked(false); focusRequest.current = focusDate ? date : null; setCursor(date);
  };
  const choose = (date: string) => {
    if (!isHomeDate(date, today, min)) return;
    if (onSelectDate(date)) onClose();
    else setBlocked(true);
  };
  const keydown = (event: KeyboardEvent<HTMLButtonElement>, date: string) => {
    const parsed = parseISO(date), start = startOfISOWeek(parsed);
    let next: string | undefined;
    switch (event.key) {
      case 'ArrowLeft': next = formatDateStr(addDays(parsed, -1)); break;
      case 'ArrowRight': next = formatDateStr(addDays(parsed, 1)); break;
      case 'ArrowUp': next = formatDateStr(addDays(parsed, -7)); break;
      case 'ArrowDown': next = formatDateStr(addDays(parsed, 7)); break;
      case 'Home': next = formatDateStr(start); break;
      case 'End': next = formatDateStr(addDays(start, 6)); break;
      case 'PageUp': next = moveHomeMonth(date, event.shiftKey ? -12 : -1, today, min); break;
      case 'PageDown': next = moveHomeMonth(date, event.shiftKey ? 12 : 1, today, min); break;
    }
    if (!next) return;
    event.preventDefault();
    // Keyboard navigation explores/focuses dates; Enter/Space explicitly selects.
    move(next < min ? min : next > today ? today : next);
  };
  useEffect(() => {
    const date = focusRequest.current;
    if (!date) return;
    focusRequest.current = null;
    contentRef.current?.querySelector<HTMLButtonElement>(`[data-calendar-day="${date}"]`)?.focus({ preventScroll: true });
  }, [cursor]);
  return <EntryFormShell dismissOnBackdrop={!!history} dailyEditor={!!history} language={language} title={copy.choose} fitness desktopModal closeLabel={copy.close} restoreFocusTo={restoreFocusTo} onClose={onClose}>
    <div ref={contentRef} className="home-date-picker" data-chart-picker={history ? "week" : undefined}>
      <div className="home-month-heading">
        <button type="button" aria-label={copy.previousMonth} disabled={month <= min.slice(0, 7)} onClick={() => move(moveHomeMonth(cursor, -1, today, min), false)}>
          <CaretLeft size={20} aria-hidden="true" />
        </button>
        <h4 id={titleId} aria-live="polite">{formatHomeDate(language, cursor, 'month')}</h4>
        <button type="button" aria-label={copy.nextMonth} disabled={month >= today.slice(0, 7)} onClick={() => move(moveHomeMonth(cursor, 1, today, min), false)}>
          <CaretRight size={20} aria-hidden="true" />
        </button>
      </div>
      <p id={helpId} className="sr-only">{copy.help}</p>
      <div className="home-month-grid" role="grid" aria-labelledby={titleId} aria-describedby={helpId}>
        <div className="home-month-row home-month-weekdays" role="row">
          {weekdays.map(day => <span key={day} role="columnheader" aria-label={day}>{day.slice(0, 3)}</span>)}
        </div>
        {weeks.map(week => <div className="home-month-row" role="row" key={week[0]}>
          {week.map(day => <div role="gridcell" key={day} aria-selected={day === selectedDateStr}>
            <button type="button" data-calendar-day={day} data-chart-week={history && day >= history.start && day <= history.end && day <= today} data-outside-month={!day.startsWith(month)}
              disabled={!isHomeDate(day, today, min)} tabIndex={day === cursor ? 0 : -1}
              aria-current={day === today ? 'date' : undefined}
              aria-label={`${formatHomeDate(language, day, 'full')}${day === today ? ` · ${todayLabel}` : ''}${day > today ? ` · ${copy.future}` : ''}`}
              onKeyDown={event => keydown(event, day)} onClick={() => choose(day)}>
              {format(parseISO(day), 'd')}
            </button>
          </div>)}
        </div>)}
      </div>
      {blocked && <p className="home-calendar-blocked" role="alert">{copy.blocked}</p>}
      <div className="home-calendar-footer">
        {history ? <button type="button" onClick={onClose}>{history.cancel}</button>
          : <span>{interpolate(copy.selected, { date: formatHomeDate(language, selectedDateStr, 'short') })}</span>}
        <button type="button" data-calendar-today onClick={() => choose(today)}>{todayLabel}</button>
      </div>
    </div>
  </EntryFormShell>;
}
