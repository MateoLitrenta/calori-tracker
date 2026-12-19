import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { commercialCopy } from '../i18n/commercial.ts';
import { commercialProfileCopy } from '../i18n/commercialProfile.ts';
import { commercialQuoteCopy } from '../i18n/commercialQuote.ts';
import { formatDate, formatNumber, interpolate, type Language } from '../i18n/language.ts';
import { formatCommercialAmount } from '../lib/commercialOffers.ts';
import {
  confirmPaddleUpgrade, forgetPaddleUpgrade, getPaddleSubscriptionQuote, getPaddleUpgradeStatus, PaddleActionError,
  readRememberedPaddleUpgrade, reconcilePaddleUpgrade, refreshPaddleStatus, rememberPaddleUpgrade,
} from '../services/paddleCheckout.ts';
import type { BillingPeriod, PlanId } from '../types/commercial.ts';
import type { CommercialQuote, CommercialQuotePlan, CommercialQuoteSelection } from '../types/commercialQuote.ts';
import type {
  CommercialUpgradeLookup, CommercialUpgradeReference, CommercialUpgradeRejection, CommercialUpgradeStatus,
} from '../types/commercialUpgrade.ts';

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
  const { billingCycle, coverage, historicalPrice } = quote;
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
      {billingCycle && coverage && historicalPrice && historicalPrice.id !== quote.current.price?.id && <>
        <div>
          <dt>{label.currentBillingCycle}</dt>
          <dd><QuoteDate value={billingCycle.startsAt} fallback={label.dateUnavailable} language={language} /> –{' '}
            <QuoteDate value={billingCycle.endsAt} fallback={label.dateUnavailable} language={language} /></dd>
        </div>
        <div>
          <dt>{label.effectiveCoverage}</dt>
          <dd><QuoteDate value={coverage.startsAt} fallback={label.dateUnavailable} language={language} /> –{' '}
            <QuoteDate value={coverage.endsAt} fallback={label.dateUnavailable} language={language} /></dd>
        </div>
        {quote.transition === 'cancel' && <div>
          <dt>{label.currentRenewal}</dt>
          <dd><QuoteDate value={billingCycle.renewsAt} fallback={label.dateUnavailable} language={language} /></dd>
        </div>}
        <div>
          <dt>{label.historicalPrice}</dt>
          <dd>{common.plans[historicalPrice.plan]} · {common.periods[historicalPrice.billingPeriod]} ·{' '}
            {formatCommercialAmount(language, historicalPrice.amountCents, historicalPrice.currency)}</dd>
        </div>
      </>}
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
  quoteScope: string;
  upgradeEnabled: boolean;
}

type QuoteLoad = { key: string; quote: CommercialQuote } | { key: string; error: 'session' | 'unavailable' };
type UpgradeView = {
  intentId: string;
  status: CommercialUpgradeStatus | CommercialUpgradeRejection | 'submitting' | 'checking' | 'reconciling' | 'not_found' | 'lookup_failed';
};
type UpgradeSubmission = { reference: CommercialUpgradeReference; quoteToken: string; expiresAt: string };

export function CommercialQuoteReview({ id, userId, language, selection, current, quoteScope, upgradeEnabled }: CommercialQuoteReviewProps) {
  const [loaded, setLoaded] = useState<QuoteLoad | null>(null);
  const [expiredKey, setExpiredKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [upgrade, setUpgrade] = useState<UpgradeView | null>(() => {
    const saved = upgradeEnabled && selection.plan === 'ultra' ? readRememberedPaddleUpgrade(userId) : null;
    return saved && saved.interval === selection.interval ? { status: 'checking', intentId: saved.intentId } : null;
  });
  const [accepted, setAccepted] = useState<UpgradeSubmission | null>(null);
  const submission = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const noteId = useId();
  const copy = commercialQuoteCopy[language];
  const { plan, interval } = selection;
  const requestKey = JSON.stringify([quoteScope, language, attempt]);
  const result = loaded?.key === requestKey && 'quote' in loaded ? loaded.quote : null;
  const failed = loaded?.key === requestKey && 'error' in loaded ? loaded.error : null;
  const expired = expiredKey === requestKey;
  const quote = result && result.status !== 'unavailable' ? result : null;
  const expiry = quote?.expiresAt;
  const candidate = upgradeEnabled && quote?.status === 'preview' && quote.source === 'paddle_simulated'
    && quote.transition === 'upgrade' && quote.current.plan === 'pro' && current.plan === 'pro'
    && quote.target.plan === 'ultra' && plan === 'ultra' && interval !== null
    && quote.target.interval === interval && quote.current.interval === interval && current.interval === interval ? quote : null;
  const upgradeStatus = upgrade && (upgrade.status === 'submitting' || upgrade.status === 'checking'
    || upgrade.status === 'reconciling' || upgrade.status === 'requested' ? 'processing' : upgrade.status);
  const incident = upgradeStatus === 'quote_expired' || upgradeStatus === 'quote_changed';
  const settled = upgrade?.status === 'settled';
  const state = upgradeStatus === 'quote_expired' ? 'expired' :
    upgradeStatus ?? (expired ? 'expired' : failed ? 'unavailable' : result?.status ?? 'loading');
  const canRetry = upgrade?.status === 'not_found' && accepted?.reference.intentId === upgrade.intentId;
  const canConfirm = Boolean(candidate && !expired && (!upgrade || canRetry));

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => () => submission.current?.abort(), []);
  useEffect(() => {
    if (settled) return;
    const controller = new AbortController();
    const wanted: CommercialQuoteSelection = plan === 'free' ? { plan, interval: null } : { plan, interval };
    void getPaddleSubscriptionQuote(userId, wanted, language, controller.signal).then(value => {
      if (controller.signal.aborted) return;
      if (value.status !== 'unavailable' && Date.parse(value.expiresAt) <= Date.now()) setExpiredKey(requestKey);
      setLoaded({ key: requestKey, quote: value });
    }, error => {
      if (!controller.signal.aborted) setLoaded({ key: requestKey,
        error: error instanceof PaddleActionError && error.code === 'session' ? 'session' : 'unavailable' });
    });
    return () => controller.abort();
  }, [interval, language, plan, requestKey, settled, userId]);
  useEffect(() => {
    if (!expiry || expired) return;
    const delay = Date.parse(expiry) - Date.now();
    if (!Number.isFinite(delay) || delay > 2_147_483_647) return;
    const timer = window.setTimeout(() => setExpiredKey(requestKey), Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [expired, expiry, requestKey]);

  const receiveUpgrade = useCallback((value: CommercialUpgradeLookup, proposedId: string) => {
    const { status } = value;
    const intentId = 'intentId' in value ? value.intentId : proposedId;
    setUpgrade({ status, intentId });
    if (status === 'settled' || status === 'failed' || status === 'quote_expired' || status === 'quote_changed' || status === 'conflict') {
      forgetPaddleUpgrade(userId, proposedId);
      forgetPaddleUpgrade(userId, intentId);
      setAccepted(null);
    } else if (intentId !== proposedId && interval !== null) {
      // A second tab may have already obtained the canonical intent for these terms.
      rememberPaddleUpgrade(userId, { intentId, interval });
      setAccepted(null);
    }
    // Cards and subscription details continue to use server entitlements.
    if (status === 'settled') refreshPaddleStatus(userId);
  }, [interval, userId]);

  useEffect(() => {
    if (!upgradeEnabled || !upgrade || !['checking', 'requested', 'processing', 'pending'].includes(upgrade.status)) return;
    const { intentId } = upgrade;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void getPaddleUpgradeStatus(userId, intentId, language, controller.signal).then(value => {
        if (controller.signal.aborted) return;
        receiveUpgrade(value.status === 'unavailable' ? { status: 'review_required', intentId } : value, intentId);
      }, () => {
        if (!controller.signal.aborted) setUpgrade({ status: 'lookup_failed', intentId });
      });
    }, upgrade.status === 'checking' ? 0 : 1500);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [language, receiveUpgrade, upgrade, upgradeEnabled, userId]);

  function refresh() {
    heading.current?.focus({ preventScroll: true });
    if (!canRetry) {
      if (upgrade?.status === 'not_found') forgetPaddleUpgrade(userId, upgrade.intentId);
      setUpgrade(null);
    }
    setAttempt(value => value + 1);
  }

  async function submit({ reference, quoteToken }: UpgradeSubmission) {
    if (submission.current) return;
    const { intentId } = reference;
    const controller = new AbortController();
    submission.current = controller;
    rememberPaddleUpgrade(userId, reference);
    heading.current?.focus({ preventScroll: true });
    setUpgrade({ status: 'submitting', intentId });
    try {
      const value = await confirmPaddleUpgrade(userId, reference, quoteToken, language, controller.signal);
      if (controller.signal.aborted) return;
      if (value.status === 'unavailable') setUpgrade({ status: 'checking', intentId });
      else receiveUpgrade(value, intentId);
    } catch {
      // A lost response does not establish whether the server received the confirmation.
      if (!controller.signal.aborted) setUpgrade({ status: 'checking', intentId });
    } finally {
      if (submission.current === controller) submission.current = null;
    }
  }

  function confirm() {
    if (!candidate || !canConfirm || interval === null || submission.current) return;
    if (Date.parse(candidate.expiresAt) <= Date.now()) {
      setExpiredKey(requestKey);
      return;
    }
    const intentId = upgrade?.status === 'not_found' ? upgrade.intentId : crypto.randomUUID();
    const acceptance = { reference: { intentId, interval }, quoteToken: candidate.quoteToken, expiresAt: candidate.expiresAt };
    setAccepted(acceptance);
    void submit(acceptance);
  }

  const canResume = upgradeEnabled && accepted && upgrade?.status === 'requested'
    && upgrade.intentId === accepted.reference.intentId && !expired;

  function resume() {
    if (!canResume) return;
    if (Date.parse(accepted.expiresAt) <= Date.now()) {
      setUpgrade({ status: 'checking', intentId: accepted.reference.intentId });
      return;
    }
    void submit(accepted);
  }

  async function checkStatus() {
    if (!upgradeEnabled || !upgrade || submission.current) return;
    const { intentId } = upgrade;
    const controller = new AbortController();
    submission.current = controller;
    heading.current?.focus({ preventScroll: true });
    setUpgrade({ status: 'reconciling', intentId });
    try {
      const value = await reconcilePaddleUpgrade(userId, intentId, language, controller.signal);
      if (controller.signal.aborted) return;
      if (value.status === 'unavailable') setUpgrade({ status: 'checking', intentId });
      else receiveUpgrade(value, intentId);
    } catch {
      if (!controller.signal.aborted) setUpgrade({ status: 'checking', intentId });
    } finally {
      if (submission.current === controller) submission.current = null;
    }
  }

  const showConfirm = Boolean(candidate) || !upgrade;
  const canRefresh = !settled && (!upgrade || incident || upgrade.status === 'failed'
    || upgrade.status === 'not_found' || upgrade.status === 'conflict');
  const canCheckStatus = upgrade && ['requested', 'pending', 'review_required', 'lookup_failed', 'not_found'].includes(upgrade.status);

  return <section id={id} className="commercial-quote" data-testid="commercial-quote-review" data-quote-state={state}
    aria-labelledby={headingId} aria-busy={state === 'loading' || undefined}>
    <h3 id={headingId} ref={heading} tabIndex={-1}>{copy.title}</h3>
    <dl className="commercial-quote-selection">
      <div><dt>{settled ? copy.previous : copy.current}</dt>
        <dd><QuotePlan {...(settled ? { plan: 'pro', interval } : quote?.current ?? current)} language={language} /></dd>
      </div>
      <div><dt>{copy.target}</dt>
        <dd><QuotePlan {...(settled ? { plan: 'ultra', interval } : quote?.target ?? selection)} language={language} catalog /></dd>
      </div>
    </dl>
    {state === 'loading' && <p role="status">{copy.loading}</p>}
    {!upgrade && failed && <p role="alert">{failed === 'session' ? copy.session : copy.unavailable.review_required}</p>}
    {!upgrade && result?.status === 'unavailable' && <p role="status">{copy.unavailable[result.reason]}</p>}
    {expired && (!upgrade || upgrade.status === 'not_found') && <p role="status">{copy.expired}</p>}
    {quote && !incident && !settled && (!expired || (upgrade && upgrade.status !== 'not_found'))
      && <QuoteTerms quote={quote} language={language} />}
    {upgradeStatus && <p role="status" className="commercial-quote-upgrade-status" data-upgrade-status={upgradeStatus}>
      {copy.upgrade[upgradeStatus]}
    </p>}
    <div className="commercial-quote-actions">
      {showConfirm && !settled && <button type="button" className="commercial-plan-action" disabled={!canConfirm}
        data-upgrade-confirm={candidate ? true : undefined} onClick={() => { void confirm(); }} aria-describedby={noteId}>
        {candidate ? copy.confirmUpgrade : copy.confirm}
      </button>}
      {canResume && <button type="button" className="commercial-plan-action" onClick={resume}>{copy.resumeUpgrade}</button>}
      {canCheckStatus && <button type="button" className="commercial-plan-action" onClick={() => { void checkStatus(); }}>
        {copy.checkUpgrade}
      </button>}
      {canRefresh && state !== 'loading' && <button type="button" className="commercial-plan-action" onClick={refresh}>{copy.refresh}</button>}
    </div>
    {showConfirm && !settled && <p className="commercial-quote-note" id={noteId}>{candidate ? copy.upgradeNote : copy.confirmDisabled}</p>}
  </section>;
}
