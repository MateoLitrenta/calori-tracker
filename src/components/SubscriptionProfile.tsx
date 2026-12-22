import { useEffect, useId, useRef, useState } from 'react';
import { CaretDown, ArrowRight, ArrowUpRight, Check, CreditCard } from '@phosphor-icons/react';
import { commercialCopy } from '../i18n/commercial.ts';
import { commercialPaymentsCopy } from '../i18n/commercialPayments.ts';
import { commercialProfileCopy } from '../i18n/commercialProfile.ts';
import { commercialQuoteCopy } from '../i18n/commercialQuote.ts';
import { formatDate, formatNumber, interpolate, translatePlural, type Language } from '../i18n/language.ts';
import { hasPaddleSandboxPortal, hasPaddleSandboxQuote } from '../lib/commercialExperience.ts';
import type { CommercialStatusResource } from '../lib/commercialStatusStore.ts';
import { openPaddlePortal, PaddleActionError, type PaddleActionErrorCode } from '../services/paddleCheckout.ts';
import type { CommercialSubscription } from '../types/commercial.ts';
import type { CommercialUsage, UsageBucket } from '../types/commercialUsage.ts';
import './SubscriptionProfile.css';

const bucketKeys = ['daily', 'monthly', 'photoDaily', 'audioDaily'] as const satisfies readonly (keyof CommercialUsage)[];
type BucketKey = typeof bucketKeys[number];
type ProfileCopy = typeof commercialProfileCopy[Language];
const dateTime: Intl.DateTimeFormatOptions = {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
};

function DateValue({ value, language }: { value: string; language: Language }) {
  return <time dateTime={value}>{formatDate(language, new Date(value), dateTime)}</time>;
}

function periodLabel(subscription: CommercialSubscription, copy: ProfileCopy) {
  if (subscription.status === 'expired') return copy.expiredAt;
  if (subscription.status !== 'active') return copy.periodEnd;
  return subscription.source !== 'manual' && subscription.autoRenew && !subscription.cancelAtPeriodEnd
    ? copy.renewsAt : copy.accessUntil;
}

function UsageRow({ name, bucket, language, refreshing }: {
  name: BucketKey; bucket: UsageBucket; language: Language; refreshing: boolean;
}) {
  const id = useId();
  const copy = commercialProfileCopy[language];
  const label = copy.buckets[name];
  const used = interpolate(copy.used, { used: formatNumber(language, bucket.used), limit: formatNumber(language, bucket.limit) });
  const available = translatePlural(language, bucket.remaining, copy.available);
  const state = bucket.used > bucket.limit ? 'over' : bucket.limit === 0 ? 'excluded' : bucket.remaining === 0 ? 'exhausted' : 'available';
  const detail = state === 'over' ? copy.aboveLimit : state === 'excluded' ? copy.excluded : state === 'exhausted' ? copy.exhausted : '';
  return <div className="profile-subscription-meter" data-usage-bucket={name} data-usage-state={state}>
    <dt id={id}>{label}</dt>
    <dd>
      <div className="profile-subscription-meter-values"><span>{used}</span><span>{available}</span></div>
      {refreshing ? <span className="profile-subscription-track skeleton-block" aria-hidden="true" /> : bucket.limit > 0
        ? <progress max={bucket.limit} value={Math.min(bucket.used, bucket.limit)} aria-labelledby={id}
          aria-valuetext={[used, available, detail].filter(Boolean).join('. ')} /> : <span className="profile-subscription-track" aria-hidden="true" />}
      {detail && <p className="profile-subscription-meter-detail">{detail}</p>}
    </dd>
  </div>;
}

interface SubscriptionProfileProps {
  resource: CommercialStatusResource;
  userId: string;
  language: Language;
  onOpenPlans: () => void;
}

export default function SubscriptionProfile({ resource, userId, language, onOpenPlans }: SubscriptionProfileProps) {
  const headingId = useId();
  const disabled = resource.status === 'disabled';
  if (!disabled && (!resource.availableContext || resource.status === 'inactive')) return null;
  const copy = commercialProfileCopy[language];

  const commercial = commercialCopy[language];
  const plan = resource.value?.entitlements.plan;
  const subscription = resource.value?.entitlements.subscription;
  const monthly = !resource.refreshing && !resource.refreshError && resource.value?.usage?.monthly;
  return <details className="profile-panel profile-subscription profile-disclosure" aria-labelledby={headingId} data-status={resource.status}
    aria-busy={resource.status === 'loading' || undefined}>
    <summary className="profile-section-title" id={headingId}>
      <CreditCard size={21} aria-hidden="true" />
      <span>{copy.title}
        {plan && <span className="profile-muted block">{commercial.plans[plan]}
          {subscription ? ' · ' + commercial.subscription[subscription.status] +
            (subscription.plan !== plan ? ' (' + commercial.plans[subscription.plan] + ')' : '') : plan === 'free' && ' · ' + copy.freeStatus}
          {monthly && <> · {language === 'en' ? 'AI this month' : 'IA este mes'} {monthly.used}/{monthly.limit}</>}
        </span>}
      </span>
      <CaretDown size={18} aria-hidden="true" />
    </summary>
    {disabled && <div className="profile-subscription-feedback">
      <p className="profile-muted">{copy.unavailablePlan}</p>
      <button type="button" className="profile-button profile-button-primary" onClick={onOpenPlans}>
        {copy.compare} <ArrowRight size={17} aria-hidden="true" />
      </button>
    </div>}
    {resource.status === 'loading' && <>
      <p className="sr-only" role="status">{copy.loading}</p>
      <div className="profile-subscription-skeleton" aria-hidden="true">
        <span className="skeleton-block profile-subscription-skeleton-plan" />
        <div className="profile-subscription-usage-grid">{bucketKeys.map(key => <span className="skeleton-block" key={key} />)}</div>
      </div>
    </>}
    {resource.status === 'error' && <div className="profile-subscription-feedback">
      <p className="profile-muted" role="alert">{copy.loadError}</p>
      <button type="button" onClick={resource.refresh} className="profile-button profile-button-neutral">{copy.retry}</button>
    </div>}
    {resource.status === 'ready' && <SubscriptionOverview
      key={userId + ':' + (resource.value.entitlements.subscription?.source ?? '') + ':' + hasPaddleSandboxPortal(resource.value)}
      resource={resource} userId={userId} language={language} onOpenPlans={onOpenPlans} />}
  </details>;
}

type OverviewProps = Omit<SubscriptionProfileProps, 'resource'> & {
  resource: Extract<CommercialStatusResource, { status: 'ready' }>;
};

function SubscriptionOverview({ resource, userId, language, onOpenPlans }: OverviewProps) {
  const managementId = useId();
  const benefitsId = useId();
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError] = useState<PaddleActionErrorCode | null>(null);
  const portalRequest = useRef<AbortController | null>(null);
  const copy = commercialProfileCopy[language];
  const payments = commercialPaymentsCopy[language];
  const commercial = commercialCopy[language];
  const { entitlements: { plan, subscription, capabilities }, usage } = resource.value;
  const benefits = [
    commercial.capabilities.manual,
    ...(['mealEstimate', 'coach', 'workoutEstimate', 'dictation', 'goals'] as const)
      .flatMap(key => capabilities[key] ? [commercial.capabilities[key]] : []),
  ];
  const previousSubscription = subscription && subscription.plan !== plan;
  const hasPortal = hasPaddleSandboxPortal(resource.value);
  useEffect(() => () => portalRequest.current?.abort(), [userId]);

  async function manageSubscription() {
    if (!hasPortal || portalRequest.current) return;
    const controller = new AbortController();
    portalRequest.current = controller;
    setPortalLoading(true);
    setPortalError(null);
    try {
      await openPaddlePortal(userId, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) setPortalError(error instanceof PaddleActionError ? error.code : 'portal');
    } finally {
      if (!controller.signal.aborted) setPortalLoading(false);
      portalRequest.current = null;
    }
  }
  return <>
    <dl className="profile-subscription-details">
      <div><dt>{copy.currentPlan}</dt><dd><strong className="profile-subscription-plan" data-plan={plan}>{commercial.plans[plan]}</strong></dd></div>
      <div><dt>{copy.status}</dt><dd>
        {subscription ? commercial.subscription[subscription.status] : copy.freeStatus}
        {previousSubscription && ` · ${commercial.plans[subscription.plan]}`}
      </dd></div>
      <div><dt>{previousSubscription ? copy.previousBilling : copy.billing}</dt>
        <dd>{subscription ? commercial.periods[subscription.billingPeriod] : copy.noBilling}</dd></div>
      {subscription && <div><dt>{copy.provider}</dt><dd>{copy.providers[subscription.source]}</dd></div>}
      {subscription && <div className="profile-subscription-date"><dt>{periodLabel(subscription, copy)}</dt>
        <dd><DateValue value={subscription.periodEndsAt} language={language} /></dd></div>}
    </dl>
    {subscription?.status === 'active' && subscription.cancelAtPeriodEnd && <p className="profile-muted">{commercial.notices.endsAtPeriodEnd}</p>}

    <section className="profile-subscription-benefits" aria-labelledby={benefitsId}>
      <h3 className="profile-subheading" id={benefitsId}>{copy.benefits}</h3>
      <ul>
        {benefits.map(benefit => <li key={benefit}><Check size={15} weight="bold" aria-hidden="true" />{benefit}</li>)}
      </ul>
    </section>

    <div className="profile-subscription-usage" aria-busy={resource.refreshing || undefined}>
      <h3 className="profile-subheading">{copy.usage}</h3>
      <p className="profile-muted">{copy.usageNote}</p>
      <dl className="profile-subscription-usage-grid">
        {bucketKeys.map(name => <UsageRow key={name} name={name} bucket={usage[name]} language={language} refreshing={resource.refreshing} />)}
      </dl>
      <dl className="profile-subscription-resets">
        <div><dt>{copy.resets.daily}</dt><dd><DateValue value={usage.nextDailyReset} language={language} /></dd></div>
        <div><dt>{copy.resets.monthly}</dt><dd><DateValue value={usage.nextMonthlyReset} language={language} /></dd></div>
      </dl>
    </div>
    {resource.refreshing && <p className="sr-only" role="status">{copy.refreshing}</p>}
    {resource.refreshError && <div className="profile-subscription-feedback">
      <p className="profile-muted" role="status">{copy.refreshError}</p>
      <button type="button" onClick={resource.refresh} className="profile-button profile-button-neutral">{copy.retry}</button>
    </div>}
    <div className="profile-actions profile-subscription-actions">
      <button type="button" className="profile-button profile-button-primary" onClick={onOpenPlans}>
        {hasPaddleSandboxQuote(resource.value) ? commercialQuoteCopy[language].openPlans : copy.compare}
        <ArrowRight size={17} aria-hidden="true" />
      </button>
      {hasPortal && <button type="button" className="profile-button profile-button-neutral" disabled={portalLoading}
        aria-describedby={managementId} onClick={() => { void manageSubscription(); }}>
        {copy.manage} <ArrowUpRight size={16} aria-hidden="true" />
      </button>}
    </div>
    {hasPortal ? <p id={managementId} className="profile-muted">{payments.manageDetails}</p>
      : subscription && <p className="profile-muted">{copy.management[subscription.source]}</p>}
    {portalLoading && <p role="status" className="profile-muted">{payments.openingPortal}</p>}
    {portalError && <p role="alert" className="profile-muted">{payments.errors[portalError]}</p>}
  </>;
}
