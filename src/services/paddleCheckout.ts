import { notifyCommercialStatusChanged } from '../lib/commercialStatusStore.ts';
import { supabase } from '../lib/supabase.ts';
import type { Language } from '../i18n/language.ts';
import { commercialPlanOrder, type BillingPeriod, type PlanId } from '../types/commercial.ts';
import type { CommercialQuote, CommercialQuoteSelection } from '../types/commercialQuote.ts';
import type {
  CommercialUpgradeDecision, CommercialUpgradeLookup, CommercialUpgradeReference,
} from '../types/commercialUpgrade.ts';
import { getMobileEnvironment, isNativePlatform } from '../lib/mobileEnvironment.ts';

export type PaidPlan = Exclude<PlanId, 'free'>;
export type PaddleActionErrorCode = 'unavailable' | 'session' | 'pending' | 'subscription' | 'portal';

export class PaddleActionError extends Error {
  readonly code: PaddleActionErrorCode;

  constructor(code: PaddleActionErrorCode) {
    super(code);
    this.code = code;
  }
}

const actionErrors: Readonly<Record<string, PaddleActionErrorCode>> = {
  paddle_checkout_pending: 'pending',
  paddle_subscription_exists: 'subscription',
  paddle_portal_unavailable: 'portal',
};

async function currentAccessToken(ownerId: string, signal: AbortSignal) {
  const { data: { session }, error } = await supabase.auth.getSession();
  signal.throwIfAborted();
  if (error || !session || session.user.id !== ownerId) throw new PaddleActionError('session');
  return session.access_token;
}

async function paddleRequest(ownerId: string, path: string, signal: AbortSignal,
  mutation?: { body: object; idempotencyKey?: string }) {
  // Native purchases belong to a later delivery.
  if (getMobileEnvironment() || isNativePlatform()) throw new PaddleActionError('unavailable');
  const token = await currentAccessToken(ownerId, signal);
  const response = await fetch('/api/commercial/' + path, {
    method: mutation ? 'POST' : 'GET', cache: 'no-store', redirect: 'error', signal,
    headers: { Authorization: 'Bearer ' + token, ...(mutation && { 'Content-Type': 'application/json' }),
      ...(mutation?.idempotencyKey && { 'Idempotency-Key': mutation.idempotencyKey }) },
    ...(mutation && { body: JSON.stringify(mutation.body) }),
  });
  const result = await response.json().catch(() => null);
  await currentAccessToken(ownerId, signal);
  return { response, result };
}

async function paddleAction(ownerId: string, action: 'checkout' | 'portal' | 'quote', body: object, signal: AbortSignal,
  language?: Language) {
  const query = language ? `?lang=${language}` : '';
  const { response, result } = await paddleRequest(ownerId, action + query, signal, { body });
  if (!response.ok) {
    const code: unknown = result?.error?.code ?? result?.code;
    throw new PaddleActionError(response.status === 401 ? 'session'
      : (typeof code === 'string' && Object.hasOwn(actionErrors, code) ? actionErrors[code] : undefined) ?? (action === 'portal' ? 'portal' : 'unavailable'));
  }
  return result;
}

export async function getPaddleSubscriptionQuote(ownerId: string, selection: CommercialQuoteSelection, language: Language,
  signal: AbortSignal): Promise<CommercialQuote> {
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(10_000)]);
  const quote = await paddleAction(ownerId, 'quote', { plan: selection.plan, interval: selection.interval }, requestSignal, language);
  if (quote?.status === 'unavailable' && ['same_selection', 'not_eligible', 'review_required'].includes(quote.reason)) return quote;
  const validPreview = quote?.status === 'preview' && ['paddle_simulated', 'paddle_preview'].includes(quote.source)
    && typeof quote.quoteToken === 'string' && quote.quoteToken.length > 0;
  const validProjection = quote?.status === 'projection' && quote.source === 'policy';
  const completeQuota = ['daily', 'monthly', 'photoDaily', 'audioDaily'].every(key => {
    const bucket = quote?.quota?.[key];
    return bucket && [bucket.used, bucket.projectedLimit].every(value => Number.isSafeInteger(value) && value >= 0);
  });
  if (!(validPreview || validProjection) || quote.target?.plan !== selection.plan || quote.target?.interval !== selection.interval
    || quote.currency !== 'USD' || !commercialPlanOrder.includes(quote.current?.plan) || !quote.current?.capabilities
    || !quote.target.capabilities || !quote.money || !completeQuota
    || typeof quote.expiresAt !== 'string' || !Number.isFinite(Date.parse(quote.expiresAt))) {
    throw new PaddleActionError('unavailable');
  }
  return quote;
}

const upgradeId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const upgradeStates = ['requested', 'processing', 'pending', 'settled', 'failed', 'review_required'];
const upgradeRejections = ['quote_expired', 'quote_changed', 'conflict', 'unavailable'];
const upgradeStorageKey = (ownerId: string) => 'calori:paddle-upgrade:' + ownerId;

export function readRememberedPaddleUpgrade(ownerId: string): CommercialUpgradeReference | null {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(upgradeStorageKey(ownerId)) ?? 'null');
    if (value && typeof value.intentId === 'string' && upgradeId.test(value.intentId)
      && (value.interval === 'month' || value.interval === 'year')) {
      return { intentId: value.intentId, interval: value.interval };
    }
  } catch { /* Storage is optional. The server still applies idempotency. */ }
  return null;
}

export function rememberPaddleUpgrade(ownerId: string, { intentId, interval }: CommercialUpgradeReference) {
  try { window.sessionStorage.setItem(upgradeStorageKey(ownerId), JSON.stringify({ intentId, interval })); }
  catch { /* Recovery can continue while the review is open. */ }
}

export function forgetPaddleUpgrade(ownerId: string, intentId: string) {
  try {
    if (readRememberedPaddleUpgrade(ownerId)?.intentId === intentId) window.sessionStorage.removeItem(upgradeStorageKey(ownerId));
  } catch { /* Storage may no longer be available after sign-out. */ }
}

function parseUpgradeDecision(response: Response, result: unknown, expectedId: string | null): CommercialUpgradeDecision {
  if (response.status === 401) throw new PaddleActionError('session');
  if (result && typeof result === 'object' && 'status' in result && typeof result.status === 'string') {
    if (response.ok && upgradeStates.includes(result.status) && 'intentId' in result && typeof result.intentId === 'string'
      && upgradeId.test(result.intentId) && (expectedId === null || result.intentId === expectedId)) {
      return result as CommercialUpgradeDecision;
    }
    if (upgradeRejections.includes(result.status)) return result as CommercialUpgradeDecision;
  }
  throw new PaddleActionError('unavailable');
}

function upgradeLookup(response: Response, result: unknown, intentId: string): CommercialUpgradeLookup {
  if (response.status === 404 && result && typeof result === 'object' && 'status' in result && result.status === 'not_found'
    && 'intentId' in result && result.intentId === intentId) return { status: 'not_found', intentId };
  return parseUpgradeDecision(response, result, intentId);
}

export async function confirmPaddleUpgrade(ownerId: string, reference: CommercialUpgradeReference, quoteToken: string,
  language: Language, signal: AbortSignal): Promise<CommercialUpgradeDecision> {
  if (!upgradeId.test(reference.intentId) || !quoteToken) throw new PaddleActionError('unavailable');
  const { response, result } = await paddleRequest(ownerId, `upgrade?lang=${language}`,
    AbortSignal.any([signal, AbortSignal.timeout(15_000)]), {
      body: { plan: 'ultra', interval: reference.interval, quoteToken }, idempotencyKey: reference.intentId,
    });
  return parseUpgradeDecision(response, result, null);
}

export async function getPaddleUpgradeStatus(ownerId: string, intentId: string, language: Language,
  signal: AbortSignal): Promise<CommercialUpgradeLookup> {
  if (!upgradeId.test(intentId)) throw new PaddleActionError('unavailable');
  const query = new URLSearchParams({ lang: language, intentId });
  const { response, result } = await paddleRequest(ownerId, 'upgrade?' + query,
    AbortSignal.any([signal, AbortSignal.timeout(10_000)]));
  return upgradeLookup(response, result, intentId);
}

export async function reconcilePaddleUpgrade(ownerId: string, intentId: string, language: Language,
  signal: AbortSignal): Promise<CommercialUpgradeLookup> {
  if (!upgradeId.test(intentId)) throw new PaddleActionError('unavailable');
  const { response, result } = await paddleRequest(ownerId, `upgrade/reconcile?lang=${language}`,
    AbortSignal.any([signal, AbortSignal.timeout(10_000)]), { body: { intentId } });
  return upgradeLookup(response, result, intentId);
}

const sandboxPortal = 'https://sandbox-customer-portal.paddle.com';

export async function openPaddlePortal(ownerId: string, signal: AbortSignal) {
  const result = await paddleAction(ownerId, 'portal', {}, signal);
  const url = typeof result?.url === 'string' ? URL.parse(result.url) : null;
  if (!url || url.origin !== sandboxPortal || url.username || url.password) throw new PaddleActionError('portal');
  window.location.assign(url.href);
}

interface PaddleEvent { name?: string; data?: { transaction_id?: string } }
interface PaddleJs {
  Environment: { set: (environment: 'sandbox') => void };
  Initialize: (options: { token: string; eventCallback: (event: PaddleEvent) => void }) => void;
  Checkout: {
    open: (options: { transactionId: string; settings: {
      displayMode: 'overlay'; theme: 'dark' | 'light'; locale: Language; allowLogout: false;
      showAddDiscounts: false; allowedPaymentMethods: ['card'];
    } }) => void;
    close: () => void;
  };
}

declare global {
  interface Window { Paddle?: PaddleJs }
}

interface CheckoutOptions {
  language: Language;
  theme: 'dark' | 'light';
  signal: AbortSignal;
  beforeOpen: () => void;
  onDismiss: (result: 'completed' | 'closed' | 'error') => void;
}

let scriptPromise: Promise<PaddleJs> | undefined;
let initializedToken: string | undefined;
let receiveCheckoutEvent: ((event: PaddleEvent) => void) | undefined;

function loadPaddle() {
  if (window.Paddle) return Promise.resolve(window.Paddle);
  scriptPromise ??= new Promise<PaddleJs>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
    script.async = true;
    const fail = () => {
      window.clearTimeout(timeout);
      script.remove();
      scriptPromise = undefined;
      reject(new PaddleActionError('unavailable'));
    };
    const timeout = window.setTimeout(fail, 15_000);
    script.onload = () => {
      if (!window.Paddle) { fail(); return; }
      window.clearTimeout(timeout);
      resolve(window.Paddle);
    };
    script.onerror = fail;
    document.head.append(script);
  });
  return scriptPromise;
}

export async function openPaddleCheckout(ownerId: string, plan: PaidPlan, interval: BillingPeriod, options: CheckoutOptions) {
  const { language, theme, signal, beforeOpen, onDismiss } = options;
  const result = await paddleAction(ownerId, 'checkout', { plan, interval }, signal);
  if (result?.environment !== 'sandbox' || typeof result.transactionId !== 'string' || !/^txn_[a-z\d]{26}$/.test(result.transactionId)
    || typeof result.clientToken !== 'string' || !/^test_[\w-]+$/.test(result.clientToken)) throw new PaddleActionError('unavailable');

  const paddle = await loadPaddle();
  await currentAccessToken(ownerId, signal);
  if (receiveCheckoutEvent || (initializedToken && initializedToken !== result.clientToken)) throw new PaddleActionError('unavailable');
  if (!initializedToken) {
    paddle.Environment.set('sandbox');
    paddle.Initialize({ token: result.clientToken, eventCallback: event => receiveCheckoutEvent?.(event) });
    initializedToken = result.clientToken;
  }

  let completed = false;
  let launchTimeout: ReturnType<typeof setTimeout> | undefined;
  const release = () => {
    clearTimeout(launchTimeout);
    receiveCheckoutEvent = undefined;
    signal.removeEventListener('abort', abort);
  };
  const abort = () => {
    release();
    try { paddle.Checkout.close(); } catch { /* A failed launch may have no checkout to close. */ }
  };
  const failLaunch = () => {
    abort();
    onDismiss(completed ? 'completed' : 'error');
  };
  signal.addEventListener('abort', abort, { once: true });
  receiveCheckoutEvent = (event) => {
    if (event.name === 'checkout.error') {
      failLaunch();
    } else if (event.data?.transaction_id === result.transactionId) {
      clearTimeout(launchTimeout);
      if (event.name === 'checkout.completed' && !completed) {
        completed = true;
        notifyCommercialStatusChanged(ownerId);
      } else if (event.name === 'checkout.closed') {
        release();
        onDismiss(completed ? 'completed' : 'closed');
      }
    }
  };
  try {
    beforeOpen();
    launchTimeout = setTimeout(failLaunch, 15_000);
    paddle.Checkout.open({ transactionId: result.transactionId, settings: {
      displayMode: 'overlay', locale: language, theme, allowLogout: false, showAddDiscounts: false, allowedPaymentMethods: ['card'],
    } });
  } catch (error) {
    release();
    throw error;
  }
}

export function refreshPaddleStatus(ownerId: string) {
  notifyCommercialStatusChanged(ownerId);
}
