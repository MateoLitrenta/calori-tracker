import { commercialCopy } from '../i18n/commercial.ts';
import { commercialPlansCopy } from '../i18n/commercialPlans.ts';
import { landing } from '../i18n/landing.ts';
import { formatNumber, interpolate, languageTags, type Language } from '../i18n/language.ts';
import { annualCommercialTerms, formatCommercialAmount } from '../lib/commercialOffers.ts';
import { commercialReferencePlans, commercialReferencePrices, commercialReferencePricingVisible } from '../lib/commercialReferenceCatalog.ts';
import type { CommercialPlanSummary, PlanId } from '../types/commercial.ts';

function LandingPlanRates({ plan, language }: { plan: PlanId; language: Language }) {
  const copy = landing[language].plans;
  const shared = commercialCopy[language];
  const comparison = commercialPlansCopy[language];
  if (plan === 'free') return <p className="lp-plan-cost-free">{copy.noCharge}</p>;
  if (!commercialReferencePricingVisible) return <p className="lp-plan-cost-unavailable">{copy.pricePending}</p>;

  const monthly = commercialReferencePrices.find(offer => offer.plan === plan && offer.billingPeriod === 'month');
  const annual = commercialReferencePrices.find(offer => offer.plan === plan && offer.billingPeriod === 'year');
  if (!monthly || !annual) return <p className="lp-plan-cost-unavailable">{comparison.unavailablePrice}</p>;

  const terms = annualCommercialTerms(annual, commercialReferencePrices);
  return <div className="lp-plan-rates">
    <p><strong>{formatCommercialAmount(language, monthly.amountCents, monthly.currency)}</strong> <span>{comparison.perMonth}</span></p>
    <p className="lp-plan-annual">{interpolate(shared.price.annual, { price: formatCommercialAmount(language, annual.amountCents, annual.currency) })}</p>
    <p className="lp-plan-equivalent">{interpolate(comparison.monthlyEquivalent, {
      price: formatCommercialAmount(language, terms.monthlyEquivalentCents, annual.currency),
    })}</p>
  </div>;
}

function LandingPlanCard({ summary: { plan, limits, capabilities }, language }: {
  summary: CommercialPlanSummary;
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
    <div className="lp-plan-cost"><LandingPlanRates plan={plan} language={language} /></div>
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

export default function LandingPlans({ language }: { language: Language }) {
  const copy = landing[language].plans;
  const comparison = commercialPlansCopy[language];
  return <section id="planes" tabIndex={-1} className="lp-plans lp-container" aria-labelledby="lp-plans-title">
    <div className="lp-plans-heading">
      <h2 id="lp-plans-title">{copy.title}</h2>
      <p id="lp-plans-status">{commercialReferencePricingVisible ? copy.sandbox : copy.upcoming}</p>
    </div>
    <div className="lp-plan-grid" aria-describedby="lp-plans-status">
      {commercialReferencePlans.map(summary => <LandingPlanCard key={summary.plan} summary={summary} language={language} />)}
    </div>
    <div className="lp-plan-note">
      <p>{comparison.manual}</p>
      <p>{comparison.aiUsage}</p>
    </div>
  </section>;
}
