import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { addDays, addMonths, endOfMonth, format, parseISO, startOfMonth, startOfISOWeek } from 'date-fns';
import { formatHomeDate, formatHomeTime, home, homeDateLocale } from '../i18n/home.ts';
import { homeHistory } from '../i18n/homeHistory.ts';
import { formatNumber, interpolate, translatePlural, type Language } from '../i18n/language.ts';
import { mealTypeLabel, workoutActivityLabel } from '../i18n/records.ts';
import {
  ArrowUpRight,
  ArrowDown,
  CaretLeft,
  CaretRight,
  Barbell,
  ForkKnife,
  CalendarBlank,
  Clock,
  Minus,
  SoccerBall,
  Pulse,
} from '@phosphor-icons/react';
import type { DailyRecordsMap, UserProfile } from '../types';
import { hasEnergyData, calculateDailyExpenditure, createWeightResolver, formatDateStr, getCaloriesIngested, getHeatmapColor } from '../utils/helpers';
import { buildHistoryPeriods } from '../utils/historyPeriods';
import {
  getHistoryDay,
  getHistoryPeriod,
  getHistorySports,
  hasHistoryActivity,
  type HistorySports,
} from '../utils/historyPresentation';
import { useHistoryMotion, type HistoryMotionSnapshot } from '../hooks/useHistoryMotion';
import CaloriGlassSelector from './CaloriGlassSelector';
import './ActivityHistory.css';
import './ActivityHistoryMotion.css';

export interface ActivityHistoryState {
  view: 'week' | 'month' | 'year';
  dateStr: string;
  anchor: string;
}
interface HeatmapProps {
  records: DailyRecordsMap;
  selectedDateStr: string;
  /** Exploring is local; only the explicit Open action changes the daily writer. */
  onSelectDate: (dateStr: string) => void;
  profile: UserProfile;
  historyState?: ActivityHistoryState;
  onHistoryStateChange?: (state: ActivityHistoryState) => void;
  openDayBlocked?: boolean;
  onReturnToDraft?: () => void;
  language?: Language;
}
const periods = ['week', 'month', 'year'] as const;
const hasActivity = hasHistoryActivity;
const displayNumber = (language: Language, value: number) => formatNumber(language, value, { maximumFractionDigits: 20 });
const signedNumber = (language: Language, value: number) => `${value > 0 ? '+' : ''}${displayNumber(language, value)}`;
const averageKind = (info: ReturnType<typeof getHistoryPeriod>) => info.provisional ? 'provisional'
  : info.category.startsWith('deficit-') ? 'deficit'
    : info.category.startsWith('surplus-') ? 'surplus'
      : info.category === 'neutral' ? 'neutral' : 'other';

const sports = ['football', 'gym', 'other'] as const;
function sportLabel(language: Language, kind: typeof sports[number], count: number) {
  const copy = homeHistory[language];
  return `${kind === 'other' ? copy.otherSports : copy[kind]}: ${displayNumber(language, count)}`;
}

function SportMarks({ sports, language }: { sports: HistorySports; language: Language }) {
  if (!sports.total) return null;
  return (
    <span className="ah-sports" aria-hidden="true">
      {sports.football > 0 && (
        <span data-sport="football" title={sportLabel(language, 'football', sports.football)}>
          <SoccerBall weight="fill" />
        </span>
      )}
      {sports.gym > 0 && (
        <span data-sport="gym" title={sportLabel(language, 'gym', sports.gym)}>
          <Barbell weight="fill" />
        </span>
      )}
      {sports.other > 0 && (
        <span data-sport="other" title={sportLabel(language, 'other', sports.other)}>
          <Pulse weight="bold" />
        </span>
      )}
    </span>
  );
}
function BalanceReading({
  language,
  value,
  category,
  label,
  unit = 'kcal',
}: {
  language: Language;
  value: number | null;
  category: string;
  label: string;
  unit?: string;
}) {
  return (
    <span className="ah-balance-reading" data-balance={category}>
      {category !== 'empty' && (
        <i className={'ah-balance-fill ' + getHeatmapColor(value)} aria-hidden="true" />
      )}
      <span className="ah-balance-label">{label}</span>
      <b>
        {value === null ? (
          homeHistory[language].noEnergy
        ) : (
          <>
            {signedNumber(language, value)} <small>{unit}</small>
          </>
        )}
      </b>
    </span>
  );
}
const motionSnapshot = (value: ActivityHistoryState): HistoryMotionSnapshot => ({
  view: value.view,
  key:
    value.view === 'year'
      ? value.anchor.slice(0, 4)
      : value.view === 'month'
        ? value.anchor.slice(0, 7)
        : formatDateStr(startOfISOWeek(parseISO(value.dateStr))),
});
const monthWeeks = (month: string) => {
  const first = startOfISOWeek(parseISO(month)),
    last = endOfMonth(parseISO(month));
  const result: string[][] = [];
  for (let date = first; date <= last; date = addDays(date, 7))
    result.push(Array.from({ length: 7 }, (_, index) => formatDateStr(addDays(date, index))));
  return result;
};

function revealDay(surface: HTMLDivElement | null, date: string, focus = false) {
  const button = surface?.querySelector<HTMLButtonElement>('[data-date="' + date + '"]');
  if (!surface || !button) return;
  if (focus) button.focus({ preventScroll: true });
  const bounds = button.getBoundingClientRect(), viewport = surface.getBoundingClientRect();
  if (bounds.left < viewport.left) surface.scrollLeft -= viewport.left - bounds.left;
  if (bounds.right > viewport.right) surface.scrollLeft += bounds.right - viewport.right;
}

export default function Heatmap({
  records,
  selectedDateStr,
  onSelectDate,
  profile,
  historyState,
  onHistoryStateChange,
  openDayBlocked,
  onReturnToDraft,
  language = 'es',
}: HeatmapProps) {
  const copy = homeHistory[language];
  const homeCopy = home[language];
  const views = periods.map(value => ({ value, label: copy.period[value] }));
  const number = (value: number) => displayNumber(language, value);
  const signed = (value: number) => signedNumber(language, value);
  const countLabel = (count: number, key: keyof typeof copy.count) => translatePlural(language, count, copy.count[key]);
  const dateLabel = (date: string) => formatHomeDate(language, date, 'full');
  const monthLabel = (date: string) => formatHomeDate(language, date, 'month');
  const sportsLabel = (summary: HistorySports) => sports.filter(kind => summary[kind] > 0)
    .map(kind => sportLabel(language, kind, summary[kind])).join(' · ');
  const today = formatDateStr(new Date());
  const minDate = parseISO(today).getFullYear() - 1 + '-01-01';
  const clampDate = (date: string) => (date < minDate ? minDate : date > today ? today : date);
  const [local, setLocal] = useState<ActivityHistoryState>(() => ({
    view: 'month',
    dateStr: clampDate(selectedDateStr),
    anchor: clampDate(selectedDateStr),
  }));
  const state = historyState ?? local;
  const { ref: motionRef, request: requestMotion } = useHistoryMotion();
  const historyRef = useRef<HTMLElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const reserveRevision = useRef(0);
  const change = (patch: Partial<ActivityHistoryState>, direction?: -1 | 1) => {
    const next = { ...state, ...patch };
    const fromPeriod = motionSnapshot(state),
      toPeriod = motionSnapshot(next);
    if (fromPeriod.view !== toPeriod.view || fromPeriod.key !== toPeriod.key || direction) {
      // Reserve only the space needed to retain the current scroll position.
      // Calendar content can still grow; this never moves the scroller.
      const section = historyRef.current,
        main = section?.closest<HTMLElement>('.app-main');
      if (section && main && main.clientHeight > 0) {
        const remaining = Math.max(0, main.scrollHeight - main.clientHeight - main.scrollTop);
        const needed = Math.max(0, section.getBoundingClientRect().height - remaining);
        section.style.minBlockSize = needed > 0 ? Math.ceil(needed) + 'px' : '';
      }
    }
    requestMotion(fromPeriod, toPeriod, direction);
    const detail = detailRef.current;
    if (detail) {
      if (next.view !== state.view) {
        reserveRevision.current++;
        detail.style.minBlockSize = '';
      } else if (next.dateStr !== state.dateStr) {
        // Keep the space already on screen before React renders a shorter day.
        // This avoids the browser clamping the page's scroll position near its end.
        // A longer day can still grow naturally; no content is clipped or capped.
        const height = Math.max(
          detail.getBoundingClientRect().height,
          parseFloat(detail.style.minBlockSize) || 0,
        );
        if (height > 0) {
          reserveRevision.current++;
          detail.style.minBlockSize = height + 'px';
        }
      }
    }
    setLocal(next);
    onHistoryStateChange?.(next);
  };
  const selected = clampDate(state.dateStr),
    anchor = parseISO(clampDate(state.anchor));
  const month = format(startOfMonth(anchor), 'yyyy-MM-dd'),
    year = anchor.getFullYear();
  const dayRecord = records[selected],
    hasData = hasActivity(dayRecord),
    incomplete = hasData && !dayRecord?.meals.length;
  const helpId = useId(),
    detailId = useId(),
    blockedId = useId();
  const dayRequest = useRef<{ date: string; focus: boolean } | null>(null),
    surfaceRef = useRef<HTMLDivElement>(null);
  const calendar = useMemo(() => buildHistoryPeriods(parseISO(today), language), [language, today]);
  const yearDates = calendar.year.find((period) => period.key.startsWith(String(year)))?.dates ?? [];
  const monthDates = yearDates.filter((date) => date.startsWith(month.slice(0, 7)));
  const weeks = monthWeeks(month);
  const activeWeek = Math.max(
    0,
    weeks.findIndex((week) => week.includes(selected)),
  );
  const weekStart = startOfISOWeek(parseISO(selected));
  const weekDates = Array.from({ length: 7 }, (_, index) => formatDateStr(addDays(weekStart, index)));
  const scopeDates = state.view === 'year' ? yearDates : state.view === 'month' ? monthDates : weekDates;
  const weightAt = useMemo(() => createWeightResolver(profile, records), [profile, records]);
  const periodInfo = getHistoryPeriod(records, scopeDates, profile, today, weightAt, language);
  const summary = periodInfo.summary;
  const averageBasis = !summary.days ? copy.averageBasis.empty : !periodInfo.provisional ? copy.averageBasis.regular
    : interpolate(copy.averageBasis.partial, { days: countLabel(periodInfo.energyWithoutMeals, 'withoutMeals') });
  const selectedWeight = weightAt(selected);
  const selectedInfo = getHistoryDay(dayRecord, selected, profile, today, selectedWeight, language);
  const selectedIntake = getCaloriesIngested(dayRecord);
  const registeredDays = periodInfo.activityDays;
  const events = [
    ...(dayRecord?.meals ?? []).map((meal) => ({
      id: meal.id,
      kind: 'meal',
      name: meal.name,
      label: mealTypeLabel(language, meal.type),
      time: meal.time,
      metric: number(meal.calories) + ' kcal',
      sports: null,
    })),
    ...(dayRecord?.workouts ?? []).map((workout) => ({
      id: workout.id,
      kind: 'workout',
      name: workoutActivityLabel(language, workout.activity),
      label: copy.workout,
      time: workout.time,
      metric: number(workout.duration) + ' min',
      sports: getHistorySports([workout]),
    })),
  ].sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99'));
  const previewMealIds = new Set(
    events
      .filter((event) => event.kind === 'meal')
      .slice(0, 3)
      .map((event) => event.id),
  );
  const visibleEvents = events.filter(
    (event) => event.kind === 'workout' || previewMealIds.has(event.id),
  );

  useLayoutEffect(() => {
    const detail = detailRef.current;
    if (!detail || typeof ResizeObserver === 'undefined') return;
    let previousWidth = detail.getBoundingClientRect().width;
    let frame: number | null = null;
    let revision = reserveRevision.current;
    let disposed = false;
    const observer = new ResizeObserver(() => {
      if (disposed) return;
      const width = detail.getBoundingClientRect().width;
      // A measured reserve belongs to its current line wrapping, not another width.
      if (Math.abs(width - previousWidth) > 0.5) {
        revision = reserveRevision.current;
        // Writing during the observer delivery itself can trigger a resize loop.
        if (frame === null)
          frame = window.requestAnimationFrame(() => {
            frame = null;
            if (!disposed && revision === reserveRevision.current) {
              detail.style.minBlockSize = '';
              if (historyRef.current) historyRef.current.style.minBlockSize = '';
            }
          });
      }
      previousWidth = width;
    });
    observer.observe(detail);
    return () => {
      disposed = true;
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, []);

  useLayoutEffect(() => {
    const pending = dayRequest.current;
    dayRequest.current = null;
    if (pending) revealDay(surfaceRef.current, pending.date, pending.focus);
  }, [state.dateStr, state.view, state.anchor]);

  const returnToToday = () => {
    if (today === state.dateStr && today === state.anchor) revealDay(surfaceRef.current, today);
    else dayRequest.current = { date: today, focus: false };
    change({ dateStr: today, anchor: today });
  };

  const select = (date: string, focus = false) => {
    const next = clampDate(date);
    // A boundary key must not leave a focus request waiting for an unrelated click.
    dayRequest.current = focus && (next !== state.dateStr || next !== state.anchor)
      ? { date: next, focus: true }
      : null;
    change({ dateStr: next, anchor: next });
  };
  const navigateDays = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-date]');
    if (!target?.dataset.date) return;
    const current = parseISO(target.dataset.date);
    let next: Date;
    if (event.key === 'ArrowLeft') next = addDays(current, -1);
    else if (event.key === 'ArrowRight') next = addDays(current, 1);
    else if (event.key === 'ArrowUp') next = addDays(current, -7);
    else if (event.key === 'ArrowDown') next = addDays(current, 7);
    else if (event.key === 'Home') next = startOfISOWeek(current);
    else if (event.key === 'End') next = addDays(startOfISOWeek(current), 6);
    else if (event.key === 'PageUp') next = addMonths(current, -1);
    else if (event.key === 'PageDown') next = addMonths(current, 1);
    else return;
    event.preventDefault();
    select(formatDateStr(next), true);
  };
  const move = (direction: number) => {
    const next =
      state.view === 'year'
        ? addMonths(anchor, direction * 12)
        : state.view === 'month'
          ? addMonths(anchor, direction)
          : addDays(parseISO(selected), direction * 7);
    select(formatDateStr(next));
  };
  const canMove = (direction: number) =>
    state.view === 'year'
      ? year + direction >= parseISO(minDate).getFullYear() &&
        year + direction <= parseISO(today).getFullYear()
      : state.view === 'month'
        ? format(addMonths(anchor, direction), 'yyyy-MM') >= minDate.slice(0, 7) &&
          format(addMonths(anchor, direction), 'yyyy-MM') <= today.slice(0, 7)
        : formatDateStr(addDays(weekStart, direction * 7)) <= today &&
          formatDateStr(addDays(weekStart, direction * 7 + 6)) >= minDate;
  const moveMonthWeek = (direction: number) => {
    const available = weeks[activeWeek + direction]?.filter(
      (date) => date >= minDate && date <= today && date.startsWith(month.slice(0, 7)),
    );
    if (available?.length)
      change(
        {
          dateStr:
            available.find((date) => parseISO(date).getDay() === parseISO(selected).getDay()) ??
            available[0],
        },
        direction > 0 ? 1 : -1,
      );
  };
  const renderDay = (date: string) => {
    const record = records[date],
      activity = hasActivity(record),
      missingMeals = activity && !record?.meals.length,
      future = date > today,
      unavailable = future || date < minDate;
    const energy = getHistoryDay(record, date, profile, today, weightAt(date), language);
    const habitText =
      ((record?.steps ?? 0) > 0 ? ' · ' + translatePlural(language, record!.steps, homeCopy.habits.stepCount) : '') +
      ((record?.water ?? 0) > 0 ? ' · ' + interpolate(copy.water, { volume: number(record!.water) }) : '') +
      ((record?.weight ?? 0) > 0 ? ' · ' + interpolate(copy.weight, { weight: number(record!.weight!) }) : '');
    const status = activity
      ? countLabel(record?.meals.length ?? 0, 'meal') +
        ' · ' +
        countLabel(record?.workouts.length ?? 0, 'workout') +
        habitText +
        (missingMeals ? ` · ${homeCopy.energy.withoutMeals}` : '')
      : copy.noRecords;
    const reading = energy.canColorBalance && energy.balance !== null ? signed(energy.balance) : null;
    const readingSize = reading && (reading.length > 6 ? 'long' : reading.length === 6 ? 'medium' : 'short');
    return (
      <button
        type="button"
        key={date}
        className="ah-day history-day"
        data-date={date}
        data-outside={date.slice(0, 7) !== month.slice(0, 7)}
        data-activity={activity && !unavailable}
        data-incomplete={missingMeals && !unavailable}
        data-balance={unavailable ? 'empty' : energy.category}
        data-completeness={future ? 'future' : unavailable ? 'unavailable' : energy.state}
        disabled={unavailable}
        aria-label={
          dateLabel(date) +
          (date === today ? ` · ${homeCopy.today}` : '') +
          ' · ' +
          (unavailable
            ? future
              ? `${copy.future} · ${activity ? status : copy.unavailable}`
              : copy.outOfRange
            : status +
              (energy.canColorBalance ? ' · ' + energy.label : energy.activity ? ` · ${copy.partial}` : '') +
              (energy.balance !== null
                ? ' · ' +
                  (energy.canColorBalance ? `${signed(energy.balance)} kcal`
                    : interpolate(copy.provisionalAmount, { amount: `${signed(energy.balance)} kcal` }))
                : '') +
              (energy.sports.total ? ' · ' + sportsLabel(energy.sports) : ''))
        }
        aria-pressed={date === selected}
        aria-current={date === today ? 'date' : undefined}
        tabIndex={date === selected ? 0 : -1}
        onClick={() => select(date)}
      >
        {!unavailable && energy.canColorBalance && (
          <span className={'ah-day-fill ' + getHeatmapColor(energy.balance)} aria-hidden="true" />
        )}
        <span className="ah-day-number">{parseISO(date).getDate()}</span>
        {!unavailable && energy.activity && (
          <span className="ah-day-balance" data-size={readingSize}>
            {reading ?? copy.partial}
          </span>
        )}
        {future && (
          <span className="ah-day-state ah-day-state--future" aria-hidden="true">
            {activity ? copy.withData : null}
          </span>
        )}
        {!unavailable && !activity && (
          <span className="ah-day-state ah-day-state--empty" aria-hidden="true"><Minus /></span>
        )}
        <span className="ah-day-marks" aria-hidden="true">
          {!!record?.meals.length && !unavailable && <ForkKnife weight="fill" />}
          {!unavailable && <SportMarks language={language} sports={energy.sports} />}
          {activity && !record?.meals.length && !record?.workouts.length && !unavailable && (
            <span className="ah-other-mark" />
          )}
        </span>
      </button>
    );
  };
  const heading =
    state.view === 'year'
      ? String(year)
      : state.view === 'month'
        ? monthLabel(month)
        : formatHomeDate(language, weekDates[0], 'compact') +
          ' – ' +
          formatHomeDate(language, weekDates[6], 'short');

  return (
    <section
      className="activity-history-v2"
      ref={historyRef}
      data-history-root
      tabIndex={-1}
      aria-label={copy.label}
      onClick={(event) => event.stopPropagation()}
    >
      <header className="ah-header">
        <h2>{homeCopy.activity}</h2>
        <CaloriGlassSelector className="ah-view-switch" label={copy.periodLabel} options={views}
          value={state.view} onChange={view => change({ view, anchor: selected })} />
      </header>
      <div className="ah-layout">
        <div className="ah-calendar">
          <div className="ah-navigation">
            <div>
              <h3 aria-live="polite" aria-atomic="true">{heading}</h3>
              <p className="ah-period-note">
                {state.view === 'week' && <span className="ah-period-boundary">{copy.weekBoundary}</span>}
                <span>{registeredDays
                  ? countLabel(registeredDays, 'withRecords')
                  : copy.noPeriodRecords}</span>
              </p>
            </div>
            <div className="ah-nav-actions" role="group" aria-label={copy.periodNavigation}>
              <button
                type="button"
                aria-label={copy.previous[state.view]}
                disabled={!canMove(-1)}
                onClick={() => move(-1)}
              >
                <CaretLeft aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ah-today"
                onClick={returnToToday}
              >
                {homeCopy.today}
              </button>
              <button
                type="button"
                aria-label={copy.next[state.view]}
                disabled={!canMove(1)}
                onClick={() => move(1)}
              >
                <CaretRight aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="ah-motion-viewport">
            <div className="ah-motion-surface" ref={motionRef}>
              {state.view === 'year' ? (
                <div className="ah-year" role="group" aria-label={interpolate(copy.yearMonths, { year })}>
                  {Array.from({ length: 12 }, (_, index) => {
                    const key = year + '-' + String(index + 1).padStart(2, '0'),
                      monthDays = yearDates.filter((date) => date.startsWith(key)),
                      dates = monthDays.filter((date) => date <= today),
                      monthInfo = getHistoryPeriod(records, dates, profile, today, weightAt, language),
                      count = monthInfo.activityDays,
                      current = key === today.slice(0, 7),
                      future = key > today.slice(0, 7),
                      caption = current ? copy.inProgress : null;
                    return (
                      <button
                        className="ah-month history-month"
                        data-month={key}
                        data-selected={key === selected.slice(0, 7)}
                        aria-current={current ? 'date' : undefined}
                        data-activity={count > 0}
                        data-balance={future ? 'empty' : monthInfo.category}
                        data-provisional={monthInfo.provisional}
                        key={key}
                        type="button"
                        disabled={key > today.slice(0, 7)}
                        aria-label={
                          interpolate(copy.viewMonth, { month: monthLabel(key + '-01') }) +
                          (current ? ` · ${copy.inProgress}` : '') + (key === selected.slice(0, 7) ? ` · ${copy.selectedMonth}` : '') +
                          (future
                            ? ` · ${copy.upcoming}`
                            : ' · ' +
                              interpolate(copy.monthFoodCoverage, { withFood: number(monthInfo.foodDays), elapsed: countLabel(monthInfo.elapsedDays, 'withMeals') }) +
                              ' · ' +
                              countLabel(count, 'withRecords') +
                              (monthInfo.summary.averageBalance !== null
                                ? ' · ' +
                                  interpolate(copy.periodDailyBalance, { balance: monthInfo.label,
                                    value: signed(monthInfo.summary.averageBalance), base: countLabel(monthInfo.summary.days, 'energy') })
                                : '') +
                              (monthInfo.sports.total
                                ? ' · ' +
                                  countLabel(monthInfo.sports.total, 'workout') +
                                  ' · ' +
                                  sportsLabel(monthInfo.sports)
                                : ''))
                        }
                        onClick={() => {
                          const next = clampDate(
                            formatDateStr(
                              new Date(
                                year,
                                index,
                                Math.min(
                                  parseISO(selected).getDate(),
                                  endOfMonth(new Date(year, index, 1)).getDate(),
                                ),
                              ),
                            ),
                          );
                          dayRequest.current = { date: next, focus: true };
                          change({ view: 'month', anchor: next, dateStr: next });
                        }}
                      >
                        <span className="ah-month-heading">
                          <span className="ah-month-name">
                            {format(new Date(year, index, 1), 'MMMM', { locale: homeDateLocale[language] })}
                          </span>
                          {caption && <span className="ah-month-caption">{caption}</span>}
                        </span>
                        <span className="ah-month-days" aria-hidden="true">
                          {monthDays.map(date => {
                            if (date > today || !hasActivity(records[date])) {
                              return <span key={date} data-state={date > today ? 'future' : 'empty'} />;
                            }
                            const day = getHistoryDay(records[date], date, profile, today, weightAt(date), language);
                            return <span key={date} data-state="recorded" data-balance={day.canColorBalance ? day.category : 'partial'} />;
                          })}
                        </span>
                        {count > 0 && <span className="ah-month-coverage">{countLabel(count, 'withRecords')}</span>}
                        {(future || count === 0) && (
                          <strong>{future ? copy.upcoming : copy.noRecords}</strong>
                        )}
                        {!future && count > 0 && monthInfo.foodDays === 0 && (
                          <strong>{copy.partialLog}</strong>
                        )}
                        {!future && monthInfo.foodDays > 0 && (
                          <BalanceReading
                            language={language}
                            value={monthInfo.summary.averageBalance}
                            category={monthInfo.category}
                            label={copy.shortAverage[averageKind(monthInfo)]}
                            unit={copy.perDay}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <>
                  {state.view === 'month' && (
                    <div className="ah-compact-week">
                      <p>
                        {interpolate(copy.weekOfMonth, { week: activeWeek + 1, total: weeks.length })}
                        <span>{copy.swipeWeek}</span>
                      </p>
                      <div>
                        <button
                          type="button"
                          aria-label={copy.previousMonthWeek}
                          disabled={
                            activeWeek === 0 ||
                            !weeks[activeWeek - 1]?.some(
                              (date) =>
                                date >= minDate && date <= today && date.startsWith(month.slice(0, 7)),
                            )
                          }
                          onClick={() => moveMonthWeek(-1)}
                        >
                          <CaretLeft aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={copy.nextMonthWeek}
                          disabled={
                            activeWeek === weeks.length - 1 ||
                            !weeks[activeWeek + 1]?.some(
                              (date) =>
                                date >= minDate && date <= today && date.startsWith(month.slice(0, 7)),
                            )
                          }
                          onClick={() => moveMonthWeek(1)}
                        >
                          <CaretRight aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                  <div
                    className={'ah-calendar-surface ah-calendar-surface--' + state.view}
                    ref={surfaceRef}
                    role="group"
                    aria-label={
                      state.view === 'month'
                        ? interpolate(copy.monthCalendar, { month: monthLabel(month) })
                        : copy.weekDates
                    }
                    aria-describedby={helpId}
                    onKeyDown={navigateDays}
                  >
                    <div className="ah-weekdays" aria-hidden="true">
                      {copy.weekdays.map((day) => (
                        <span key={day}>{day}</span>
                      ))}
                    </div>
                    {state.view === 'month' ? (
                      weeks.map((week, index) => (
                        <div className="ah-week" key={week[0]} data-active={index === activeWeek}>
                          {week.map(renderDay)}
                        </div>
                      ))
                    ) : (
                      <div className="ah-week">{weekDates.map(renderDay)}</div>
                    )}
                  </div>
                  <p id={helpId} className="sr-only">
                    {copy.guide}
                  </p>
                </>
              )}
              <div className="ah-calendar-tools">
                <details className="ah-key-disclosure">
                  <summary>{copy.calendarKey}</summary>
                  <p className="ah-balance-key" aria-label={copy.balanceReading}>
                    <span>
                      <i className={getHeatmapColor(-300)} aria-hidden="true" />
                      {copy.deficitKey}
                    </span>
                    <span>
                      <i className={getHeatmapColor(0)} aria-hidden="true" />
                      {copy.neutralKey}
                    </span>
                    <span>
                      <i className={getHeatmapColor(300)} aria-hidden="true" />
                      {copy.surplusKey}
                    </span>
                    <span><i className="ah-key-partial" aria-hidden="true" />{copy.partial}</span>
                  </p>
                  {state.view === 'year' ? (
                    <p className="ah-period-note">{copy.yearGuide}</p>
                  ) : <div className="ah-key">
                    <span><i className="ah-key-selection" aria-hidden="true" />{copy.selectedDay}</span>
                    <span><i className="ah-key-today" aria-hidden="true" />{homeCopy.today}</span>
                    <span><Minus aria-hidden="true" />{copy.noRecords}</span>
                    <span><Clock aria-hidden="true" />{copy.futureKey}</span>
                    <span><ForkKnife aria-hidden="true" />{copy.meal}</span>
                    <span><SoccerBall aria-hidden="true" />{copy.football}</span>
                    <span><Barbell aria-hidden="true" />{copy.gym}</span>
                    <span><Pulse aria-hidden="true" />{copy.other}</span>
                  </div>}
                </details>
                <button type="button" className="ah-detail-jump" aria-controls={detailId} onClick={() => {
                  detailRef.current?.focus({ preventScroll: true });
                  detailRef.current?.scrollIntoView({ block: 'start' });
                }}>{copy.detailJump} <ArrowDown aria-hidden="true" /></button>
              </div>

            </div>
          </div>
        </div>
        <div
          className="ah-detail history-day-detail"
          ref={detailRef}
          id={detailId}
          role="region"
          tabIndex={-1}
          aria-label={copy.detail}
        >
          <div className="ah-detail-heading" aria-live="polite" aria-atomic="true">
            <p className="ah-eyebrow">{copy.consulted}{selected === today && ` · ${homeCopy.today}`}</p>
            <h3>{dateLabel(selected)}</h3>
            <p className="ah-day-status" data-empty={!hasData} data-incomplete={incomplete}>
              {!hasData
                ? copy.noRecords
                : incomplete
                  ? copy.noMealsActivity
                  : countLabel(dayRecord!.meals.length, 'meal') +
                    (dayRecord!.workouts.length
                      ? ' · ' + countLabel(dayRecord!.workouts.length, 'workout')
                      : '')}
            </p>
          </div>
          {hasData && (
            <div className="ah-day-energy" data-energy={selectedInfo.category}>
              {selectedInfo.canColorBalance ? (
                <BalanceReading language={language} value={selectedInfo.balance} category={selectedInfo.category}
                  label={`${selectedInfo.label} · ${copy.foodLogged}`} />
              ) : (
                <p className="ah-incomplete-note" data-balance="empty">
                  {!hasEnergyData(dayRecord) ? copy.noEnergy : homeCopy.energy.provisional} · {homeCopy.energy.withoutMeals}
                </p>
              )}
              {selected <= today && hasEnergyData(dayRecord) && (
                <dl className="ah-day-channels">
                  <div>
                    <dt>{homeCopy.energy.intake}</dt>
                    <dd>{selectedInfo.withMeals && selectedIntake !== null
                      ? <>{number(selectedIntake)} <small>kcal</small></>
                      : <span className="ah-missing">{selectedInfo.withMeals ? homeCopy.energy.noData : homeCopy.energy.withoutMeals}</span>}</dd>
                  </div>
                  <div>
                    <dt>{homeCopy.energy.expenditure}</dt>
                    <dd>{number(calculateDailyExpenditure(profile, dayRecord, selectedWeight))} <small>kcal</small></dd>
                  </div>
                </dl>
              )}
            </div>
          )}
          {!hasData ? (
            <div className="ah-empty">
              <CalendarBlank aria-hidden="true" />
              <p>{copy.emptyDetail}</p>
            </div>
          ) : (
            <>
              <ul className="ah-entries">
                {visibleEvents.map((event) => (
                  <li key={event.kind + event.id}>
                    <span className="ah-entry-icon" aria-hidden="true">
                      {event.kind === 'meal' ? <ForkKnife /> : <SportMarks language={language} sports={event.sports!} />}
                    </span>
                    <div>
                      <span className="ah-entry-caption">
                        {event.label}
                        {event.time ? ' · ' + formatHomeTime(language, event.time) : ''}
                      </span>
                      <strong>{event.name}</strong>
                    </div>
                    <span className="ah-entry-metric">{event.metric}</span>
                  </li>
                ))}
              </ul>
              {(dayRecord?.meals.length ?? 0) > 3 && (
                <p className="ah-more">
                  {interpolate(copy.moreMeals, { count: countLabel(dayRecord!.meals.length - 3, 'meal') })}
                </p>
              )}
              <dl className="ah-habits">
                {(dayRecord?.steps ?? 0) > 0 && (
                  <div>
                    <dt>{homeCopy.habits.steps}</dt>
                    <dd>{number(dayRecord!.steps)}</dd>
                  </div>
                )}
                {(dayRecord?.water ?? 0) > 0 && (
                  <div>
                    <dt>{homeCopy.habits.water}</dt>
                    <dd>
                      {number(dayRecord!.water)} <small>ml</small>
                    </dd>
                  </div>
                )}
                {(dayRecord?.weight ?? 0) > 0 && (
                  <div>
                    <dt>{homeCopy.habits.weight}</dt>
                    <dd>
                      {number(dayRecord!.weight!)} <small>kg</small>
                    </dd>
                  </div>
                )}
              </dl>
              {incomplete && (
                <p className="ah-incomplete-note">
                  {selectedInfo.balance !== null && `${interpolate(copy.provisionalDetail, { value: signed(selectedInfo.balance) })} `}
                  {homeCopy.energy.provisionalSuffix}
                </p>
              )}
            </>
          )}
          {openDayBlocked && (
            <div className="ah-draft-warning">
              <p role="status" id={blockedId}>
                {copy.openBlocked}
              </p>
              {onReturnToDraft && (
                <button type="button" onClick={onReturnToDraft}>
                  {copy.backToDraft}
                </button>
              )}
            </div>
          )}
          <button
            type="button"
            className="ah-open"
            data-history-open
            aria-describedby={openDayBlocked ? blockedId : undefined}
            disabled={openDayBlocked}
            onClick={() => onSelectDate(selected)}
          >
            {interpolate(copy.openDate, { date: formatHomeDate(language, selected, 'monthDay') })}
            <ArrowUpRight aria-hidden="true" />
          </button>
          <p className="ah-open-hint">
            {copy.openHint}
          </p>
        </div>
        {state.view !== 'year' && (
          <section
            aria-label={copy.summaryLabel[state.view]}
            className="ah-period-summary"
            data-period={state.view}
            data-provisional={periodInfo.provisional}
          >
            <h3>{copy.summary[state.view]}</h3>
            <BalanceReading
              language={language}
              value={summary.averageBalance}
              category={periodInfo.category}
              label={copy.average[averageKind(periodInfo)]}
              unit={copy.perDay}
            />
            <p>
              {interpolate(copy.foodCoverage, { withFood: number(periodInfo.foodDays), elapsed: countLabel(periodInfo.elapsedDays, 'withMeals'), base: countLabel(summary.days, 'energyData') })}
            </p>
            <p className="ah-average-basis">{averageBasis}</p>
            {periodInfo.sports.total > 0 && (
              <p className="ah-period-sports">
                {countLabel(periodInfo.sports.total, 'workout')} ·{' '}
                {sportsLabel(periodInfo.sports)}
              </p>
            )}
          </section>
        )}
      </div>
      <details className="ah-energy">
        <summary>{copy.energyDisclosure}</summary>
        <div>
          <p>
            {interpolate(copy.averages, { days: countLabel(summary.days, 'energyData') })}
          </p>
          <p className="ah-average-basis">{averageBasis}</p>
          <dl>
            <div>
              <dt>{periodInfo.provisional ? copy.provisionalBalance : copy.averageBalance} · {copy.energyDaysLabel}</dt>
              <dd>
                {summary.averageBalance === null
                  ? homeCopy.energy.noData
                  : `${signed(summary.averageBalance)} ${copy.perDay}`}
              </dd>
            </div>
            <div>
              <dt>{homeCopy.energy.total}</dt>
              <dd>
                {summary.balance === null
                  ? homeCopy.energy.noData
                  : `${signed(summary.balance)} kcal`}
              </dd>
            </div>
            <div>
              <dt>{copy.periodIntake}</dt>
              <dd>{summary.days ? number(summary.consumed) + ' kcal' : homeCopy.energy.noData}</dd>
            </div>
            <div>
              <dt>{copy.periodSpend}</dt>
              <dd>{summary.days ? number(summary.expenditure) + ' kcal' : homeCopy.energy.noData}</dd>
            </div>
          </dl>
          <p>
            {copy.coverageReminder}
          </p>
        </div>
      </details>
    </section>
  );
}
