import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ts from 'typescript';

function componentModule(file, imports = {}) {
  const url = new URL('../src/components/' + file, import.meta.url);
  const source = readFileSync(url, 'utf8').replace(/import ['"][^'"]+\.css['"];?/g, '');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText.replace(/from ['"]([^'"]+)['"]/g, (_, target) =>
    `from ${JSON.stringify(imports[target] ?? (target.startsWith('.') ? new URL(target, url).href : import.meta.resolve(target)))}`);
  return 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
}

const icons = 'data:text/javascript,' + encodeURIComponent('export const Check = () => null, Minus = Check, X = Check;');
const quoteService = 'data:text/javascript,' + encodeURIComponent(`
  export class PaddleActionError extends Error {}
  export { forgetPaddleUpgrade, readRememberedPaddleUpgrade, rememberPaddleUpgrade }
    from ${JSON.stringify(new URL('../src/services/paddleCheckout.ts', import.meta.url).href)};
  export const getPaddleSubscriptionQuote = (...args) => window.requestSubscriptionQuote(...args);
  export const confirmPaddleUpgrade = (...args) => window.confirmSubscriptionUpgrade(...args);
  export const getPaddleUpgradeStatus = (...args) => window.requestUpgradeStatus(...args);
  export const reconcilePaddleUpgrade = (...args) => window.reconcileSubscriptionUpgrade(...args);
  export const refreshPaddleStatus = (...args) => window.refreshSubscriptionStatus(...args);
`);
const { CommercialPlans } = await import(componentModule('CommercialPlans.tsx', {
  '@phosphor-icons/react': icons,
  './SegmentedControl': componentModule('SegmentedControl.tsx'),
  './CommercialQuoteReview.tsx': componentModule('CommercialQuoteReview.tsx', { '../services/paddleCheckout.ts': quoteService }),
}));

function statusFor(activePlan = 'pro') {
  const catalog = [
    { plan: 'free', daily: 2, monthly: 30, photoDaily: 1, audioDaily: 0, activeGoals: 0, analysisDays: [], planning: 'none' },
    { plan: 'pro', daily: 10, monthly: 100, photoDaily: 2, audioDaily: 3, activeGoals: 3, analysisDays: [7], planning: 'basic' },
    { plan: 'ultra', daily: 30, monthly: 200, photoDaily: 6, audioDaily: 10, activeGoals: 8, analysisDays: [7, 14, 30], planning: 'advanced' },
  ].map(({ plan, analysisDays, planning, ...limits }) => ({ plan, limits, capabilities: { coach: plan !== 'free', mealEstimate: true,
    workoutEstimate: plan !== 'free', dictation: plan !== 'free', analysisDays, planning, goals: plan !== 'free' } }));
  const prices = [
    ['free', 'month', 0], ['free', 'year', 0], ['pro', 'month', 499], ['pro', 'year', 3593], ['ultra', 'month', 999], ['ultra', 'year', 7193],
  ].map(([plan, billingPeriod, amountCents]) => ({ id: `${plan}-${billingPeriod}`, plan, billingPeriod, amountCents, currency: 'USD', market: 'GLOBAL' }));
  const current = catalog.find(({ plan }) => plan === activePlan);
  return { enabled: true, entitlements: { ...current, enabled: true, subscription: null, catalog, prices } };
}

function setup(t) {
  const { window } = new JSDOM('<button id="open">Plans</button><div id="root"></div>', { url: 'http://127.0.0.1:4230' });
  const { document } = window;
  const oldGlobals = Object.entries({ window, document, HTMLElement: window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true }).map(([name, value]) => {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    return [name, old];
  });
  window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  const root = createRoot(document.querySelector('#root'));
  const opener = document.querySelector('#open');
  const render = (status = statusFor(), language = 'es', onClose = () => {}) => {
    act(() => root.render(React.createElement(CommercialPlans, { status, language, onClose, userId: 'account-a' })));
    return document.querySelector('dialog');
  };
  t.after(() => {
    act(() => root.unmount());
    window.close();
    for (const [name, descriptor] of oldGlobals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  return { document, opener, render, root, window };
}

test('plan comparison shows current plan, monthly and yearly totals, equivalents and localized savings', t => {
  const { render } = setup(t);
  const sandbox = statusFor();
  sandbox.paddleSandbox = { checkout: true, portal: false };
  const dialog = render(sandbox);
  const card = plan => dialog.querySelector(`.commercial-plan-card[data-plan="${plan}"]`);
  const buttons = [...dialog.querySelectorAll('.commercial-plan-period button')];
  assert.equal(dialog.querySelector('h2').textContent, 'Planes de Calori');
  assert.equal(dialog.querySelector('[data-current="true"]').dataset.plan, 'pro');
  assert.match(card('pro').textContent, /Plan vigente/);
  assert.match(card('free').textContent, /Gratis/);
  assert.match(card('pro').textContent, /USD\s4,99/);
  assert.match(card('ultra').textContent, /USD\s9,99/);
  assert.deepEqual(buttons.map(button => button.getAttribute('aria-pressed')), ['true', 'false']);

  act(() => buttons[1].click());
  assert.deepEqual(buttons.map(button => button.getAttribute('aria-pressed')), ['false', 'true']);
  assert.match(card('free').textContent, /Gratis/);
  assert.match(card('pro').textContent, /USD\s35,93.*por año.*Pago anual por adelantado.*USD\s2,99.*Aproximadamente 40\s?%/);
  assert.match(card('ultra').textContent, /USD\s71,93.*por año.*Pago anual por adelantado.*USD\s5,99.*Aproximadamente 40\s?%/);
  assert.doesNotMatch(dialog.textContent, /Planificación avanzada/);
  assert.equal(dialog.querySelector('form, a'), null);
  const actions = [...dialog.querySelectorAll('.commercial-plan-action')];
  assert.deepEqual(actions.map(action => action.textContent), ['Ver cambio a Gratis', 'Ver mejora a Ultra']);
  act(() => actions[1].click());
  const review = card('ultra').querySelector('.commercial-plan-change');
  assert.equal(actions[1].getAttribute('aria-expanded'), 'true');
  assert.match(review.textContent, /Solicitudes de IA por día10 → 30/);
  assert.match(review.textContent, /Coach conversacionalIncluido/);

  render(sandbox, 'en');
  assert.match(card('pro').textContent, /USD\s35\.93.*a year.*Annual payment upfront.*USD\s2\.99.*About 40%/);
  assert.match(card('ultra').textContent, /USD\s71\.93.*a year.*USD\s5\.99.*About 40%/);
  const status = statusFor('ultra');
  status.paddleSandbox = { checkout: true, portal: false };
  status.entitlements.prices.find(price => price.id === 'pro-month').amountCents = 500;
  status.entitlements.prices.find(price => price.id === 'pro-year').amountCents = 1500;
  render(status, 'en');
  assert.equal(dialog.querySelector('[data-current="true"]').dataset.plan, 'ultra');
  assert.match(card('pro').textContent, /USD\s35\.93.*USD\s2\.99.*About 40%/);
});

test('plan matrix uses the comparable catalog and the modal restores its launcher on Escape', t => {
  const { document, opener, render, root, window } = setup(t);
  const status = statusFor('free');
  status.entitlements.catalog.find(summary => summary.plan === 'ultra').limits.monthly = 240;
  opener.focus();
  const dialog = render(status, 'en', () => root.render(null));
  assert.ok(dialog.open);
  assert.equal(document.activeElement, dialog.querySelector('h2'));
  assert.equal(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent, 'Calori plans');
  assert.deepEqual([...dialog.querySelectorAll('[role="columnheader"]')].map(header => header.textContent), ['Feature', 'Free', 'Pro', 'Ultra']);
  const comparison = dialog.querySelector('.commercial-plan-comparison');
  const cells = label => [...comparison.querySelectorAll('tbody tr')].find(row => row.querySelector('th').textContent === label)
    .querySelectorAll('td');
  assert.deepEqual([...cells('AI requests per month')].map(cell => cell.textContent), ['30', '100', '240']);
  assert.deepEqual([...cells('Active fitness goals')].map(cell => cell.textContent), ['0', '3', '8']);
  assert.deepEqual([...cells('Conversational Coach')].map(cell => cell.textContent), ['Not included', 'Included', 'Included']);
  assert.deepEqual([...cells('Coach analysis periods')].map(cell => cell.textContent), ['Not included', '7 days', '7, 14, and 30 days']);
  assert.equal(dialog.querySelector('.commercial-plan-current').textContent, 'Current plan');
  assert.equal(dialog.querySelectorAll('[data-plan="free"] .commercial-plan-highlights li').length, 3);
  assert.equal(dialog.querySelectorAll('[data-plan="pro"] .commercial-plan-highlights li').length, 4);
  assert.match(dialog.querySelector('[data-plan="ultra"] .commercial-plan-highlights').textContent, /Up to 30 days of analysis/);
  assert.doesNotMatch(dialog.querySelector('[data-plan="ultra"] .commercial-plan-highlights').textContent, /Advanced planning/);
  const cancel = new window.Event('cancel', { cancelable: true });
  act(() => dialog.dispatchEvent(cancel));
  assert.ok(cancel.defaultPrevented);
  assert.equal(document.querySelector('dialog'), null);
  assert.equal(document.activeElement, opener);
});

test('Sandbox enables the available paid offers and the owned portal while plan changes stay disabled', t => {
  const { render } = setup(t);
  const free = statusFor('free');
  free.paddleSandbox = { checkout: true, portal: false };
  let dialog = render(free, 'en');
  const actions = () => [...dialog.querySelectorAll('.commercial-plan-action')].map(button => [button.textContent, button.disabled]);
  assert.deepEqual(actions(), [['Subscribe to Pro', false], ['Subscribe to Ultra', false]]);
  assert.match(dialog.textContent, /Paddle test checkout/);
  const pro = statusFor('pro');
  pro.entitlements.subscription = { source: 'web' };
  pro.paddleSandbox = { checkout: true, portal: true };
  dialog = render(pro, 'en');
  assert.deepEqual(actions(), [['Review change to Free', false], ['Manage plan', false], ['Review upgrade to Ultra', false]]);
  assert.match(dialog.textContent, /Plan changes are not available yet/);
  pro.entitlements.subscription.source = 'apple';
  render(pro, 'en');
  assert.deepEqual(actions(), [['Review change to Free', false], ['Review upgrade to Ultra', false]]);
});

test('a disabled installation shows approved rates without a current plan or payment actions', t => {
  const { render } = setup(t);
  const dialog = render(null, 'en');
  assert.match(dialog.textContent, /Reference catalog/);
  assert.equal(dialog.querySelector('[data-current="true"]'), null);
  assert.equal(dialog.querySelector('.commercial-plan-action'), null);
  assert.match(dialog.textContent, /USD\s4\.99/);
  assert.doesNotMatch(dialog.textContent, /Subscribe to|Manage plan/);
  const [month, annual] = dialog.querySelectorAll('.commercial-plan-period button');
  assert.equal(month.getAttribute('aria-pressed'), 'true');
  act(() => annual.click());
  assert.equal(annual.getAttribute('aria-pressed'), 'true');
  assert.match(dialog.textContent, /USD\s35\.93.*Annual payment upfront.*About 40%/);
});

test('checkout stays hidden for stale or incompatible Paddle offers even if the sales flag is on', t => {
  const { render } = setup(t);
  const status = statusFor('free');
  status.paddleSandbox = { checkout: true, portal: false };
  const monthlyPro = status.entitlements.prices.find(price => price.id === 'pro-month');
  const monthlyUltra = status.entitlements.prices.find(price => price.id === 'ultra-month');
  monthlyPro.amountCents = 399;
  monthlyUltra.market = 'US';
  const dialog = render(status, 'en');
  assert.match(dialog.textContent, /USD\s4\.99/);
  assert.doesNotMatch(dialog.textContent, /Subscribe to/);
  act(() => dialog.querySelectorAll('.commercial-plan-period button')[1].click());
  assert.deepEqual([...dialog.querySelectorAll('.commercial-plan-action')].map(button => button.textContent),
    ['Subscribe to Pro', 'Subscribe to Ultra']);
});

function statusWithQuotes() {
  const status = statusFor('pro');
  status.paddleSandbox = { quote: true, checkout: true, portal: true };
  status.entitlements.subscription = { plan: 'pro', source: 'web', id: 'synthetic-pro', priceId: 'pro-year-usd-v1',
    status: 'active', billingPeriod: 'year', periodEndsAt: '2027-02-01T00:00:00Z' };
  return status;
}

function quoteFixture(status, selection, projection = false, expired = false) {
  const details = status.entitlements;
  const scope = (plan, interval, historical = false) => ({
    ...details.catalog.find(summary => summary.plan === plan), interval,
    price: {
      ...details.prices.find(offer => offer.plan === plan && offer.billingPeriod === interval),
      ...(historical ? { id: 'pro-year-usd-v1', amountCents: 2993 } : {}),
    },
  });
  return {
    status: projection ? 'projection' : 'preview',
    source: projection ? 'policy' : 'paddle_simulated',
    transition: projection ? 'interval_change' : 'upgrade',
    current: scope('pro', 'year', true), target: scope(selection.plan, selection.interval),
    currency: 'USD', expiresAt: new Date(Date.now() + (expired ? -1000 : 60_000)).toISOString(),
    quoteToken: projection ? null : 'local-synthetic-quote-token',
    effectiveAt: projection ? '2027-02-01T00:00:00Z' : new Date().toISOString(), renewsAt: '2027-02-01T00:00:00Z',
    money: {
      remainingTimeCreditCents: projection ? null : 1250, newProratedChargeCents: projection ? null : 3100,
      taxCents: projection ? null : 165, existingCreditCents: projection ? null : 105,
      dueTodayCents: projection ? 0 : 1910, nextChargeCents: projection ? null : 7193,
    },
    quota: Object.fromEntries(['daily', 'monthly', 'photoDaily', 'audioDaily'].map(key =>
      [key, { used: 2, currentLimit: 10, projectedLimit: 30, projectedRemaining: 28 }])),
  };
}

test('lab quote review uses the existing plan selector and formats the supplied money, saved price and usage', async t => {
  const { document, render, window } = setup(t);
  const status = statusWithQuotes();
  const requests = [];
  window.requestSubscriptionQuote = (owner, selection, language, signal) => {
    requests.push({ owner, selection, language, signal });
    return Promise.resolve(quoteFixture(status, selection));
  };
  const dialog = render(status);
  assert.equal(dialog.getAttribute('data-period'), 'year');
  assert.doesNotMatch(dialog.textContent, /Contratar|Gestionar plan/);

  const upgrade = dialog.querySelector('[data-plan="ultra"] .commercial-plan-action');
  await act(async () => upgrade.click());
  const review = dialog.querySelector('[data-testid="commercial-quote-review"]');
  assert.equal(upgrade.getAttribute('aria-expanded'), 'true');
  assert.equal(upgrade.getAttribute('aria-controls'), review.id);
  assert.equal(document.activeElement, review.querySelector('h3'));
  assert.deepEqual(requests.map(({ owner, selection, language }) => ({ owner, selection, language })),
    [{ owner: 'account-a', selection: { plan: 'ultra', interval: 'year' }, language: 'es' }]);
  assert.equal(review.dataset.quoteState, 'preview');
  assert.match(review.textContent, /Vista previa simulada de Paddle/);
  assert.match(review.textContent, /Pro · Anual.*USD\s29,93 por período.*Ultra · Anual/);
  assert.match(review.textContent, /Total a pagar hoyUSD\s19,10.*Crédito por el tiempo restanteUSD\s12,50/);
  assert.match(review.textContent, /Impuestos incluidosUSD\s1,65.*Créditos anteriores aplicadosUSD\s1,05/);
  assert.match(review.textContent, /Importe del próximo cobroUSD\s71,93/);
  assert.match(review.textContent, /Consumo de 2 · Límite proyectado de 30/);
  assert.match(review.textContent, /Los nuevos beneficios se habilitarían después de confirmar la liquidación/);
  assert.doesNotMatch(review.textContent, /local-synthetic-quote-token/);
  assert.equal(review.querySelector('button').disabled, true);
  assert.equal(review.querySelector('form, a'), null);
});

test('changing the billing period aborts a stale quote and shows only labeled projections for the new selection', async t => {
  const { render, window } = setup(t);
  const status = statusWithQuotes();
  const requests = [];
  window.requestSubscriptionQuote = (_owner, selection, _language, signal) => new Promise(resolve => requests.push({ selection, signal, resolve }));
  const dialog = render(status, 'en');
  await act(async () => dialog.querySelector('[data-plan="ultra"] .commercial-plan-action').click());
  const [original] = requests;
  assert.equal(dialog.querySelector('[data-quote-state]').dataset.quoteState, 'loading');
  act(() => dialog.querySelector('.commercial-plan-period button').click());
  assert.equal(original.signal.aborted, true);
  assert.equal(dialog.querySelector('[data-quote-state]'), null);
  const intervalChange = dialog.querySelector('[data-plan="pro"] .commercial-plan-action');
  assert.match(intervalChange.textContent, /different billing period/);
  await act(async () => intervalChange.click());
  const [, active] = requests;
  assert.deepEqual(active.selection, { plan: 'pro', interval: 'month' });
  await act(async () => {
    original.resolve(quoteFixture(status, original.selection));
    active.resolve(quoteFixture(status, active.selection, true));
  });
  const review = dialog.querySelector('[data-quote-state]');
  assert.equal(review.dataset.quoteState, 'projection');
  assert.match(review.textContent, /Projection based on Calori policy. Paddle still needs to confirm dates and amounts/);
  assert.match(review.textContent, /Pro · Annual.*Pro · Monthly/);
  assert.match(review.textContent, /Next charge amountAmount pending verification/);
  assert.match(review.textContent, /keep your current benefits through the expected end of your paid period/);
  assert.doesNotMatch(review.textContent, /USD\s19\.10/);
});

test('a post-upgrade projection shows the original cycle and price separately from effective coverage', async t => {
  const { render, window } = setup(t);
  const status = statusFor('ultra');
  status.paddleSandbox = { quote: true, checkout: false, portal: false, upgrade: true };
  status.entitlements.subscription = {
    ...statusWithQuotes().entitlements.subscription, plan: 'ultra', priceId: 'ultra-year',
  };
  const startsAt = '2026-02-01T00:00:00Z', coverageStart = '2026-10-12T00:00:00Z', endsAt = '2027-02-01T00:00:00Z';
  window.requestSubscriptionQuote = (_owner, selection) => {
    const quote = quoteFixture(status, selection, true);
    return Promise.resolve({
      ...quote, transition: 'downgrade',
      historicalPrice: quote.current.price,
      current: { ...status.entitlements.catalog.find(plan => plan.plan === 'ultra'), interval: 'year',
        price: status.entitlements.prices.find(price => price.id === 'ultra-year') },
      billingCycle: { startsAt, endsAt, renewsAt: endsAt }, coverage: { startsAt: coverageStart, endsAt },
    });
  };
  const dialog = render(status, 'en');
  await act(async () => dialog.querySelector('[data-plan="pro"] .commercial-plan-action').click());
  const review = dialog.querySelector('[data-quote-state]');
  const datesFor = title => {
    const term = [...review.querySelectorAll('dt')].find(el => el.textContent === title);
    return [...term.nextElementSibling.querySelectorAll('time')].map(el => el.dateTime);
  };
  assert.equal(review.dataset.quoteState, 'projection');
  assert.deepEqual(datesFor('Current billing cycle'), [startsAt, endsAt]);
  assert.deepEqual(datesFor('Effective coverage'), [coverageStart, endsAt]);
  assert.match(review.textContent, /Price at the start of the cyclePro · Annual · USD\s29\.93/);
  assert.match(review.textContent, /Current planUltra · AnnualUSD\s71\.93 per billing period/);
  assert.match(review.textContent, /Next charge amountAmount pending verification/);
  assert.equal(review.querySelector('button').disabled, true);
});

test('expired quote details disappear and refreshing obtains a new preview', async t => {
  const { render, window } = setup(t);
  const status = statusWithQuotes();
  let calls = 0;
  window.requestSubscriptionQuote = (_owner, selection) =>
    Promise.resolve(quoteFixture(status, selection, false, calls++ === 0));
  const dialog = render(status, 'en');
  await act(async () => dialog.querySelector('[data-plan="ultra"] .commercial-plan-action').click());
  const review = dialog.querySelector('[data-quote-state]');
  assert.equal(review.dataset.quoteState, 'expired');
  assert.match(review.textContent, /This quote expired/);
  assert.doesNotMatch(review.textContent, /USD\s19\.10/);
  await act(async () => review.querySelector('button:not(:disabled)').click());
  assert.equal(review.dataset.quoteState, 'preview');
  assert.match(review.textContent, /USD\s19\.10/);
  assert.equal(calls, 2);
});

test('a Free subscriber with a terminal historical period can request a quote without reusing that period', async t => {
  const { render, window } = setup(t);
  const status = statusFor('free');
  status.paddleSandbox = { quote: true, checkout: true, portal: false };
  status.entitlements.subscription = { plan: 'pro', source: 'web', id: 'past-pro', status: 'expired', billingPeriod: 'year' };
  const requests = [];
  window.requestSubscriptionQuote = (_owner, selection) => {
    requests.push(selection);
    return Promise.resolve({ status: 'unavailable', reason: 'review_required' });
  };
  const dialog = render(status, 'en');
  assert.equal(dialog.dataset.period, 'month');
  await act(async () => dialog.querySelector('[data-plan="pro"] .commercial-plan-action').click());
  const review = dialog.querySelector('[data-quote-state]');
  assert.match(review.textContent, /Current planFreeSelected planPro · Monthly/);
  assert.doesNotMatch(review.textContent, /Free · Annual/);
  assert.deepEqual(requests, [{ plan: 'pro', interval: 'month' }]);
  for (const nonTerminal of ['active', 'pending']) {
    status.entitlements.subscription.status = nonTerminal;
    render(status, 'en');
    assert.equal(dialog.querySelector('[data-quote-state]'), null);
    assert.doesNotMatch(dialog.textContent, /Get a quote for|Subscribe to/);
  }
  assert.equal(requests.length, 1);
});

function upgradeStatus() {
  const status = statusWithQuotes();
  status.paddleSandbox.upgrade = true;
  return status;
}

async function openUpgradeReview({ render, window }, status = upgradeStatus(), language = 'en', quote = quoteFixture) {
  window.requestSubscriptionQuote = (_owner, selection) => Promise.resolve(quote(status, selection));
  const dialog = render(status, language);
  await act(async () => dialog.querySelector('[data-plan="ultra"] .commercial-plan-action').click());
  return { dialog, review: dialog.querySelector('[data-quote-state]') };
}

async function finishLookup() {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 15)); });
}

test('confirming the simulated upgrade requires explicit action and a settled server read before refreshing coverage', async t => {
  const fixture = setup(t);
  const { window, render } = fixture;
  const status = upgradeStatus();
  const { dialog, review } = await openUpgradeReview(fixture, status);
  const button = review.querySelector('[data-upgrade-confirm]');
  assert.equal(button.disabled, false);
  assert.equal(button.textContent, 'Confirm simulated upgrade');
  const confirmations = [];
  const lookups = [];
  const refreshes = [];
  const schedule = window.setTimeout.bind(window);
  window.setTimeout = (task, delay) => schedule(task, delay === 1500 ? 0 : delay);
  window.refreshSubscriptionStatus = owner => refreshes.push(owner);
  let resolveConfirmation;
  window.confirmSubscriptionUpgrade = (owner, reference, quoteToken, language) => {
    confirmations.push({ owner, reference, quoteToken, language });
    return new Promise(resolve => { resolveConfirmation = resolve; });
  };
  let resolveStatus;
  window.requestUpgradeStatus = (owner, intentId, language) => {
    lookups.push({ owner, intentId, language });
    return new Promise(resolve => { resolveStatus = resolve; });
  };
  window.reconcileSubscriptionUpgrade = () => assert.fail('background status checks must use GET');
  act(() => { button.click(); button.click(); });
  assert.equal(confirmations.length, 1);
  const [{ owner, reference, quoteToken, language }] = confirmations;
  assert.equal(owner, 'account-a');
  assert.equal(reference.interval, 'year');
  assert.equal(quoteToken, 'local-synthetic-quote-token');
  assert.equal(language, 'en');
  assert.equal(review.dataset.quoteState, 'processing');
  assert.equal(dialog.querySelector('[data-current="true"]').dataset.plan, 'pro');
  assert.deepEqual(refreshes, []);
  const remembered = window.sessionStorage.getItem('calori:paddle-upgrade:account-a');
  assert.deepEqual(JSON.parse(remembered), reference);
  assert.doesNotMatch(remembered, /token|cents|price/i);

  await act(async () => resolveConfirmation({ status: 'pending', intentId: reference.intentId }));
  assert.equal(review.dataset.quoteState, 'pending');
  assert.match(review.textContent, /pending verification/);
  assert.equal(dialog.querySelector('[data-current="true"]').dataset.plan, 'pro');
  assert.deepEqual(refreshes, []);
  await finishLookup();
  assert.deepEqual(lookups, [{ owner, intentId: reference.intentId, language: 'en' }]);
  await act(async () => resolveStatus({ status: 'settled', intentId: reference.intentId }));
  assert.equal(review.dataset.quoteState, 'settled');
  assert.match(review.textContent, /server verified settlement/);
  assert.match(review.textContent, /Previous planPro · Annual/);
  assert.doesNotMatch(review.textContent, /Current planPro/);
  assert.deepEqual(refreshes, [owner]);
  assert.equal(window.sessionStorage.getItem('calori:paddle-upgrade:account-a'), null);
  assert.equal(dialog.querySelector('[data-current="true"]').dataset.plan, 'pro', 'only commercial status updates the active plan');
  const active = statusFor('ultra');
  active.paddleSandbox = status.paddleSandbox;
  active.entitlements.subscription = { ...status.entitlements.subscription, plan: 'ultra', id: 'new-ultra', priceId: 'ultra-year-usd-v2' };
  render(active, 'en');
  assert.equal(dialog.querySelector('[data-current="true"]').dataset.plan, 'ultra');
  assert.equal(review.dataset.quoteState, 'settled');
});

test('the lab shows changed terms and a rejected payment without granting or renewing coverage', async t => {
  const fixture = setup(t);
  const { window } = fixture;
  const attempts = [];
  window.refreshSubscriptionStatus = () => assert.fail('A rejected or changed response must not refresh coverage');
  window.confirmSubscriptionUpgrade = async (_owner, reference) => {
    attempts.push(reference);
    return attempts.length === 1 ? { status: 'quote_changed' } : { status: 'failed', intentId: reference.intentId };
  };
  const { dialog, review } = await openUpgradeReview(fixture, upgradeStatus(), 'es');
  await act(async () => review.querySelector('[data-upgrade-confirm]').click());
  assert.equal(review.dataset.quoteState, 'quote_changed');
  assert.match(review.textContent, /La cotización cambió/);
  assert.equal(review.querySelector('[data-upgrade-confirm]').disabled, true);
  await act(async () => [...review.querySelectorAll('button')].find(el => el.textContent === 'Actualizar cotización').click());
  assert.equal(attempts.length, 1);
  assert.equal(review.dataset.quoteState, 'preview');
  await act(async () => review.querySelector('[data-upgrade-confirm]').click());
  assert.equal(review.dataset.quoteState, 'failed');
  assert.match(review.textContent, /pago simulado fue rechazado.*Conservás la cobertura Pro/);
  assert.equal(dialog.querySelector('[data-current="true"]').dataset.plan, 'pro');
  assert.notEqual(attempts[0].intentId, attempts[1].intentId);
});

test('a lost confirmation response only queries the same id and can retry explicitly when no intent exists', async t => {
  const fixture = setup(t);
  const { window } = fixture;
  const { review } = await openUpgradeReview(fixture);
  const requests = [];
  const lookups = [];
  window.confirmSubscriptionUpgrade = async (_owner, reference, token) => {
    requests.push({ reference, token });
    if (requests.length === 1) throw new Error('synthetic timeout');
    return { status: 'review_required', intentId: reference.intentId };
  };
  window.requestUpgradeStatus = async (_owner, intentId) => {
    lookups.push(intentId);
    return { status: 'not_found', intentId };
  };
  await act(async () => review.querySelector('[data-upgrade-confirm]').click());
  await finishLookup();
  assert.equal(review.dataset.quoteState, 'not_found');
  assert.deepEqual(lookups, [requests[0].reference.intentId]);
  assert.equal(requests.length, 1, 'status recovery never resends a confirmation');
  await act(async () => review.querySelector('[data-upgrade-confirm]').click());
  assert.equal(review.dataset.quoteState, 'review_required');
  assert.deepEqual(requests, [requests[0], requests[0]]);
});

test('a lab review opened after interruption recovers the owner’s pending intent with a status lookup', async t => {
  const { window, render } = setup(t);
  const intentId = 'caf0ac89-7e91-4a3b-96c9-4c8da48e2c0e';
  const reconciliations = [];
  window.sessionStorage.setItem('calori:paddle-upgrade:account-a', JSON.stringify({ intentId, interval: 'month' }));
  window.confirmSubscriptionUpgrade = () => assert.fail('resuming the review must not submit a confirmation');
  window.requestSubscriptionQuote = () => Promise.resolve({ status: 'unavailable', reason: 'review_required' });
  window.requestUpgradeStatus = async (owner, id) => {
    assert.equal(owner, 'account-a');
    assert.equal(id, intentId);
    return { status: 'pending', intentId: id };
  };
  window.reconcileSubscriptionUpgrade = async (owner, id, language) => {
    reconciliations.push({ owner, id, language });
    return { status: 'settled', intentId: id };
  };
  window.refreshSubscriptionStatus = () => {};
  const dialog = render(upgradeStatus(), 'en');
  await finishLookup();
  assert.equal(dialog.dataset.period, 'month');
  const review = dialog.querySelector('[data-quote-state]');
  assert.equal(review.dataset.quoteState, 'pending');
  assert.match(dialog.textContent, /pending verification/);
  assert.doesNotMatch(review.textContent, /Resume simulated request/);
  assert.deepEqual(reconciliations, []);
  await act(async () => [...review.querySelectorAll('button')].find(el => el.textContent === 'Check status').click());
  assert.deepEqual(reconciliations, [{ owner: 'account-a', id: intentId, language: 'en' }]);
  assert.equal(review.dataset.quoteState, 'settled');
});

test('resuming a requested upgrade uses the original in-memory acceptance and id', async t => {
  const fixture = setup(t);
  const { window } = fixture;
  const attempts = [];
  window.confirmSubscriptionUpgrade = async (_owner, reference, token) => {
    attempts.push({ reference, token });
    return { status: attempts.length === 1 ? 'requested' : 'pending', intentId: reference.intentId };
  };
  window.reconcileSubscriptionUpgrade = () => assert.fail('the resume action must reuse the original acceptance');
  const { review } = await openUpgradeReview(fixture);
  await act(async () => review.querySelector('[data-upgrade-confirm]').click());
  assert.equal(review.dataset.quoteState, 'processing');
  await act(async () => [...review.querySelectorAll('button')].find(el => el.textContent === 'Resume simulated request').click());
  assert.deepEqual(attempts, [attempts[0], attempts[0]]);
  assert.equal(review.dataset.quoteState, 'pending');
});

test('a confirmation shared with another tab adopts only the server’s canonical intent', async t => {
  const fixture = setup(t);
  const { window } = fixture;
  const canonical = '00f0ac89-7e91-4a3b-96c9-4c8da48e2c0e';
  const schedule = window.setTimeout.bind(window);
  window.setTimeout = (task, delay) => schedule(task, delay === 1500 ? 0 : delay);
  const submits = [];
  const polls = [];
  window.confirmSubscriptionUpgrade = async (_owner, reference) => {
    submits.push(reference);
    return { status: 'requested', intentId: canonical };
  };
  let resolveLookup;
  window.requestUpgradeStatus = (owner, intentId) => {
    polls.push({ owner, intentId });
    return new Promise(resolve => { resolveLookup = resolve; });
  };
  const { review } = await openUpgradeReview(fixture);
  await act(async () => review.querySelector('[data-upgrade-confirm]').click());
  assert.equal(submits.length, 1);
  assert.notEqual(submits[0].intentId, canonical);
  assert.deepEqual(JSON.parse(window.sessionStorage.getItem('calori:paddle-upgrade:account-a')),
    { intentId: canonical, interval: 'year' });
  assert.doesNotMatch(review.textContent, /Resume simulated request/);
  await finishLookup();
  assert.deepEqual(polls, [{ owner: 'account-a', intentId: canonical }]);
  await act(async () => resolveLookup({ status: 'not_found', intentId: canonical }));
  assert.equal(review.dataset.quoteState, 'not_found');
  assert.equal(review.querySelector('[data-upgrade-confirm]').disabled, true);
  assert.equal(submits.length, 1);
});

test('changed billing intervals and a real-source quote cannot enable lab confirmation', async t => {
  const fixture = setup(t);
  const { dialog, review } = await openUpgradeReview(fixture, upgradeStatus(), 'en', (status, selection) => ({
    ...quoteFixture(status, selection), source: 'paddle_preview',
  }));
  assert.equal(review.querySelector('[data-upgrade-confirm]'), null);
  assert.equal(review.querySelector('button').disabled, true);
  fixture.window.requestSubscriptionQuote = (_owner, selection) => Promise.resolve(quoteFixture(upgradeStatus(), selection));
  act(() => dialog.querySelector('.commercial-plan-period button').click());
  await act(async () => dialog.querySelector('[data-plan="ultra"] .commercial-plan-action').click());
  const otherInterval = dialog.querySelector('[data-quote-state]');
  assert.equal(otherInterval.querySelector('[data-upgrade-confirm]'), null);
  assert.equal(otherInterval.querySelector('button').disabled, true);
});

test('the active offer badge follows billing period while free has a numeric zero price', t => {
  const { render } = setup(t);
  const status = statusFor('ultra');
  status.entitlements.subscription = { status: 'active', plan: 'ultra', billingPeriod: 'month', source: 'manual' };
  const dialog = render(status);
  const badge = () => dialog.querySelector('[data-plan="ultra"] .commercial-plan-current');
  assert.match(dialog.querySelector('[data-plan="free"] .commercial-plan-price').textContent, /USD\s*0,00/);
  const [month, annual] = dialog.querySelectorAll('.commercial-plan-period button');
  assert.ok(badge());
  act(() => annual.click());
  assert.equal(badge(), null);
  assert.equal(dialog.querySelector('[data-plan="ultra"]').dataset.current, 'false');
  act(() => month.click());
  assert.ok(badge());
  status.entitlements.subscription.billingPeriod = 'year';
  render(status, 'en');
  assert.equal(badge(), null);
  act(() => annual.click());
  assert.ok(badge());
});
