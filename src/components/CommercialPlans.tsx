import { Check, Minus, X } from '@phosphor-icons/react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { commercialCopy } from '../i18n/commercial.ts';
import { commercialPlansCopy } from '../i18n/commercialPlans.ts';
import { formatNumber, interpolate, languageTags, translatePlural, type Language } from '../i18n/language.ts';
import { commercialPlanOrder, type BillingPeriod, type CommercialPlanSummary, type CommercialPrice, type PlanId } from '../types/commercial.ts';
import type { ActiveCommercialStatus } from '../types/commercialUsage.ts';
import SegmentedControl from './SegmentedControl';
import './CommercialPlans.css';

const periods = ['month', 'year'] as const;

interface CommercialPlansProps {
  status: ActiveCommercialStatus;
  language: Language;
  onClose: () => void;
}

function priceText(language: Language, cents: number, currency: string) {
  return formatNumber(language, cents / 100, { style: 'currency', currency, currencyDisplay: 'code' });
}

function PlanPrice({ language, period, plan, offers }: {
  language: Language;
  period: BillingPeriod;
  plan: PlanId;
  offers: CommercialPrice[];
}) {
  const copy = commercialPlansCopy[language];
  const offer = offers.find(price => price.plan === plan && price.billingPeriod === period);
  if (!offer) return <p className="commercial-plan-price">{copy.unavailablePrice}</p>;
  if (offer.amountCents === 0) return <p className="commercial-plan-price"><strong>{commercialCopy[language].price.free}</strong></p>;

  const month = period === 'year' ? offers.find(price => price.plan === plan && price.billingPeriod === 'month'
    && price.currency === offer.currency && price.market === offer.market) : undefined;
  const savings = month?.amountCents ? 1 - offer.amountCents / (month.amountCents * 12) : 0;
  return (
    <div className="commercial-plan-pricing">
      <p className="commercial-plan-price">
        <strong>{priceText(language, offer.amountCents, offer.currency)}</strong>
        <span>{period === 'month' ? copy.perMonth : copy.perYear}</span>
      </p>
      {period === 'year' && <div className="commercial-plan-annual">
        <p>{copy.paidUpfront}</p>
        <p>{interpolate(copy.monthlyEquivalent, { price: priceText(language, Math.round(offer.amountCents / 12), offer.currency) })}</p>
        {savings > 0 && <p className="commercial-plan-savings">{interpolate(copy.savings, {
          percent: formatNumber(language, savings, { style: 'percent', maximumFractionDigits: 1 }),
        })}</p>}
      </div>}
    </div>
  );
}

function PlanComparison({ language, catalog, headingId }: { language: Language; catalog: CommercialPlanSummary[]; headingId: string }) {
  const copy = commercialPlansCopy[language];
  const shared = commercialCopy[language];
  const quotaRows = ['daily', 'monthly', 'photoDaily', 'audioDaily', 'activeGoals'] as const;
  const featureRows = ['coach', 'mealEstimate', 'workoutEstimate'] as const;
  const list = new Intl.ListFormat(languageTags[language], { type: 'conjunction' });
  const included = (available: boolean) => (
    <span className="commercial-plan-inclusion" data-included={available}>
      {available ? <Check size={18} weight="bold" aria-hidden="true" /> : <Minus size={18} aria-hidden="true" />}
      <span className="sr-only">{available ? copy.included : copy.excluded}</span>
    </span>
  );

  return (
    <section className="commercial-plan-details" aria-labelledby={headingId}>
      <h3 id={headingId}>{copy.comparison}</h3>
      <p>{copy.manual}</p>
      <table className="commercial-plan-comparison" role="table" aria-labelledby={headingId}>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader" className="commercial-plan-feature-column">{copy.feature}</th>
            {catalog.map(({ plan }) => <th key={plan} scope="col" role="columnheader" data-plan={plan}>{shared.plans[plan]}</th>)}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {quotaRows.map(key => <tr key={key} role="row">
            <th scope="row" role="rowheader">{copy[key]}</th>
            {catalog.map(({ plan, limits }) => <td key={plan} role="cell" data-plan={plan}>{formatNumber(language, limits[key])}</td>)}
          </tr>)}
          {featureRows.map(key => <tr key={key} role="row">
            <th scope="row" role="rowheader">{shared.capabilities[key]}</th>
            {catalog.map(({ plan, capabilities }) => <td key={plan} role="cell" data-plan={plan}>{included(capabilities[key])}</td>)}
          </tr>)}
          <tr role="row">
            <th scope="row" role="rowheader">{copy.analysis}</th>
            {catalog.map(({ plan, capabilities: { analysisDays } }) => <td key={plan} role="cell" data-plan={plan}>
              {analysisDays.length === 0 ? included(false) : analysisDays.length === 1 ? translatePlural(language, analysisDays[0], copy.days)
                : interpolate(copy.windowDays, { periods: list.format(analysisDays.map(days => formatNumber(language, days))) })}
            </td>)}
          </tr>
        </tbody>
      </table>
      <p className="commercial-plan-usage-note">{copy.aiUsage}</p>
    </section>
  );
}

export function CommercialPlans({ status, language, onClose }: CommercialPlansProps) {
  const [period, setPeriod] = useState<BillingPeriod>('month');
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const checkoutId = useId();
  const comparisonId = useId();
  const copy = commercialPlansCopy[language];
  const shared = commercialCopy[language];
  const { plan: currentPlan, catalog, prices } = status.entitlements;
  const ordered = commercialPlanOrder.flatMap(plan => catalog.filter(summary => summary.plan === plan));

  useLayoutEffect(() => {
    const surface = dialog.current;
    if (!surface) return;
    const origin = surface.ownerDocument.activeElement;
    surface.showModal();
    heading.current?.focus({ preventScroll: true });
    return () => {
      surface.close();
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog ref={dialog} className="commercial-plans" data-testid="commercial-plans" data-period={period} aria-labelledby={titleId} aria-modal="true"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="commercial-plans-content">
        <header className="commercial-plans-header">
          <h2 ref={heading} id={titleId} tabIndex={-1} className="screen-title">{copy.title}</h2>
          <button type="button" className="commercial-plans-close" onClick={onClose} aria-label={copy.close}>
            <X size={20} weight="bold" aria-hidden="true" />
          </button>
        </header>
        <SegmentedControl className="commercial-plan-period segmented-control--glass" label={copy.billingPeriod}
          options={periods.map(value => ({ value, label: shared.periods[value] }))} value={period} onChange={setPeriod} />
        <div className="commercial-plan-cards">
          {ordered.map(({ plan }) => {
            const current = plan === currentPlan;
            const name = shared.plans[plan];
            const action = current ? copy.managePlan : interpolate(currentPlan === 'free' ? copy.subscribe : copy.changePlan, { plan: name });
            return <article className="commercial-plan-card" key={plan} data-plan={plan} data-current={current}>
              <div className="commercial-plan-card-heading">
                <h3>{name}</h3>
                {current && <span className="commercial-plan-current"><Check size={14} weight="bold" aria-hidden="true" />{copy.current}</span>}
              </div>
              <PlanPrice language={language} period={period} plan={plan} offers={prices} />
              {!(plan === 'free' && current) && <button className="commercial-plan-action" type="button" disabled
                aria-describedby={checkoutId}>{action}</button>}
            </article>;
          })}
        </div>
        <p className="commercial-plans-unavailable" id={checkoutId}>{copy.paymentsUnavailable}</p>
        <PlanComparison language={language} catalog={ordered} headingId={comparisonId} />
      </div>
    </dialog>
  );
}
