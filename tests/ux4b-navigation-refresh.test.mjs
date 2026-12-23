import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compileFunction } from 'node:vm';
import { JSDOM } from 'jsdom';
import React, { act, createElement as h } from 'react';
import * as jsx from 'react/jsx-runtime';
import { createRoot } from 'react-dom/client';
import ts from 'typescript';
import { usePreferences } from '../src/hooks/usePreferences.ts';
import { navigation } from '../src/i18n/navigation.ts';
import { registrationCopy } from '../src/i18n/registration.ts';
import { choices } from '../src/lib/onbDraft.ts';
import * as preferences from '../src/lib/personalPreferences.ts';
import { resolveEntryRoute } from '../src/utils/entryRoute.ts';

// Run the actual tab effects and editor. Only the surrounding views, services,
// styling and icons are fixtures. Resolve imports in memory, without a dev server.
function component(file, imports) {
  const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS, esModuleInterop: false, jsx: ts.JsxEmit.ReactJSX,
  } });
  const modules = { react: React, 'react/jsx-runtime': jsx, 'react-hot-toast': { default: { remove() {} }, Toaster: () => null }, ...imports };
  const exports = {};
  compileFunction(outputText, ['exports', 'require'], { filename: file })(exports, name => {
    if (name.endsWith('.css')) return {};
    if (name.startsWith('./components/') && !modules[name]) return { default: () => null };
    assert.ok(modules[name], 'Unexpected import ' + name);
    return modules[name];
  });
  return exports.default;
}

const Summary = component('components/RegistrationPreferences.tsx', {
  '@phosphor-icons/react': new Proxy({}, { get: () => () => null }),
  '../lib/onbDraft.ts': { choices }, '../lib/personalPreferences.ts': preferences,
  '../i18n/registration.ts': { registrationCopy },
  './EntryFormShell': { default: ({ children }) => children },
  './ConfirmationDialog': { default: () => null },
  './DiscardDraftDialog': { default: () => h('div', { role: 'dialog' }, 'Discard?') },
});

async function mount(t) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test/app', pretendToBeVisual: true });
  const { window } = dom, { document } = window;
  const saved = { window: globalThis.window, document: globalThis.document, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(document.getElementById('root'));
  t.after(async () => {
    await act(async () => root.unmount());
    window.close();
    Object.assign(globalThis, saved);
  });

  const calls = [];
  let gate, revision = 0, diet = 'omnivore';
  async function request(owner, command) {
    calls.push(command.op);
    const snapshot = { owner, revision, initial: { diet: 'omnivore' }, conflict: false,
      overrides: revision ? { food: { diet } } : {}, categoryRevisions: revision ? { food: revision } : {} };
    const hold = gate;
    gate = undefined;
    if (hold) await hold.promise;
    return snapshot;
  }

  const Context = React.createContext(null);
  function Profile(props) {
    return h('div', { className: 'profile-view' }, h(Summary, { ...props, resource: React.useContext(Context) }));
  }
  const App = component('App.tsx', {
    './hooks/useAppStore': { useAppStore: () => ({ user: { id: 'A' }, activeProfile: { user_id: 'A' },
      preferences: React.useContext(Context) }) },
    './components/BottomNav': { default: ({ onTabChange }) => ['home', 'charts', 'chat', 'profile'].map(tab =>
      h('button', { key: tab, id: tab, onClick: () => onTabChange(tab) }, tab)) },
    './components/HomeView': { default: () => h('div', { className: 'home-variants' }) },
    './components/ChartsView': { default: () => h('div', { className: 'charts-insights' }) },
    './components/ProfileView': { default: Profile },
    './i18n/navigation': { navigation }, './i18n/access': {}, './i18n/useDocumentLanguage': { useDocumentLanguage: () => 'es' },
    './utils/entryRoute': { resolveEntryRoute }, './lib/nativeNavigation.ts': {},
    './lib/mobileEnvironment.ts': { getMobileEnvironment: () => null },
    './lib/coachViewport': { followCoachViewport() {} },
    './lib/commercialExperience.ts': { CommercialExperience: React.createContext(null) },
    './lib/commercialStatusStore.ts': { useCommercialStatus: () => ({ status: 'inactive' }) },
  });
  function Host() {
    return h(Context.Provider, { value: usePreferences('A', request) }, h(App));
  }
  await act(async () => root.render(h(Host)));
  return {
    calls, document,
    pause() { gate = Promise.withResolvers(); return gate.resolve; },
    hide(hidden) { Object.defineProperty(document, 'hidden', { value: hidden, configurable: true }); },
    update(next) { diet = next; revision++; },
    click: selector => act(async () => document.querySelector(selector).click()),
    signal: (...events) => act(async () => {
      for (const type of events) {
        const target = type === 'visibilitychange' ? document : window;
        target.dispatchEvent(new window.Event(type));
      }
    }),
  };
}

for (const event of ['focus', 'visibilitychange', 'online']) {
  test('UX.4B.3 · ' + event + ' during a pending read refreshes the profile once and preserves the editor', async t => {
    const { calls, document, pause, click, signal, update, hide } = await mount(t);
    await click('#profile');
    await click('summary');
    await click('.preference-row');
    const draft = document.querySelector('[data-field="diet"] button:nth-child(2)');
    await act(async () => draft.click());
    await click('.entry-cancel');
    const confirmation = document.querySelector('[role=dialog]');
    assert.ok(confirmation);
    const release = pause();
    await signal('focus');
    assert.deepEqual(calls, ['read', 'read', 'read']);
    hide(true);
    await signal('blur');
    update('vegan');
    hide(false);
    await signal(event, event, event);
    assert.equal(calls.length, 3);
    await act(async () => release());
    assert.equal(document.querySelector('#summary-food').textContent, 'Vegana');
    assert.equal(draft.getAttribute('aria-pressed'), 'true');
    assert.equal(draft.isConnected, true);
    assert.equal(confirmation.isConnected, true);
    assert.deepEqual(calls, Array(4).fill('read'));
  });
}

test('UX.4B.3 · changing tabs refreshes Profile and Coach even with another tab read pending', async t => {
  const { calls, document, pause, click, update, signal, hide } = await mount(t);
  await click('#profile');
  await click('#home');
  await click('#charts');
  hide(true);
  await signal('visibilitychange', 'online', 'focus');
  assert.deepEqual(calls, ['read', 'read']);
  update('vegan');
  update('vegetarian');
  hide(false);
  await click('#profile');
  assert.equal(document.querySelector('#summary-food').textContent, 'Vegetariana');
  const release = pause();
  await click('#chat');
  assert.equal(calls.length, 4);
  update('vegan');
  await click('#profile');
  assert.equal(document.querySelector('#summary-food').textContent, 'Vegetariana');
  await act(async () => release());
  assert.equal(document.querySelector('#summary-food').textContent, 'Vegana');
  assert.deepEqual(calls, Array(5).fill('read'));
});
