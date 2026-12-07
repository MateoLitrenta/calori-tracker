import { useId, useState } from 'react';
import { commercialCopy } from '../i18n/commercial.ts';
import { commercialPlansCopy } from '../i18n/commercialPlans.ts';
import { landing } from '../i18n/landing.ts';
import { formatNumber, interpolate, languageTags, type Language } from '../i18n/language.ts';
import { annualCommercialTerms, formatCommercialAmount } from '../lib/commercialOffers.ts';
import { commercialReferencePlans, commercialReferencePrices } from '../lib/commercialReferenceCatalog.ts';
import type { BillingPeriod, CommercialPlanSummary, PlanId } from '../types/commercial.ts';

const periods = ['month', 'year'] as const;

function LandingPlanRates({ plan, period, language }: { plan: PlanId; period: BillingPeriod; language: Language }) {
  const comparison = commercialPlansCopy[language];
  if (plan === 'free') return <p className="lp-plan-cost-free">{landing[language].plans.noCharge}</p>;

  const offer = commercialReferencePrices.find(price => price.plan === plan && price.billingPeriod === period);
  if (!offer) return <p className="lp-plan-cost-unavailable">{comparison.unavailablePrice}</p>;

  const terms = annualCommercialTerms(offer, commercialReferencePrices);
  return <div className="lp-plan-rates">
    <p><strong>{formatCommercialAmount(language, offer.amountCents, offer.currency)}</strong> <span>
      {period === 'month' ? comparison.perMonth : comparison.perYear}
    </span></p>
    {period === 'year' && <>
      <p className="lp-plan-annual">{comparison.paidUpfront}</p>
      <p className="lp-plan-equivalent">{interpolate(comparison.monthlyEquivalent, {
        price: formatCommercialAmount(language, terms.monthlyEquivalentCents, offer.currency),
      })}</p>
      {terms.savings > 0 && <p className="lp-plan-savings">{interpolate(comparison.savings, {
        percent: formatNumber(language, terms.savings, { style: 'percent', maximumFractionDigits: 0 }),
      })}</p>}
    </>}
  </div>;
}

function LandingPlanCard({ summary: { plan, limits, capabilities }, period, language }: {
  summary: CommercialPlanSummary;
  period: BillingPeriod;
  language: Language;
}) {
  const copy = landing[language].plans;
  const list = new Intl.ListFormat(languageTags[language], { type: 'conjunction' });
  const comparison = commercialPlansCopy[language];
  const number = (value: number) => formatNumber(language, value);
  const limitsPerPeriod = interpolate(copy.requestLimits, { day: number(limits.daily), month: number(limits.monthly) });

  return <article className="lp-plan-card" data-plan={plan} aria-labelledby={'lp-plan-' + plan}>
    <header>
      <h3 id={'lp-plan-' + plan}>{commercialCopy[language].plans[plan]}</h3>
      <p>{copy.descriptions[plan]}</p>
    </header>
    <div className="lp-plan-cost"><LandingPlanRates plan={plan} period={period} language={language} /></div>
    <dl className="lp-plan-features">
      <div><dt>{comparison.analysis}</dt><dd>{capabilities.coach
        ? interpolate(comparison.windowDays, { periods: list.format(capabilities.analysisDays.map(number)) })
        : comparison.excluded}</dd></div>
      <div><dt>{copy.aiRequests}</dt><dd>{limitsPerPeriod}</dd></div>
      <div><dt>{comparison.photoDaily}</dt><dd>{number(limits.photoDaily)}</dd></div>
      <div><dt>{comparison.audioDaily}</dt><dd>{number(limits.audioDaily)}</dd></div>
      <div><dt>{comparison.activeGoals}</dt><dd>{number(limits.activeGoals)}</dd></div>
    </dl>
  </article>;
}

export default function LandingPlans({ language, startup }: { language: Language; startup?: boolean }) {
  const groupId = useId();
  const [period, setPeriod] = useState<BillingPeriod>('month');
  const copy = landing[language].plans;
  const comparison = commercialPlansCopy[language];
  return <section id="planes" tabIndex={-1} className="lp-plans lp-container" aria-labelledby="lp-plans-title">
    <div className="lp-plans-heading">
      <h2 id="lp-plans-title">{copy.title}</h2>
      <p id="lp-plans-status">{copy.salesUnavailable}</p>
    </div>
    <fieldset className="lp-plan-period" disabled={startup} aria-controls="lp-plan-grid">
      <legend className="sr-only">{comparison.billingPeriod}</legend>
      {periods.map(value => <label key={value}>
        <input type="radio" name={groupId} checked={period === value} onChange={() => setPeriod(value)} />
        <span>{commercialCopy[language].periods[value]}</span>
      </label>)}
    </fieldset>
    <div id="lp-plan-grid" className="lp-plan-grid" data-period={period} aria-describedby="lp-plans-status">
      {commercialReferencePlans.map(summary => <LandingPlanCard key={summary.plan} summary={summary} period={period} language={language} />)}
    </div>
    <div className="lp-plan-note">
      <p>{comparison.manual}</p>
      <p>{comparison.aiUsage}</p>
    </div>
  </section>;
}
