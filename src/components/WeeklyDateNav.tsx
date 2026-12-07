import { useId, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { CalendarBlank, CaretLeft, CaretRight } from '@phosphor-icons/react';
import { addDays, format, parseISO, startOfISOWeek } from 'date-fns';
import { formatHomeDate, home, homeDateLocale } from '../i18n/home.ts';
import type { Language } from '../i18n/language.ts';
import { formatDateStr } from '../utils/helpers';
import { homeDateBounds, homeWeek, isHomeDate, moveHomeWeek } from '../utils/homeDateNavigation';
import CaloriGlassLens from './CaloriGlassLens';
import SelectionIndicator from './SelectionIndicator';
import './WeeklyDateNav.css';

const calendarLens = {
  optionSelector: 'button[data-day]:not(:disabled)',
  selectedSelector: 'button[aria-pressed="true"]',
  clipInline: true,
};

export default function WeeklyDateNav({ selectedDateStr, today, onSelectDate, onOpenCalendar, language = 'es' }: {
  selectedDateStr: string;
  today: string;
  onSelectDate: (date: string) => boolean;
  onOpenCalendar: (opener: HTMLButtonElement) => void;
  language?: Language;
}) {
  const { today: todayLabel, dateNavigation: copy } = home[language];
  const days = homeWeek(selectedDateStr), { min } = homeDateBounds(today);
  const titleId = useId();
  const rootRef = useRef<HTMLElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const calendarRef = useRef<HTMLButtonElement>(null);
  const sameYear = selectedDateStr.slice(0, 4) === today.slice(0, 4);
  const label = formatHomeDate(language, selectedDateStr, sameYear ? 'weekday' : 'full');
  const compactLabel = `${selectedDateStr === today ? `${todayLabel} · ` : ''}${formatHomeDate(language, selectedDateStr, sameYear ? 'compact' : 'compactYear')}`;
  const crossesMonth = days[0].slice(0, 7) !== days[6].slice(0, 7);
  const reveal = (day: string) => {
    const strip = stripRef.current, button = rootRef.current?.querySelector<HTMLButtonElement>(`[data-day="${day}"]`);
    if (!strip || !button || strip.clientWidth === 0) return;
    const left = button.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft;
    if (left < strip.scrollLeft) strip.scrollLeft = left;
    else if (left + button.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = left + button.offsetWidth - strip.clientWidth;
  };
  useLayoutEffect(() => {
    const strip = stripRef.current;
    const selected = strip?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!strip || !selected) return;
    reveal(selectedDateStr);
    let stripWidth = strip.clientWidth, cellWidth = selected.getBoundingClientRect().width;
    const resize = () => {
      const width = strip.clientWidth, cell = selected.getBoundingClientRect().width;
      if (width === stripWidth && cell === cellWidth) return;
      stripWidth = width;
      cellWidth = cell;
      const focused = strip.querySelector<HTMLButtonElement>('[data-day]:focus');
      reveal(focused?.dataset.day ?? selectedDateStr);
    };
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', resize);
      return () => window.removeEventListener('resize', resize);
    }
    const observer = new ResizeObserver(resize);
    observer.observe(strip);
    observer.observe(selected);
    return () => observer.disconnect();
  }, [selectedDateStr]);
  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, current: string) => {
    const index = days.indexOf(current);
    const next = event.key === 'ArrowLeft' ? formatDateStr(addDays(parseISO(current), -1))
      : event.key === 'ArrowRight' ? formatDateStr(addDays(parseISO(current), 1))
        : event.key === 'Home' ? days.find(day => isHomeDate(day, today))
          : event.key === 'End' ? [...days].reverse().find(day => isHomeDate(day, today)) : undefined;
    if (!next) return;
    event.preventDefault();
    // Arrow keys move through the seven visible controls without changing the
    // writer's date. Enter/Space is the explicit selection, just like a click.
    if (isHomeDate(next, today) && days.includes(next)) {
      rootRef.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus({ preventScroll: true }); reveal(next);
    }
    else if (index >= 0) event.currentTarget.focus();
  };
  const currentWeek = formatDateStr(startOfISOWeek(parseISO(today)));
  const firstWeek = formatDateStr(startOfISOWeek(parseISO(min)));
  return <section ref={rootRef} className="home-date-nav" aria-label={copy.title}>
    <div className="home-date-heading">
      <button type="button" aria-label={copy.previousWeek} disabled={days[0] <= firstWeek} onClick={() => onSelectDate(moveHomeWeek(selectedDateStr, -1, today))}>
        <CaretLeft size={19} aria-hidden="true" />
      </button>
      <div className="home-date-context" data-date-context={selectedDateStr === today ? 'today' : 'past'} aria-live="polite" aria-atomic="true">
        <span className="home-date-kicker sr-only">{selectedDateStr === today ? todayLabel : copy.past}</span>
        <h2 id={titleId}><time dateTime={selectedDateStr} aria-label={label}><span className="home-date-long-label">{label}</span><span className="home-date-compact-label">{compactLabel}</span></time></h2>
        {crossesMonth && <span className="home-date-mobile-week">{formatHomeDate(language, days[0], 'compact')}–{formatHomeDate(language, days[6], 'compact')} · {copy.weekRange}</span>}
      </div>
      {selectedDateStr !== today && <button type="button" className="home-date-today" onClick={event => {
        const hadFocus = event.currentTarget === document.activeElement;
        if (onSelectDate(today) && hadFocus) calendarRef.current?.focus({ preventScroll: true });
      }}>{todayLabel}</button>}
      <button ref={calendarRef} type="button" className="home-date-calendar" aria-label={copy.open} onClick={event => onOpenCalendar(event.currentTarget)}>
        <CalendarBlank size={21} aria-hidden="true" />
      </button>
      <button type="button" aria-label={copy.nextWeek} disabled={days[0] >= currentWeek} onClick={() => onSelectDate(moveHomeWeek(selectedDateStr, 1, today))}>
        <CaretRight size={19} aria-hidden="true" />
      </button>
    </div>
    <div className="home-week-rail">
      <div ref={stripRef} className="home-week-scroll" role="region" aria-label={copy.weekDays} tabIndex={0}>
        <div className="home-week-days" role="group" aria-labelledby={titleId}>
          <SelectionIndicator value={selectedDateStr} selector={calendarLens.selectedSelector} className="home-week-indicator" lens />
          <CaloriGlassLens value={selectedDateStr} control={calendarLens} className="calori-week-glass-lens" />
          {days.map(day => <button type="button" key={day} data-day={day}
            disabled={!isHomeDate(day, today)} aria-pressed={day === selectedDateStr}
            aria-current={day === today ? 'date' : undefined}
            aria-label={`${formatHomeDate(language, day, 'full')}${day === today ? ` · ${todayLabel}` : ''}${day > today ? ` · ${copy.future}` : ''}`}
            onKeyDown={event => moveFocus(event, day)} onClick={() => onSelectDate(day)}>
            <span>{format(parseISO(day), 'EEE', { locale: homeDateLocale[language] })}</span>
            <strong>{format(parseISO(day), 'd')}</strong>
          </button>)}
        </div>
      </div>
    </div>
  </section>;
}
