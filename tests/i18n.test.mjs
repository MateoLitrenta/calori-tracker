import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import ts from 'typescript';
import { LANGUAGE_STORAGE_KEY, formatDate, formatDecimalInput, formatNumber, interpolate, languageStartupSource, parseDecimalInput,
  readLanguageSettings, resolveLanguage, translate, translatePlural } from '../src/i18n/language.ts';
import { useLanguage } from '../src/i18n/languageContext.ts';
import { common } from '../src/i18n/common.ts';

test('editable measurements use a localized decimal separator and never treat grouping as a decimal', () => {
  for (const language of ['es', 'en']) {
    const draft = formatDecimalInput(language, 1250.75);
    assert.equal(draft, language === 'es' ? '1250,75' : '1250.75');
    assert.equal(parseDecimalInput(draft), 1250.75);
  }
  for (const draft of ['0,5', '.5', ' 0.50 ']) assert.equal(parseDecimalInput(draft), 0.5);
  for (const draft of ['', '1,234.50', '1,2,3', '1e2', '12 kg']) assert.ok(Number.isNaN(parseDecimalInput(draft)));
});

async function componentModule(file) {
  const source = (await readFile(new URL(`../src/i18n/${file}`, import.meta.url), 'utf8'))
    .replace(/import ['"][^'"]+\.css['"];?/g, '');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2023,
  } }).outputText.replace(/from ["']([^"']+)["']/g, (_, specifier) => `from ${JSON.stringify(
    specifier.startsWith('.') ? new URL(`../src/i18n/${specifier.slice(2)}`, import.meta.url).href : import.meta.resolve(specifier),
  )}`);
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

const { LanguageProvider } = await componentModule('LanguageProvider.tsx');
const { default: LanguageSelector } = await componentModule('LanguageSelector.tsx');

test('language preference and head startup choose the same locale, including legacy and blocked storage', () => {
  const boot = new Function('window', `return ${languageStartupSource()};`);
  for (const [stored, browserLanguage, language, preference] of [
    [null, 'es-MX', 'es', 'auto'],
    ['auto', 'en-GB', 'en', 'auto'],
    ['system', 'es-419', 'es', 'auto'],
    ['es', 'fr-FR', 'es', 'es'],
    ['en', 'es-AR', 'en', 'en'],
    ['es_AR', 'en-GB', 'es', 'es'],
    ['en-US', 'es-AR', 'en', 'en'],
    ['unsupported', 'pt-BR', 'en', 'auto'],
    [null, undefined, 'en', 'auto'],
    [null, 'espurio', 'en', 'auto'],
  ]) {
    const expected = { language, preference };
    const browser = { navigator: { language: browserLanguage }, localStorage: { getItem(key) {
      assert.equal(key, LANGUAGE_STORAGE_KEY);
      return stored;
    } } };
    assert.deepEqual(resolveLanguage(stored, browserLanguage), expected);
    assert.deepEqual(readLanguageSettings(browser), expected);
    assert.deepEqual(boot(browser), expected);
  }
  const blocked = { navigator: { language: 'es-ES' }, get localStorage() { throw new Error('blocked'); } };
  assert.deepEqual(readLanguageSettings(blocked), { language: 'es', preference: 'auto' });
  assert.deepEqual(boot(blocked), { language: 'es', preference: 'auto' });
  assert.deepEqual(readLanguageSettings(undefined), { language: 'en', preference: 'auto' });
});

test('locale helpers detect missing keys and values and format plural messages, dates, and numbers', () => {
  const messages = { es: { name: 'Hola, {person}' }, en: { name: 'Hi, {person}' } };
  assert.equal(translate(messages, 'es', 'name', { person: 'Alex' }), 'Hola, Alex');
  assert.equal(translate(messages, 'en', 'name', { person: 'Alex' }), 'Hi, Alex');
  assert.throws(() => translate(messages, 'en', 'missing'), /Missing translation: en\.missing/);
  assert.throws(() => interpolate('{person}'), /Missing translation value: person/);
  assert.equal(translatePlural('es', 1, { one: '{count} comida', other: '{count} comidas' }), '1 comida');
  assert.equal(translatePlural('es', 12345, { one: '{count} comida', other: '{count} comidas' }), '12.345 comidas');
  assert.equal(translatePlural('en', 1, { one: '{count} meal', other: '{count} meals' }), '1 meal');
  assert.equal(translatePlural('en', 2, { one: '{count} meal', other: '{count} meals' }), '2 meals');
  assert.equal(formatNumber('es', 12345.5), '12.345,5');
  assert.equal(formatNumber('en', 12345.5), '12,345.5');
  const date = Date.UTC(2026, 11, 3);
  const dateOptions = { dateStyle: 'long', timeZone: 'UTC' };
  assert.equal(formatDate('es', date, dateOptions), '3 de diciembre de 2026');
  assert.equal(formatDate('en', date, dateOptions), 'December 3, 2026');
});

test('public prerender reflects an explicit language before browser detection runs', () => {
  const render = initialLanguage => renderToStaticMarkup(React.createElement(LanguageProvider, { initialLanguage },
    React.createElement(LanguageSelector)));
  assert.match(render('es'), /aria-label="Cambiar idioma"/);
  assert.match(render('en'), /aria-label="Change language"/);
});

test('energy-goal labels use the original persisted values as keys in both languages', () => {
  const goals = ['Déficit', 'Mantenimiento', 'Superávit'];
  const profiles = goals.map(goal => Object.freeze({ goal }));
  assert.deepEqual(Object.keys(common.es.energyGoal), goals);
  assert.deepEqual(Object.keys(common.en.energyGoal), goals);
  assert.deepEqual(profiles.map(({ goal }) => common.es.energyGoal[goal]), goals);
  assert.deepEqual(profiles.map(({ goal }) => common.en.energyGoal[goal]), ['Calorie deficit', 'Maintenance', 'Calorie surplus']);
  assert.deepEqual(profiles.map(({ goal }) => goal), goals);
});

function CurrentLanguage({ onRender }) {
  const { language, preference } = useLanguage();
  onRender?.();
  return React.createElement('output', { 'data-preference': preference }, language);
}

function selectorFixture(t, { browserLanguage, blocked = false, showPreference, onRender }) {
  const dom = new JSDOM('<main></main>', { url: 'https://calori.test/' });
  const previous = Object.fromEntries(['window', 'document', 'Node', 'IS_REACT_ACT_ENVIRONMENT'].map(key => [key, globalThis[key]]));
  const window = dom.window;
  Object.assign(globalThis, { window, document: window.document, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  Object.defineProperty(window.navigator, 'language', { get: () => browserLanguage });
  if (blocked) Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  const root = createRoot(window.document.querySelector('main'));
  const render = key => act(async () => root.render(React.createElement(LanguageProvider, { key },
    React.createElement(LanguageSelector, { showPreference }), React.createElement(CurrentLanguage, { onRender }))));
  const click = element => act(async () => element.click());
  const trigger = () => window.document.querySelector('.language-trigger');
  const option = name => [...window.document.querySelectorAll('.language-options button')].find(node => node.textContent.trim() === name);
  t.after(async () => {
    await act(async () => root.unmount());
    window.close();
    Object.assign(globalThis, previous);
  });
  return { window, render, click, trigger, option,
    output: () => window.document.querySelector('output').textContent,
    preference: () => window.document.querySelector('output').dataset.preference,
    changeBrowser: language => act(async () => {
      browserLanguage = language;
      window.dispatchEvent(new window.Event('languagechange'));
    }),
  };
}

test('language selector applies and persists a choice, follows System again, and restores focus on Escape', async t => {
  const { window, render, click, trigger, option, output, changeBrowser } = selectorFixture(t, { browserLanguage: 'en-GB' });
  await render('first');
  assert.equal(output(), 'en');
  await click(trigger());
  assert.equal(option('Automatic').getAttribute('aria-pressed'), 'true');
  const spanish = option('Español');
  await act(async () => {
    spanish.focus();
    spanish.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
  assert.equal(trigger().getAttribute('aria-expanded'), 'false');
  assert.equal(window.document.activeElement, trigger());
  await click(trigger());
  await click(option('Español'));
  assert.equal(output(), 'es');
  assert.equal(window.localStorage.getItem(LANGUAGE_STORAGE_KEY), 'es');
  await changeBrowser('fr-FR');
  assert.equal(output(), 'es');
  await render('reloaded');
  assert.equal(output(), 'es');
  await click(trigger());
  assert.equal(option('Español').getAttribute('aria-pressed'), 'true');
  await click(option('Automático'));
  assert.equal(output(), 'en');
  assert.equal(window.localStorage.getItem(LANGUAGE_STORAGE_KEY), 'auto');
  await changeBrowser('es-MX');
  assert.equal(output(), 'es');
});

test('profile language displays the effective automatic language and a manual preference', async t => {
  const { render, click, trigger, option, changeBrowser } = selectorFixture(t, {
    browserLanguage: 'en-GB', showPreference: true,
  });
  await render('profile');
  assert.match(trigger().textContent, /Automatic · English/);
  await changeBrowser('es-AR');
  assert.match(trigger().textContent, /Automático · Español/);
  await click(trigger());
  await click(option('English'));
  assert.equal(trigger().textContent, 'English');
  assert.equal(trigger().getAttribute('aria-label'), 'Change language (English)');
});

test('language selector remains functional in memory when storage is blocked', async t => {
  const { render, click, trigger, option, output } = selectorFixture(t, { browserLanguage: 'es-AR', blocked: true });
  await render('blocked');
  assert.equal(output(), 'es');
  await click(trigger());
  await click(option('English'));
  assert.equal(output(), 'en');
  assert.equal(trigger().getAttribute('aria-label'), 'Change language');
});

test('language preference follows local storage changes from other tabs while manual mode takes priority', async t => {
  let renders = 0;
  const { window, render, output, preference, changeBrowser } = selectorFixture(t, {
    browserLanguage: 'es-AR', onRender() { renders++; },
  });
  const { localStorage, sessionStorage } = window;
  const receive = (storageArea, key, newValue = null) => act(async () => {
    window.dispatchEvent(new window.StorageEvent('storage', { storageArea, key, newValue, url: 'https://calori.test/app' }));
  });
  const updatePreference = async value => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, value);
    await receive(localStorage, LANGUAGE_STORAGE_KEY, value);
  };
  const settings = () => [output(), preference()];

  await render('first');
  assert.deepEqual(settings(), ['es', 'auto']);
  localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en');
  sessionStorage.setItem(LANGUAGE_STORAGE_KEY, 'en');
  await receive(localStorage, 'calori-theme', 'light');
  await receive(sessionStorage, LANGUAGE_STORAGE_KEY, 'en');
  await receive(sessionStorage, null);
  assert.deepEqual(settings(), ['es', 'auto']);

  await receive(localStorage, LANGUAGE_STORAGE_KEY, 'en');
  assert.deepEqual(settings(), ['en', 'en']);
  const manualRenders = renders;
  await receive(localStorage, LANGUAGE_STORAGE_KEY, 'en');
  await receive(localStorage, LANGUAGE_STORAGE_KEY, 'es');
  await changeBrowser('es-MX');
  assert.deepEqual(settings(), ['en', 'en']);
  assert.equal(renders, manualRenders, 'Identical or stale events leave consumers unchanged');

  await updatePreference('auto');
  assert.deepEqual(settings(), ['es', 'auto']);
  await changeBrowser('en-GB');
  assert.deepEqual(settings(), ['en', 'auto']);

  await updatePreference('en');
  assert.deepEqual(settings(), ['en', 'en']);
  localStorage.clear();
  await receive(localStorage, null);
  assert.deepEqual(settings(), ['en', 'auto']);
  await changeBrowser('es-AR');
  assert.deepEqual(settings(), ['es', 'auto']);

  await updatePreference('en');
  localStorage.removeItem(LANGUAGE_STORAGE_KEY);
  await receive(localStorage, LANGUAGE_STORAGE_KEY);
  assert.deepEqual(settings(), ['es', 'auto']);
});
