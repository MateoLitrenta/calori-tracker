import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import ts from 'typescript';
import { formatDateStr } from '../src/utils/helpers.ts';

const css = await readFile(new URL('../src/components/HomeVariants.css', import.meta.url), 'utf8');
const rawSource = await readFile(new URL('../src/components/Heatmap.tsx', import.meta.url), 'utf8');
// Resolve the same relative TS dependency graph as Vite, including presentation
// adapters and the motion hook; service/animation boundaries are not reimplemented.
const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url));
const cache = new Map();
async function compile(file) {
  if (cache.has(file)) return cache.get(file);
  const source = (await readFile(file, 'utf8')).replace(/import ['"][^'"]+\.css['"];?/g, '')
    .replace(/import\s+\{([^}]+)\}\s+from ['"]@phosphor-icons\/react['"];?/g, (_, names) =>
      names.split(',').filter(name => name.trim()).map(name => 'const ' + name.trim() + ' = () => null;').join('\n'));
  let code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext,
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2023 } }).outputText;
  for (const specifier of new Set([...code.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(match => match[1]))) {
    let target;
    if (specifier.startsWith('.')) {
      let dependency = path.resolve(path.dirname(file), specifier);
      if (!path.extname(dependency)) {
        try { await readFile(dependency + '.ts'); dependency += '.ts'; } catch { dependency += '.tsx'; }
      }
      target = await compile(dependency);
    } else target = import.meta.resolve(specifier);
    code = code.replaceAll("'" + specifier + "'", JSON.stringify(target)).replaceAll('"' + specifier + '"', JSON.stringify(target));
  }
  const url = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
  cache.set(file, url); return url;
}
const { default: Heatmap } = await import(await compile(path.join(sourceRoot, 'components/Heatmap.tsx')));
const today = formatDateStr(new Date());
const profile = { age: 30, sex: 'Masculino', height: 170, weight: 70, goal: 'Mantenimiento' };

test('numbered monthly selection is a preview; only the explicit open action changes the daily context', async t => {
  const dom = new JSDOM('<div class="home-variants" id="root"></div>', { pretendToBeVisual: true });
  const saved = {};
  for (const name of ['window', 'document', 'HTMLElement', 'getComputedStyle', 'IS_REACT_ACT_ENVIRONMENT']) saved[name] = globalThis[name];
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  globalThis.HTMLElement = window.HTMLElement; globalThis.getComputedStyle = window.getComputedStyle;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const root = createRoot(document.getElementById('root'));
  t.after(async () => { await act(() => root.unmount()); dom.window.close();
    for (const [name, value] of Object.entries(saved)) globalThis[name] = value; });
  let openedDate = null, opens = 0;
  const record = { dateStr: today, meals: [{ id: 'meal', name: 'Comida sintética', type: 'Almuerzo', calories: 1500 }], workouts: [], steps: 7000, water: 0 };
  await act(() => root.render(React.createElement(Heatmap, { records: { [today]: record }, selectedDateStr: today,
    profile, onSelectDate: date => { openedDate = date; opens++; } })));
  const day = document.querySelector('.history-day[data-date="' + today + '"]');
  assert.ok(day);
  assert.ok(day.textContent.includes(String(Number(today.slice(-2)))));
  assert.equal(day.getAttribute('aria-current'), 'date');
  assert.equal(day.getAttribute('aria-pressed'), 'true');
  assert.match(day.getAttribute('aria-label'), /comida/i);
  assert.equal(document.querySelectorAll('.history-day[data-date="' + today + '"]').length, 1);
  assert.equal(document.querySelector('.history-annual-calendar'), null);
  assert.ok(document.querySelectorAll('.history-day[data-date]').length <= 42);
  document.documentElement.scrollTop = 123;
  await act(() => day.click());
  assert.equal(opens, 0);
  assert.equal(document.documentElement.scrollTop, 123);
  const selector = document.querySelector('[aria-label="Período del historial"]');
  assert.deepEqual([...selector.querySelectorAll('button')].map(button => button.textContent.trim()), ['Semana', 'Mes', 'Año']);
  assert.equal(selector.getAttribute('role'), 'radiogroup');
  assert.equal(selector.querySelector('canvas'), null);
  for (const label of ['Semana', 'Año', 'Semana', 'Mes', 'Año', 'Mes']) {
    const button = [...selector.querySelectorAll('button')].find(button => button.textContent.trim() === label);
    await act(() => button.click());
    assert.equal(selector.querySelectorAll('[aria-checked="true"]').length, 1);
    assert.equal(button.getAttribute('aria-checked'), 'true');
    assert.ok(button.querySelector('[data-glass-highlight]'));
    assert.equal(opens, 0);
    assert.equal(document.documentElement.scrollTop, 123);
  }
  for (const [key, label] of [['Home', 'Semana'], ['ArrowRight', 'Mes'], ['End', 'Año'], ['ArrowLeft', 'Mes']]) {
    selector.querySelector('[aria-checked="true"]').focus();
    await act(() => document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
    assert.equal(document.activeElement.textContent.trim(), label);
    assert.equal(document.activeElement.getAttribute('aria-checked'), 'true');
    assert.equal(opens, 0);
  }
  const open = document.querySelector('[data-history-open]');
  await act(() => open.click());
  assert.equal(opens, 1);
  assert.equal(openedDate, today);
});

test('history and existing Coach/period controls use scoped, touch-friendly and motion-safe styles', async () => {
  const selectorCSS = await readFile(new URL('../src/components/SegmentedControl.css', import.meta.url), 'utf8');
  const coachCSS = await readFile(new URL('../src/components/CoachFitness.css', import.meta.url), 'utf8');
  const charts = await readFile(new URL('../src/components/ChartsView.tsx', import.meta.url), 'utf8');
  const historyCSS = await readFile(new URL('../src/components/ActivityHistory.css', import.meta.url), 'utf8');
  assert.match(rawSource, /ActivityHistory\.css/);
  assert.match(charts, /<CaloriGlassSelector /);
  assert.match(selectorCSS, /prefers-reduced-motion: reduce/);
  assert.match(selectorCSS, /transition: none/);
  assert.match(selectorCSS, /transform: translateX/);
  assert.match(historyCSS, /\.activity-history-v2/);
  assert.match(historyCSS, /repeat\(7,\s*minmax\(/);
  assert.match(historyCSS, /min-height:\s*44px/);
  assert.match(historyCSS, /overflow-x:\s*auto/);
  assert.match(historyCSS, /focus-visible/);
  assert.match(historyCSS, /prefers-reduced-motion:\s*reduce/);
  assert.match(historyCSS, /var\(--home-/);
  assert.match(css, /daily-quick-actions[^}]+repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(coachCSS, /chat-composer-form:focus-within[^}]+--fit-focus/);
  assert.match(coachCSS, /chat-suggestion[^}]+min-height: 44px/);
  assert.match(css, /overflow-wrap: anywhere/);
});

test('the glass selector keeps one tab stop and moves focus and selection without WebGL', async t => {
  const { default: Selector } = await import(await compile(path.join(sourceRoot, 'components/CaloriGlassSelector.tsx')));
  const dom = new JSDOM('<div id="root"></div>');
  const previous = { window: globalThis.window, document: globalThis.document, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(document.getElementById('root'));
  t.after(() => { act(() => root.unmount()); dom.window.close(); Object.assign(globalThis, previous); });

  const options = ['Week', 'Month', 'Year'].map(value => ({ value, label: value }));
  function Range() {
    const [value, onChange] = React.useState('Week');
    return React.createElement(Selector, { label: 'Range', options, value, onChange });
  }
  act(() => root.render(React.createElement(Range)));
  const group = document.querySelector('[role="radiogroup"][aria-label="Range"]');
  const checked = () => group.querySelector('[role="radio"][aria-checked="true"]');
  assert.equal(group.querySelector('canvas'), null);
  checked().focus();
  for (const [key, label] of [['ArrowLeft', 'Year'], ['Home', 'Week'], ['ArrowRight', 'Month'],
    ['End', 'Year'], ['ArrowDown', 'Week'], ['ArrowUp', 'Year']]) {
    const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    act(() => document.activeElement.dispatchEvent(event));
    assert.equal(event.defaultPrevented, true);
    assert.equal(checked().textContent, label);
    assert.equal(checked(), document.activeElement);
    assert.equal(checked(), group.querySelector('[tabindex="0"]'));
    assert.equal(group.querySelectorAll('[tabindex="0"]').length, 1);
    assert.ok(checked().querySelector('[data-glass-highlight]'));
  }
  const tab = new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  act(() => document.activeElement.dispatchEvent(tab));
  assert.equal(tab.defaultPrevented, false);
});
