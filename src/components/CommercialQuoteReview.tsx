import { useEffect, useId, useRef, useState } from 'react';
import { commercialCopy } from '../i18n/commercial.ts';
import { commercialProfileCopy } from '../i18n/commercialProfile.ts';
import { commercialQuoteCopy } from '../i18n/commercialQuote.ts';
import { formatDate, formatNumber, interpolate, type Language } from '../i18n/language.ts';
import { formatCommercialAmount } from '../lib/commercialOffers.ts';
import { getPaddleSubscriptionQuote, PaddleActionError } from '../services/paddleCheckout.ts';
import type { BillingPeriod, PlanId } from '../types/commercial.ts';
import type { CommercialQuote, CommercialQuotePlan, CommercialQuoteSelection } from '../types/commercialQuote.ts';

const moneyRows = [
  'dueTodayCents', 'remainingTimeCreditCents', 'newProratedChargeCents', 'taxCents', 'existingCreditCents', 'nextChargeCents',
] as const;
const quotaRows = ['daily', 'monthly', 'photoDaily', 'audioDaily'] as const;
const dateTime: Intl.DateTimeFormatOptions = {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
};

type QuotePlanLabel = Pick<CommercialQuotePlan, 'plan' | 'interval'> & Partial<Pick<CommercialQuotePlan, 'price'>>;

function QuotePlan({ plan, interval, price, language, catalog = false }: QuotePlanLabel & { language: Language; catalog?: boolean }) {
  const common = commercialCopy[language];
  const label = commercialQuoteCopy[language];
  return <>
    <strong>{common.plans[plan]}{interval && ` · ${common.periods[interval]}`}</strong>
    {price && <span>{interpolate(catalog ? label.catalogPrice : label.planPrice,
      { amount: formatCommercialAmount(language, price.amountCents, price.currency) })}</span>}
  </>;
}

function QuoteDate({ value, fallback, language }: { value: string | null; fallback: string; language: Language }) {
  const time = value && Date.parse(value);
  return typeof time === 'number' && Number.isFinite(time)
    ? <time dateTime={value ?? undefined}>{formatDate(language, time, dateTime)}</time> : fallback;
}

function QuoteTerms({ quote, language }: { quote: Exclude<CommercialQuote, { status: 'unavailable' }>; language: Language }) {
  const label = commercialQuoteCopy[language];
  const common = commercialCopy[language];
  const afterSettlement = quote.transition === 'purchase' || quote.transition === 'upgrade';
  const preservedBenefits = [
    common.capabilities.manual,
    ...(['mealEstimate', 'coach', 'workoutEstimate', 'dictation', 'goals'] as const)
      .filter(key => quote.current.capabilities[key] && quote.target.capabilities[key])
      .map(key => common.capabilities[key]),
  ];
  return <>
    <p className="commercial-quote-source" role="status">{label.source[quote.source]}</p>
    <dl className="commercial-quote-terms">
      {moneyRows.filter(key => quote.status === 'preview' || quote.money[key] !== null ||
        key === 'dueTodayCents' || key === 'nextChargeCents').map(key => {
        const amount = quote.money[key];
        const fallback = key === 'nextChargeCents' && quote.transition === 'cancel' ? label.notApplicable : label.previewUnavailable;
        return <div key={key} data-quote-field={key}>
          <dt>{label[key]}</dt>
          <dd>{typeof amount === 'number' && Number.isSafeInteger(amount)
            ? formatCommercialAmount(language, amount, quote.currency) : fallback}</dd>
        </div>;
      })}
      <div>
        <dt>{label.effectiveAt}</dt>
        <dd><QuoteDate value={quote.effectiveAt}
          fallback={afterSettlement ? label.afterSettlement : label.dateUnavailable}
          language={language} /></dd>
      </div>
      <div>
        <dt>{label.renewsAt}</dt>
        <dd><QuoteDate value={quote.renewsAt}
          fallback={quote.transition === 'cancel' ? label.notApplicable : label.dateUnavailable} language={language} /></dd>
      </div>
      <div>
        <dt>{label.expiresAt}</dt>
        <dd><QuoteDate value={quote.expiresAt} fallback={label.dateUnavailable} language={language} /></dd>
      </div>
    </dl>
    {(!afterSettlement || quote.effectiveAt) && <p className="commercial-quote-note">
      {afterSettlement ? label.settlementTiming : label.deferredTiming}
    </p>}
    <div className="commercial-quote-usage">
      <h4>{label.keepBenefits}</h4>
      <ul>{preservedBenefits.map(benefit => <li key={benefit}>{benefit}</li>)}</ul>
      <h4>{label.usage}</h4>
      <p>{label.keepUsage}</p>
      <dl>
        {quotaRows.map(key => <div key={key}>
          <dt>{commercialProfileCopy[language].buckets[key]}</dt>
          <dd>{interpolate(label.usageValues, {
            used: formatNumber(language, quote.quota[key].used),
            limit: formatNumber(language, quote.quota[key].projectedLimit),
          })}</dd>
        </div>)}
      </dl>
    </div>
  </>;
}

interface CommercialQuoteReviewProps {
  id: string;
  userId: string;
  language: Language;
  selection: CommercialQuoteSelection;
  current: { plan: PlanId; interval: BillingPeriod | null };
}

export function CommercialQuoteReview({ id, userId, language, selection, current }: CommercialQuoteReviewProps) {
  const [result, setResult] = useState<CommercialQuote | null>(null);
  const [failed, setFailed] = useState<'session' | 'unavailable' | null>(null);
  const [expired, setExpired] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const noteId = useId();
  const copy = commercialQuoteCopy[language];
  const { plan, interval } = selection;
  const quote = result && result.status !== 'unavailable' ? result : null;
  const expiry = quote?.expiresAt;
  const state = expired ? 'expired' : failed ? 'unavailable' : result?.status ?? 'loading';

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    const wanted: CommercialQuoteSelection = plan === 'free' ? { plan, interval: null } : { plan, interval };
    void getPaddleSubscriptionQuote(userId, wanted, language, controller.signal).then(value => {
      if (controller.signal.aborted) return;
      setExpired(value.status !== 'unavailable' && Date.parse(value.expiresAt) <= Date.now());
      setResult(value);
    }, error => {
      if (!controller.signal.aborted) setFailed(error instanceof PaddleActionError && error.code === 'session' ? 'session' : 'unavailable');
    });
    return () => controller.abort();
  }, [attempt, interval, language, plan, userId]);
  useEffect(() => {
    if (!expiry || expired) return;
    const delay = Date.parse(expiry) - Date.now();
    if (!Number.isFinite(delay) || delay > 2_147_483_647) return;
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [expired, expiry]);

  function refresh() {
    heading.current?.focus({ preventScroll: true });
    setResult(null);
    setFailed(null);
    setExpired(false);
    setAttempt(value => value + 1);
  }

  return <section id={id} className="commercial-quote" data-testid="commercial-quote-review" data-quote-state={state}
    aria-labelledby={headingId} aria-busy={state === 'loading' || undefined}>
    <h3 id={headingId} ref={heading} tabIndex={-1}>{copy.title}</h3>
    <dl className="commercial-quote-selection">
      <div><dt>{copy.current}</dt><dd><QuotePlan {...(quote?.current ?? current)} language={language} /></dd></div>
      <div><dt>{copy.target}</dt><dd><QuotePlan {...(quote?.target ?? selection)} language={language} catalog /></dd></div>
    </dl>
    {state === 'loading' && <p role="status">{copy.loading}</p>}
    {failed && <p role="alert">{failed === 'session' ? copy.session : copy.unavailable.review_required}</p>}
    {result?.status === 'unavailable' && <p role="status">{copy.unavailable[result.reason]}</p>}
    {expired && <p role="status">{copy.expired}</p>}
    {quote && !expired && <QuoteTerms quote={quote} language={language} />}
    <div className="commercial-quote-actions">
      <button type="button" className="commercial-plan-action" disabled aria-describedby={noteId}>{copy.confirm}</button>
      {state !== 'loading' && <button type="button" className="commercial-plan-action" onClick={refresh}>{copy.refresh}</button>}
    </div>
    <p className="commercial-quote-note" id={noteId}>{copy.confirmDisabled}</p>
  </section>;
}
