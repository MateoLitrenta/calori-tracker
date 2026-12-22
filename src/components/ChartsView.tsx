import ChartShortcuts from './ChartShortcuts';
import { energyMessage, foodCoverage, goalDetails } from '../i18n/energyInsight.ts';
import CaloriGlassSelector from './CaloriGlassSelector';
import ChartNavigator from './ChartNavigator';
import { chartHistory } from '../utils/chartDates.ts';
import WeightProgress from './WeightProgress';
import MealMacroTrend from './MealMacroTrend';
import './FitnessCharts.css';
import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ChartBar, Footprints, Barbell, CaretDown, CaretLeft, CaretRight, Fire, Timer, X } from '@phosphor-icons/react';
import { insights, insightsPeriods } from '../i18n/insights.ts';
import { interpolate, translatePlural } from '../i18n/language.ts';
import { useLanguage } from '../i18n/languageContext.ts';
import { navigation } from '../i18n/navigation.ts';
import { useAppStore } from '../hooks/useAppStore';
import { revealChartBar } from '../utils/revealChartBar.ts';
import { chartPresentation } from '../utils/chartPresentation';
import { buildChartStats } from '../utils/chartStats';
import type { ChartPeriod, ChartSummary } from '../utils/chartStats';
import { formatDateStr, hasEnergyData } from '../utils/helpers';

const bucketExpenditure = (summary: ChartSummary, grouped: boolean) =>
  grouped ? summary.expenditure : summary.energyExpenditure;
const hasAdditionalDays = (summary: ChartSummary) => summary.energyDays > summary.mealDays;

export interface ChartSelection {
  period: ChartPeriod;
  bucket: string | null;
  /** Undefined follows the local clock, including a new week at midnight. */
  reference?: string;
  weightDate?: string;
  fromYear?: boolean;
}

export interface ChartSelectionAccess {
  read: () => ChartSelection | undefined;
  save: (value: ChartSelection) => void;
}

function subscribeClock(refresh: () => void) {
  let timer: number;
  const schedule = () => {
    window.clearTimeout(timer);
    const now = new Date(), midnight = new Date(now);
    midnight.setHours(24, 0, 0, 100);
    timer = window.setTimeout(tick, Math.max(1000, midnight.getTime() - now.getTime()));
  };
  const tick = () => { refresh(); schedule(); };
  schedule();
  window.addEventListener('focus', tick);
  document.addEventListener('visibilitychange', tick);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener('focus', tick);
    document.removeEventListener('visibilitychange', tick);
  };
}

const localDay = () => formatDateStr(new Date());
const confirmed = () => 'confirmed' as const;
export default function ChartsView({ selection, onHome }: { selection?: ChartSelectionAccess; onHome?: () => void } = {}) {
  const { activeProfile, habitDrafts, unsettledDates } = useAppStore();
  const { language } = useLanguage();
  const copy = insights[language];
  const [{ period, bucket: selectedBucket, reference, weightDate, fromYear }, setSelection] = useState<ChartSelection>(
    () => selection?.read() ?? { period: 'Semana', bucket: null },
  );
  const updateSelection = (value: ChartSelection) => {
    const next = 'reference' in value ? value : {
      ...value, ...(reference && { reference }), ...(weightDate && { weightDate }), ...(fromYear && period === value.period && { fromYear }),
    };
    setSelection(next);
    selection?.save(next);
  };
  const [plotOverflows, setPlotOverflows] = useState(false);
  const weightJump = useRef(false);
  const takeWeightJump = useCallback(() => {
    const requested = weightJump.current;
    weightJump.current = false;
    return requested;
  }, []);
  const plotRef = useRef<HTMLDivElement>(null);
  const annualWindow = useRef<{ plot: HTMLDivElement; scope: string; width: number; overflow: boolean; left: number | null } | null>(null);
  const today = useSyncExternalStore(subscribeClock, localDay, localDay);
  const { min, latest } = useMemo(() => chartHistory(activeProfile?.records ?? {}, today), [activeProfile, today]);
  const cursor = reference && reference >= min && reference <= today ? reference : today;
  const move = (date: string) => updateSelection({ period, bucket: null, reference: date === today ? undefined : date });
  // Subscribe to individual dates. A pending breakfast must not invalidate
  // a different day, even when the overall range status has not changed.
  const draftDates = useSyncExternalStore(
    notify => habitDrafts?.subscribe(notify) ?? (() => {}),
    () => habitDrafts?.unconfirmedDates().join('|') ?? '', () => '',
  );
  const data = useMemo(() => activeProfile ? buildChartStats(activeProfile, period, today, cursor,
    new Set([...(unsettledDates ?? []), ...(draftDates ? draftDates.split('|') : [])])) : null,
    [activeProfile, period, today, cursor, unsettledDates, draftDates]);
  const rangeSync = (start: string, end: string) =>
    unsettledDates?.some(d => d === '*' || (d >= start && d <= end)) ? 'pending'
      : habitDrafts?.rangeState(start, end) ?? confirmed();
  const [sync, priorSync] = useSyncExternalStore(
    notify => habitDrafts?.subscribe(notify) ?? (() => {}),
    () => data ? [rangeSync(data.start, data.cutoff), rangeSync(data.previousStart, data.previousEnd)].join('|') : confirmed(),
    confirmed,
  ).split('|');
  const annualScope = period === 'Año' && data ? `${activeProfile?.user_id}/${activeProfile?.id}/${data.start}` : null;
  const hasPlot = !!data?.summary.energyDays;
  useLayoutEffect(() => {
    const plot = plotRef.current;
    if (!plot || !hasPlot) {
      annualWindow.current = null;
      return;
    }
    if (typeof ResizeObserver === 'undefined') return;
    if (!annualScope) annualWindow.current = null;
    else if (annualWindow.current?.plot !== plot || annualWindow.current.scope !== annualScope) {
      annualWindow.current = { plot, scope: annualScope, width: 0, overflow: false, left: null };
    }

    let previousWidth = -1;
    let previousPlot = -1;
    const update = () => {
      const width = plot.clientWidth;
      const plotWidth = plot.scrollWidth;
      if (width === previousWidth && plotWidth === previousPlot) return;
      previousWidth = width;
      previousPlot = plotWidth;
      const overflow = plotWidth > width + 1;
      const annual = annualWindow.current;
      if (annual && overflow) {
        const selected = plot.querySelector<HTMLElement>('[aria-pressed="true"]');
        if (selected) revealChartBar(plot, selected);
        else if (!annual.overflow) {
          const anchor = plot.querySelector<HTMLElement>('[data-has-energy="true"]');
          plot.scrollLeft = annual.left ?? (anchor
            ? plot.scrollLeft + anchor.getBoundingClientRect().left - plot.getBoundingClientRect().left
            : 0);
        }
        annual.left = plot.scrollLeft;
      }
      if (annual) {
        annual.width = width;
        annual.overflow = overflow;
      }
      setPlotOverflows(overflow);
    };
    const rememberScroll = () => {
      const annual = annualWindow.current;
      // Resizing to a fully visible chart clamps scroll to zero.
      if (annual?.overflow && annual.width === plot.clientWidth) annual.left = plot.scrollLeft;
    };
    update();
    plot.addEventListener('scroll', rememberScroll);
    const observer = new ResizeObserver(update);
    observer.observe(plot);
    if (plot.firstElementChild) observer.observe(plot.firstElementChild);
    return () => {
      observer.disconnect();
      plot.removeEventListener('scroll', rememberScroll);
    };
  }, [annualScope, hasPlot, period, selectedBucket, data?.start]);
  const futureEntries = useMemo(() => Object.entries(activeProfile?.records ?? {}).filter(([date, record]) =>
    data && date > today && date >= data.start && date <= data.end &&
    (record.water > 0 || (record.weight ?? 0) > 0 || hasEnergyData(record))
  ).sort(([a], [b]) => a.localeCompare(b)), [activeProfile, data, today]);
  if (!data) return null;
  const past = data.end < today;
  const en = language === 'en';
  const empty = !data.lastRecorded && !futureEntries.length;
  const previousWeek = latest && latest >= data.previousStart && latest < data.start;
  const jump = latest && latest < data.start ? latest : undefined;

  const { number, signed, kcal, date: dateLabel, year: yearLabel, range: dateRange, axisLabel, bucketTitle, days,
    mealDays, energyDays, stepDays, balanceLabel } = chartPresentation(language);
  const { summary, comparison, insight: evaluation, buckets } = data;
  const labels = { consumed: copy.metrics.intake, expenditure: copy.metrics.expenditure, balance: copy.metrics.balance };
  const metrics = ['consumed', 'expenditure', 'balance'] as const;
  const pairedDays = (value: typeof evaluation) => en
    ? `${value.coverage.valid} of ${value.coverage.elapsed} comparable days`
    : `${value.coverage.valid} de ${value.coverage.elapsed} días comparables`;
  const comparisonReady = sync === 'confirmed' && (!priorSync || priorSync === 'confirmed');
  const detail = buckets.find(bucket => bucket.start === selectedBucket);
  const averages = period !== 'Semana';
  const peak = Math.max(1, ...buckets.flatMap(bucket =>
    [bucket.summary.consumed ?? 0, bucketExpenditure(bucket.summary, averages) ?? 0]));
  const maxCalories = Math.ceil(peak / 500) * 500;
  const scale = [1, .75, .5, .25, 0].map(fraction => maxCalories * fraction);
  const [coverageStart, coverageEnd] = copy.summary.coverage.split('{days}');
  const unit = <span className="charts-unit">{copy.unit.daily}</span>;
  const plotUnit = averages ? copy.unit.daily : copy.unit.kcal;
  const activityOnlyDays = (item: ChartSummary) => translatePlural(language, item.energyDays - item.mealDays, copy.activityOnlyDays);
  const incompleteLabel = en ? 'Incomplete energy data' : 'Datos energéticos incompletos';
  const activityOnly = buckets.some(bucket => bucket.summary.energyDays > 0 && bucket.insight.coverage.food === 0);
  const clearDetail = (restoreFocus: boolean) => {
    if (restoreFocus) plotRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
    updateSelection({ period, bucket: null });
  };
  const insight = summary.balance === null && evaluation.coverage.food ? incompleteLabel : summary.balance === null
    ? (past ? copy.noMeals : copy.summary.emptyInsight)
    : past ? `${copy.metrics.averageBalance} · ${kcal(summary.balance, true, true)} · ${balanceLabel(summary.balance)}`
    : interpolate(copy.summary.insight[period], { balance: kcal(summary.balance, true, true), category: balanceLabel(summary.balance) });
  const futureDetail = detail && detail.start > today;
  const dayRecord = detail && !averages ? activeProfile?.records[detail.start] : undefined;
  const emptyDay = !averages && !dayRecord?.water && !dayRecord?.weight && !hasEnergyData(dayRecord);
  const detailStatus = futureDetail ? copy.plot.dateFuture : emptyDay ? copy.detail.emptyDay : null;
  const detailActivityOnly = detail && detail.summary.energyDays > 0 && detail.insight.coverage.food === 0;
  const detailExpenditure = detail ? bucketExpenditure(detail.summary, averages) : null;
  const consumedMetric = averages ? copy.metrics.averageIntake : copy.metrics.intake;
  const balanceMetric = averages ? copy.metrics.averageBalance : copy.metrics.balance;
  const recordedMonths = period === 'Año' ? buckets.filter(bucket => bucket.summary.energyDays > 0)
    .map(bucket => language === 'es' ? bucket.label.toLowerCase() : axisLabel(bucket, period)) : [];

  function navigateWeight(nextPeriod: ChartPeriod, date: string) {
    weightJump.current = true;
    updateSelection({ period: nextPeriod, reference: date, bucket: null, weightDate: date,
      fromYear: nextPeriod === 'Mes' });
  }
  const weightCard = <WeightProgress key={JSON.stringify([activeProfile?.user_id, activeProfile?.id, period, data.start])}
    stats={data.weight} language={language} past={past} onDate={move} selectedDate={weightDate}
    annual={period === 'Año'} openMonth={date => navigateWeight('Mes', date)}
    backToYear={fromYear && period === 'Mes' ? () => navigateWeight('Año', cursor) : undefined}
    onSelect={date => updateSelection({ period, bucket: selectedBucket, reference, fromYear, weightDate: date })} />;
  const observations = data.observations.averageWater !== null &&
    <div className="charts-panel charts-observations">
      <p>{en ? 'Average water' : 'Agua promedio'} · {number(data.observations.averageWater)} ml
        {' · '}{data.observations.waterDays}/{data.observations.days} {en ? 'days logged' : 'días con registro'}</p>
    </div>;

  return (
    <div className="charts-view charts-insights">
      <header className="charts-header">
        <div className="charts-heading">
          <h1 className="screen-title">{navigation[language].tabs.charts}</h1>
        </div>
        <CaloriGlassSelector className="charts-period" label={copy.period.control}
          options={insightsPeriods.map(value => ({ value, label: copy.period.labels[value] }))}
          value={period} onChange={value => updateSelection({ period: value, bucket: null })} />
        <ChartNavigator period={period} language={language} start={data.start} end={data.end}
          referenceDate={cursor} min={min} today={today} onDate={move} />
      </header>
      <ChartShortcuts en={en} empty={empty} compare={!!comparison && comparisonReady}
        takeWeightJump={takeWeightJump} scope={period + data.start} />

      {sync !== 'confirmed' && <p role="status" className="charts-secondary chart-sync">
        {sync === 'review'
          ? (en ? 'Review unsaved changes in Home.' : 'Revisá los cambios sin confirmar en Inicio.')
          : (en ? 'Saving changes. Only confirmed records are shown.' : 'Guardando cambios. Solo se muestran registros confirmados.')}
      </p>}
      {empty ? <>{sync === 'confirmed' && <section className="charts-panel chart-no-records">
        <p role="status">{!latest
          ? (en ? 'Log meals and activity to see your progress here.' : 'Cuando registres tus comidas y actividad, vas a poder consultar tu evolución acá.')
          : !past && period === 'Semana'
            ? (en ? 'No entries yet this week.' : 'Esta semana todavía no tenés registros.')
            : (en ? 'No records for this period.' : 'No hay registros para este período.')}</p>
        {!latest && onHome && <button type="button" onClick={onHome}>{en ? 'Go to Home' : 'Ir a Inicio'}</button>}
        {jump && <button type="button" onClick={() => move(jump)}>
          {period === 'Semana' && previousWeek
            ? (en ? 'View previous week' : 'Ver semana anterior')
            : (en ? 'View last entry' : 'Ver último registro') + ' · ' + dateLabel(jump)}
        </button>}
      </section>}{weightCard}</> : <>
      {!hasPlot && observations}
      <section data-section="summary" tabIndex={-1} className="charts-panel charts-summary" aria-label={copy.period.summaryLabel[period]}>
        <div key={`summary-${period}`} className="charts-kpis">
          <h2 className="sr-only">{copy.summary.heading}</h2>
          <div className="charts-summary-body">
            <div className="charts-summary-balance" data-empty={summary.balance === null}>
              <h3>{copy.metrics.averageBalance}</h3>
              <p className="charts-balance-value fit-balance-text" data-balance-tone={evaluation.tone}
                aria-describedby={evaluation.coverage.food ? 'balance-scope goal-scope' : 'balance-scope'}>
                {summary.balance === null ? copy.empty : signed(summary.balance)}
              </p>
              {summary.balance !== null && unit}
              {summary.balance !== null && <p className="charts-balance-label">{balanceLabel(summary.balance)}</p>}
            </div>
            <div className="charts-summary-secondary">
              <dl className="charts-summary-metrics">
                <div><dt className="charts-metric-consumed">{copy.metrics.intake}</dt><dd>{summary.consumed === null ? copy.empty : number(summary.consumed)}
                  {summary.consumed !== null && unit}</dd></div>
                <div><dt className="charts-metric-expenditure">{copy.metrics.expenditure}</dt><dd>{summary.expenditure === null ? copy.empty : number(summary.expenditure)}
                  {summary.expenditure !== null && unit}</dd></div>
              </dl>
            </div>
          </div>
        </div>
        <p id="balance-scope" className="charts-food-coverage">{foodCoverage(language, evaluation)}</p>
        {evaluation.coverage.food > 0 && <p id="goal-scope" className="charts-goal-message">{energyMessage(language, evaluation)}</p>}
        <div className="charts-summary-foot">
          <details className="charts-method">
            <summary>{copy.summary.method} <CaretDown size={14} aria-hidden="true" /></summary>
            <p className="charts-insight">{insight}</p>
            <p className="charts-summary-note">{summary.mealDays > 0
                ? <>{coverageStart}<strong>{mealDays(summary.mealDays)}</strong>{coverageEnd}</>
                : evaluation.coverage.food ? incompleteLabel : past ? copy.noMeals : copy.summary.emptyCoverage}</p>
            <p>{goalDetails(language, evaluation)}</p>
            <p className="charts-method-note">{copy.summary.methodology}</p>
            <p>{copy.summary.estimateDefinition}</p>
            {!past && <p>{copy.summary.partialDay}</p>}
          </details>
        </div>
        {hasAdditionalDays(summary) && <div className="charts-additional-days">
          <dl className="charts-summary-supplemental">
            <div>
              <dt>{copy.supplemental}</dt>
              <dd><strong>{kcal(summary.energyExpenditure, false, true)}</strong> · {energyDays(summary.energyDays)}</dd>
            </div>
          </dl>
          <p className="charts-secondary charts-activity-only-note">{evaluation.coverage.food > summary.mealDays ? incompleteLabel : activityOnlyDays(summary)}</p>
        </div>}
      </section>

      <section className="charts-panel charts-energy" aria-labelledby="charts-energy-heading"
        onKeyDown={event => {
          if (event.key === 'Escape' && detail) {
            event.stopPropagation();
            clearDetail(!!(event.target as HTMLElement | undefined)?.closest('.charts-detail'));
          }
        }}>
        <div className="charts-plot-heading">
          <div>
            <h2 id="charts-energy-heading">{copy.plot.heading}</h2>
            {hasPlot && <p className="charts-secondary" id="charts-energy-reading">{copy.plot.reading[period]} {averages && copy.plot.mealBasis} <span className="charts-plot-unit">{plotUnit}<span className="sr-only"> · {copy.plot.readingHint}</span></span></p>}
          </div>
          {hasPlot && <div className="charts-legend" role="group" aria-label={copy.plot.legend}>
            <span><i className="charts-key-consumed" aria-hidden="true" />{copy.metrics.intake}</span>
            <span><i className="charts-key-expenditure" aria-hidden="true" />{copy.metrics.expenditure}</span>
            {activityOnly && <span><i className={averages ? 'charts-key-unpaired' : 'charts-key-activity'} aria-hidden="true" />
              {averages ? copy.plot.activityWithoutMeals : copy.metrics.expenditureWithoutMeals}</span>}
          </div>}
        </div>
        {!hasPlot ? (
          <div className="charts-empty" role="status">
            <ChartBar size={32} aria-hidden="true" />
            <p>{past ? (en ? 'No meals, steps or workouts in this period.' : 'Sin comidas, pasos ni entrenamientos en este período.') : copy.plot.noEnergy}</p>
            <span>{copy.plot.emptyHint}</span>
          </div>
        ) : (
          <>
            <div className="charts-plot" data-period={period}>
              <div className="charts-scale" aria-hidden="true">
                {scale.map(value => <span key={value}>{number(value)}</span>)}
              </div>
              <div key={`plot-${period}-${data.start}`} ref={plotRef} className="charts-plot-scroll">
                <div className={`charts-bars ${period === 'Año' ? 'charts-bars-year' : ''}`} role="list" aria-label={copy.period.plotLabel[period]} aria-describedby="charts-energy-reading">
                  {buckets.map(bucket => {
                    const item = bucket.summary;
                    const heading = bucketTitle(bucket, period);
                    const title = period === 'Mes' ? heading : `${heading}, ${averages ? yearLabel(bucket.start) : dateLabel(bucket.start)}`;
                    const expenditure = bucketExpenditure(item, averages);
                    const state = bucket.start > today ? 'future'
                      : item.energyDays === 0 ? 'missing' : bucket.insight.coverage.food === 0 ? 'activity-only' : item.mealDays === 0 ? 'partial' : 'recorded';
                    const unpaired = state === 'activity-only';
                    const expenditureLabel = unpaired && !averages ? copy.metrics.expenditureWithoutMeals : copy.metrics.expenditure;
                    const accessible = state === 'future' ? interpolate(copy.plot.bucketFuture, { title })
                      : interpolate(copy.plot.bucketSummary, {
                        title, intakeLabel: consumedMetric, intake: item.consumed === null ? (state === 'partial' ? incompleteLabel : copy.noMeals) : kcal(item.consumed, false, averages),
                        expenditureLabel, expenditure: kcal(expenditure, false, averages), balanceLabel: balanceMetric,
                        balance: kcal(item.balance, true, averages), category: unpaired ? copy.noComparableBalance : balanceLabel(item.balance),
                      });
                    const description = bucket.insight.coverage.food ? accessible + ' ' + energyMessage(language, bucket.insight) : accessible;
                    return (
                      <div key={bucket.start} role="listitem">
                        <button type="button" className="charts-bucket" aria-label={description}
                          data-has-energy={item.energyDays > 0} data-state={state}
                          aria-pressed={detail?.start === bucket.start}
                          aria-controls="charts-bucket-detail"
                          aria-describedby={detail?.start === bucket.start ? 'charts-bucket-detail' : undefined}
                          title={description}
                          onClick={() => updateSelection({ period, bucket: bucket.start })}>
                          <span className="charts-bar-pair" aria-hidden="true">
                            {(state === 'future' || state === 'missing' || (unpaired && averages)) &&
                              <span className="charts-bar-empty" />}
                            <span className="charts-bar-track">
                              {item.consumed !== null && <span className="charts-bar charts-bar-consumed" data-zero={item.consumed === 0} style={{ height: `${item.consumed / maxCalories * 100}%` }}>{item.consumed === 0 && <span>{number(0)}</span>}</span>}
                            </span>
                            <span className="charts-bar-track">
                              {expenditure !== null && <span className={`charts-bar ${unpaired ? 'charts-bar-activity' : 'charts-bar-expenditure'}`}
                                data-zero={expenditure === 0} style={{ height: `${expenditure / maxCalories * 100}%` }}>
                                {expenditure === 0 && <span>{number(0)}</span>}</span>}
                            </span>
                          </span>
                          <span className="charts-bucket-label" aria-hidden="true">{axisLabel(bucket, period)}</span>
                          <span className="charts-bucket-balance fit-balance-text" data-balance-tone={bucket.insight.tone} aria-hidden="true">{state === 'future' ? copy.plot.futureShort : item.balance === null ? '—' : signed(item.balance)}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="charts-plot-footer">
              <p className="charts-axis-caption">{interpolate(copy.plot.axis, { unit: plotUnit })}</p>
              {period === 'Año' && <div className="charts-year-navigation" data-overflow={plotOverflows}>
                <p className="charts-scroll-hint">{copy.plot.scrollHint[period]}</p>
                <div>
                  <button type="button" aria-label={copy.plot.previousMonths} onClick={() => {
                    const plot = plotRef.current;
                    if (plot) plot.scrollBy({ left: -plot.clientWidth * .8 });
                  }}><CaretLeft size={18} aria-hidden="true" /></button>
                  <button type="button" aria-label={copy.plot.nextMonths} onClick={() => {
                    const plot = plotRef.current;
                    if (plot) plot.scrollBy({ left: plot.clientWidth * .8 });
                  }}><CaretRight size={18} aria-hidden="true" /></button>
                </div>
              </div>}
              {period !== 'Año' && <p className="charts-scroll-hint" data-overflow={plotOverflows}>
                {copy.plot.scrollHint[period]}
              </p>}
            </div>
            {period === 'Año' && <p className="charts-activity-months">{interpolate(copy.plot.recordedMonths, { months: recordedMonths.join(', ') })}</p>}
            <div className="charts-detail-slot">
              <p className="charts-detail-prompt" hidden={!!detail}>{copy.detail.prompt}</p>
              <div className="charts-detail" id="charts-bucket-detail" role="group" aria-label={copy.detail.group}
                data-selected={Boolean(detail)} hidden={!detail}>
                {detail && <>
                  <div className="charts-detail-header">
                    <div>
                      <h3>{bucketTitle(detail, period)}</h3>
                      {period !== 'Mes' && <p className="charts-secondary">{averages ? yearLabel(detail.start) : dateLabel(detail.start)}</p>}
                    </div>
                    <button type="button" className="charts-detail-clear"
                      aria-label={copy.detail.clearLabel} title={copy.detail.clear} onClick={() => clearDetail(true)}>
                      <X size={16} aria-hidden="true" /><span>{copy.detail.clear}</span>
                    </button>
                  </div>
                  <dl>
                    <div><dt>{consumedMetric}</dt><dd title={!detailStatus && detail.summary.consumed === null && !detail.insight.coverage.food ? copy.noMeals : undefined}>{detailStatus ? '—' : detail.summary.consumed === null ? (detail.insight.coverage.food ? incompleteLabel : copy.noMeals) : kcal(detail.summary.consumed, false, averages)}</dd></div>
                    <div><dt>{detailActivityOnly && !averages ? copy.metrics.expenditureWithoutMeals : copy.metrics.expenditure}</dt><dd>{detailStatus ? '—' : kcal(detailExpenditure, false, averages)}</dd></div>
                    <div><dt>{averages ? balanceMetric : copy.dailyBalance}</dt><dd className="fit-balance-text" data-balance-tone={detailStatus ? 'neutral' : detail.insight.tone}>{detailStatus ? '—' : kcal(detail.summary.balance, true, averages)}</dd></div>
                  </dl>
                  <p className="charts-secondary charts-detail-caption">
                    <span className="charts-detail-category">
                      {detailStatus ?? (detailActivityOnly ? copy.noComparableBalance : balanceLabel(detail.summary.balance))}
                    </span>
                    {!futureDetail && <span>{mealDays(detail.insight.coverage.food)}</span>}
                    {hasAdditionalDays(detail.summary) && <span>{detail.insight.coverage.food > detail.summary.mealDays ? incompleteLabel : activityOnlyDays(detail.summary)}</span>}
                  </p>
                  {!detailStatus && detail.insight.coverage.food > 0 &&
                    <p className="charts-secondary">{energyMessage(language, detail.insight)}</p>}
                  {averages && hasAdditionalDays(detail.summary) &&
                    <p className="charts-secondary charts-detail-supplemental">
                      {copy.supplemental} · <strong>{kcal(detail.summary.energyExpenditure, false, true)}</strong> · {energyDays(detail.summary.energyDays)}
                    </p>}
                </>}
              </div>
            </div>
          </>
        )}
        {futureEntries.map(([date, record]) => (
          <p key={date} className="charts-secondary">
            {copy.plot.dateFuture} · {dateLabel(date)} · {[
              ...record.meals.map(meal => `${meal.name} (${kcal(meal.calories)})`),
              ...record.workouts.map(workout => `${workout.activity} (${kcal(workout.calories)})`),
              record.steps && translatePlural(language, record.steps, copy.futureRecord.steps),
              record.water && interpolate(copy.futureRecord.water, { amount: number(record.water) }),
              record.weight && interpolate(copy.futureRecord.weight, { amount: number(record.weight) }),
            ].filter(Boolean).join(' · ')}
          </p>
        ))}
      </section>

      <section data-section="activity" tabIndex={-1} key={`activity-${period}`} className="charts-panel charts-activity-panel" aria-labelledby="charts-activity-heading">
        <h2 id="charts-activity-heading">{copy.activity.heading}</h2>
        <div className="charts-activity">
          <div><Footprints size={20} aria-hidden="true" /><h3>{copy.activity.steps}</h3>
            <p className="charts-activity-value">{summary.steps === null ? copy.empty : number(summary.steps)}</p>
            <p className="charts-secondary">{summary.steps === null ? copy.activity.noSteps : `${copy.activity.stepsUnit} · ${stepDays(summary.stepDays)}`}</p>
          </div>
          <div><Barbell size={20} aria-hidden="true" /><h3>{copy.activity.workoutExpense}</h3>
            <p className="charts-activity-value">{kcal(summary.workoutCalories)}</p>
          </div>
          <div><Timer size={20} aria-hidden="true" /><h3>{copy.activity.workouts}</h3>
            <p className="charts-activity-value">{number(summary.workoutCount)}</p>
          </div>
          <div><Fire size={20} aria-hidden="true" /><h3>{copy.activity.mealStreak}</h3>
            <p className="charts-activity-value">{days(data.currentStreak)}</p>
          </div>
        </div>
      </section>

      {hasPlot && observations}
      <MealMacroTrend key={period + data.start} language={language} buckets={buckets} period={period} today={today} />
      {weightCard}

      {summary.mealDays > 0 && (!comparison || !comparisonReady) &&
        <p className="charts-secondary">{!comparisonReady
          ? (en ? 'Comparison awaiting confirmation.' : 'Comparación pendiente de confirmación.')
          : (en ? 'Not enough comparable days in both periods.' : 'Faltan días comparables entre ambos períodos.')}</p>}
      {comparison && comparisonReady && (
        <section data-section="compare" tabIndex={-1} key={`comparison-${period}`} className="charts-panel charts-comparison" aria-labelledby="charts-comparison-heading">
          <h2 id="charts-comparison-heading">{copy.comparison.heading}</h2>
          <div className="charts-comparison-periods">
            <div><h3>{interpolate(past ? (en ? 'Selected · {range}' : 'Consultado · {range}') : copy.comparison.current, { range: dateRange(data.start, data.cutoff) })}</h3>
              <p>{pairedDays(evaluation)}</p></div>
            <div><h3>{interpolate(copy.comparison.previous, { range: dateRange(data.previousStart, data.previousEnd) })}</h3>
              <p>{pairedDays(data.previousInsight)}</p></div>
          </div>
          <table className="charts-deltas">
            <thead><tr><th scope="col">{copy.unit.daily}</th>
              <th scope="col">{past ? (en ? 'Selected' : 'Consulta') : (en ? 'Current' : 'Actual')}</th>
              <th scope="col">{en ? 'Previous' : 'Anterior'}</th><th scope="col">{en ? 'Change' : 'Cambio'}</th>
            </tr></thead>
            <tbody>{metrics.map(key => <tr key={key}>
              <th scope="row">{labels[key]}</th>
              <td>{(key === 'balance' ? signed : number)(summary[key]!)}</td>
              <td>{(key === 'balance' ? signed : number)(data.previousSummary[key]!)}</td>
              <td>{signed(comparison[key])}</td>
            </tr>)}</tbody>
          </table>
          {data.clipped && <p className="charts-secondary">{en ? 'End adjusted to the last valid day.' : 'Cierre ajustado al último día válido.'}</p>}
          {(summary.mealDays !== data.previousSummary.mealDays || evaluation.coverage.elapsed !== data.previousInsight.coverage.elapsed) &&
            <p className="charts-secondary">{en ? 'Coverage differs.' : 'La cobertura difiere.'}</p>}
          <details className="charts-method">
            <summary>{en ? 'How the comparison works' : 'Cómo se calcula la comparación'} <CaretDown size={14} aria-hidden="true" /></summary>
            <p>{past ? (en ? 'Selected minus previous, comparing equivalent periods.' : 'Consultado menos anterior, en períodos equivalentes.')
              : copy.comparison.difference + ' ' + copy.comparison.inProgress} {copy.comparison.coverage}</p>
            <p>{en ? 'We calculate the change before rounding for display. It may differ by 1 kcal from the difference between the displayed values.'
              : 'Calculamos el cambio antes de redondear los valores. Por eso, la diferencia puede variar en 1 kcal respecto de las cifras mostradas.'}</p>
          </details>
        </section>
      )}
      </>}
    </div>
  );
}
