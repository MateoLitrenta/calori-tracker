import SegmentedControl from './SegmentedControl';
import './FitnessCharts.css';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChartBar, Footprints, Barbell, CalendarBlank, CaretDown, CaretLeft, CaretRight, Fire, Timer, X } from '@phosphor-icons/react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { useAppStore } from '../hooks/useAppStore';
import { buildChartStats } from '../utils/chartStats';
import type { ChartPeriod, ChartSummary } from '../utils/chartStats';
import { formatDateStr, hasEnergyData, getBalanceCategory, getBalanceLabel } from '../utils/helpers';

const periods = ['Semana', 'Mes', 'Año'] as const;
const periodOptions = periods.map(value => ({ value, label: value }));
const number = (value: number) => (value === 0 ? 0 : value).toLocaleString('es-AR');
const signed = (value: number) => `${value > 0 ? '+' : ''}${number(value)}`;
const days = (value: number) => `${value} ${value === 1 ? 'día' : 'días'}`;
const kcal = (value: number | null, balance = false, average = false) => value === null ? 'Sin datos' : `${balance ? signed(value) : number(value)} ${average ? 'kcal/día' : 'kcal'}`;
const dateLabel = (date: string, pattern = 'd MMM yyyy') => format(parseISO(date), pattern, { locale: es });
const dateRange = (start: string, end: string) => `${dateLabel(start)} – ${dateLabel(end)}`;
const monthGroup = (start: string, end: string) => start === end
  ? dateLabel(start, 'd MMM') : `${dateLabel(start, 'd')}–${dateLabel(end, 'd MMM')}`;
const bucketExpenditure = (summary: ChartSummary, grouped: boolean) =>
  grouped ? summary.expenditure : summary.energyExpenditure;
const hasAdditionalDays = (summary: ChartSummary) => summary.energyDays > summary.mealDays;
const balanceTone = (value: number | null) => {
  const category = getBalanceCategory(value);
  return category.startsWith('deficit') ? 'charts-deficit' : category.startsWith('surplus') ? 'charts-surplus' : 'charts-neutral';
};

export default function ChartsView() {
  const { activeProfile } = useAppStore();
  const [period, setPeriod] = useState<ChartPeriod>('Semana');
  const [selectedBucket, setSelectedBucket] = useState<string | null>(null);
  const [plotOverflows, setPlotOverflows] = useState(false);
  const plotRef = useRef<HTMLDivElement>(null);
  const annualWindow = useRef<{ plot: HTMLDivElement; scope: string; width: number; overflow: boolean; left: number | null } | null>(null);
  const today = formatDateStr(new Date());
  const data = useMemo(() => activeProfile ? buildChartStats(activeProfile, period, today) : null,
    [activeProfile, period, today]);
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

    const update = () => {
      const width = plot.clientWidth;
      const overflow = plot.scrollWidth > width + 1;
      const annual = annualWindow.current;
      if (annual && overflow && !annual.overflow) {
        const first = plot.querySelector<HTMLElement>('[data-has-energy="true"]');
        plot.scrollLeft = annual.left ?? (first
          ? plot.scrollLeft + first.getBoundingClientRect().left - plot.getBoundingClientRect().left
          : 0);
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
    plot.addEventListener('scroll', rememberScroll);
    const observer = new ResizeObserver(update);
    observer.observe(plot);
    if (plot.firstElementChild) observer.observe(plot.firstElementChild);
    return () => {
      observer.disconnect();
      plot.removeEventListener('scroll', rememberScroll);
    };
  }, [annualScope, hasPlot, period]);
  const futureEntries = useMemo(() => Object.entries(activeProfile?.records ?? {}).filter(([date, record]) =>
    data && date > today && date >= data.start && date <= data.end &&
    (record.water > 0 || (record.weight ?? 0) > 0 || hasEnergyData(record))
  ).sort(([a], [b]) => a.localeCompare(b)), [activeProfile, data, today]);
  if (!data) return null;

  const { summary, buckets, comparison } = data;
  const detail = buckets.find(bucket => bucket.start === selectedBucket);
  const averages = period !== 'Semana';
  const peak = Math.max(1, ...buckets.flatMap(bucket =>
    [bucket.summary.consumed ?? 0, bucketExpenditure(bucket.summary, averages) ?? 0]));
  const maxCalories = Math.ceil(peak / 500) * 500;
  const scale = [1, .75, .5, .25, 0].map(fraction => maxCalories * fraction);
  const mealDays = `${days(summary.mealDays)} con comidas`;
  const unit = <span className="charts-unit">kcal/día</span>;
  const activityOnly = buckets.some(bucket => bucket.summary.energyDays > 0 && bucket.summary.mealDays === 0);
  const clearDetail = (restoreFocus: boolean) => {
    if (restoreFocus) plotRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    setSelectedBucket(null);
  };
  const periodIntro = period === 'Semana' ? 'Esta semana' : period === 'Mes' ? 'Este mes' : 'Este año';
  const insight = summary.balance === null
    ? 'Hasta hoy no hay comidas registradas en este período para calcular el balance.'
    : `${periodIntro} tu balance promedio fue de ${signed(summary.balance)} kcal/día · ${getBalanceLabel(summary.balance)}.`;
  const range = `${format(parseISO(data.start), 'd MMM', { locale: es })} – ${format(parseISO(data.end), 'd MMM yyyy', { locale: es })}`;
  const futureDetail = detail && detail.start > today;
  const dayRecord = detail && !averages ? activeProfile?.records[detail.start] : undefined;
  const emptyDay = !averages && !dayRecord?.water && !dayRecord?.weight && !hasEnergyData(dayRecord);
  const detailStatus = futureDetail ? 'Fecha futura' : emptyDay ? 'Sin registros' : null;
  const detailActivityOnly = detail && detail.summary.energyDays > 0 && detail.summary.mealDays === 0;
  const detailExpenditure = detail ? bucketExpenditure(detail.summary, averages) : null;
  const consumedLabel = averages ? 'Consumidas promedio' : 'Consumidas';
  const balanceLabel = averages ? 'Balance promedio' : 'Balance';
  const recordedMonths = buckets.filter(bucket => bucket.summary.energyDays > 0).map(bucket => bucket.label.toLowerCase());

  return (
    <div className="charts-view charts-insights">
      <header className="charts-header">
        <div className="charts-heading">
          <h1 className="screen-title">Datos</h1>
          <p className="charts-range"><CalendarBlank size={16} aria-hidden="true" />{range}</p>
        </div>
        <SegmentedControl className="charts-period segmented-control--glass" label="Período" options={periodOptions}
          value={period} onChange={value => { setPeriod(value); setSelectedBucket(null); }} />
      </header>

      <section className="charts-panel charts-summary" aria-label={`Resumen de ${period.toLowerCase()}`}>
        <div key={`summary-${period}`} className="charts-kpis">
          <h2 className="sr-only">Resumen del período</h2>
          <div className="charts-summary-body">
            <div className="charts-summary-balance" data-empty={summary.balance === null}>
              <h3>Balance promedio</h3>
              <p className={`charts-balance-value ${balanceTone(summary.balance)}`}>{summary.balance === null ? 'Sin datos' : signed(summary.balance)}</p>
              {summary.balance !== null && unit}
              {summary.balance !== null && <p className={`charts-balance-label ${balanceTone(summary.balance)}`}>{getBalanceLabel(summary.balance)}</p>}
            </div>
            <div className="charts-summary-secondary">
              <dl className="charts-summary-metrics">
                <div><dt className="charts-metric-consumed">Consumidas</dt><dd>{summary.consumed === null ? 'Sin datos' : number(summary.consumed)}
                  {summary.consumed !== null && unit}</dd></div>
                <div><dt className="charts-metric-expenditure">Gasto comparable</dt><dd>{summary.expenditure === null ? 'Sin datos' : number(summary.expenditure)}
                  {summary.expenditure !== null && unit}</dd></div>
              </dl>
            </div>
          </div>
        </div>
        <div className="charts-summary-foot">
          <p className="charts-summary-note">{summary.mealDays > 0
            ? <>Las tres medias usan <strong>{mealDays}</strong>.</>
            : 'Sin comidas registradas hasta hoy.'}</p>
          <details className="charts-method">
            <summary>Cómo se calculan <CaretDown size={14} aria-hidden="true" /></summary>
            <p className="charts-insight">{insight}</p>
            <p className="charts-method-note">Consumidas, gasto comparable y balance usan los mismos días con comidas. El balance promedia la diferencia diaria entre consumo y gasto estimado. El redondeo puede producir pequeñas diferencias entre las cifras visibles.</p>
            <p>El gasto estimado incluye TMB, pasos y ejercicio registrado. El gasto de todos los días con datos incluye además los días con actividad sin comidas. Se excluyen las fechas futuras.</p>
            <p>Los registros pueden ser parciales, especialmente durante el día de hoy.</p>
          </details>
        </div>
        {hasAdditionalDays(summary) && <dl className="charts-summary-supplemental">
          <div>
            <dt>Gasto en todos los días con datos</dt>
            <dd><strong>{kcal(summary.energyExpenditure, false, true)}</strong> · {days(summary.energyDays)} con datos energéticos</dd>
          </div>
        </dl>}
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
            <h2 id="charts-energy-heading">Consumidas vs gasto</h2>
            {hasPlot && <p className="charts-secondary" id="charts-energy-reading">{period === 'Mes' ? 'Promedios diarios en grupos del mes.' : period === 'Año' ? 'Promedios diarios por mes.' : 'Valores diarios.'} {averages && 'Base: días con comidas.'} <span className="charts-plot-unit">{averages ? 'kcal/día' : 'kcal'}<span className="sr-only"> · Elegí un período para ver el detalle.</span></span></p>}
          </div>
          {hasPlot && <div className="charts-legend" role="group" aria-label="Leyenda">
            <span><i className="charts-key-consumed" aria-hidden="true" />Consumidas</span>
            <span><i className="charts-key-expenditure" aria-hidden="true" />Gasto comparable</span>
            {activityOnly && <span><i className={averages ? 'charts-key-unpaired' : 'charts-key-activity'} aria-hidden="true" />
              {averages ? 'Actividad sin comidas' : 'Gasto sin comidas'}</span>}
          </div>}
        </div>
        {!hasPlot ? (
          <div className="charts-empty" role="status">
            <ChartBar size={32} aria-hidden="true" />
            <p>Hasta hoy no hay comidas, pasos ni ejercicio registrados en este período.</p>
            <span>Registrá comidas y actividad para ver tu evolución.</span>
          </div>
        ) : (
          <>
            <div className="charts-plot" data-period={period}>
              <div className="charts-scale" aria-hidden="true">
                {scale.map(value => <span key={value}>{number(value)}</span>)}
              </div>
              <div key={`plot-${period}`} ref={plotRef} className="charts-plot-scroll">
                <div className={`charts-bars ${period === 'Año' ? 'charts-bars-year' : ''}`} role="list" aria-label={`Evolución de ${period.toLowerCase()}`} aria-describedby="charts-energy-reading">
                  {buckets.map(bucket => {
                    const item = bucket.summary;
                    const title = period === 'Mes' ? dateRange(bucket.start, bucket.end)
                      : `${bucket.title}, ${dateLabel(bucket.start, averages ? 'yyyy' : 'd MMM yyyy')}`;
                    const expenditure = bucketExpenditure(item, averages);
                    const state = bucket.start > today ? 'future'
                      : item.energyDays === 0 ? 'missing' : item.mealDays === 0 ? 'activity-only' : 'recorded';
                    const unpaired = state === 'activity-only';
                    const expenditureLabel = unpaired && !averages ? 'Gasto sin comidas' : 'Gasto comparable';
                    const consumed = item.consumed === null ? 'Sin comidas registradas' : kcal(item.consumed, false, averages);
                    const balanceText = unpaired ? 'Sin balance comparable' : getBalanceLabel(item.balance);
                    const accessible = state === 'future' ? `${title}. Fecha futura.`
                      : `${title}. ${consumedLabel}: ${consumed}. ${expenditureLabel}: ${kcal(expenditure, false, averages)}. ${balanceLabel}: ${kcal(item.balance, true, averages)}. ${balanceText}.`;
                    return (
                      <div key={bucket.start} role="listitem">
                        <button type="button" className="charts-bucket" aria-label={accessible}
                          data-has-energy={item.energyDays > 0} data-state={state}
                          aria-pressed={detail?.start === bucket.start}
                          aria-controls="charts-bucket-detail"
                          aria-describedby={detail?.start === bucket.start ? 'charts-bucket-detail' : undefined}
                          title={accessible}
                          onClick={() => setSelectedBucket(bucket.start)}>
                          <span className="charts-bar-pair" aria-hidden="true">
                            {(state === 'future' || state === 'missing' || (unpaired && averages)) &&
                              <span className="charts-bar-empty" />}
                            <span className="charts-bar-track">
                              {item.consumed !== null && <span className="charts-bar charts-bar-consumed" data-zero={item.consumed === 0} style={{ height: `${item.consumed / maxCalories * 100}%` }}>{item.consumed === 0 && <span>0</span>}</span>}
                            </span>
                            <span className="charts-bar-track">
                              {expenditure !== null && <span className={`charts-bar ${unpaired ? 'charts-bar-activity' : 'charts-bar-expenditure'}`}
                                data-zero={expenditure === 0} style={{ height: `${expenditure / maxCalories * 100}%` }}>
                                {expenditure === 0 && <span>0</span>}</span>}
                            </span>
                          </span>
                          <span className="charts-bucket-label" aria-hidden="true">{period === 'Mes' ? monthGroup(bucket.start, bucket.end) : bucket.label}</span>
                          <span className={`charts-bucket-balance ${balanceTone(item.balance)}`} aria-hidden="true">{state === 'future' ? 'Fut.' : item.balance === null ? '—' : signed(item.balance)}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="charts-plot-footer">
              <p className="charts-axis-caption">Balance debajo de cada período · {averages ? 'kcal/día' : 'kcal'}</p>
              {period === 'Año' && <div className="charts-year-navigation" data-overflow={plotOverflows}>
                <p className="charts-scroll-hint">12 meses · Deslizá o usá las flechas.</p>
                <div>
                  <button type="button" aria-label="Ver meses anteriores" onClick={() => {
                    const plot = plotRef.current;
                    if (plot) plot.scrollBy({ left: -plot.clientWidth * .8 });
                  }}><CaretLeft size={18} aria-hidden="true" /></button>
                  <button type="button" aria-label="Ver meses siguientes" onClick={() => {
                    const plot = plotRef.current;
                    if (plot) plot.scrollBy({ left: plot.clientWidth * .8 });
                  }}><CaretRight size={18} aria-hidden="true" /></button>
                </div>
              </div>}
              {period !== 'Año' && <p className="charts-scroll-hint" data-overflow={plotOverflows}>
                {period === 'Semana' ? 'Deslizá para ver todos los días.' : 'Deslizá para ver todos los grupos del mes.'}
              </p>}
            </div>
            {period === 'Año' && <p className="charts-activity-months">Con datos de energía · {recordedMonths.join(', ')}</p>}
            <div className="charts-detail-slot">
              <p className="charts-detail-prompt" hidden={!!detail}>Elegí un período del gráfico para ver su detalle.</p>
              <div className="charts-detail" id="charts-bucket-detail" role="group" aria-label="Detalle del gráfico"
                data-selected={Boolean(detail)} aria-hidden={!detail} inert={!detail}>
                <div className="charts-detail-header">
                  <div>
                    <h3>{detail ? period === 'Mes' ? dateRange(detail.start, detail.end) : detail.title : 'Detalle'}</h3>
                    {detail && period !== 'Mes' && <p className="charts-secondary">{dateLabel(detail.start, averages ? 'yyyy' : undefined)}</p>}
                  </div>
                  <button type="button" className="charts-detail-clear" disabled={!detail}
                    aria-label="Quitar selección del gráfico" title="Quitar selección" onClick={() => clearDetail(true)}>
                    <X size={16} aria-hidden="true" /><span>Quitar selección</span>
                  </button>
                </div>
                <dl>
                  <div><dt>{consumedLabel}</dt><dd title={!detailStatus && detail?.summary.consumed === null ? 'Sin comidas registradas' : undefined}>{!detail || detailStatus ? '—' : detail.summary.consumed === null ? 'Sin comidas registradas' : kcal(detail.summary.consumed, false, averages)}</dd></div>
                  <div><dt>{detailActivityOnly && !averages ? 'Gasto sin comidas' : 'Gasto comparable'}</dt><dd>{detail && !detailStatus ? kcal(detailExpenditure, false, averages) : '—'}</dd></div>
                  <div><dt>{balanceLabel}</dt><dd className={balanceTone(detail?.summary.balance ?? null)}>{detail && !detailStatus ? kcal(detail.summary.balance, true, averages) : '—'}</dd></div>
                </dl>
                <p className="charts-secondary charts-detail-caption">
                  <span className={`charts-detail-category ${balanceTone(detail?.summary.balance ?? null)}`}>
                    {detail && (detailStatus ?? (detailActivityOnly ? 'Sin balance comparable' : getBalanceLabel(detail.summary.balance)))}
                  </span>
                  {detail && !futureDetail && <span>{days(detail.summary.mealDays)} con comidas</span>}
                </p>
                {detail && averages && hasAdditionalDays(detail.summary) &&
                  <p className="charts-secondary charts-detail-supplemental">
                    Gasto en todos los días con datos · <strong>{kcal(detail.summary.energyExpenditure, false, true)}</strong> · {days(detail.summary.energyDays)} con datos energéticos
                  </p>}
              </div>
            </div>
          </>
        )}
        {futureEntries.map(([date, record]) => (
          <p key={date} className="charts-secondary">
            Fecha futura · {dateLabel(date)} · {[
              ...record.meals.map(meal => `${meal.name} (${number(meal.calories)} kcal)`),
              ...record.workouts.map(workout => `${workout.activity} (${number(workout.calories)} kcal)`),
              record.steps && `${number(record.steps)} pasos`, record.water && `${number(record.water)} ml de agua`,
              record.weight && `${number(record.weight)} kg`,
            ].filter(Boolean).join(' · ')}
          </p>
        ))}
      </section>

      <section key={`activity-${period}`} className="charts-panel charts-activity-panel" aria-labelledby="charts-activity-heading">
        <h2 id="charts-activity-heading">Actividad</h2>
        <div className="charts-activity">
          <div><Footprints size={20} aria-hidden="true" /><h3>Pasos promedio</h3>
            <p className="charts-activity-value">{summary.steps === null ? 'Sin datos' : number(summary.steps)}</p>
            <p className="charts-secondary">{summary.steps === null ? 'Sin pasos registrados' : `pasos/día · ${days(summary.stepDays)} con pasos`}</p>
          </div>
          <div><Barbell size={20} aria-hidden="true" /><h3>Gasto en entrenamientos</h3>
            <p className="charts-activity-value">{kcal(summary.workoutCalories)}</p>
          </div>
          <div><Timer size={20} aria-hidden="true" /><h3>Entrenamientos registrados</h3>
            <p className="charts-activity-value">{number(summary.workoutCount)}</p>
          </div>
          <div><Fire size={20} aria-hidden="true" /><h3>Racha de comidas</h3>
            <p className="charts-activity-value">{days(data.currentStreak)}</p>
          </div>
        </div>
      </section>

      {comparison && (
        <section key={`comparison-${period}`} className="charts-panel charts-comparison" aria-labelledby="charts-comparison-heading">
          <h2 id="charts-comparison-heading">Comparado con el período anterior</h2>
          <div className="charts-comparison-periods">
            <div><h3>Actual · {dateRange(data.start, data.end < today ? data.end : today)}</h3>
              <p>{mealDays}</p></div>
            <div><h3>Anterior · {dateRange(data.previousStart, data.previousEnd)}</h3>
              <p>{days(data.previousSummary.mealDays)} con comidas</p></div>
          </div>
          <dl>
            <div><dt>Consumidas</dt><dd>{signed(comparison.consumed)} <span>kcal/día</span></dd></div>
            <div><dt>Gasto comparable</dt><dd>{signed(comparison.expenditure)} <span>kcal/día</span></dd></div>
            <div><dt>Balance</dt><dd>{signed(comparison.balance)} <span>kcal/día</span></dd></div>
          </dl>
          <p className="charts-secondary">Actual menos anterior. {data.end > today ? 'El período actual está en curso. El anterior abarca el calendario completo. ' : ''}Cada período usa sus días con comidas registradas.</p>
        </section>
      )}
    </div>
  );
}
