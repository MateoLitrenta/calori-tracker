import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import ts from 'typescript';
import { commercialReferencePlans } from '../src/lib/commercialReferenceCatalog.ts';

const component = new URL('../src/components/OnboardingPlans.tsx', import.meta.url);
const css = new URL('./OnboardingPlans.css', component);
const hooks = registerHooks({
  load(url, context, next) {
    if (url === css.href) return { format: 'module', shortCircuit: true, source: '' };
    if (url !== component.href) return next(url, context);
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(readFileSync(component, 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText };
  },
});
const Plans = (await import(component.href)).default;
hooks.deregister();

function show(t, { language = 'es', lab = false } = {}) {
  const dom = new JSDOM('<div id="test"></div>');
  const events = [];
  const originals = { window: globalThis.window, document: globalThis.document, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(document.querySelector('#test'));
  t.after(() => {
    act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, originals);
  });
  act(() => root.render(createElement(Plans, { language, lab, onFinish: (...args) => events.push(args) })));
  const find = id => document.querySelector('[data-testid="' + id + '"]');
  const click = id => act(() => find(id).click());
  const copy = id => find(id).textContent.replaceAll(/\s/g, ' ');
  return { events, click, copy, find };
}

test('ES registration paywall reads the USD catalog and rounds annual equivalents', t => {
  const { click, copy, events } = show(t);
  assert.match(copy('pro'), /USD 35,93/);
  assert.match(copy('pro'), /USD 2,99 al mes/);
  assert.match(copy('ultra'), /USD 71,93/);
  assert.match(copy('ultra'), /USD 5,99 al mes/);
  assert.match(copy('annual'), /40\s*%/);
  click('monthly');
  assert.match(copy('pro'), /USD 4,99/);
  assert.match(copy('ultra'), /USD 9,99/);
  click('pro');
  click('compare');
  assert.equal(document.activeElement.tagName, 'H1');
  const rows = [...document.querySelectorAll('tbody tr')].map(row => [...row.querySelectorAll('td')].map(td => td.textContent));
  for (const [i, key] of ['daily','monthly','photoDaily','audioDaily','activeGoals'].entries()) {
    assert.deepEqual(rows[i + 2], commercialReferencePlans.map(p => String(p.limits[key])));
  }
  click('back');
  assert.match(copy('paid'), /Pro .*4,99/);
  assert.deepEqual(events, []);
});

for (const [exit, page] of [['close', null], ['free', null], ['free', 'compare'], ['close', 'paid']]) {
  test('direct free access from ' + (page || 'plans') + ' via ' + exit, t => {
    const { events, click, find, copy } = show(t, { language: 'en' });
    assert.match(copy('pro'), /USD 35\.93/);
    assert.match(copy('ultra'), /USD 5\.99 a month/);
    if (page) click(page);
    assert.match(copy('free'), /Continue for free/);
    assert.equal(document.querySelectorAll('input,form,iframe').length, 0);
    assert.ok(document.querySelector('a[href="/legal/privacy-en.html"]'));
    assert.ok(document.querySelector('a[href="/legal/terms-en.html"]'));
    assert.equal(find('simulate'), null);
    click(exit);
    assert.deepEqual(events, [['free']]);
  });
}

test('wide registration catalog presents every current quote and a direct free exit', t => {
  const { click, find, events } = show(t);
  const cards = [...document.querySelectorAll('.onb-plans-card')];
  assert.deepEqual(cards.map(card => card.dataset.plan), ['free','pro','ultra']);
  for (const [i, card] of cards.entries()) {
    const { plan, limits } = commercialReferencePlans[i];
    assert.ok(card.contains(find('choose-' + plan)));
    assert.match(card.textContent, new RegExp(limits.monthly + ' consultas de IA al mes'));
  }
  const cardText = index => cards[index].textContent.replaceAll(/\s/g, ' ');
  assert.match(cardText(0), /USD 0.*Sin tarjeta ni vencimiento/);
  assert.match(cardText(1), /40\s*%.*USD 35,93.*USD 2,99 al mes/);
  assert.match(cardText(2), /40\s*%.*USD 71,93.*USD 5,99 al mes/);
  click('monthly');
  assert.match(cardText(1), /USD 4,99/);
  assert.match(cardText(2), /USD 9,99/);
  assert.doesNotMatch(cardText(1) + cardText(2), /Aprox|Ahorrá/);
  click('choose-free');
  assert.deepEqual(events, [['free']]);
});

for (const id of ['pro', 'ultra']) {
  test('wide ' + id + ' card opens a read-only preview and preserves period on return', t => {
    const { click, find, events } = show(t, { language: 'en' });
    click('monthly');
    click('choose-' + id);
    assert.equal(document.activeElement.tagName, 'H1');
    assert.match(document.activeElement.textContent, id === 'pro' ? /Pro/ : /Ultra/);
    assert.match(document.querySelector('.onb-plans-quote').textContent, /month/);
    assert.equal(find('simulate'), null);
    assert.equal(document.querySelectorAll('input,form,iframe').length, 0);
    click('back');
    assert.equal(find('monthly').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(events, []);
    click('close');
    assert.deepEqual(events, [['free']]);
  });

  test('wide ' + id + ' lab preview requires a separate simulated confirmation', t => {
    const { click, events } = show(t, { language: 'en', lab: true });
    click('choose-' + id);
    assert.deepEqual(events, []);
    click('simulate');
    assert.deepEqual(events, [[id]]);
  });
}

for (const plan of ['pro', 'ultra']) {
  for (const result of ['simulate', 'failure', 'cancel']) {
    test('lab only · ' + plan + ' · ' + result, t => {
      const { click, events } = show(t, { lab: true });
      click(plan);
      click('paid');
      assert.match(document.body.textContent, /Simulación local/);
      assert.equal(events.length, 0);
      click(result);
      assert.deepEqual(events, [result === 'simulate' ? [plan] : ['free', result]]);
    });
  }
}
