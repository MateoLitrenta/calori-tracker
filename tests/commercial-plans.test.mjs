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
const { CommercialPlans } = await import(componentModule('CommercialPlans.tsx', {
  '@phosphor-icons/react': icons,
  './SegmentedControl': componentModule('SegmentedControl.tsx'),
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
  const { window } = new JSDOM('<button id="open">Plans</button><div id="root"></div>');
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
