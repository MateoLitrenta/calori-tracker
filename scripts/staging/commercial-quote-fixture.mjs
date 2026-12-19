import { createHash } from 'node:crypto';
import { AIError } from '../../server/aiSecurity.ts';
import { createPaddleQuoteHandler } from '../../api/commercial/quote.ts';
import { simulatedPaddleQuoteProvider } from '../../server/paddle/quoteSimulation.ts';
import { accountIds, clock } from './commercial-ui-catalog.mjs';

const reference = (prefix, value) => prefix + '_' + createHash('sha256').update(value).digest('hex').slice(0, 26);
const mapped = price => price && {
  productId: reference('pro', price.plan), priceId: reference('pri', price.id), internalPriceId: price.id,
  plan: price.plan, interval: price.billingPeriod, currency: price.currency, market: price.market,
  amountCents: price.amountCents, version: price.version, effectiveFrom: price.effectiveFrom,
};

export function createQuoteFixture(catalog, accounts = ['pro', 'audio', 'monthly', 'free']) {
  const statuses = structuredClone(catalog.statuses);
  const readings = [];
  for (const key of accounts) {
    const status = statuses[key];
    status.paddleSandbox = { checkout: false, portal: false, quote: true };
    const subscription = status.entitlements.subscription;
    if (!subscription) continue;
    Object.assign(subscription, {
      source: 'web', status: 'active', autoRenew: true, cancelAtPeriodEnd: false,
      periodStartsAt: '2026-12-01T15:00:00Z',
      periodEndsAt: subscription.billingPeriod === 'month' ? '2027-01-01T15:00:00Z' : '2027-12-01T15:00:00Z',
    });
    if (key === 'pro') subscription.priceId = 'pro-month-usd-v1';
  }
  const resolveOwner = id => accounts.find(key => accountIds[key] === id);
  const authenticate = async request => {
    const account = accounts.find(key => request.headers.get('Authorization') === 'Bearer synthetic-session-' + key);
    if (!account) throw new AIError('unauthorized', 401, 'Sesión inválida.');
    return accountIds[account];
  };
  const status = async ownerId => statuses[resolveOwner(ownerId)] ?? { enabled: false };
  const rpc = async (name, params) => {
    readings.push({ name, ...params });
    if (name !== 'read_paddle_quote_context') throw new Error('Unexpected quote RPC');
    const account = resolveOwner(params.p_user_id);
    if (!account) return { status: 'unavailable' };
    const subscription = statuses[account].entitlements.subscription;
    const source = account === 'pro'
      ? { id: 'pro-month-usd-v1', plan: 'pro', billingPeriod: 'month', currency: 'USD', market: 'GLOBAL',
        amountCents: 399, version: 1, effectiveFrom: '2026-11-01T00:00:00Z' }
      : catalog.prices.find(row => row.id === subscription?.priceId);
    const target = catalog.prices.find(row => row.plan === params.p_plan && row.billingPeriod === params.p_interval);
    if (params.p_plan !== 'free' && !target) return { status: 'unavailable' };
    return {
      status: 'eligible', ownerId: params.p_user_id, environment: 'sandbox',
      subscriptionId: subscription ? reference('sub', account) : null,
      customerId: subscription ? reference('ctm', account) : null, membershipId: subscription?.id ?? null,
      providerUpdatedAt: subscription ? subscription.periodStartsAt : null,
      periodStartsAt: subscription?.periodStartsAt ?? null, periodEndsAt: subscription?.periodEndsAt ?? null,
      source: mapped(source) ?? null, target: mapped(target) ?? null,
    };
  };
  const dependencies = { enabled: () => true, authenticate, status, rpc,
    provider: simulatedPaddleQuoteProvider, now: () => Date.parse(clock) };
  return { statuses, readings, dependencies, handler: createPaddleQuoteHandler(dependencies) };
}
