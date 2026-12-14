import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { setImmediate as turn } from 'node:timers/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { createCommercialStatusStore } from '../src/lib/commercialStatusStore.ts';
import { supabase } from '../src/lib/supabase.ts';
import { CommercialStatusLoadError, fetchCommercialStatus } from '../src/services/commercial.ts';
import { commercialReferencePlans } from '../src/lib/commercialReferenceCatalog.ts';

const bucket = (limit, used = 0) => ({ limit, used, remaining: Math.max(0, limit - used) });
const subscription = {
  id: 'synthetic', plan: 'ultra', priceId: 'ultra-year-usd-v1', status: 'active', billingPeriod: 'year', source: 'manual',
  autoRenew: false, cancelAtPeriodEnd: true, periodStartsAt: '2026-12-01T00:00:00Z', periodEndsAt: '2027-12-01T00:00:00Z',
};

function status(plan, used = 0, previous = null) {
  const daily = plan === 'free' ? 2 : 30;
  const summary = commercialReferencePlans.find(item => item.plan === plan);
  return { enabled: true, entitlements: { ...summary, enabled: true, subscription: previous }, usage: {
    daily: bucket(daily, used), monthly: bucket(plan === 'free' ? 30 : 200, used), photoDaily: bucket(plan === 'free' ? 1 : 6),
    audioDaily: bucket(plan === 'free' ? 0 : 10), nextDailyReset: '2099-01-02T00:00:00Z', nextMonthlyReset: '2099-02-01T00:00:00Z',
  } };
}

function transport() {
  const requests = [];
  const store = createCommercialStatusStore((owner, signal) => new Promise((resolve, reject) => {
    requests.push({ owner, signal, resolve, reject });
  }));
  const snapshot = () => store.getSnapshot().state;
  return { store, requests, snapshot };
}

test('a change of account and logout immediately drop values and ignore delayed transport', async () => {
  const { store, requests, snapshot } = transport();
  store.setOwner('A');
  await turn();
  assert.equal(requests.length, 1);
  const first = requests[0];
  store.setOwner('B');
  assert.equal(first.signal.aborted, true);
  assert.deepEqual([snapshot().status, snapshot().value], ['loading', null]);
  await turn();
  const second = requests[1];
  assert.equal(second.owner, 'B');
  second.resolve(status('free', 1));
  await turn();
  first.resolve(status('ultra', 24));
  await turn();
  assert.equal(snapshot().value.entitlements.plan, 'free');
  store.refresh('B');
  await turn();
  store.setOwner(null);
  assert.deepEqual([snapshot().status, snapshot().value], ['inactive', null]);
  assert.equal(requests[2].signal.aborted, true);
  requests[2].resolve(status('free', 2));
  store.refresh('B', true);
  await turn();
  assert.equal(snapshot().status, 'inactive');
  assert.equal(requests.length, 3);
});

test('manual requests coalesce and mutations during a GET schedule one fresh trailing read', async () => {
  const { store, requests, snapshot } = transport();
  const visibleValues = [];
  const release = store.subscribe(() => {
    const value = snapshot().value;
    if (value) visibleValues.push(value.usage.daily.used);
  });
  store.setOwner('A');
  store.refresh('A');
  store.refresh('A', true);
  await turn();
  assert.equal(requests.length, 1);
  store.refresh('A');
  store.refresh('A', true);
  store.refresh('A', true);
  store.refresh('B', true);
  requests[0].resolve(status('free', 0));
  await turn();
  assert.equal(requests.length, 2);
  assert.equal(snapshot().status, 'loading');
  requests[1].resolve(status('free', 1));
  await turn();
  assert.deepEqual(visibleValues, [1]);
  store.setOwner('A');
  await turn();
  assert.equal(requests.length, 2);
  release();
});

test('temporary failure keeps only the same account snapshot and a recovery can explicitly disable it', async () => {
  const { store, requests, snapshot } = transport();
  store.setOwner('A');
  await turn();
  requests[0].reject(new Error('Offline'));
  await turn();
  assert.equal(snapshot().status, 'error');
  assert.equal(snapshot().availableContext, false);
  store.recover();
  await turn();
  requests[1].resolve(status('ultra', 8));
  await turn();
  store.refresh('A', true);
  await turn();
  assert.equal(snapshot().refreshing, true);
  requests[2].reject(new Error('Offline again'));
  await turn();
  assert.equal(snapshot().value.usage.daily.used, 8);
  assert.equal(snapshot().refreshError, true);
  store.recover();
  await turn();
  requests[3].resolve({ enabled: false });
  await turn();
  assert.deepEqual([snapshot().status, snapshot().value], ['disabled', null]);
  store.refresh('A', true);
  store.recover();
  await turn();
  assert.equal(requests.length, 4);
});

test('an explicit commercial error is visible and preserves context during retry', async () => {
  const { store, requests, snapshot } = transport();
  store.setOwner('A');
  await turn();
  requests[0].reject(new CommercialStatusLoadError('Unavailable', true));
  await turn();
  assert.deepEqual([snapshot().status, snapshot().availableContext], ['error', true]);
  store.refresh('A');
  await turn();
  assert.deepEqual([snapshot().status, snapshot().availableContext], ['loading', true]);
  requests[1].reject(new Error('Temporary network failure'));
  await turn();
  assert.deepEqual([snapshot().status, snapshot().availableContext], ['error', true]);
});

test('a commercial 503 provides context while a missing route, network or changed session does not', async t => {
  let owner = 'A';
  t.mock.method(supabase.auth, 'getSession', async () => ({ data: { session: { user: { id: owner }, access_token: 'synthetic' } }, error: null }));
  let response = () => Response.json({ code: 'commercial_unavailable' }, { status: 503 });
  const fetch = t.mock.method(globalThis, 'fetch', async () => response());
  const contextual = error => error instanceof CommercialStatusLoadError && error.availableContext;
  await assert.rejects(fetchCommercialStatus(owner, 'en'), contextual);
  response = () => Response.json({ code: 'commercial_unavailable' }, { status: 404 });
  await assert.rejects(fetchCommercialStatus(owner, 'en'), error => !contextual(error));
  response = () => { throw new TypeError('Offline'); };
  await assert.rejects(fetchCommercialStatus(owner, 'en'), error => !contextual(error));
  response = () => { owner = 'B'; return Response.json(status('ultra', 4)); };
  await assert.rejects(fetchCommercialStatus('A', 'en'), error => !contextual(error));
  assert.equal(fetch.mock.callCount(), 4);
});

test('the next UTC daily reset refreshes once and a past reset cannot start a polling loop', async t => {
  const now = new Date('2026-12-31T23:59:59.500Z');
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now });
  const { store, requests } = transport();
  const value = status('free');
  value.usage.nextDailyReset = '2027-01-01T00:00:00Z';
  store.setOwner('A');
  await turn();
  requests[0].resolve(value);
  await turn();
  t.mock.timers.tick(500);
  await turn();
  assert.equal(requests.length, 2);
  requests[1].resolve(value);
  await turn();
  t.mock.timers.tick(60_000);
  store.recover();
  await turn();
  assert.equal(requests.length, 2);
  store.setOwner('B');
  await turn();
  const next = status('ultra');
  next.usage.nextDailyReset = new Date(Date.now() + 1000).toISOString();
  requests[2].resolve(next);
  await turn();
  store.setOwner(null);
  t.mock.timers.tick(1000);
  await turn();
  assert.equal(requests.length, 3);
});

const componentUrl = new URL('../src/components/SubscriptionProfile.tsx', import.meta.url);
const cssUrl = new URL('./SubscriptionProfile.css', componentUrl);
const loader = registerHooks({
  load(url, context, nextLoad) {
    if (url === cssUrl.href) return { format: 'module', source: '', shortCircuit: true };
    if (url === componentUrl.href) return { format: 'module', shortCircuit: true,
      source: ts.transpileModule(readFileSync(componentUrl, 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext } }).outputText };
    return nextLoad(url, context);
  },
});
const SubscriptionProfile = (await import(componentUrl.href)).default;
loader.deregister();

function render(state, language = 'es') {
  return renderToStaticMarkup(createElement(SubscriptionProfile, {
    resource: { value: null, refreshing: false, refreshError: false, availableContext: state.status === 'ready', refresh() {}, ...state }, language, onOpenPlans() {},
  }));
}

test('the Profile distinguishes disabled, still loading, and retryable error states', () => {
  assert.equal(render({ status: 'inactive' }), '');
  const disabled = render({ status: 'disabled' });
  assert.match(disabled, /data-status="disabled"/);
  assert.match(disabled, /El servidor todavía no asigna un plan comercial/);
  assert.match(disabled, /Comparar planes/);
  assert.doesNotMatch(disabled, /data-plan=|data-usage-bucket=|Gestionar suscripción/);
  assert.equal(render({ status: 'loading' }), '');
  assert.equal(render({ status: 'error' }, 'en'), '');
  assert.match(render({ status: 'loading', availableContext: true }), /aria-busy="true"/);
  assert.match(render({ status: 'loading', availableContext: true }), /Cargando tu suscripción/);
  const failed = render({ status: 'error', availableContext: true }, 'en');
  assert.match(failed, /role="alert"/);
  assert.match(failed, />Try again<\/button>/);
  assert.doesNotMatch(failed, /data-plan=/);
});

test('Profile displays the current plan separately from an expired subscription and retains over-limit usage', () => {
  const value = status('free', 8, { ...subscription, status: 'expired' });
  const markup = render({ status: 'ready', value, refreshError: true });
  assert.match(markup, /<strong[^>]*data-plan="free">Gratis<\/strong>/);
  assert.match(markup, /Vencida.*Ultra/);
  assert.match(markup, /Facturación anterior.*Anual/);
  assert.match(markup, /data-usage-bucket="daily" data-usage-state="over"/);
  assert.match(markup, /<progress max="2" value="2"[^>]*aria-valuetext="8 de 2 en uso\. 0 disponibles/);
  assert.match(markup, /data-usage-bucket="audioDaily" data-usage-state="excluded"/);
  assert.match(markup, /No pudimos actualizar el consumo/);
  assert.match(markup, /Próximo reinicio diario.*2099-01-02T00:00:00Z/);
});

test('Profile localizes an active annual subscription that ends at the end of its period', () => {
  const value = status('ultra', 30, subscription);
  const markup = render({ status: 'ready', value }, 'en');
  assert.match(markup, /My subscription/);
  assert.match(markup, /Billing period.*Annual/);
  assert.match(markup, /Access until.*2027-12-01T00:00:00Z/);
  assert.match(markup, /Ends at the end of the billing period/);
  assert.match(markup, /Daily requests.*Limit reached/);
  assert.match(markup, /Compare plans/);
  assert.match(markup, /Your plan benefits/);
  assert.match(markup, /Conversational Coach/);
  assert.match(markup, /Calori manages the access period/);
  assert.doesNotMatch(markup, /Manage subscription/);
  assert.doesNotMatch(markup, /Renews on/);
});

test('only an owned Paddle Sandbox web subscription offers a management action', () => {
  const value = status('ultra', 1, { ...subscription, source: 'web', autoRenew: true, cancelAtPeriodEnd: false });
  const state = { status: 'ready', value };
  const unavailable = render(state, 'en');
  assert.match(unavailable, /Renews on.*2027-12-01T00:00:00Z/);
  assert.doesNotMatch(unavailable, /<button[^>]*>Manage subscription/);
  value.paddleSandbox = { portal: true, checkout: false };
  assert.match(render(state, 'en'), /<button[^>]*>Manage subscription/);

  for (const [source, provider] of [['apple', 'App Store'], ['google', 'Google Play']]) {
    value.entitlements.subscription.source = source;
    const markup = render(state, 'en');
    assert.match(markup, new RegExp('Manage or cancel this subscription in ' + (source === 'apple' ? 'the ' : '') + provider));
    assert.match(markup, /Purchase restoration in Calori is pending/);
    assert.doesNotMatch(markup, /<button[^>]*>Manage subscription|<button[^>]*>Restore/);
  }
});

test('a known subscription keeps its title and shows the consumption skeleton during refresh', () => {
  const markup = render({ status: 'ready', value: status('free', 1), refreshing: true });
  assert.match(markup, /data-plan="free"/);
  assert.match(markup, /profile-subscription-usage" aria-busy="true"/);
  assert.match(markup, /profile-subscription-track skeleton-block/);
  assert.match(markup, /Actualizando tu consumo/);
  assert.doesNotMatch(markup, /<progress/);
});

test('Mi suscripción links to the quote review only when the laboratory exposes it', () => {
  const value = status('ultra', 1, { ...subscription, source: 'web' });
  assert.doesNotMatch(render({ status: 'ready', value }), /Comparar planes y cotizar/);
  value.paddleSandbox = { quote: true, portal: false, checkout: false };
  assert.match(render({ status: 'ready', value }), /Comparar planes y cotizar/);
  assert.match(render({ status: 'ready', value }, 'en'), /Compare plans and get a quote/);
});
