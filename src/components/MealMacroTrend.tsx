import { useId, useLayoutEffect, useRef, useState } from 'react';
import { formatNumber, interpolate, type Language } from '../i18n/language.ts';
import { mealMacrosCopy } from '../i18n/mealMacros.ts';
import { macroReading, MEAL_MACRO_KEYS, roundMacroGrams, type MealMacroKey } from '../lib/mealMacros.ts';
import { revealChartBar } from '../utils/revealChartBar.ts';
import { chartPresentation } from '../utils/chartPresentation.ts';
import type { ChartBucket, ChartPeriod } from '../utils/chartStats.ts';
import './MealMacroTrend.css';

const trendCopy = {
  es: {
    title: 'Evolución de macronutrientes',
    daily: 'Gramos registrados por día.',
    average: 'Promedio diario de cada nutriente en los días con datos para ese nutriente.',
    markers: 'Barras rayadas: cobertura parcial. Línea en la base: cero registrado. Círculo vacío: sin datos.',
    scroll: 'Desplazá el gráfico para ver más fechas.',
    compact: '{meals}/{totalMeals} comidas · {days}/{totalDays} días con comidas',
    coverage: '{meals} de {totalMeals} comidas · {days} de {totalDays} días con comidas',
    dailyCoverage: '{meals} de {totalMeals} comidas',
    averageUnit: 'g/día',
    future: 'Fecha futura',
  },
  en: {
    title: 'Macronutrient trends',
    daily: 'Recorded grams per day.',
    average: 'Daily average for each nutrient across days with data for that nutrient.',
    markers: 'Striped bars: partial coverage. Baseline mark: recorded zero. Open circle: no data.',
    scroll: 'Scroll the chart to see more dates.',
    compact: '{meals}/{totalMeals} meals · {days}/{totalDays} days with meals',
    coverage: '{meals} of {totalMeals} meals · {days} of {totalDays} days with meals',
    dailyCoverage: '{meals} of {totalMeals} meals',
    averageUnit: 'g/day',
    future: 'Future date',
  },
};

export default function MealMacroTrend({ language, buckets, period, today }: {
  language: Language;
  buckets: readonly ChartBucket[];
  period: ChartPeriod;
  today: string;
}) {
  const heading = useId();
  const legend = useId();
  const detail = useId();
  const [selected, select] = useState<string>();
  const copy = mealMacrosCopy[language];
  const trend = trendCopy[language];
  const { axisLabel, bucketTitle, date } = chartPresentation(language);
  const average = period !== 'Semana';
  const unit = average ? trend.averageUnit : copy.unit;
  const formatGrams = (value: number) => formatNumber(language, value, { maximumFractionDigits: 1 });
  const valueFor = (bucket: ChartBucket, key: MealMacroKey) => {
    const { grams } = macroReading(bucket.macros, key);
    return grams === null || !average ? grams : roundMacroGrams(grams / bucket.macros.knownDays[key]);
  };
  const hasValues = (bucket: ChartBucket) => MEAL_MACRO_KEYS.some(key => bucket.macros.nutrients[key].knownMeals > 0);
  const latest = buckets.findLast(hasValues);
  const current = buckets.find(bucket => bucket.start === selected) ?? latest;
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const viewport = scroll.current;
    const active = viewport?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!viewport || !active) return;
    // Keep the detail in view on selection or layout changes only. A manual
    // pan (or an unrelated render) must not snap back to the selected bar.
    let previousWidth = -1;
    let previousPlot = -1;
    const reveal = () => {
      const width = viewport.clientWidth;
      const plot = viewport.scrollWidth;
      if (width === previousWidth && plot === previousPlot) return;
      previousWidth = width;
      previousPlot = plot;
      revealChartBar(viewport, active);
    };
    reveal();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reveal);
    observer.observe(viewport);
    if (viewport.firstElementChild) observer.observe(viewport.firstElementChild);
    return () => observer.disconnect();
  }, [current?.start, period, language]);

  const peak = Math.max(1, ...buckets.flatMap(bucket => MEAL_MACRO_KEYS.map(key => valueFor(bucket, key) ?? 0)));
  const max = peak > 10 ? Math.ceil(peak / 10) * 10 : Math.ceil(peak);
  const label = (bucket: ChartBucket) => period === 'Semana'
    ? `${bucketTitle(bucket, period)}, ${date(bucket.start)}`
    : bucketTitle(bucket, period);
  const valueLabel = (bucket: ChartBucket, key: MealMacroKey) => {
    const value = valueFor(bucket, key);
    return value === null ? copy.unknown : `${macroReading(bucket.macros, key).estimated ? '≈ ' : ''}${formatGrams(value)} ${unit}`;
  };

  const coverage = (bucket: ChartBucket, key: MealMacroKey) =>
    interpolate(!average ? trend.dailyCoverage : bucket.macros.sharedCoverage ? trend.coverage : trend.compact, {
      meals: formatNumber(language, bucket.macros.nutrients[key].knownMeals),
      totalMeals: formatNumber(language, bucket.macros.mealCount),
      days: formatNumber(language, bucket.macros.knownDays[key]),
      totalDays: formatNumber(language, bucket.macros.mealDays),
    });
  return <section data-section="macros" tabIndex={-1} className="charts-panel macro-trend" data-period={period} aria-labelledby={heading}>
    <h2 id={heading}>{trend.title}</h2>
    {!current ? <p className="charts-secondary macro-trend-description">{copy.unavailable}</p> : <>
      <p className="charts-secondary macro-trend-description">{average ? trend.average : trend.daily}</p>
      <ul className="macro-trend-legend">
        {MEAL_MACRO_KEYS.map(key => <li key={key} data-nutrient={key}><i aria-hidden="true" />{copy.labels[key]}</li>)}
      </ul>
      <div className="macro-trend-chart">
        <div className="macro-trend-axis" aria-hidden="true"><span>{formatGrams(max)} {unit}</span><span>0</span></div>
        <div className="macro-trend-scroll" ref={scroll}>
          <div className="macro-trend-plot" role="list" aria-describedby={legend}>
            {buckets.map(bucket => {
              const future = bucket.start > today;
              const name = future ? `${label(bucket)}. ${trend.future}`
                : `${label(bucket)}. ${MEAL_MACRO_KEYS.map(key => {
                  const reading = macroReading(bucket.macros, key);
                  const coverage = reading.state === 'partial' ? ' · ' + interpolate(trend.dailyCoverage, {
                    meals: formatNumber(language, reading.knownMeals), totalMeals: formatNumber(language, reading.mealCount),
                  }) : '';
                  return `${copy.labels[key]}: ${valueLabel(bucket, key)}${coverage}`;
                }).join(', ')}`;
              return <div role="listitem" key={bucket.start}>
                <button type="button" aria-pressed={current.start === bucket.start} aria-controls={detail}
                  aria-label={name} title={name} onClick={() => select(bucket.start)}>
                  <span className="macro-trend-bars" aria-hidden="true">
                    {!future && MEAL_MACRO_KEYS.map(key => {
                      const value = valueFor(bucket, key);
                      return <span key={key} className="macro-trend-bar" data-nutrient={key}
                        data-partial={macroReading(bucket.macros, key).state === 'partial'}
                        data-value={value === null ? 'missing' : value === 0 ? 'zero' : 'known'}
                        style={value === null ? undefined : { height: `${value / max * 100}%` }} />;
                    })}
                  </span>
                  <span aria-hidden="true">{axisLabel(bucket, period)}</span>
                </button>
              </div>;
            })}
          </div>
        </div>
      </div>
      <p className="charts-secondary macro-trend-scroll-hint">{trend.scroll}</p>
      <p id={legend} className="charts-secondary macro-trend-description">{trend.markers}</p>
      <div id={detail} className="macro-trend-detail" aria-live="polite">
        <h3>{label(current)}</h3>
        {current.start > today ? <p className="charts-secondary">{trend.future}</p>
          : current.macros.mealCount === 0 ? <p className="charts-secondary">{copy.unavailable}</p>
            : <><dl className="meal-macro-values">
              {MEAL_MACRO_KEYS.map(key => <div key={key}>
                <dt>{copy.labels[key]}</dt>
                <dd>
                  {valueFor(current, key) === null ? <span className="meal-macro-unknown">{copy.unknown}</span> : valueLabel(current, key)}
                  {!current.macros.sharedCoverage && <small className="meal-macro-coverage">{coverage(current, key)}</small>}
                </dd>
              </div>)}
            </dl>
            {current.macros.sharedCoverage && <p className="charts-secondary macro-common">
              {language === 'en' ? 'Coverage' : 'Cobertura'} · {coverage(current, 'proteinG')}
            </p>}</>}
      </div>
    </>}
  </section>;
}
