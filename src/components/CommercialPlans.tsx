import { Check, Minus, X } from '@phosphor-icons/react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { commercialCopy } from '../i18n/commercial.ts';
import { commercialPaymentsCopy } from '../i18n/commercialPayments.ts';
import { commercialPlansCopy } from '../i18n/commercialPlans.ts';
import { formatNumber, interpolate, languageTags, translatePlural, type Language } from '../i18n/language.ts';
import { openPaddleCheckout, openPaddlePortal, PaddleActionError, refreshPaddleStatus, type PaddleActionErrorCode } from '../services/paddleCheckout.ts';
import { commercialPlanOrder, type BillingPeriod, type CommercialPlanSummary, type CommercialPrice, type PlanId } from '../types/commercial.ts';
import type { ActiveCommercialStatus } from '../types/commercialUsage.ts';
import SegmentedControl from './SegmentedControl';
import './CommercialPlans.css';

const periods = ['month', 'year'] as const;

interface CommercialPlansProps {
  status: ActiveCommercialStatus;
  userId: string;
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

function PlanHighlights({ summary: { capabilities, limits }, language }: { summary: CommercialPlanSummary; language: Language }) {
  const copy = commercialPlansCopy[language];
  const shared = commercialCopy[language];
  const days = Math.max(0, ...capabilities.analysisDays);
  const highlights = [
    capabilities.coach ? shared.capabilities.coach : copy.manualHighlight,
    capabilities.workoutEstimate ? shared.capabilities.workoutEstimate : capabilities.mealEstimate && shared.capabilities.mealEstimate,
    translatePlural(language, limits.daily, copy.requestHighlight),
    capabilities.analysisDays.length > 1 ? interpolate(copy.analysisHighlight, { count: formatNumber(language, days) })
      : capabilities.goals && translatePlural(language, limits.activeGoals, copy.goalHighlight),
  ];
  return <ul className="commercial-plan-highlights">
    {highlights.map(highlight => highlight && <li key={highlight}><Check size={15} weight="bold" aria-hidden="true" />{highlight}</li>)}
  </ul>;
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

export function CommercialPlans({ status, userId, language, onClose }: CommercialPlansProps) {
  const [period, setPeriod] = useState<BillingPeriod>('month');
  const [action, setAction] = useState<'checkout' | 'portal' | null>(null);
  const [feedback, setFeedback] = useState<PaddleActionErrorCode | 'completed' | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const operation = useRef<AbortController | null>(null);
  const titleId = useId();
  const checkoutId = useId();
  const comparisonId = useId();
  const copy = commercialPlansCopy[language];
  const payments = commercialPaymentsCopy[language];
  const shared = commercialCopy[language];
  const { plan: currentPlan, catalog, prices } = status.entitlements;
  const ordered = commercialPlanOrder.flatMap(plan => catalog.filter(summary => summary.plan === plan));
  const checkoutEnabled = status.paddleSandbox?.checkout === true;
  const portalEnabled = status.paddleSandbox?.portal === true;

  useLayoutEffect(() => {
    const surface = dialog.current;
    if (!surface) return;
    const origin = surface.ownerDocument.activeElement;
    surface.showModal();
    heading.current?.focus({ preventScroll: true });
    return () => {
      operation.current?.abort();
      surface.close();
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus({ preventScroll: true });
    };
  }, []);

  async function startPaddle(plan: PlanId, manage: boolean) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setFeedback(null);
    setAction(manage ? 'portal' : 'checkout');
    const restore = (result: 'completed' | 'closed' | 'error') => {
      if (controller.signal.aborted) return;
      const surface = dialog.current;
      if (surface && !surface.open) surface.showModal();
      // React re-enables the controls after this checkout turn finishes.
      window.setTimeout(() => {
        if (surface?.open) (surface.querySelector<HTMLButtonElement>(`[data-plan="${plan}"] .commercial-plan-action:not(:disabled)`) ?? heading.current)?.focus({ preventScroll: true });
      });
      operation.current = null;
      setAction(null);
      if (result !== 'closed') setFeedback(result === 'error' ? 'unavailable' : 'completed');
    };
    try {
      if (manage) {
        await openPaddlePortal(userId, controller.signal);
        restore('closed');
      } else if (plan !== 'free') {
        await openPaddleCheckout(userId, plan, period, {
          language, theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light', signal: controller.signal,
          beforeOpen: () => dialog.current?.close(), onDismiss: restore,
        });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      restore('closed');
      setFeedback(error instanceof PaddleActionError ? error.code : manage ? 'portal' : 'unavailable');
    }
  }

  return (
    <dialog ref={dialog} className="commercial-plans" data-testid="commercial-plans" data-period={period}
      data-paddle-active={action === 'checkout' || undefined} aria-labelledby={titleId} aria-modal="true"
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
          {ordered.map(summary => {
            const { plan } = summary;
            const current = plan === currentPlan;
            const name = shared.plans[plan];
            const actionLabel = current ? copy.managePlan : interpolate(currentPlan === 'free' ? copy.subscribe : copy.changePlan, { plan: name });
            const canPurchase = checkoutEnabled && currentPlan === 'free' && !current && plan !== 'free' && feedback !== 'completed'
              && prices.some(price => price.plan === plan && price.billingPeriod === period && price.amountCents > 0);
            const canManage = portalEnabled && current && plan !== 'free';
            return <article className="commercial-plan-card" key={plan} data-plan={plan} data-current={current}>
              <div className="commercial-plan-card-heading">
                <h3>{name}</h3>
                {current && <span className="commercial-plan-current"><Check size={14} weight="bold" aria-hidden="true" />{copy.current}</span>}
              </div>
              <PlanPrice language={language} period={period} plan={plan} offers={prices} />
              <PlanHighlights summary={summary} language={language} />
              {!(plan === 'free' && current) && <button className="commercial-plan-action" type="button"
                disabled={Boolean(action) || !(canPurchase || canManage)} onClick={() => { void startPaddle(plan, canManage); }}
                aria-describedby={checkoutId}>{actionLabel}</button>}
            </article>;
          })}
        </div>
        <p className="commercial-plans-unavailable" id={checkoutId}>{checkoutEnabled && currentPlan === 'free' ? payments.sandbox
          : checkoutEnabled || portalEnabled ? payments.planChangesDisabled : copy.paymentsUnavailable}</p>
        {action && <p role="status" className="commercial-plans-unavailable">{action === 'portal' ? payments.openingPortal : payments.openingCheckout}</p>}
        {feedback === 'completed' && <div className="commercial-plans-payment"><p role="status">{payments.received}</p>
          <button type="button" className="commercial-plan-action" onClick={() => refreshPaddleStatus(userId)}>{payments.refresh}</button>
        </div>}
        {feedback && feedback !== 'completed' && <p role="alert" className="commercial-plans-unavailable">{payments.errors[feedback]}</p>}
        <PlanComparison language={language} catalog={ordered} headingId={comparisonId} />
      </div>
    </dialog>
  );
}
