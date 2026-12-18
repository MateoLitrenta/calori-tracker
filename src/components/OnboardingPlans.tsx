import { ArrowLeft, Check, CaretRight, Leaf, Lightning, Sparkle, X } from '@phosphor-icons/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { commercialCopy } from '../i18n/commercial.ts';
import { commercialPlansCopy } from '../i18n/commercialPlans.ts';
import { formatNumber, type Language } from '../i18n/language.ts';
import { annualCommercialTerms, formatCommercialAmount } from '../lib/commercialOffers.ts';
import { commercialReferencePlans as catalog, commercialReferencePrices as prices } from '../lib/commercialReferenceCatalog.ts';
import type { BillingPeriod, CommercialPlanSummary, PlanId } from '../types/commercial.ts';
import './OnboardingPlans.css';

interface Props {
  language: Language;
  lab?: boolean;
  onFinish: (plan: PlanId, outcome?: 'cancel' | 'failure') => void;
}

type Paid = Exclude<PlanId, 'free'>;
type View = 'choose' | 'compare' | 'preview';
const highlights = (item: CommercialPlanSummary, en: boolean) => {
  const days = Math.max(...item.capabilities.analysisDays);
  if (item.plan === 'free') return en
    ? `Unlimited manual logs, history, habits and ${item.limits.monthly} AI requests a month.`
    : `Registro manual ilimitado, historial, hábitos y ${item.limits.monthly} consultas de IA al mes.`;
  const coach = item.plan === 'ultra'
    ? (en ? 'Personal Coach with optional memory.' : 'Coach personalizado con memoria opcional.')
    : (en ? 'Coach chat, photos and dictation.' : 'Coach por chat, fotos y dictado.');
  return coach + (en
    ? ` ${item.limits.monthly} AI requests a month and up to ${days} days of analysis.`
    : ` ${item.limits.monthly} consultas de IA al mes y análisis de hasta ${days} días.`);
};

function quote(plan: PlanId, period: BillingPeriod, language: Language) {
  const price = prices.find(p => p.plan === plan && p.billingPeriod === period)!;
  const amount = (cents: number) => formatCommercialAmount(language, cents, price.currency);
  const total = plan === 'free' ? price.currency + ' 0' : amount(price.amountCents);
  const annual = period === 'year';
  const { savings, monthlyEquivalentCents } = annualCommercialTerms(price, prices);
  const unit = annual ? (language === 'en' ? 'year' : 'año') : (language === 'en' ? 'month' : 'mes');
  const equivalent = annual && plan !== 'free' ? amount(monthlyEquivalentCents) : null;
  const discount = annual && savings > 0 ? formatNumber(language, savings, { style: 'percent', maximumFractionDigits: 0 }) : '';
  return { total, unit, equivalent, discount };
}

function Benefits({ item, language }: { item: CommercialPlanSummary; language: Language }) {
  const en = language === 'en';
  const copy = commercialPlansCopy[language];
  const { limits, capabilities } = item;
  const usage = en ? `${limits.monthly} AI requests a month` : `${limits.monthly} consultas de IA al mes`;
  const points = item.plan === 'free'
    ? [usage, copy.manualHighlight, en ? 'Full history and charts' : 'Historial completo y gráficos',
      en ? 'Habit tracking' : 'Seguimiento de hábitos']
    : [usage, item.plan === 'ultra'
      ? (en ? 'Personal Coach with optional memory' : 'Coach personalizado con memoria opcional')
      : (en ? 'Coach chat' : 'Coach por chat'),
    en ? 'Photos and dictation' : 'Fotos y dictado',
    copy.analysisHighlight.replace('{count}', String(Math.max(...capabilities.analysisDays)))];
  return <ul className="onb-plans-benefits">
    {points.map(point => <li key={point}><Check aria-hidden="true" weight="bold" />{point}</li>)}
  </ul>;
}

// Each wide card opens the same preview as the compact selector. Only the
// existing lab preview can return a paid plan to its caller.
function PlanCards({ language, period, open }: {
  language: Language; period: BillingPeriod; open: (plan: PlanId) => void;
}) {
  const labels = commercialCopy[language].plans;
  const copy = commercialPlansCopy[language];
  const en = language === 'en';
  return <div className="onb-plans-cards" role="group" aria-label={copy.title}>
    {catalog.map(item => {
      const id = item.plan;
      const free = id === 'free';
      const { total, unit, equivalent, discount } = quote(id, period, language);
      const Icon = free ? Leaf : id === 'pro' ? Lightning : Sparkle;
      const billing = equivalent
        ? (en ? `About ${equivalent} a month` : `Aprox. ${equivalent} al mes`)
        : (en ? 'Monthly billing' : 'Facturación mensual');
      return <article key={id} className="onb-plans-card" data-plan={id}>
        <h2><Icon weight="fill" aria-hidden="true" />{labels[id]}
          {discount && <span>{en ? 'Save ' : 'Ahorrá '}{discount}</span>}
        </h2>
        <div className="onb-plans-total">
          <strong>{total}</strong>{!free && <small> / {unit}</small>}
        </div>
        <p>{free ? (en ? 'No card or expiry' : 'Sin tarjeta ni vencimiento') : billing}</p>
        <Benefits item={item} language={language} />
        <button type="button" data-testid={'choose-' + id} onClick={() => open(id)}>
          {free ? (en ? 'Continue for free' : 'Continuar gratis') : (en ? 'View ' : 'Ver ') + labels[id]}
        </button>
      </article>;
    })}
  </div>;
}

function Comparison({ language }: Pick<Props, 'language'>) {
  const labels = commercialCopy[language].plans;
  const copy = commercialPlansCopy[language];
  const en = language === 'en';
  const rows: [string, (plan: CommercialPlanSummary) => number | string][] = [
    [en ? 'USD / month' : 'USD / mes', p => quote(p.plan, 'month', language).total.replace(/^USD\s*/, '')],
    [en ? 'USD / year' : 'USD / año', p => quote(p.plan, 'year', language).total.replace(/^USD\s*/, '')],
    [en ? 'AI / day' : 'IA / día', p => p.limits.daily],
    [en ? 'AI / month' : 'IA / mes', p => p.limits.monthly],
    [en ? 'Photos / day' : 'Fotos / día', p => p.limits.photoDaily],
    [en ? 'Dictations / day' : 'Dictados / día', p => p.limits.audioDaily],
    [en ? 'Active sports goals' : 'Metas deportivas activas', p => p.limits.activeGoals],
    [en ? 'Workout AI' : 'IA deportiva', p => p.capabilities.workoutEstimate ? (en ? 'Yes' : 'Sí') : 'No'],
    ['Coach', p => !p.capabilities.coach ? 'Demo' : p.plan === 'ultra' ? 'Personal' : 'Chat'],
    [en ? 'Analysis (days)' : 'Análisis (días)', p => p.capabilities.analysisDays.join(' · ') || '—'],
    [en ? 'Memory' : 'Memoria', p => p.plan === 'ultra' ? (en ? 'Optional' : 'Opcional') : '—'],
  ];
  return <>
    <p className="onb-plans-lead">{copy.manual}</p>
    <table aria-label={copy.comparison}>
      <thead><tr><th scope="col">{copy.feature}</th>
        {catalog.map(p => <th scope="col" key={p.plan}>{labels[p.plan]}</th>)}</tr></thead>
      <tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th>
        {catalog.map(p => <td key={p.plan}>{value(p)}</td>)}</tr>)}</tbody>
    </table>
    <p className="onb-plans-note">{copy.aiUsage}</p>
  </>;
}

export default function OnboardingPlans({ language, lab = false, onFinish }: Props) {
  const [view, setView] = useState<View>('choose');
  const [plan, setPlan] = useState<Paid>('ultra');
  const [period, setPeriod] = useState<BillingPeriod>('year');
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const en = language === 'en';
  const labels = commercialCopy[language];
  const copy = commercialPlansCopy[language];
  const free = () => onFinish('free');
  const back = () => setView('choose');
  const selected = catalog.find(p => p.plan === plan)!;
  const { total, unit, equivalent, discount } = quote(plan, period, language);
  const legalSuffix = en ? '-en.html' : '.html';
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [view]);

  return <main className="onb-plans" lang={language} onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); free(); }
  }}>
    <div className="onb-plans-panel" data-view={view}>
      <header>
        {view === 'choose'
          ? <span className="onb-plans-brand"><img src="/brand/calori-logo-symbol.png" width="32" height="32" alt="" />CALORI</span>
          : <button type="button" data-testid="back" onClick={back} aria-label={en ? 'Back to plans' : 'Volver a los planes'}><ArrowLeft weight="bold" /></button>}
        <button type="button" data-testid="close" onClick={free} aria-label={en ? 'Close and continue free' : 'Cerrar y continuar gratis'}><X weight="bold" /></button>
      </header>
      <div className="onb-plans-body" ref={body} key={view}>
        <h1 tabIndex={-1} ref={heading}>{view === 'compare' ? copy.comparison : view === 'preview' ? 'CALORI ' + labels.plans[plan] :
          en ? 'Choose your plan' : 'Elegí cómo seguir'}</h1>
        {view === 'choose' && <>
          <p className="onb-plans-lead">{en ? 'Your account already includes Free.' : 'Tu cuenta ya incluye el plan Gratis.'}</p>
          <div className="onb-plans-period" role="group" aria-label={copy.billingPeriod}>
            <button type="button" data-testid="monthly" aria-pressed={period === 'month'} onClick={() => setPeriod('month')}>{labels.periods.month}</button>
            <button type="button" data-testid="annual" aria-pressed={period === 'year'} onClick={() => setPeriod('year')}>
              {labels.periods.year} <span>−{quote(plan, 'year', language).discount}</span>
            </button>
          </div>
          <PlanCards language={language} period={period} open={id => {
            if (id === 'free') return free();
            setPlan(id);
            setView('preview');
          }} />
          <div className="onb-plans-options" role="group" aria-label={copy.title}>
            {catalog.map(item => {
              const id = item.plan;
              if (id === 'free') return null;
              const price = quote(id, period, language);
              const Icon = id === 'ultra' ? Sparkle : Lightning;
              return <button type="button" key={id} data-testid={id} className="onb-plans-choice"
                aria-pressed={plan === id} onClick={() => setPlan(id)}>
                <span className="onb-plans-row">
                  <strong><Icon aria-hidden="true" weight="fill" />{labels.plans[id]}</strong>
                  <span className="onb-plans-price">{price.total} <small>/ {price.unit}</small></span>
                  <span className="onb-plans-check" aria-hidden="true">{plan === id && <Check weight="bold" />}</span>
                </span>
                {price.equivalent && <span className="onb-plans-saving">
                  {en ? 'About ' : 'Aprox. '}{price.equivalent}{en ? ' a month' : ' al mes'}
                </span>}
                <span className="onb-plans-detail">{highlights(item, en)}</span>
              </button>;
            })}
            <div className="onb-plans-included">
              <div className="onb-plans-row"><strong>{labels.plans.free}</strong><span className="onb-plans-price">{quote('free', period, language).total}</span></div>
              <span className="onb-plans-detail">{highlights(catalog.find(p => p.plan === 'free')!, en)}</span>
            </div>
          </div>
          <button type="button" className="onb-plans-compare" data-testid="compare" onClick={() => setView('compare')}>
            {en ? 'Compare all three plans' : 'Comparar los tres planes'} <CaretRight weight="bold" aria-hidden="true" />
          </button>
        </>}
        {view === 'compare' && <Comparison language={language} />}
        {view === 'preview' && <>
          <p className="onb-plans-lead">{lab ? (en ? 'Local simulation' : 'Simulación local') : (en ? 'Plan preview' : 'Vista previa del plan')}</p>
          <div className="onb-plans-preview">
            <div className="onb-plans-quote">
              <strong>{total}</strong> / {unit}
              {equivalent && <p>{copy.paidUpfront}. {en ? 'About ' : 'Aprox. '}{equivalent}{en ? ' a month' : ' al mes'}.</p>}
              {discount && <p>{en ? 'Save about ' : 'Ahorrás aprox. '}{discount}{en ? ' compared with monthly billing.' : ' frente al pago mensual.'}</p>}
            </div>
            <div className="onb-plans-preview-detail">
              <Benefits item={selected} language={language} />
              <p className="onb-plans-lead">{highlights(selected, en)}</p>
              <p className="onb-plans-note" role="status">{lab
                ? en ? 'This simulation will not charge you or start a subscription.' : 'La simulación no genera cargos ni activa una suscripción.'
                : copy.paymentsUnavailable}</p>
              {lab && <div className="onb-plans-tests">
                <button type="button" data-testid="cancel" onClick={() => onFinish('free', 'cancel')}>{en ? 'Cancel simulation' : 'Cancelar simulación'}</button>
                <button type="button" data-testid="failure" onClick={() => onFinish('free', 'failure')}>{en ? 'Simulate failure' : 'Simular error'}</button>
              </div>}
            </div>
          </div>
        </>}
        <div className="onb-plans-legal">
          <a target="_blank" rel="noopener noreferrer" href={'/legal/terms' + legalSuffix}>{en ? 'Terms' : 'Términos'}</a>
          <a target="_blank" rel="noopener noreferrer" href={'/legal/privacy' + legalSuffix}>{en ? 'Privacy' : 'Privacidad'}</a>
        </div>
      </div>
      <footer>
        {view === 'choose' ? <button type="button" className="onb-plans-main" data-testid="paid" onClick={() => setView('preview')}>
          {en ? 'View ' : 'Ver '}{labels.plans[plan]} · {total} / {unit}
        </button> : view === 'preview' && lab
          ? <button type="button" className="onb-plans-main" data-testid="simulate" onClick={() => onFinish(plan)}>
            {en ? 'Simulate ' : 'Simular '}{labels.plans[plan]}</button>
          : <button type="button" className="onb-plans-main" onClick={back}>{en ? 'Back to plans' : 'Volver a elegir'}</button>}
        <button type="button" data-testid="free" className="onb-plans-free" onClick={free}>{en ? 'Continue for free' : 'Continuar gratis'}</button>
        <p>{en ? 'No card, expiration or trial required.' : 'Sin tarjeta, vencimiento ni prueba obligatoria.'}</p>
      </footer>
    </div>
  </main>;
}
