import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { test } from 'node:test';
import React, { act } from 'react';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
import { homeDateBounds, homeMonth, homePresentationKey, homeWeek, isHomeDate, moveHomeMonth, moveHomeWeek, normalizeHomePresentation } from '../src/utils/homeDateNavigation.ts';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const url = code => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
const cache = new Map();
const mocks = {
  'lib/db.ts': 'export const workoutFavorites = async () => ({revision:0,items:[]}); export async function mealFavorites(){ return {revision:0,items:[]} }',
  'lib/supabase.ts': 'export const supabase = { storage: { from: () => ({}) } };',
  'services/aiService.ts': 'export const estimateMeal = async () => ({}); export const estimateWorkout = async () => ({});',
  'components/MealPhoto.tsx': 'export const MealPhotoPicker = () => null; export const MealThumbnail = () => null;',
};
async function compile(file) {
  if (cache.has(file)) return cache.get(file);
  const relative = path.relative(root, file).replaceAll('\\', '/');
  if (mocks[relative]) return url(mocks[relative]);
  const source = (await readFile(file, 'utf8')).replace(/import ['"][^'"]+\.css['"];?/g, '')
    .replace(/import\s+\{([^}]+)\}\s+from ['"]@phosphor-icons\/react['"];?/g, (_, names) =>
      names.split(',').filter(name => name.trim()).map(name => 'const ' + name.trim() + ' = () => null;').join('\n'));
  let code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext,
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2023 } }).outputText;
  for (const specifier of new Set([...code.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(match => match[1]))) {
    let target;
    if (specifier === 'react-hot-toast') target = url('export default { error() {}, success() {} };');
    else if (specifier.startsWith('.')) {
      let dependency = path.resolve(path.dirname(file), specifier);
      if (!path.extname(dependency)) {
        try { await readFile(dependency + '.ts'); dependency += '.ts'; } catch { dependency += '.tsx'; }
      }
      target = await compile(dependency);
    } else target = import.meta.resolve(specifier);
    code = code.replaceAll("'" + specifier + "'", JSON.stringify(target)).replaceAll('"' + specifier + '"', JSON.stringify(target));
  }
  const result = url(code); cache.set(file, result); return result;
}
const { default: HomeView } = await import(await compile(path.join(root, 'components/HomeView.tsx')));
const { LanguageContext } = await import(await compile(path.join(root, 'i18n/languageContext.ts')));
const today = '2026-11-12', yesterday = '2026-11-11';
const generation = '22222222-2222-4222-8222-222222222222';
const profile = { id: 'A', user_id: 'A', name: 'Synthetic A', age: 30, sex: 'Masculino', weight: 70,
  height: 170, goal: 'Mantenimiento', activity: 'Moderado', recordProtocol: 'atomic', recordGeneration: generation };
const record = (dateStr, patch = {}) => ({ dateStr, date: new Date(dateStr + 'T12:00:00'), meals: [], workouts: [],
  steps: 0, water: 0, version: '1', generation, ...patch });
const fixtures = () => ({
  [today]: record(today, { water: 1000, steps: 1000, weight: 70, meals: [{ id: 'meal-today', name: 'Comida de hoy', calories: 650, type: 'Almuerzo', time: '12:00' }] }),
  [yesterday]: record(yesterday, { water: 2500, steps: 8500, weight: 71.2, meals: [{ id: 'meal-yesterday', name: 'Comida de ayer', calories: 900, type: 'Cena', time: '20:00' }],
    workouts: [{ id: 'workout-yesterday', activity: 'Fútbol de ayer', duration: 60, calories: 400, muscles: [], time: '18:00' }] }),
});
async function mount(t, { width = 375, stored = {}, controlled = false, accounts = { A: fixtures(), B: {} }, pending = false, initialNow = today + 'T12:00:00' } = {}) {
  const NativeDate = globalThis.Date;
  let clockNow = initialNow;
  class FixedDate extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [clockNow])); }
    static now() { return new NativeDate(clockNow).getTime(); }
  }
  const dom = new JSDOM('<main class="app-main"><div id="root"></div></main>', { pretendToBeVisual: true, url: 'http://localhost/' });
  const saved = {};
  for (const name of ['window', 'document', 'HTMLElement', 'getComputedStyle', 'IS_REACT_ACT_ENVIRONMENT', 'Date', 'ResizeObserver']) saved[name] = globalThis[name];
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement,
    getComputedStyle: dom.window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true, Date: FixedDate });
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  window.matchMedia = query => ({ matches: query.includes('max-width: 767px') ? width < 768 : false,
    addEventListener() {}, removeEventListener() {} });
  const scrolls = [];
  window.HTMLElement.prototype.scrollIntoView = function() { scrolls.push(this); };
  window.scrollTo = () => {}; window.confirm = () => true;
  for (const [key, value] of Object.entries(stored)) window.sessionStorage.setItem(key, value);
  const saves = [];
  const originalError = console.error, duplicateKeys = [];
  console.error = (...args) => {
    if (/Encountered two children with the same key|unique.*key.*prop/.test(args.map(String).join(' '))) duplicateKeys.push(args.map(String).join(' '));
    originalError(...args);
  };
  let changeOwner, toggleView, finishSave, setTestLanguage;
  function App() {
    const [owner, setOwner] = React.useState('A'), [records, setRecords] = React.useState(accounts);
    const [viewState, setViewState] = React.useState(undefined), [visible, setVisible] = React.useState(true);
    const [language, setLanguage] = React.useState('es');
    React.useLayoutEffect(() => { changeOwner = setOwner; toggleView = setVisible; setTestLanguage = setLanguage; }, []);
    const home = React.createElement(HomeView, { activeProfile: { ...profile, id: owner, user_id: owner, records: records[owner] },
      ...(controlled ? { viewState, onViewStateChange: setViewState } : {}),
      updateRecord: async (date, value, options) => {
        saves.push({ owner, date, record: structuredClone(value) });
        if (pending) await new Promise(resolve => { finishSave = resolve; });
        const canonical = { ...value, version: String(Number(value.version ?? 0) + 1), generation };
        setRecords(current => ({ ...current, [owner]: { ...current[owner], [date]: canonical } }));
        options?.onConfirmed?.(canonical, generation); return true;
      } });
    return visible ? React.createElement(LanguageContext.Provider, { value: { language } }, home)
      : React.createElement('p', null, 'Otra sección sintética');
  }
  const { createRoot } = await import('react-dom/client');
  let reactRoot = createRoot(document.getElementById('root'));
  await act(() => reactRoot.render(React.createElement(App)));
  t.after(async () => { await act(() => reactRoot.unmount()); dom.window.close(); console.error = originalError;
    for (const [name, value] of Object.entries(saved)) globalThis[name] = value;
    assert.deepEqual(duplicateKeys, [], 'Stable sibling keys must not leave orphaned calendar dialogs'); });
  const click = async node => { assert.ok(node, 'Requested control exists'); await act(async () => { node.click(); await new Promise(setImmediate); }); };
  const button = name => [...document.querySelectorAll('button')].find(el => el.getAttribute('aria-label') === name || el.textContent.trim() === name);
  return { saves, scrolls, click, button,
    changeLanguage: async language => act(() => setTestLanguage(language)),
    day: date => document.querySelector(`.home-date-nav [data-day="${date}"]`),
    calendarDay: date => document.querySelector(`[data-calendar-day="${date}"]`),
    selected: () => document.querySelector('.home-date-context time').dateTime,
    switchOwner: async owner => act(() => changeOwner(owner)),
    awayAndBack: async () => { await act(() => toggleView(false)); await act(() => toggleView(true)); },
    reload: async () => { await act(() => reactRoot.unmount()); reactRoot = createRoot(document.getElementById('root')); await act(() => reactRoot.render(React.createElement(App))); },
    finish: async () => act(async () => { finishSave(); await new Promise(setImmediate); }),
    advanceClock: async value => act(() => { clockNow = value; window.dispatchEvent(new window.Event('focus')); document.dispatchEvent(new window.Event('visibilitychange')); }),
  };
}
async function fill(id, value) {
  const input = typeof id === 'string' ? document.getElementById(id) : id; assert.ok(input, typeof id === 'string' ? id : 'Requested input');
  const prototype = input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  await act(() => { Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true })); });
}
const submit = async () => act(async () => {
  document.querySelector('.entry-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise(setImmediate);
});

test('local calendar validation and week navigation preserve the existing range, leap days and year boundaries', () => {
  assert.deepEqual(homeDateBounds(today), { min: '2025-01-01', max: today });
  for (const value of ['2026-02-30', '2026-11-13', '2024-12-31', '2026-1-2', null]) assert.equal(isHomeDate(value, today), false);
  assert.equal(isHomeDate('2028-02-29', '2028-03-01'), true);
  assert.equal(isHomeDate('2027-02-29', '2027-03-01'), false);
  assert.deepEqual(homeWeek('2027-01-01'), ['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
  assert.equal(moveHomeWeek('2026-11-08', 1, today), today);
  assert.equal(moveHomeWeek('2025-01-03', -1, today), '2025-01-01');
  assert.equal(homeMonth('2028-02-15').flat().filter(day => day.startsWith('2028-02')).length, 29);
  assert.equal(homeMonth('2026-11-12')[0][0], homeWeek('2026-11-01')[0]);
  assert.equal(moveHomeMonth('2026-03-31', -1, today), '2026-02-28');
  assert.equal(normalizeHomePresentation({ dailyDateStr: '2026-02-30', history: { view: 'invalid', dateStr: '2030-01-01', anchor: 'oops' } }, today).dailyDateStr, today);
});

test('one weekly selection updates meals, workout, water, steps, weight and the daily date together without writes', async t => {
  const view = await mount(t);
  assert.equal(document.querySelectorAll('.home-week-days button').length, 7);
  assert.equal(view.day('2026-11-13').disabled, true);
  assert.equal(document.querySelector('.home-date-today'), null);
  assert.equal(document.querySelector('.home-date-mobile-week'), null, 'The seven cells already identify the week within one month');
  assert.equal(document.querySelector('.home-date-context time').dateTime, today);
  assert.doesNotMatch(document.querySelector('.home-date-context').textContent, /Registrando en/);
  const panel = document.querySelector('.daily-panel');
  await view.click(view.day(yesterday));
  assert.equal(view.selected(), yesterday);
  assert.equal(document.querySelector('.daily-heading time').dateTime, yesterday);
  assert.equal(document.querySelector('.daily-panel'), panel);
  assert.match(document.querySelector('.daily-records').textContent, /Comida de ayer.*Fútbol de ayer|Fútbol de ayer.*Comida de ayer/s);
  assert.doesNotMatch(document.querySelector('.daily-records').textContent, /Comida de hoy/);
  const habitValues = [...document.querySelectorAll('.habit-metric')].map(el => el.textContent).join(' ');
  assert.match(habitValues, /2[.\s]?500/); assert.match(habitValues, /8[.\s]?500/); assert.match(habitValues, /71[,.]2/);
  assert.match(document.querySelector('.energy-metrics').textContent, /900/);
  assert.equal(view.day(yesterday).getAttribute('aria-pressed'), 'true');
  assert.equal(view.saves.length, 0);
  await view.click(view.button('Semana anterior')); assert.equal(view.selected(), '2026-11-04');
  const returnToToday = document.querySelector('.home-date-today');
  assert.ok(returnToToday);
  returnToToday.focus();
  await view.click(returnToToday);
  assert.equal(view.selected(), today);
  assert.equal(document.querySelector('.home-date-today'), null);
  assert.ok(document.activeElement === view.button('Abrir calendario mensual'), 'The focused return action hands focus to the calendar');
  assert.equal(view.button('Semana siguiente').disabled, true);
});

test('selected presentation survives reload and controlled tab remount, scoped to the account with no records in storage', async t => {
  const view = await mount(t, { controlled: true });
  await view.click(view.day(yesterday)); await view.awayAndBack(); assert.equal(view.selected(), yesterday);
  await view.reload(); assert.equal(view.selected(), yesterday);
  const saved = JSON.parse(window.sessionStorage.getItem(homePresentationKey('A')));
  assert.equal(saved.dailyDateStr, yesterday); assert.deepEqual(Object.keys(saved).sort(), ['dailyDateStr','history','openedFromHistory','version']);
  assert.doesNotMatch(JSON.stringify(saved), /Comida|calories|water|token|records/);
  await view.click(document.querySelector('.daily-quick-actions button'));
  await fill('add-meal-description', 'Borrador exclusivo de A');
  await view.switchOwner('B'); assert.equal(view.selected(), today);
  assert.equal(document.querySelector('.entry-form'), null, 'An account change cannot expose the prior account draft, even without a HomeView key');
  assert.doesNotMatch(document.querySelector('.daily-records').textContent, /Comida de ayer|Fútbol de ayer/);
  assert.equal(JSON.parse(window.sessionStorage.getItem(homePresentationKey('B'))).dailyDateStr, today);
  await view.switchOwner('A'); assert.equal(view.selected(), yesterday);
  assert.equal(document.querySelector('.entry-form'), null, 'Presentation storage never restores entry drafts');
  assert.equal(view.saves.length, 0);
});

test('corrupt and future restored dates cannot select a future writer', async t => {
  const view = await mount(t, { stored: { [homePresentationKey('A')]: JSON.stringify({ version: 1, dailyDateStr: '2030-01-01', history: { view: 'month', dateStr: 'oops', anchor: '2030-01-01' } }) } });
  assert.equal(view.selected(), today); await view.click(view.day('2026-11-13'));
  assert.equal(view.selected(), today); assert.equal(view.saves.length, 0);
  window.sessionStorage.setItem(homePresentationKey('A'), '{broken-json');
  await view.reload(); assert.equal(view.selected(), today);
  Object.defineProperty(window, 'sessionStorage', { configurable: true, get() { throw new Error('Storage unavailable'); } });
  await view.reload(); assert.equal(view.selected(), today);
});

test('the same weekly marker measures accepted cells and stays put when keyboard focus or a blocked click moves', async t => {
  const view = await mount(t);
  const group = document.querySelector('.home-week-days');
  const marker = group.querySelector('.home-week-indicator');
  assert.equal(marker.getAttribute('aria-hidden'), 'true');
  assert.ok(marker.hasAttribute('data-glass-highlight'));
  assert.equal(group.querySelector('canvas'), null, 'Without WebGL2 the same CSS marker is the only renderer');
  // Layout fixture: fractional cells extend beyond their viewport, which is already scrolled.
  group.getBoundingClientRect = () => ({ left: -71, top: 60 });
  view.day(yesterday).getBoundingClientRect = () => ({ left: 99.25, top: 60, width: 55.75, height: 52 });
  view.day(today).getBoundingClientRect = () => ({ left: 156, top: 60, width: 55.75, height: 52 });
  await view.click(view.day(yesterday));
  assert.equal(marker.style.transform, 'translate(170.25px, 0px) var(--glass-departure, translate(0px))');
  assert.equal(marker.style.width, '55.75px');
  await act(() => view.day(yesterday).dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
  assert.equal(document.activeElement, view.day(today));
  assert.equal(marker.style.transform, 'translate(170.25px, 0px) var(--glass-departure, translate(0px))');
  await view.click(view.day(today));
  assert.equal(group.querySelector('.home-week-indicator'), marker);
  assert.equal(marker.style.transform, 'translate(227px, 0px) var(--glass-departure, translate(0px))');
  await view.click(document.querySelector('.daily-quick-actions button'));
  await view.click(view.day(yesterday));
  assert.equal(view.day(today).getAttribute('aria-pressed'), 'true');
  assert.equal(marker.style.transform, 'translate(227px, 0px) var(--glass-departure, translate(0px))');
});

test('text enlargement reveals the selected day while resize respects keyboard exploration and manual scroll', async t => {
  const view = await mount(t);
  const strip = document.querySelector('.home-week-scroll');
  let width = 280, cell = 40, left = 0, writes = 0, resize;
  globalThis.ResizeObserver = class {
    constructor(callback) { this.callback = callback; }
    observe(element) { if (element === strip) resize = this.callback; }
    disconnect() {}
  };
  Object.defineProperty(strip, 'clientWidth', { get: () => width });
  Object.defineProperty(strip, 'scrollLeft', { get: () => left, set: value => { writes++; left = value; } });
  strip.getBoundingClientRect = () => ({ left: 0 });
  strip.querySelectorAll('[data-day]').forEach((button, index) => {
    Object.defineProperty(button, 'offsetWidth', { get: () => cell });
    button.getBoundingClientRect = () => ({ left: cell * index - left, top: 0, width: cell, height: 48 });
  });
  await view.click(view.day(yesterday)); // Wednesday in the third column.
  resize();
  assert.equal(writes, 0);
  cell = 120;
  resize();
  assert.equal(left, 80);
  resize();
  assert.equal(writes, 1);
  await act(() => view.day(yesterday).dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Home', bubbles: true })));
  assert.equal(left, 0);
  width = 250;
  resize();
  assert.equal(document.activeElement.dataset.day, '2026-11-09');
  assert.equal(left, 0);
  assert.equal(view.selected(), yesterday);
  document.activeElement.blur();
  strip.scrollLeft = 37;
  resize();
  assert.equal(left, 37);
  assert.equal(writes, 3);
});

test('a desktop weekly click cannot retarget or dismiss a meal draft, and confirmation writes its original date once', async t => {
  const view = await mount(t, { width: 1440 });
  await view.click(document.querySelector('.daily-quick-actions button'));
  await fill('add-meal-description', 'Borrador de prueba'); await fill('add-meal-calories', '400');
  const textarea = document.getElementById('add-meal-description');
  await view.click(view.day(yesterday));
  assert.equal(view.selected(), today); assert.equal(document.getElementById('add-meal-description'), textarea);
  assert.equal(textarea.value, 'Borrador de prueba'); assert.match(document.querySelector('.home-date-blocked').textContent, /borrador se conserva/);
  const form = document.querySelector('.entry-form');
  await view.click(view.button('Volver al registro en edición'));
  assert.equal(document.querySelector('.entry-form'), form); assert.equal(document.getElementById('add-meal-description'), textarea);
  assert.equal(textarea.value, 'Borrador de prueba'); assert.equal(view.selected(), today);
  await submit(); assert.equal(view.saves.length, 1); assert.equal(view.saves[0].date, today);
  assert.equal(view.saves[0].record.meals.at(-1).name, 'Borrador de prueba');
  await view.click(view.day(yesterday)); assert.equal(view.selected(), yesterday);
});

test('the first supported week disables previous-week navigation without disabling its valid days', async t => {
  const view = await mount(t, { stored: { [homePresentationKey('A')]: JSON.stringify({ version: 1, dailyDateStr: '2025-01-02' }) } });
  assert.equal(view.selected(), '2025-01-02'); assert.equal(view.button('Semana anterior').disabled, true);
  assert.equal(view.day('2024-12-31').disabled, true); assert.equal(view.day('2025-01-01').disabled, false);
  await view.click(view.button('Semana siguiente')); assert.equal(view.selected(), '2025-01-09');
  assert.equal(view.saves.length, 0);
});

test('pending exercise save remains bound to the selected historical day', async t => {
  const view = await mount(t, { pending: true }); await view.click(view.day(yesterday));
  await view.click(document.querySelectorAll('.daily-quick-actions button')[1]);
  for (const [id, value] of Object.entries({ 'add-workout-activity': 'Caminata sintética', 'add-workout-duration': '20', 'add-workout-calories': '70' })) await fill(id, value);
  await submit(); assert.equal(view.saves.length, 1); assert.equal(view.saves[0].date, yesterday);
  await view.click(view.button('Hoy')); assert.equal(view.selected(), yesterday);
  await view.finish(); await view.click(view.button('Hoy')); assert.equal(view.selected(), today);
});

test('a delayed habit write keeps its original day while another day is visible', async t => {
  const view = await mount(t); await view.click(view.day(yesterday)); await view.click(view.button('Sumar 250 ml de agua'));
  await view.click(view.button('Hoy')); assert.equal(view.selected(), today);
  await act(async () => new Promise(resolve => setTimeout(resolve, 450)));
  assert.equal(view.saves.length, 1); assert.equal(view.saves[0].date, yesterday); assert.equal(view.saves[0].record.water, 2750);
  assert.match(document.querySelector('.habit-metric').textContent, /1[.\s]?000/);
});

test('confirmed step edits save their selected day before navigation and weight confirmation keeps that same date', async t => {
  const view = await mount(t); await view.click(view.day(yesterday));
  await view.click(view.button('Editar total de pasos'));
  await view.click(document.querySelectorAll('.habit-form [role=radio]')[1]);
  const steps = document.querySelector('.habit-form input'); await fill(steps, '9200');
  await act(() => steps.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true })));
  assert.equal(view.saves.length, 0);
  await view.click(document.querySelector('.habit-form .entry-save'));
  await view.click(view.button('Hoy')); assert.equal(view.selected(), today);
  await act(async () => new Promise(resolve => setTimeout(resolve, 450)));
  assert.equal(view.saves.length, 1); assert.equal(view.saves[0].date, yesterday); assert.equal(view.saves[0].record.steps, 9200);
  assert.match(view.button('Editar total de pasos').textContent, /1[.\s]?000/);
  await view.click(view.day(yesterday)); await view.click(document.querySelector('.habit-edit'));
  const weight = document.querySelector('input[inputmode="decimal"]'); await fill(weight, '72.5');
  await view.click(view.button('Hoy')); assert.equal(view.selected(), yesterday); assert.equal(weight.value, '72.5');
  await view.click(view.button('Guardar peso'));
  assert.equal(view.saves.length, 2); assert.equal(view.saves[1].date, yesterday); assert.equal(view.saves[1].record.weight, 72.5);
  assert.equal(view.saves[1].record.steps, 9200); assert.equal(view.saves[1].record.meals[0].name, 'Comida de ayer');
});

test('mobile calendar opens contextually, focuses the selected day, and Escape restores its trigger without changing history', async t => {
  const view = await mount(t); const history = document.querySelector('[data-history-root]');
  await view.click(document.querySelector(`.history-day[data-date="${yesterday}"]`));
  assert.equal(document.querySelector('.home-history-content').hidden, true);
  const trigger = view.button('Abrir calendario mensual'); trigger.focus(); await view.click(trigger);
  assert.ok(document.querySelector('[role="dialog"]')); assert.equal(document.activeElement, view.calendarDay(today));
  assert.equal(document.querySelector('.home-history-content').hidden, true);
  assert.equal(document.querySelector('[data-history-root]'), history); assert.equal(view.selected(), today);
  assert.equal(view.scrolls.length, 0, 'The contextual calendar does not scroll the page into History');
  await act(() => view.calendarDay(today).dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
  assert.equal(document.activeElement, view.calendarDay(yesterday)); assert.equal(view.selected(), today);
  await act(() => document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(document.querySelector('[role="dialog"]'), null); assert.equal(document.activeElement, trigger);
  assert.equal(document.querySelector('.history-day[aria-pressed="true"]').dataset.date, yesterday);
  await view.click(trigger); await view.click(view.button('Cerrar calendario'));
  assert.equal(document.querySelector('[role="dialog"]'), null, 'The X action must remove the dialog, not leave a portal orphan');
  assert.equal(document.activeElement, trigger);
  await view.click(trigger); await view.click(view.calendarDay(yesterday));
  assert.equal(document.querySelector('[role="dialog"]'), null, 'Explicit date selection removes the dialog');
  assert.equal(view.selected(), yesterday); assert.equal(document.activeElement, trigger);
  await view.click(view.button('Hoy'));
  await act(() => view.day(today).focus());
  await act(() => view.day(today).dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
  assert.equal(document.activeElement, view.day(yesterday)); assert.equal(view.selected(), today);
  assert.equal(view.saves.length, 0);
});

test('desktop calendar navigation retains arrow focus, while a selection changes only the daily view and Hoy returns directly', async t => {
  const view = await mount(t, { width: 1440 });
  const trigger = view.button('Abrir calendario mensual'); trigger.focus(); await view.click(trigger);
  const previous = document.querySelector('.home-date-picker [aria-label="Mes anterior"]');
  await act(() => previous.focus()); await view.click(previous);
  assert.equal(document.activeElement, previous); assert.match(document.querySelector('.home-month-heading h4').textContent, /octubre/);
  await view.click(previous); assert.equal(document.activeElement, previous); assert.match(document.querySelector('.home-month-heading h4').textContent, /septiembre/);
  assert.equal(view.selected(), today); assert.equal(view.saves.length, 0);
  await view.click(view.calendarDay('2026-09-17')); assert.equal(view.selected(), '2026-09-17');
  assert.equal(document.querySelector('[role="dialog"]'), null); assert.equal(document.activeElement, trigger);
  assert.equal(document.querySelector('.history-day[aria-pressed="true"]').dataset.date, today);
  await view.click(trigger); await view.click(document.querySelector('[data-calendar-today]'));
  assert.equal(view.selected(), today); assert.equal(document.querySelector('[role="dialog"]'), null); assert.equal(view.saves.length, 0);
});

test('calendar keyboard crosses months, keeps future/boundary days disabled and commits only on activation', async t => {
  const view = await mount(t); await view.click(view.button('Abrir calendario mensual'));
  await act(() => view.calendarDay(today).dispatchEvent(new window.KeyboardEvent('keydown', { key: 'PageUp', bubbles: true })));
  assert.equal(document.activeElement, view.calendarDay('2026-10-12')); assert.equal(view.selected(), today);
  await act(() => document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })));
  assert.equal(document.activeElement, view.calendarDay('2026-10-05'));
  await act(() => document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Home', bubbles: true })));
  assert.equal(document.activeElement, view.calendarDay('2026-10-05'));
  await act(() => document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'End', bubbles: true })));
  assert.equal(document.activeElement, view.calendarDay('2026-10-11'));
  await view.click(view.calendarDay('2026-10-11')); assert.equal(view.selected(), '2026-10-11');
  await view.click(view.button('Abrir calendario mensual'));
  await view.click(document.querySelector('.home-date-picker [aria-label="Mes siguiente"]'));
  assert.equal(view.calendarDay('2026-11-13').disabled, true);
  await view.click(view.calendarDay('2026-11-13')); assert.equal(view.selected(), '2026-10-11');
  assert.equal(view.saves.length, 0);
});

test('calendar access preserves the original date, text and focus inside the active dialog', async t => {
  const view = await mount(t, { width: 1440 }); await view.click(document.querySelector('.daily-quick-actions button'));
  await fill('add-meal-description', 'Borrador ante calendario');
  const textarea = document.getElementById('add-meal-description'); await view.click(view.button('Abrir calendario mensual'));
  assert.equal(document.querySelector('.home-date-picker'), null); assert.equal(document.getElementById('add-meal-description'), textarea);
  assert.equal(view.selected(), today); assert.equal(textarea.value, 'Borrador ante calendario');
  assert.match(document.querySelector('.home-date-blocked').textContent, /Tu borrador se conserva/);
  assert.equal(document.activeElement?.getAttribute('aria-label'), 'Cerrar formulario');
  assert.equal(view.saves.length, 0);
});

test('mobile week ranges spell out both months when they cross a month boundary', async t => {
  const view = await mount(t, { initialNow: '2026-12-03T12:00:00', stored: { [homePresentationKey('A')]: JSON.stringify({ version: 1, dailyDateStr: '2026-11-30' }) } });
  assert.equal(view.selected(), '2026-11-30'); assert.equal(document.querySelector('.home-date-mobile-week').textContent, '30 nov–6 dic · lun–dom');
});

test('a local midnight refresh changes Hoy to a past date without changing a draft or its writer date', async t => {
  const view = await mount(t); await view.click(document.querySelector('.daily-quick-actions button'));
  await fill('add-meal-description', 'Borrador de medianoche'); await fill('add-meal-calories', '400');
  const form = document.querySelector('.entry-form'); assert.equal(document.querySelector('.home-date-kicker').textContent, 'Hoy');
  await view.advanceClock('2026-11-13T00:01:00');
  assert.equal(view.selected(), today); assert.equal(document.querySelector('.home-date-kicker').textContent, 'Fecha anterior');
  assert.equal(view.day('2026-11-13').disabled, false); assert.equal(view.button('Hoy').disabled, false);
  assert.equal(document.querySelector('.entry-form'), form); assert.equal(document.getElementById('add-meal-description').value, 'Borrador de medianoche');
  await submit(); assert.equal(view.saves.length, 1); assert.equal(view.saves[0].date, today);
});

test('the annual range moving forward cannot silently retarget a validly selected historical draft', async t => {
  const oldDay = '2025-01-02';
  const view = await mount(t, { initialNow: '2026-12-31T23:59:00', stored: { [homePresentationKey('A')]: JSON.stringify({ version: 1, dailyDateStr: oldDay }) } });
  assert.equal(view.selected(), oldDay); await view.click(document.querySelector('.daily-quick-actions button'));
  await fill('add-meal-description', 'Borrador del año anterior'); await fill('add-meal-calories', '300');
  await view.advanceClock('2027-01-01T00:01:00');
  assert.equal(view.selected(), oldDay); assert.equal(document.querySelector('.daily-heading time').dateTime, oldDay);
  assert.equal(document.getElementById('add-meal-description').value, 'Borrador del año anterior');
  await submit(); assert.equal(view.saves.length, 1); assert.equal(view.saves[0].date, oldDay);
  await view.reload(); assert.equal(view.selected(), '2027-01-01', 'A fresh restoration still enforces the current supported date range');
});

test('the open monthly calendar changes language without moving focus, changing the logging date or writing a record', async t => {
  const view = await mount(t);
  const opener = view.button('Abrir calendario mensual');
  assert.notEqual(document.activeElement, opener);
  await view.click(opener);
  const closeFromKeyboard = view.calendarDay(today);
  await act(() => closeFromKeyboard.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
  assert.equal(document.activeElement, opener);
  await view.click(opener);
  const selectedControl = view.calendarDay(today);
  assert.equal(document.activeElement, selectedControl);
  assert.match(selectedControl.getAttribute('aria-label'), /jueves 12 de noviembre de 2026 · Hoy/i);

  await view.changeLanguage('en');
  assert.equal(view.calendarDay(today), selectedControl);
  assert.equal(document.activeElement, selectedControl);
  assert.equal(selectedControl.getAttribute('aria-label'), 'Thursday, November 12, 2026 · Today');
  assert.equal(document.querySelector('.home-month-heading h4').textContent, 'November 2026');
  assert.equal(document.querySelector('.home-date-nav').getAttribute('aria-label'), 'Home date');
  assert.equal(view.selected(), today);
  assert.equal(view.saves.length, 0);

  await view.click(view.calendarDay(yesterday));
  assert.equal(view.selected(), yesterday);
  await view.changeLanguage('es');
  assert.equal(view.selected(), yesterday);
  assert.match(view.day(yesterday).getAttribute('aria-label'), /miércoles 11 de noviembre de 2026/i);
  assert.equal(view.saves.length, 0);
});

test('the weight reference excludes the selected date and no profile measurement is invented', async t => {
  const view = await mount(t);
  await view.click(document.querySelector('.habit-edit'));
  assert.match(document.querySelector('.habit-previous').textContent,/71,2 kg/);
  assert.equal(document.querySelector('.habit-previous time').dateTime,yesterday);
  await view.click(document.querySelector('.habit-form .entry-cancel'));
  await view.click(view.day(yesterday));
  await view.click(document.querySelector('.habit-edit'));
  assert.equal(document.querySelector('.habit-previous'),null);
  assert.equal(document.querySelector('input[name=weight]').value,'71,2');
  await view.switchOwner('B');
  assert.equal(document.querySelector('.habit-form'),null);
  assert.equal(view.saves.length,0);
});

test('midnight leaves an open custom amount and its undo pinned to the selected date', async t => {
  const view = await mount(t);
  await view.click(view.button('Editar cantidad de agua'));
  await fill(document.querySelector('.habit-form input'),'500');
  await view.advanceClock('2026-11-13T00:01:00');
  assert.equal(document.querySelector('.entry-date-context time').dateTime,today);
  await view.click(document.querySelector('.habit-form .entry-save'));
  await act(async () => new Promise(resolve => setTimeout(resolve,450)));
  assert.equal(view.saves[0].date,today);
  assert.equal(view.saves[0].record.water,1500);
  await view.click(document.querySelector('.habit-undo button'));
  await act(async () => new Promise(resolve => setTimeout(resolve,40)));
  assert.equal(view.saves[1].date,today);
  assert.equal(view.saves[1].record.water,1000);
});
