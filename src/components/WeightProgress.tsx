import { useState } from 'react';
import { CaretLeft, CaretRight, Scales } from '@phosphor-icons/react';
import { formatDate, formatNumber, type Language } from '../i18n/language.ts';
import { chartPresentation } from '../utils/chartPresentation.ts';
import { monthlyWeights, type WeightDay, type weightProgress } from '../utils/weightProgress.ts';
import './WeightProgress.css';

type Stats = ReturnType<typeof weightProgress>;
type Props = { stats: Stats; language: Language; past: boolean; onDate: (date: string) => void;
  annual?: boolean; openMonth?: (date: string) => void; backToYear?: () => void;
  selectedDate?: string; onSelect: (date: string) => void };
const series = ['weight', 'mean', 'target'] as const;
type Series = typeof series[number];

function plotScale(days: WeightDay[], visible: Series[]) {
  const values = days.flatMap(day => visible.map(key => day[key])).filter(v => v !== null);
  const min = Math.min(...values), max = Math.max(...values);
  const step = Math.max(.5, Math.ceil((max - min) * 3) / 10);
  const low = Math.max(0, Math.floor(((min + max) / 2 - 2 * step) * 10) / 10);
  return { ticks: [4, 3, 2, 1, 0].map(i => low + step * i), y: (v: number) => 100 - (v - low) * 25 / step };
}

// Slots are consecutive days or calendar months. Never
// bridge missing observations. Targets occupy full slots, even a single day.
function lines(days: WeightDay[], key: Series, y: (v: number) => number) {
  let path = '';
  const dots = [];
  const dx = 100 / days.length;
  for (const [i, day] of days.entries()) {
    const value = day[key];
    if (value === null) continue;
    const x = dx * (i + .5), height = y(value);
    const start = (days[i - 1]?.[key] ?? null) === null;
    if (key === 'target') {
      if (days[i - 1]?.target !== value) path += 'M' + (dx * i) + ' ' + height;
      if (days[i + 1]?.target !== value) path += 'H' + dx * (i + 1);
    } else {
      path += (start ? 'M' : 'L') + x + ' ' + height;
      if (key === 'weight' || (start && days[i + 1]?.mean == null)) {
        dots.push(<circle key={i} cx={x + '%'} cy={height + '%'} r="3" />);
      }
    }
  }
  return <g key={key} data-line={key}>
    <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>{dots}
  </g>;
}

function WeightPlot({ stats: { days: daily }, annual, openMonth, past, language, selectedDate, onSelect }: Omit<Props, 'onDate'>) {
  const months = annual ? monthlyWeights(daily) : undefined;
  const days = months ?? daily;
  const selected = days.findIndex(d => annual ? d.date.slice(0, 7) === selectedDate?.slice(0, 7) : d.date === selectedDate);
  const select = (i: number) => onSelect(days[i].date);
  const [hidden, setHidden] = useState<Series[] | null>(null);
  const en = language === 'en', { date } = chartPresentation(language);
  const available = series.filter(key => days.some(d => d[key] !== null));
  const enabled = available.filter(key => !hidden?.includes(key));
  const visible = enabled.length ? enabled : available;
  const { ticks, y } = plotScale(days, visible);
  const latest = days.findLastIndex(d => d.weight !== null);
  const index = selected >= 0 ? selected : latest;
  const day = days[index];
  const x = (i: number) => 100 * (i + .5) / days.length + '%';
  const monthName = (d: WeightDay, short = false) => formatDate(language, new Date(d.date + 'T12:00:00Z'),
    { month: short ? 'short' : 'long', timeZone: 'UTC' });
  const title = annual ? monthName(day) + ' ' + day.date.slice(0, 4) : date(day.date);
  const month = months?.[index];
  const label = months ? {
    weight: en ? 'Monthly average' : 'Media mensual', target: en ? 'Closing goal' : 'Meta al cierre', mean: '',
  } : { weight: en ? 'Weight' : 'Peso', mean: en ? '7-day avg' : 'Media 7 días', target: en ? 'Goal' : 'Meta' };
  const kg = (v: number) => formatNumber(language, v, { maximumFractionDigits: 1 });
  const parts = available.map(key => label[key] + ' · ' + (day[key] === null ? '—' : kg(day[key]) + '\u00a0kg')
    + (key === 'mean' ? ' (' + day.coverage + '/7)' : ''));
  if (month) {
    parts.push(month.coverage === 0 ? (en ? 'No measurements' : 'Sin mediciones')
      : month.coverage === 1 ? (en ? '1 measurement' : '1 medición')
        : month.coverage + (en ? ' measurements' : ' mediciones'));
    if (month.coverage > 0 && (month.coverage < 3 || month.coverage * 2 < month.elapsed)) {
      parts.push((en ? 'Limited coverage' : 'Poca cobertura') + ' (' + month.coverage + '/' + month.elapsed + ')');
    }
    if (month.changed) parts.push(en ? 'Goal changed' : 'Cambio de meta');
    if (!past && index === days.length - 1) parts.push(en ? 'In progress' : 'En curso');
  }
  const middle = Math.floor(days.length / 2);
  const marker = (key: Series) => !visible.includes(key) || day[key] === null ? null :
    <circle key={key} data-line={key} cx={x(index)} cy={y(day[key]) + '%'} r={key === 'weight' ? 5 : 4} stroke="var(--fit-ink)" strokeWidth="1.5" />;
  return <div className="weight-plot">
    <div className="weight-legend" role="group" aria-label={en ? 'Visible series' : 'Series visibles'}>
      {available.map(key => {
        const active = visible.includes(key);
        return <button key={key} type="button" aria-pressed={active} disabled={active && visible.length === 1}
          onClick={() => setHidden(available.filter(k => k === key ? active : !visible.includes(k)))}>
          <i data-line={key} aria-hidden="true" />{label[key]}</button>;
      })}
    </div>
    <div className="weight-axis">
      <div aria-hidden="true"><span>kg</span>{ticks.map(v => <span key={v}>{kg(v)}</span>)}</div>
      <div className="weight-canvas" role="slider" tabIndex={0} aria-label={annual ? (en ? 'Select a month' : 'Seleccionar mes') : (en ? 'Select a date' : 'Seleccionar fecha')}
        aria-valuemin={1} aria-valuemax={days.length} aria-valuenow={index + 1} aria-valuetext={title + ' · ' + parts.join(' · ')}
        onKeyDown={event => {
          const keys: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: index + 1,
            ArrowDown: index - 1, Home: 0, End: days.length - 1, PageUp: index + 7, PageDown: index - 7 };
          if (Object.hasOwn(keys, event.key)) {
            event.preventDefault();
            select(Math.max(0, Math.min(days.length - 1, keys[event.key])));
          }
        }}
        onClick={event => {
          const rect = event.currentTarget.getBoundingClientRect();
          select(Math.max(0, Math.min(days.length - 1, Math.floor((event.clientX - rect.left) * days.length / rect.width))));
        }}>
        <svg width="100%" height="100%" aria-hidden="true">
          {months?.map((m, i) => m.weight === null &&
            <rect key={m.date} x={100 * i / days.length + '%'} width={100 / days.length + '%'} height="100%" fill="var(--fit-rule)" opacity=".35" />)}
          {ticks.map((v, i) => <line key={v} x2="100%" y1={i * 25 + '%'} y2={i * 25 + '%'} stroke="var(--fit-rule)" />)}
          {visible.map(key => lines(days, key, y))}
          {visible.includes('weight') && <circle data-line="weight" cx={x(latest)} cy={y(days[latest].weight!) + '%'} r="5" />}
          <line x1={x(index)} x2={x(index)} y2="100%" stroke="var(--fit-quiet)" strokeDasharray="3 4" />
          {visible.map(marker)}
        </svg>
        {months ? <div aria-hidden="true" className="weight-months">
          {months.map((m, i) => <span key={m.date} data-empty={m.weight === null} data-selected={i === index}>
            {monthName(m, true).slice(0, 3)}</span>)}
        </div> : <div aria-hidden="true">{(days.length === 1 ? [0] : days.length < 5 ? [0, days.length - 1] :
          [0, middle, days.length - 1]).map(i => <span key={i}>{date(days[i].date, false)}</span>)}</div>}
      </div>
    </div>
    <div className="weight-detail">
      <button type="button" disabled={!index} aria-label={annual ? (en ? 'Previous chart month' : 'Mes previo del gráfico') : en ? 'Previous day' : 'Día anterior'} onClick={() => select(index - 1)}><CaretLeft /></button>
      <div aria-live="polite" aria-atomic="true"><strong>{title}</strong><div>{parts.map(part => <span key={part}>{part}</span>)}</div>
        {month && <button type="button" className="weight-drill" onClick={() => openMonth?.(day.date)}>
          {en ? 'View ' : 'Ver '}{monthName(day)}<CaretRight aria-hidden="true" /></button>}
      </div>
      <button type="button" disabled={index === days.length - 1} aria-label={annual ? (en ? 'Next chart month' : 'Próximo mes del gráfico') : en ? 'Next day' : 'Día siguiente'} onClick={() => select(index + 1)}><CaretRight /></button>
    </div>
  </div>;
}

export default function WeightProgress({ stats, language, past, onDate, backToYear, ...selection }: Props) {
  const { count, last, prior, change, trend, ratio, reference, difference, initial, baseline, maintenance, dirty } = stats;
  const { date } = chartPresentation(language);
  const en = language === 'en';
  const kg = (v: number | null, sign = false) => v === null ? '—' : formatNumber(language, v,
    { maximumFractionDigits: Math.abs(v) < .05 ? 3 : 1, signDisplay: sign ? 'exceptZero' : 'auto' }) + ' kg';
  const trends = {
    toward: en ? 'Closer to your goal' : 'Hacia tu meta', away: en ? 'Moving away from your goal' : 'Te alejás de tu meta',
    stable: en ? 'Stable trend' : 'Tendencia estable', neutral: en ? 'No trend rating' : 'Sin valoración',
    insufficient: en ? 'Not enough data' : 'Datos insuficientes', pending: en ? 'Sync pending' : 'Sincronización pendiente',
  };
  const goalState = ratio !== null && ratio > 1 ? (en ? 'Beyond goal' : 'Meta superada')
    : !dirty && difference === 0 && !maintenance ? (en ? 'Goal reached' : 'Meta alcanzada')
    : ratio !== null && ratio < 0 ? (en ? 'Further than at start' : 'Más lejos que al inicio') : '';
  const percent = ratio !== null ? Math.min(100, Math.max(0, ratio * 100)) : null;
  const percentLabel = percent === null ? '' : percent >= 99.95 && percent < 100 ? '< 100 %'
    : percent > 0 && percent < .05 ? '< ' + formatNumber(language, .1) + ' %'
    : formatNumber(language, percent, { maximumFractionDigits: 1 }) + ' %';
  return <section data-section="weight" tabIndex={-1} className="charts-panel weight-progress" aria-labelledby="weight-title">
    <header><h2 id="weight-title"><Scales aria-hidden="true" />{en ? 'Weight progress' : 'Evolución del peso'}</h2>
      <span>{count} {en ? count === 1 ? 'measurement' : 'measurements' : count === 1 ? 'medición' : 'mediciones'}</span></header>
    {backToYear && <button type="button" className="weight-drill" onClick={backToYear}>
      <CaretLeft aria-hidden="true" />{en ? 'Back to ' : 'Volver a '}{stats.days[0].date.slice(0, 4)}</button>}
    {!last ? <div className="weight-empty">
      <p>{en ? 'No weigh-ins in this period.' : 'Sin mediciones en este período.'}</p>
      {prior && <button type="button" onClick={() => onDate(prior.dateStr)}>
        {en ? 'View last weigh-in' : 'Ver última medición'} · {date(prior.dateStr)}</button>}
    </div> : <>
      <div className="weight-body">
        <div className="weight-summary">
          <div><span>{past ? en ? 'Last in period' : 'Última del período' : en ? 'Latest weigh-in' : 'Última medición'} · {date(last.date, past)}</span>
            <strong>{kg(last.weight)}</strong></div>
          <div><span>{en ? 'Period change' : 'Cambio del período'}</span><strong>{kg(change, true)}</strong>
            <span data-trend={trend}>{trends[trend]}</span></div>
          <div><span>{en ? '7-day average' : 'Promedio de 7 días'}</span><strong>{kg(last.mean)}</strong>
            <span>{last.coverage} {en ? 'of 7 days logged' : 'de 7 días con datos'}</span></div>
        </div>
        <WeightPlot past={past} {...selection} stats={stats} language={language} />
      </div>
      {reference !== null && <footer>
        <div><strong>{maintenance ? en ? 'Reference' : 'Referencia' : en ? 'Goal' : 'Meta'} · {kg(reference)}</strong>
          <strong>{goalState} {percentLabel}</strong></div>
        {percent !== null && <div className="weight-track" aria-hidden="true"><div style={{ width: percent + '%' }} /></div>}
        <div>{initial && <span>{en ? 'Start' : 'Inicio'} · {kg(baseline)} · {date(initial)}</span>}
          <span>{difference === null ? en ? 'Awaiting measurement' : 'Falta una medición'
            : maintenance ? kg(difference, true) + (en ? ' vs reference' : ' respecto de la referencia')
            : kg(Math.abs(difference)) + (en ? ' from goal' : ' de la meta')}</span></div>
      </footer>}
    </>}
  </section>;
}
