import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import postcss from 'postcss';
import { CoachConversationStore, coachHistoryKey } from '../src/lib/coachConversation.ts';
import { formatDateStr } from '../src/utils/helpers.ts';
import { landingAnchorTop } from '../src/utils/landingAnchor.ts';
import { localizeLandingHtml } from '../build/landingHtml.ts';
import { landing } from '../src/i18n/landing.ts';
import { recoveryListener } from '../src/lib/passwordRecovery.ts';

async function readLandingHtml() {
  return localizeLandingHtml(await readFile(new URL('../index.html', import.meta.url), 'utf8'));
}

const stub = code => `data:text/javascript,${encodeURIComponent(code)}`;
globalThis.__entryHarness = { auth: {}, db: {}, toast: { success() {} } };
// Event-handler tests exercise the real components with hook state and service boundaries.
// Effects and DOM focus are left to browser verification.
globalThis.HTMLElement ??= class HTMLElement {};
const imports = {
  './lib/commercialExperience.ts': new URL('../src/lib/commercialExperience.ts', import.meta.url).href,
  './lib/commercialStatusStore.ts': stub('export const useCommercialStatus = () => ({ status: "inactive", value: null, refresh() {} });'),
  '../lib/commercialExperience.ts': stub('export const useCommercialExperience = () => null;'),
  './SubscriptionProfile.tsx': stub('export default () => null;'),
  './AccountDeletionControl.tsx': stub('export default () => null;'),
  react: stub(`export { createContext, createElement, useContext } from ${JSON.stringify(import.meta.resolve('react'))};
    export const useState = (...args) => globalThis.__entryHarness.hooks.useState(...args);
    export const useRef = (...args) => globalThis.__entryHarness.hooks.useRef(...args);
    export const useEffect = (...args) => globalThis.__entryHarness.hooks.useEffect?.(...args);
    export const useLayoutEffect = (...args) => globalThis.__entryHarness.hooks.useEffect?.(...args);
    export const useImperativeHandle = (ref, create) => { if (ref) ref.current = create(); };
    export const useCallback = callback => callback;
    export const useMemo = factory => factory();
    export const useId = () => 'synthetic-entry-id';
    export const lazy = () => () => null;
    export const Suspense = () => null;`),
  '@capacitor/core': stub('export const Capacitor = { getPlatform: () => globalThis.__entryHarness.platform ?? "web" };'),
  '../lib/supabase': stub('export const supabase = { auth: globalThis.__entryHarness.auth };'),
  '../lib/mobileEnvironment.ts': stub('export const getMobileEnvironment = () => globalThis.__entryHarness.mobile ?? null; export const isNativePlatform = () => false;'),
  './lib/mobileEnvironment.ts': stub('export const getMobileEnvironment = () => globalThis.__entryHarness.mobile ?? null; export const isNativePlatform = () => false;'),
  '../lib/nativePhoto.ts': stub('export const pickNativePhoto = () => Promise.resolve({ status: "cancelled" });'),
  '../hooks/useNativePrivatePhoto.ts': stub('export const useNativePrivatePhoto = () => null;'),
  '../lib/nativeNavigation.ts': new URL('../src/lib/nativeNavigation.ts', import.meta.url).href,
  './lib/nativeNavigation.ts': new URL('../src/lib/nativeNavigation.ts', import.meta.url).href,
  '../lib/db': stub('export const workoutFavorites = async () => ({revision:0,items:[]}); export const mealFavorites = async () => ({revision:0,items:[]}); export const completeOnboarding = (...args) => globalThis.__entryHarness.db.completeOnboarding(...args);'),
  'react-hot-toast': stub('export default globalThis.__entryHarness.toast; export const Toaster = () => null;'),
  './ThemeToggle': stub('export default function ThemeToggle() { return null; }'),
  '../i18n/landing': new URL('../src/i18n/landing.ts', import.meta.url).href,
  '../i18n/languageContext': stub("export const useLanguage = () => ({ language: globalThis.__entryHarness.language ?? 'es', preference: 'auto', setPreference() {} });"),
  './i18n/useDocumentLanguage': stub("export const useDocumentLanguage = () => globalThis.__entryHarness.language ?? 'es';"),
  '../i18n/useDocumentLanguage': stub("export const useDocumentLanguage = () => globalThis.__entryHarness.language ?? 'es';"),
  '../i18n/LanguageSelector': stub('export default function LanguageSelector() { return null; }'),
  './ThemeProvider': stub("export const useTheme = () => globalThis.__entryHarness.themeStore ?? { theme: 'dark', setTheme() {} };"),
  './CaloriNavGlass': stub('export default () => null;'),
  '../hooks/useAppStore': stub('export const useAppStore = () => ({preferences:{status:"ready",revision:0,values:{}}, ...globalThis.__entryHarness.profileStore});'),
  '../lib/avatar': new URL('../src/lib/avatar.ts', import.meta.url).href,
  './Heatmap': stub('export default () => null;'),
  './DailyPanel': stub('export default () => null;'),
  './WeeklyDateNav': stub('export default () => null;'),
  './HomeDatePicker': stub('export default () => null;'),
  './ViewSkeleton': stub('export default props => globalThis.__entryHarness.ViewSkeleton(props);'),
  './components/ViewSkeleton': stub('export default props => globalThis.__entryHarness.ViewSkeleton(props);'),
  '../utils/helpers': new URL('../src/utils/helpers.ts', import.meta.url).href,
  '../utils/profileWeight': new URL('../src/utils/profileWeight.ts', import.meta.url).href,
  '../utils/homeDateNavigation': new URL('../src/utils/homeDateNavigation.ts', import.meta.url).href,
  '../lib/habitDraft': new URL('../src/lib/habitDraft.ts', import.meta.url).href,
  '../utils/coachGoals': new URL('../src/utils/coachGoals.ts', import.meta.url).href,
  '../utils/coachGoalPresentation': new URL('../src/utils/coachGoalPresentation.ts', import.meta.url).href,
  '../hooks/useCoachGoalHistory': stub('export const useCoachGoalHistory = (...args) => globalThis.__entryHarness.goalHistory(...args);'),
  './ProfileAchievements': stub('export default () => null;'),
  '../lib/coachConversation': new URL('../src/lib/coachConversation.ts', import.meta.url).href,
  './hooks/useAppStore': stub('export const useAppStore = () => globalThis.__entryHarness.profileStore;'),
  './utils/entryRoute': new URL('../src/utils/entryRoute.ts', import.meta.url).href,
  './lib/coachViewport': new URL('../src/lib/coachViewport.ts', import.meta.url).href,
  '../lib/bottomNavDrag': new URL('../src/lib/bottomNavDrag.ts', import.meta.url).href,
  ...Object.fromEntries(['Sidebar', 'BottomNav', 'AuthModal', 'ThemeToggle', 'LandingPage', 'Onboarding']
    .map(name => [`./components/${name}`, stub(`export default function ${name}() { return null; }`)])),
};

async function moduleURL(path, resolutions = imports) {
  const source = (await readFile(new URL(path, import.meta.url), 'utf8'))
    .replace(/import ['"][^'"]+\.css['"];?/g, '')
    .replace(/import\s+\{([^}]+)\}\s+from ['"]@phosphor-icons\/react['"];?/g, (_, names) =>
      names.split(',').map(name => name.trim()).filter(Boolean).map(name => `const ${name} = () => null;`).join('\n'));
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2023,
  } }).outputText.replace(/from ["']([^"']+)["']/g, (_, specifier) => {
    const target = resolutions[specifier] ?? (specifier.includes('/i18n/')
      ? new URL(specifier.replace(/(?:\.ts)?$/, '.ts'), new URL(path, import.meta.url)).href
      : import.meta.resolve(specifier));
    return `from ${JSON.stringify(target)}`;
  });
  return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
}
const loadModule = async path => import(await moduleURL(path));
const dialogURL = await moduleURL('../src/components/ConfirmationDialog.tsx', {});
imports['./DiscardDraftDialog'] = await moduleURL('../src/components/DiscardDraftDialog.tsx', { './ConfirmationDialog': dialogURL });
const { default: DiscardDraftDialog } = await import(imports['./DiscardDraftDialog']);
imports['./UserAvatar'] = await moduleURL('../src/components/UserAvatar.tsx');
const { default: UserAvatar } = await import(imports['./UserAvatar']);
imports['./components/SignOutButton'] = imports['./SignOutButton'] =
  await moduleURL('../src/components/SignOutButton.tsx', { './ConfirmationDialog': dialogURL });
const { default: SignOutButton } = await import(imports['./SignOutButton']);
imports['./SelectionIndicator'] = await moduleURL('../src/components/SelectionIndicator.tsx');
imports['./SegmentedControl'] = await moduleURL('../src/components/SegmentedControl.tsx');
imports['./CaloriGlassLens'] = stub('export default () => null;');
imports['./CaloriGlassSelector'] = await moduleURL('../src/components/CaloriGlassSelector.tsx');
const { default: CaloriGlassSelector } = await import(imports['./CaloriGlassSelector']);
const { default: SegmentedControl } = await import(imports['./SegmentedControl']);
imports['./CoachGoalCard'] = await moduleURL('../src/components/CoachGoalCard.tsx');
imports['../utils/personalTargets'] = new URL('../src/utils/personalTargets.ts', import.meta.url).href;
imports['./ProfileShortcuts'] = await moduleURL('../src/components/ProfileShortcuts.tsx', {
  ...imports,
  '../hooks/useAppStore': stub('export const useAppStore = () => ({habitDrafts:{view:()=>({})},...globalThis.__entryHarness.profileStore});'),
  '../utils/profileGoalSummary': new URL('../src/utils/profileGoalSummary.ts', import.meta.url).href,
  '../i18n/commercial.ts': new URL('../src/i18n/commercial.ts', import.meta.url).href,
  '../lib/commercialExperience.ts': stub(`export { commercialFeatureIssue, nextCommercialPlan } from '${imports['./lib/commercialExperience.ts']}';
    export const useCommercialExperience = () => globalThis.__entryHarness.profileCommercial;`),
  '../hooks/useCoachGoals': stub('export const useCoachGoals = () => globalThis.__entryHarness.sports ?? {status:"ready",goals:[]};'),
  '../lib/entrySubmission': new URL('../src/lib/entrySubmission.ts', import.meta.url).href,
  './CoachGoalsPanel': stub('export default () => null;'),
  './WeightEditor': stub('export const HabitUndo = () => null, WeightEditor = () => null;'),
});
const { ProfileWeight, SportsGoals } = await import(imports['./ProfileShortcuts']);
imports['./MemoryPanel'] = stub('export default () => null;');
imports['./usePreferences.ts'] = stub('export const usePreferences = () => ({ status: "loading", values: {}, revision: 0 });');
const preferenceImports = {
  ...imports,
  './ConfirmationDialog': dialogURL,
  './EntryFormShell': stub('export default ({ children }) => children;'),
  '../lib/personalPreferences.ts': new URL('../src/lib/personalPreferences.ts', import.meta.url).href,
  '../lib/onbDraft.ts': new URL('../src/lib/onbDraft.ts', import.meta.url).href,
};
imports['./RegistrationPreferences'] = await moduleURL('../src/components/RegistrationPreferences.tsx', {
  ...preferenceImports, react: import.meta.resolve('react'),
});
imports['./PersonalTargets'] = await moduleURL('../src/components/PersonalTargets.tsx', {
  ...imports,
  '../utils/personalTargets.ts': new URL('../src/utils/personalTargets.ts', import.meta.url).href,
  '../utils/helpers.ts': imports['../utils/helpers'],
  '../lib/mealMacros.ts': new URL('../src/lib/mealMacros.ts', import.meta.url).href,
});
const { default: GoalCreateForm } = await loadModule('../src/components/CoachGoalCreateForm.tsx');
const { default: ProfileAchievements } = await loadModule('../src/components/ProfileAchievements.tsx');

const { resolveEntryRoute } = await loadModule('../src/utils/entryRoute.ts');
const { default: AuthModal } = await loadModule('../src/components/AuthModal.tsx');
const { default: PasswordRecoveryPage } = await loadModule('../src/components/PasswordRecoveryPage.tsx');
const { default: Onboarding } = await loadModule('../src/components/Onboarding.tsx');
imports['./LandingNavigation'] = await moduleURL('../src/components/LandingNavigation.tsx', {
  '../i18n/landing.ts': imports['../i18n/landing'],
  '../i18n/languageContext.ts': imports['../i18n/languageContext'],
  '../i18n/LanguageSelector': stub('export default function LanguageSelector() { return null; }'),
  '../utils/landingAnchor': new URL('../src/utils/landingAnchor.ts', import.meta.url).href,
});
imports['./LandingPlans'] = await moduleURL('../src/components/LandingPlans.tsx', {
  ...imports,
  '../lib/commercialOffers.ts': new URL('../src/lib/commercialOffers.ts', import.meta.url).href,
  '../lib/commercialReferenceCatalog.ts': new URL('../src/lib/commercialReferenceCatalog.ts', import.meta.url).href,
});
const { default: LandingPage } = await loadModule('../src/components/LandingPage.tsx');
const { AppStoreProvider } = await loadModule('../src/hooks/useAppStore.ts');
// Exercise the provider's persistence methods with the existing hook harness.
// Shared context/navigation are covered separately with real React and a DOM.
const useAppStore = () => AppStoreProvider({ children: null }).props.value;
const { default: ViewSkeleton } = await loadModule('../src/components/ViewSkeleton.tsx');
globalThis.__entryHarness.ViewSkeleton = ViewSkeleton;
const { default: BottomNav } = await loadModule('../src/components/BottomNav.tsx');
const { default: ProfileView } = await loadModule('../src/components/ProfileView.tsx');
const { default: Sidebar } = await loadModule('../src/components/Sidebar.tsx');
const { ThemeProvider } = await loadModule('../src/components/ThemeProvider.tsx');
const { default: HomeView } = await loadModule('../src/components/HomeView.tsx');
const { default: App } = await loadModule('../src/App.tsx');

function mount(component, props, initial = [], runEffects = false) {
  let cursor = 0;
  let effectCursor = 0;
  let pendingEffects = [];
  const effectDeps = [];
  const slots = [...initial];
  const hooks = {
    useState(value) {
      const slot = cursor++;
      if (!(slot in slots)) slots[slot] = typeof value === 'function' ? value() : value;
      return [slots[slot], next => { slots[slot] = typeof next === 'function' ? next(slots[slot]) : next; }];
    },
    useRef(value) {
      const slot = cursor++;
      if (!(slot in slots)) slots[slot] = { current: value };
      return slots[slot];
    },
    useEffect(callback, deps) {
      if (!runEffects) return;
      const index = effectCursor++;
      if (!effectDeps[index] || deps.some((value, i) => !Object.is(value, effectDeps[index][i]))) {
        effectDeps[index] = deps;
        pendingEffects.push(callback);
      }
    },
  };
  return { slots, render() {
    cursor = 0; effectCursor = 0; pendingEffects = [];
    globalThis.__entryHarness.hooks = hooks;
    const tree = component(props);
    pendingEffects.forEach(callback => callback());
    return tree;
  } };
}

function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, predicate));
  if (!React.isValidElement(tree)) return [];
  if (tree.type === SegmentedControl) return nodes(SegmentedControl(tree.props), predicate);
  if (tree.type === CaloriGlassSelector) return nodes(CaloriGlassSelector(tree.props), predicate);
  return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props.children, predicate)];
}
function node(tree, predicate) {
  const found = nodes(tree, predicate)[0];
  assert.ok(found, 'Expected UI element was rendered');
  return found;
}
// Find the scroll cache by its tab contract, not the order of App's hooks.
// Adding presentation state must not make this fixture read a different ref.
function tabScrollMemory(view) {
  const memory = view.slots.find(slot => slot?.current &&
    ['home', 'charts', 'profile'].every(tab => typeof slot.current[tab] === 'number'));
  assert.ok(memory, 'The independent tab scroll cache is available');
  return memory.current;
}
const submit = tree => node(tree, element => element.type === 'form').props.onSubmit({ preventDefault() {} });
const markup = tree => renderToStaticMarkup(tree);
const radioText = radio => JSDOM.fragment(markup(radio)).textContent;
const details = { name: 'Ana', age: 32, sex: 'Femenino', height: 167.5, weight: 63.2 };
const profile = { id: 'profile-a', user_id: 'user-a', ...details, onboarding_completed: false,
  activity: 'Activo', goal: 'Mantenimiento', avatar_path: 'avatar.jpg', records: { today: { meals: [1] } } };

test('profile appearance reflects the shared preference and delegates all three theme choices', () => {
  globalThis.__entryHarness.profileStore = { user: { id: 'user-a' }, activeProfile: profile };
  const calls = [];
  const themeStore = { theme: 'system', setTheme(value) { calls.push(value); themeStore.theme = value; } };
  globalThis.__entryHarness.themeStore = themeStore;
  try {
    const view = mount(ProfileView, {});
    const initial = view.render();
    const section = node(initial, element => element.props['aria-labelledby'] === 'profile-information-heading');
    assert.match(markup(section), /Apariencia/);
    assert.match(markup(section), /Elegí cómo querés ver Calori\./);
    assert.doesNotMatch(markup(section), /Cómo calculamos tu gasto/);
    const personal = node(initial, element => element.props['aria-labelledby'] === 'profile-name');
    assert.doesNotMatch(markup(personal), /Cómo calculamos tu gasto/);
    assert.match(markup(node(initial, element => element.props['aria-labelledby'] === 'profile-main-goal-heading')), /Cómo calculamos tu gasto/);
    const buttons = () => nodes(node(view.render(), element => element.props.role === 'radiogroup' &&
      element.props['aria-label'] === 'Apariencia'), element => element.type === 'button');
    assert.deepEqual(buttons().map(radioText), ['Sistema', 'Claro', 'Oscuro']);
    assert.ok(buttons().every(button => button.props.type === 'button'));
    for (const value of ['system', 'light', 'dark']) {
      themeStore.theme = value;
      assert.deepEqual(buttons().map(button => button.props['aria-checked']),
        ['system', 'light', 'dark'].map(option => option === value));
    }
    for (const index of [1, 2, 0]) {
      buttons()[index].props.onClick();
      assert.equal(buttons()[index].props['aria-checked'], true);
      assert.equal(buttons().filter(button => button.props['aria-checked']).length, 1);
    }
    assert.deepEqual(calls, ['light', 'dark', 'system']);
  } finally { delete globalThis.__entryHarness.themeStore; }
});

test('the existing theme provider persists preferences across remounts and follows OS changes only in system mode', () => {
  const previousWindow = globalThis.window;
  const previousStorage = globalThis.localStorage;
  const stored = new Map();
  const classes = new Set();
  const media = { matches: true, addEventListener(type, callback) { this.callback = callback; }, removeEventListener() {} };
  globalThis.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
  globalThis.window = { document: { documentElement: { classList: {
    toggle: (value, enabled) => enabled ? classes.add(value) : classes.delete(value),
  } } }, matchMedia: () => media };
  globalThis.__entryHarness.profileStore = { user: { id: 'user-a' }, activeProfile: profile };
  try {
    const provider = mount(ThemeProvider, { children: null }, [], true);
    const profileView = mount(ProfileView, {});
    for (const [value, effectiveDark] of [['system', true], ['light', false], ['dark', true], ['system', true]]) {
      globalThis.__entryHarness.themeStore = provider.render().props.value;
      const group = node(profileView.render(), element => element.props.role === 'radiogroup' && element.props['aria-label'] === 'Apariencia');
      node(group, element => element.type === 'button' &&
        radioText(element) === ({ system: 'Sistema', light: 'Claro', dark: 'Oscuro' })[value]).props.onClick();
      const updated = provider.render().props.value;
      assert.equal(updated.theme, value);
      assert.equal(stored.get('calori-theme'), value);
      assert.equal(classes.has('dark'), effectiveDark);
      const reloaded = mount(ThemeProvider, { children: null }, [], true).render().props.value;
      assert.equal(reloaded.theme, value);
    }
    media.matches = false;
    media.callback();
    assert.equal(classes.has('dark'), false);
    assert.equal(provider.render().props.value.theme, 'system');
    globalThis.__entryHarness.themeStore = provider.render().props.value;
    const system = node(profileView.render(), element => element.props.role === 'radio' && radioText(element) === 'Sistema');
    assert.equal(system.props['aria-checked'], true);
    media.matches = true;
    media.callback();
    assert.equal(classes.has('dark'), true);
    assert.equal(stored.get('calori-theme'), 'system');
  } finally {
    globalThis.window = previousWindow;
    globalThis.localStorage = previousStorage;
    delete globalThis.__entryHarness.themeStore;
  }
});

test('Home has one responsive title, with desktop brand and theme control in the sidebar', () => {
  const previousWindow = globalThis.window;
  globalThis.window = { location: { pathname: '/app' } };
  globalThis.__entryHarness.profileStore = {
    user: { id: 'user-a' }, activeProfile: { ...profile, onboarding_completed: true }, loading: false,
  };
  try {
    const header = node(mount(App, {}).render(), element => element.type === 'header');
    const headings = nodes(header, element => element.type === 'h1');
    assert.equal(headings.length, 1);
    assert.deepEqual(nodes(headings[0], element => element.type === 'span').map(span => span.props.children), ['Calori', 'Inicio']);
    assert.equal(nodes(header, element => element.type === 'a').length, 0);
    assert.equal(nodes(header, element => element.type === 'img').length, 1);
    assert.equal(nodes(header, element => element.type === 'button' || element.type.name === 'ThemeToggle').length, 0);
    const sidebar = mount(Sidebar, { activeTab: 'home', onTabChange() {}, onAuthOpen() {} }).render();
    assert.equal(nodes(sidebar, element => element.type.name === 'ThemeToggle').length, 1);
  } finally { globalThis.window = previousWindow; }
});

test('anonymous visitors keep public routes and cannot open protected screens', () => {
  for (const [path, expected] of [['/', '/'], ['/login', '/login'], ['/register', '/register'],
    ['/app', '/'], ['/onboarding', '/'], ['/unknown', '/']]) {
    assert.equal(resolveEntryRoute(path, false), expected);
  }
});

test('authenticated routing handles new, completed, and legacy profiles without redirect loops', () => {
  for (const completed of [false, true, undefined]) {
    const expected = completed === false ? '/onboarding' : '/app';
    for (const path of ['/', '/login', '/register', '/onboarding', '/app', '/unknown']) {
      const destination = resolveEntryRoute(path, true, completed);
      assert.equal(destination, expected);
      assert.equal(resolveEntryRoute(destination, true, completed), destination);
    }
  }
});

test('landing renders the product, FAQ and working account links before effects run', t => {
  const destinations = [];
  const view = mount(LandingPage, { onNavigate(path) { destinations.push(path); } });
  const tree = view.render();
  const dom = new JSDOM(markup(tree));
  t.after(() => dom.window.close());
  const { document } = dom.window;
  const text = element => element.textContent.replace(/\s+/g, ' ').trim();
  const headings = [...document.querySelectorAll('h1')];
  assert.equal(headings.length, 1);
  assert.equal(text(headings[0]), 'Más que contar calorías. Entendé tu progreso.');
  assert.equal(text(document.querySelector('main a[href="/register"]')), 'Empezá gratis');
  assert.equal(text(document.querySelector('header a[href="/login"]')), 'Iniciar sesión');
  assert.equal(text(document.querySelector('main a[href="#registro"]')), 'Cómo funciona');
  assert.equal(document.querySelectorAll('.lp-reveal-pending').length, 0);
  for (const anchor of document.querySelectorAll('a[href^="#"]')) {
    assert.ok(document.getElementById(anchor.getAttribute('href').slice(1)), `Missing target for ${anchor.getAttribute('href')}`);
  }
  const product = [...document.querySelectorAll('main img[src^="/landing/product/"]')];
  assert.ok(product.length >= 4, 'Show the current app in the commercial sections');
  assert.ok(product.every(image => image.hasAttribute('alt') && image.width > 0 && image.height > 0));
  assert.ok(product.filter(image => image.alt.trim()).length >= 4);
  const plans = document.querySelector('#planes');
  assert.deepEqual([...plans.querySelectorAll('[data-plan]')].map(card => card.dataset.plan), ['free', 'pro', 'ultra']);
  assert.equal(plans.querySelectorAll('.lp-plan-rates').length, 2);
  assert.match(plans.textContent, /USD\s4,99/);
  assert.match(plans.textContent, /USD\s9,99/);
  assert.match(plans.textContent, /La contratación de planes pagos todavía no está disponible/);
  assert.deepEqual([...plans.querySelectorAll('input[type=radio]')].map(input => input.checked), [true, false]);
  assert.match(plans.textContent, /2 al día · 30 al mes/);
  assert.equal(plans.querySelectorAll('button, a').length, 0);
  const faq = [...document.querySelectorAll('#preguntas details')];
  assert.deepEqual(faq.map(item => text(item.firstElementChild)), [
    '¿Qué es Calori?',
    '¿Cómo funcionan las estimaciones mediante IA?',
    '¿Puedo corregir una estimación antes de guardarla?',
    '¿Puedo registrar entrenamientos?',
    '¿Cómo funciona el Coach?',
    '¿Puedo empezar gratis?',
  ]);
  assert.ok(faq.every(item => item.firstElementChild.tagName === 'SUMMARY' && text(item).length > text(item.firstElementChild).length));
  const links = nodes(tree, element => typeof element.type === 'function' && ['/login', '/register'].includes(element.props.path));
  assert.ok(links.some(link => link.props.path === '/login'));
  assert.ok(links.some(link => link.props.path === '/register'));
  for (const link of links) {
    const anchor = link.type(link.props);
    assert.equal(anchor.type, 'a');
    assert.equal(anchor.props.href, link.props.path);
    let prevented = false;
    anchor.props.onClick({ button: 0, preventDefault() { prevented = true; } });
    assert.ok(prevented);
    assert.equal(destinations.at(-1), link.props.path);
    const count = destinations.length;
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      anchor.props.onClick({ button: 0, ...modifier, preventDefault() { assert.fail('Native modified links must remain available'); } });
    }
    assert.equal(destinations.length, count);
  }
});

test('landing anchor geometry centers compact content and clears the sticky menu for long sections', () => {
  assert.equal(landingAnchorTop({ top: 1000, bottom: 1400, heading: 1050 }, 88, 888), 712);
  assert.equal(landingAnchorTop({ top: 1000, bottom: 1800, heading: 1050 }, 88, 888), 912);
  assert.equal(landingAnchorTop({ top: 1000, bottom: 2050, heading: 1060 }, 88, 888), 972);
  assert.equal(landingAnchorTop({ top: 40, bottom: 240, heading: 45 }, 88, 888), 0);
});

test('English landing uses the same sections and routes with its own images and accessible descriptions', async t => {
  const render = language => {
    globalThis.__entryHarness.language = language;
    const dom = new JSDOM(markup(mount(LandingPage, { onNavigate() {} }).render()));
    t.after(() => dom.window.close());
    return dom.window.document;
  };
  t.after(() => { delete globalThis.__entryHarness.language; });
  const es = render('es');
  const en = render('en');
  const values = (doc, selector, attribute) => [...doc.querySelectorAll(selector)].map(node => node.getAttribute(attribute));
  assert.deepEqual(values(en, 'section[id]', 'id'), values(es, 'section[id]', 'id'));
  const localizedLegalRoutes = new Map([
    ['/arrepentimiento', '/withdrawal'],
    ['/baja', '/cancel-service'],
    ['/terms', '/terms-en'],
    ['/privacy', '/privacy-en'],
    ['/refunds', '/refunds-en'],
  ]);
  assert.deepEqual(values(en, 'a[href]', 'href'),
    values(es, 'a[href]', 'href').map(href => localizedLegalRoutes.get(href) ?? href));
  assert.equal(en.querySelector('.lp-hero-screen img').hasAttribute('src'), false);
  assert.equal(en.querySelector('.lp-hero-screen img').hasAttribute('srcset'), false);
  assert.ok(en.querySelector('.lp-hero-screen source:not([media])').srcset.startsWith('/landing/product/en/inicio-desktop-'));
  for (const [selector, attribute] of [['.lp-product-shot img[src]', 'src'], ['.lp-product-shot > [srcset]', 'srcset']]) {
    const sources = values(es, selector, attribute);
    assert.ok(sources.length && sources.every(source => source.startsWith('/landing/product/')));
    assert.deepEqual(values(en, selector, attribute),
      sources.map(source => source.replaceAll('/landing/product/', '/landing/product/en/')));
  }
  const variants = new Set(values(en, '.lp-product-shot > [srcset]', 'srcset').flatMap(source =>
    source.split(', ').flatMap(candidate => ['light', 'dark'].map(tone =>
      candidate.split(' ')[0].replace(/-(light|dark)(?=(@2x)?\.webp$)/, `-${tone}`)))));
  assert.equal(variants.size, 52);
  await Promise.all([...variants].map(async source => {
    const media = await readFile(new URL(`../public${source}`, import.meta.url));
    assert.equal(media.toString('ascii', 0, 4), 'RIFF', source);
    assert.equal(media.toString('ascii', 8, 12), 'WEBP', source);
  }));
  assert.equal(en.querySelector('h1').textContent, 'More than calorie counting. Understand your progress.');
  assert.equal(en.querySelector('main a[href="/register"]').textContent, 'Get started for free');
  assert.equal(en.querySelector('main a[href="#registro"]').textContent, 'How it works');
  for (const selector of ['h2', 'figcaption', '.lp-faq summary', '.lp-faq details p']) {
    const translated = [...en.querySelectorAll(selector)];
    const original = es.querySelectorAll(selector);
    assert.ok(translated.length && translated.length === original.length);
    assert.ok(translated.every((node, i) => node.textContent.trim() && node.textContent !== original[i].textContent));
  }
  const originalAlts = values(es, 'main img', 'alt');
  assert.ok(values(en, 'main img', 'alt').every((alt, i) => alt && alt !== originalAlts[i]));
});

test('landing metadata names the canonical site and uses existing branded images', async t => {
  const entry = await readLandingHtml();
  const dom = new JSDOM(entry);
  t.after(() => dom.window.close());
  const { document } = dom.window;
  const meta = (attribute, name) => document.querySelector(`meta[${attribute}="${name}"]`)?.content;
  const canonical = document.querySelector('link[rel="canonical"]').href;
  const social = new URL(meta('property', 'og:image'));
  assert.equal(document.documentElement.lang, 'es-AR');
  assert.equal(canonical, 'https://caloritracker.app/');
  assert.equal(meta('property', 'og:url'), canonical);
  assert.equal(meta('property', 'og:title'), document.title);
  assert.equal(meta('name', 'twitter:title'), document.title);
  assert.equal(meta('property', 'og:description'), meta('name', 'description'));
  assert.equal(social.origin, new URL(canonical).origin);
  assert.deepEqual(['type', 'width', 'height'].map(key => meta('property', `og:image:${key}`)), ['image/jpeg', '1200', '630']);
  assert.equal(meta('name', 'twitter:image'), social.href);
  assert.equal(meta('name', 'twitter:card'), 'summary_large_image');
  const socialImage = await readFile(new URL(`../public${social.pathname}`, import.meta.url));
  assert.equal(socialImage.readUInt16BE(0), 0xFFD8);
  const favicon = document.querySelector('link[rel="icon"]');
  assert.equal(favicon.getAttribute('sizes'), '64x64');
  const icon = await readFile(new URL(`../public${favicon.getAttribute('href')}`, import.meta.url));
  assert.deepEqual([icon.readUInt32BE(16), icon.readUInt32BE(20), icon[25]], [64, 64, 6]);
});

test('only the landing preloads one responsive hero for the initial language, theme and viewport', async t => {
  const entry = await readLandingHtml();
  for (const [path, width, preference, systemDark, language, expectedHero] of [
    ['/', 390, 'light', true, 'es', 'inicio-mobile-light'],
    ['/', 1440, 'dark', false, 'en', 'en/inicio-desktop-dark'],
    ['/', 640, 'system', true, 'en', 'en/inicio-mobile-dark'],
    ['/', 641, 'system', false, 'es', 'inicio-desktop-light'],
    ['/login', 390, 'system', true, 'en', null],
  ]) {
    const dom = new JSDOM(entry, {
      url: `https://calori.test${path}`,
      runScripts: 'dangerously',
      beforeParse(window) {
        window.localStorage.setItem('calori-theme', preference);
        window.localStorage.setItem('calori-language', language);
        window.matchMedia = query => ({ matches: query === '(max-width: 640px)' ? width <= 640 :
          query === '(prefers-color-scheme: dark)' && systemDark });
      },
    });
    t.after(() => dom.window.close());
    const preloads = [...dom.window.document.querySelectorAll('link[rel="preload"]')];
    if (!expectedHero) {
      assert.equal(preloads.length, 0, `Direct entry at ${path} must not preload landing assets`);
      continue;
    }
    assert.deepEqual(preloads.map(link => [link.as, link.getAttribute('href')]), [
      ['image', null],
      ['font', '/fonts/barlow-condensed/bold-latin.woff2'],
      ['font', '/fonts/barlow-condensed/bold-italic-latin.woff2'],
    ], `${preference} at ${width}px`);
    const [hero, ...fonts] = preloads;
    const base = `/landing/product/${expectedHero}`;
    const sourceWidth = width <= 640 ? 390 : 992;
    assert.equal(hero.imageSrcset, `${base}.webp ${sourceWidth}w, ${base}@2x.webp ${sourceWidth * 2}w`);
    assert.equal(hero.imageSizes, width <= 640 ? '(max-width: 420px) calc(100vw - 3rem), 390px' :
      '(min-width: 1260px) 850px, (min-width: 64rem) 69vw, 88vw');
    assert.equal(hero.fetchPriority, 'high');
    assert.ok(fonts.every(font => font.type === 'font/woff2' && font.crossOrigin === 'anonymous'));
  }
});

const publicStartupTemplate = ['es', 'en'].map(language => {
  const directory = language === 'en' ? '/landing/product/en/' : '/landing/product/';
  return `<template id="landing-${language}">
  <main><a href="/register">${landing[language].nav.register}</a><picture class="lp-product-shot">
  <img src="${directory}inicio-desktop-light.webp" srcset="${directory}inicio-desktop-light@2x.webp 2x"></picture></main></template>`;
}).join('');

test('landing startup offers a native CTA until the application finishes loading', async t => {
  const entry = await readLandingHtml();
  const dom = new JSDOM(entry.replace('<!-- landing-startup -->', publicStartupTemplate), {
    url: 'https://calori.test/',
    runScripts: 'dangerously',
    beforeParse(window) {
      window.localStorage.setItem('calori-theme', 'light');
      window.matchMedia = () => ({ matches: false });
    },
  });
  t.after(() => dom.window.close());
  const { document } = dom.window;
  const root = document.getElementById('root');
  const startup = document.getElementById('landing-startup');
  assert.equal(startup.previousElementSibling, root);
  const cta = startup.querySelector('a');
  assert.equal(cta.textContent, 'Get started for free');
  assert.equal(cta.href, 'https://calori.test/register');
  assert.equal(cta.onclick, null);

  const pending = document.createElement('main');
  pending.setAttribute('data-entry-pending', '');
  root.append(pending);
  await Promise.resolve();
  assert.ok(startup.isConnected);

  const ready = document.createElement('main');
  root.replaceChildren(ready);
  await Promise.resolve();
  assert.equal(root.firstElementChild, ready);
  assert.equal(document.getElementById('landing-startup'), null);
});

test('landing startup stays separate from session contents and direct login', async t => {
  const entry = (await readLandingHtml())
    .replace('<!-- landing-startup -->', publicStartupTemplate);
  const sessionKey = 'sb-synthetic-project-auth-token';
  for (const [path, persisted] of [['/', true], ['/login', false]]) {
    const reads = [];
    const dom = new JSDOM(entry, {
      url: `https://calori.test${path}`,
      runScripts: 'dangerously',
      beforeParse(window) {
        const storage = {
          'calori-theme': 'light',
          getItem(name) { reads.push(name); return this[name] ?? null; },
        };
        if (persisted) Object.defineProperty(storage, sessionKey, {
          enumerable: true,
          get() { reads.push(sessionKey); return 'arbitrary synthetic value'; },
        });
        Object.defineProperty(window, 'localStorage', { value: storage });
        window.matchMedia = () => ({ matches: false });
      },
    });
    t.after(() => dom.window.close());
    const { document } = dom.window;
    assert.deepEqual(reads, ['calori-theme', 'calori-language']);
    assert.equal(document.documentElement.lang, 'en');
    assert.equal(document.getElementById('landing-startup'), null);
    assert.equal(document.querySelectorAll('link[rel="preload"]').length, 0);
  }
});

test('first public HTML selects one language, its metadata and correctly themed assets before React', async t => {
  const html = (await readLandingHtml()).replace('<!-- landing-startup -->', publicStartupTemplate);
  for (const [browser, stored, theme, blocked, expected] of [
    ['es-MX', null, 'light', false, 'es'], ['fr-FR', null, 'dark', false, 'en'],
    ['en-GB', 'es', 'dark', false, 'es'], ['es-AR', 'en', 'light', false, 'en'],
    [undefined, 'outdated', 'dark', false, 'en'], ['es-ES', null, null, true, 'es'],
  ]) {
    const dom = new JSDOM(html, {
      url: 'https://calori.test/', runScripts: 'dangerously',
      beforeParse(window) {
        Object.defineProperty(window.navigator, 'language', { value: browser });
        window.matchMedia = () => ({ matches: false });
        if (blocked) {
          Object.defineProperty(window, 'localStorage', { get() { throw new window.DOMException('Blocked', 'SecurityError'); } });
        } else {
          if (stored) window.localStorage.setItem('calori-language', stored);
          window.localStorage.setItem('calori-theme', theme);
        }
      },
    });
    t.after(() => dom.window.close());
    const doc = dom.window.document;
    const localized = landing[expected];
    assert.equal(doc.documentElement.lang, expected === 'es' ? 'es-AR' : 'en');
    assert.equal(doc.title, localized.metadata.title);
    for (const [selector, field] of [['name="description"', 'description'], ['property="og:locale"', 'locale'],
      ['property="og:image:alt"', 'imageAlt'], ['name="twitter:title"', 'title'], ['name="twitter:description"', 'description']]) {
      assert.equal(doc.querySelector(`meta[${selector}]`).content, localized.metadata[field]);
    }
    assert.equal(doc.querySelector('#landing-startup a').textContent, localized.nav.register);
    const picture = doc.querySelector('#landing-startup picture img');
    const tone = blocked ? 'dark' : theme;
    const directory = expected === 'en' ? '/landing/product/en/' : '/landing/product/';
    assert.equal(picture.getAttribute('src'), `${directory}inicio-desktop-${tone}.webp`);
    assert.equal(picture.getAttribute('srcset'), `${directory}inicio-desktop-${tone}@2x.webp 2x`);
    const preload = doc.querySelector('link[rel="preload"]');
    assert.equal(preload.as, 'image');
    assert.ok(preload.imageSrcset.startsWith(`${directory}inicio-desktop-${tone}.webp `));
  }
});

function fillCredentials(view) {
  const tree = view.render();
  for (const [id, value] of [['auth-email', 'ana@example.com'], ['auth-password', 'secret123']]) {
    node(tree, element => element.props.id === id).props.onChange({ target: { value } });
  }
  return view.render();
}

test('mobile signup and recovery use their registered callbacks without changing password login', async t => {
  const mobile = { authCallback: 'calorilab://auth/callback', recoveryCallback: 'calorilab://auth/recovery' };
  globalThis.__entryHarness.mobile = mobile;
  t.after(() => { delete globalThis.__entryHarness.mobile; });
  const calls = [];
  globalThis.__entryHarness.auth.signUp = async value => { calls.push(['signup', value]); return { data: { session: null }, error: null }; };
  globalThis.__entryHarness.auth.signInWithPassword = async value => { calls.push(['login', value]); return { error: null }; };
  globalThis.__entryHarness.auth.resetPasswordForEmail = async (...args) => { calls.push(['recovery', ...args]); return { error: null }; };
  const signup = mount(AuthModal, { onClose() {}, initialMode: 'register', presentation: 'page' });
  fillCredentials(signup);
  await submit(signup.render());
  assert.deepEqual(calls.shift(), ['signup', { email: 'ana@example.com', password: 'secret123', options: { emailRedirectTo: mobile.authCallback } }]);
  const login = mount(AuthModal, { onClose() {}, presentation: 'page' });
  fillCredentials(login);
  await submit(login.render());
  assert.deepEqual(calls.shift(), ['login', { email: 'ana@example.com', password: 'secret123' }]);
  const reset = mount(AuthModal, { onClose() {}, presentation: 'page' });
  fillCredentials(reset);
  node(reset.render(), element => element.props.className === 'auth-recovery-link').props.onClick();
  await submit(reset.render());
  assert.deepEqual(calls.shift(), ['recovery', 'ana@example.com', { redirectTo: mobile.recoveryCallback }]);
});

test('ONB.1 binds only an opaque ticket to signup, retains PKCE and seals before Auth can open a session', async t => {
  const nonce = crypto.randomUUID();
  const callback = 'calorilab://auth/callback';
  globalThis.__entryHarness.mobile = { channel: 'lab', authCallback: callback };
  t.after(() => { delete globalThis.__entryHarness.mobile; });
  const calls = [];
  const registration = {
    prepare: async () => { calls.push('seal'); return nonce; },
    rejected: async () => { calls.push('restore'); },
  };
  const view = mount(AuthModal, { registration, initialMode: 'register', presentation: 'page',
    onClose() { calls.push('closed'); } });
  fillCredentials(view);
  const expected = { email: 'ana@example.com', password: 'secret123',
    options: { emailRedirectTo: callback, data: { onb1: nonce } } };
  globalThis.__entryHarness.auth.signUp = async params => { calls.push(params); return { error: { code: 'weak_password' } }; };
  await submit(view.render());
  assert.deepEqual(calls.splice(0), ['seal', expected, 'restore']);
  globalThis.__entryHarness.auth.signUp = async params => { calls.push(params); return { data: { session: {} } }; };
  await submit(view.render());
  assert.deepEqual(calls, ['seal', expected]);
});

test('ONB.1 cannot create a user if sealing failed and Android Beta remains confirmation-only', async t => {
  const calls = [];
  globalThis.__entryHarness.auth.signUp = async () => { calls.push('signup'); };
  globalThis.__entryHarness.auth.resend = async params => { calls.push(params); return { error: null }; };
  t.after(() => { delete globalThis.__entryHarness.mobile; delete globalThis.__entryHarness.platform; });
  const props = { initialMode: 'register', presentation: 'page', onClose() {},
    registration: { prepare: async () => { calls.push('seal'); throw Error('storage unavailable'); } } };
  const blocked = mount(AuthModal, props);
  await submit(fillCredentials(blocked));
  assert.deepEqual(calls.splice(0), ['seal']);
  const callback = 'https://beta.invalid/mobile/auth/callback';
  globalThis.__entryHarness.mobile = { channel: 'beta', authCallback: callback };
  globalThis.__entryHarness.platform = 'android';
  const beta = mount(AuthModal, props);
  node(beta.render(), element => element.props.id === 'auth-email').props.onChange({ target: { value: 'ana@example.com' } });
  await submit(beta.render());
  assert.deepEqual(calls, [{ type: 'signup', email: 'ana@example.com', options: { emailRedirectTo: callback } }]);
});

test('reset link requires a confirmed recovery event and tracks the account through sign-out', async () => {
  const changes = [];
  const receive = recoveryListener(state => changes.push(state));
  const session = { user: { id: 'synthetic-recovery' } };
  receive('INITIAL_SESSION', session);
  await new Promise(done => setTimeout(done, 5));
  assert.deepEqual(changes, [{ status: 'expired' }]);
  receive('INITIAL_SESSION', session);
  receive('PASSWORD_RECOVERY', session);
  await new Promise(done => setTimeout(done, 5));
  assert.deepEqual(changes.at(-1), { status: 'ready', owner: session.user.id });
  receive('TOKEN_REFRESHED', session);
  assert.equal(changes.length, 2);
  receive('SIGNED_IN', { user: { id: 'another-synthetic-user' } });
  assert.deepEqual(changes.at(-1), { status: 'expired' });
  receive('PASSWORD_RECOVERY', session);
  receive('SIGNED_OUT', null);
  assert.deepEqual(changes.at(-1), { status: 'expired' });
});

test('password recovery validates both fields in ES and EN and sends a single authenticated update', async t => {
  t.after(() => { delete globalThis.__entryHarness.language; });
  const owner = 'synthetic-recovery';
  for (const [language, mismatch, done] of [['es', /no coinciden/, /contraseña está actualizada/],
    ['en', /don’t match/, /password has been updated/]]) {
    globalThis.__entryHarness.language = language;
    const view = mount(PasswordRecoveryPage, { access: { status: 'ready', owner } });
    const input = (id, value) => node(view.render(), el => el.props.id === id).props.onChange({ target: { value } });
    const writes = [];
    let finish;
    globalThis.__entryHarness.auth.getSession = async () => ({ data: { session: { user: { id: owner } } } });
    globalThis.__entryHarness.auth.updateUser = data => { writes.push(data); return new Promise(resolve => { finish = resolve; }); };
    input('reset-password', 'new-synthetic-password');
    input('reset-confirm', 'typo');
    await submit(view.render());
    assert.match(markup(view.render()), mismatch);
    assert.deepEqual(writes, []);
    input('reset-confirm', 'new-synthetic-password');
    const pending = submit(view.render());
    await submit(view.render());
    assert.deepEqual(writes, [{ password: 'new-synthetic-password' }]);
    finish({ error: null });
    await pending;
    assert.match(markup(view.render()), done);
    assert.equal(node(view.render(), el => el.props.href === '/app').type, 'a');
    assert.equal(nodes(view.render(), el => el.type === 'input').length, 0);
  }
  const view = mount(PasswordRecoveryPage, { access: { status: 'ready', owner } });
  for (const id of ['reset-password', 'reset-confirm']) node(view.render(), el => el.props.id === id)
    .props.onChange({ target: { value: 'new-synthetic-password' } });
  globalThis.__entryHarness.auth.getSession = async () => ({ data: { session: { user: { id: 'another-user' } } } });
  globalThis.__entryHarness.auth.updateUser = () => assert.fail('An account transition must hide the form');
  await submit(view.render());
  assert.equal(nodes(view.render(), el => el.type === 'input').length, 0);
  assert.match(markup(view.render()), /no longer available/);
});

test('the native password form always delegates to the recovery grant, without a shared-session fallback', async t => {
  const auth = globalThis.__entryHarness.auth;
  const { getSession, updateUser } = auth;
  t.after(() => { Object.assign(auth, { getSession, updateUser }); });
  let globalCalls = 0;
  auth.getSession = auth.updateUser = async () => { globalCalls++; };
  let calls = 0;
  const view = mount(PasswordRecoveryPage, { access: { status: 'ready', owner: 'A' },
    onUpdatePassword: async () => {
      calls++;
      return { error: { status: 401 } };
    } });
  for (const id of ['reset-password', 'reset-confirm']) node(view.render(), el => el.props.id === id)
    .props.onChange({ target: { value: 'synthetic-password' } });
  await submit(view.render());
  assert.equal(calls, 1);
  assert.equal(globalCalls, 0);
  assert.equal(nodes(view.render(), el => el.type === 'input').length, 0);
});

test('login uses password authentication, prevents duplicate submits, and closes after success', async () => {
  const calls = [];
  let resolve;
  let closed = 0;
  globalThis.__entryHarness.auth.signInWithPassword = credentials => {
    calls.push(credentials);
    return new Promise(done => { resolve = done; });
  };
  const view = mount(AuthModal, { initialMode: 'login', presentation: 'page', onClose() { closed++; } });
  const tree = fillCredentials(view);
  const pending = submit(tree);
  await submit(tree);
  assert.deepEqual(calls, [{ email: 'ana@example.com', password: 'secret123' }]);
  assert.equal(closed, 0);
  assert.ok(nodes(view.render(), element => element.type === 'input').every(input => input.props.disabled));
  resolve({ error: null });
  await pending;
  assert.equal(closed, 1);
});

test('signup submits credentials only and supports both confirmation-email and immediate-session outcomes', async () => {
  for (const session of [null, { user: { id: 'new-user' } }]) {
    let closed = 0;
    const calls = [];
    globalThis.__entryHarness.auth.signUp = async credentials => {
      calls.push(credentials);
      return { data: { session }, error: null };
    };
    const view = mount(AuthModal, { initialMode: 'register', presentation: 'page', onClose() { closed++; } });
    const tree = fillCredentials(view);
    assert.deepEqual(nodes(tree, element => element.type === 'input').map(input => input.props.type), ['email', 'password']);
    await submit(tree);
    assert.deepEqual(calls, [{ email: 'ana@example.com', password: 'secret123' }]);
    assert.equal(closed, session ? 1 : 0);
    if (!session) {
      assert.match(markup(view.render()), /Revisá tu email/);
      assert.equal(nodes(view.render(), element => element.type === 'form').length, 0);
    }
  }
});

test('authentication failures keep credentials available for retry and expose an accessible error', async () => {
  globalThis.__entryHarness.auth.signInWithPassword = async () => ({ error: new Error('Credenciales inválidas') });
  const view = mount(AuthModal, { onClose() { assert.fail('Failed authentication must not close'); } });
  await submit(fillCredentials(view));
  const tree = view.render();
  assert.match(markup(node(tree, element => element.props.role === 'alert')), /Credenciales inválidas/);
  assert.equal(node(tree, element => element.props.id === 'auth-email').props.value, 'ana@example.com');
  assert.equal(node(tree, element => element.props.type === 'submit').props.disabled, false);
});

test('authentication mode changes use the public route callback', () => {
  const modes = [];
  const view = mount(AuthModal, { initialMode: 'login', onClose() {}, onModeChange(mode) { modes.push(mode); } });
  node(view.render(), element => element.type === 'button' && element.props.children === 'Crear cuenta').props.onClick();
  assert.deepEqual(modes, ['register']);
});

test('onboarding validates all personal fields before allowing progress', async () => {
  const view = mount(Onboarding, { profile: { ...profile, name: '', age: 0, sex: '', height: 0, weight: 0 },
    onComplete() { assert.fail('Invalid data must not be saved'); }, onSignOut() {} });
  await submit(view.render());
  const tree = view.render();
  assert.equal(nodes(tree, element => element.props['aria-invalid'] === true).length, 5);
  assert.match(markup(tree), /Paso 1 de 4/);
  assert.match(markup(node(tree, element => element.props.role === 'alert')), /Revisá los campos/);
});

test('onboarding saves only from the final step, blocks duplicate saves, and preserves data after failure', async () => {
  let resolve;
  let reject;
  const saved = [];
  const view = mount(Onboarding, { profile, onSignOut() {}, onComplete(value) {
    saved.push(value);
    return new Promise((done, fail) => { resolve = done; reject = fail; });
  } });
  for (let step = 0; step < 3; step++) await submit(view.render());
  assert.deepEqual(saved, []);
  assert.match(markup(view.render()), /Entrar a Calori/);
  let pending = submit(view.render());
  await submit(view.render());
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0], details);
  reject(new Error('Offline'));
  await pending;
  assert.match(markup(view.render()), /Tus datos siguen acá/);
  assert.equal(node(view.render(), element => element.props.type === 'submit').props.disabled, false);
  pending = submit(view.render());
  assert.deepEqual(saved, [details, details]);
  resolve();
  await pending;
  assert.match(markup(view.render()), /Perfil listo/);
  await submit(view.render());
  assert.equal(saved.length, 2);
});

test('the store completes onboarding only after persistence and preserves unrelated profile data', async () => {
  let resolve;
  const calls = [];
  globalThis.__entryHarness.db.completeOnboarding = (...args) => {
    calls.push(args);
    return new Promise(done => { resolve = done; });
  };
  const view = mount(useAppStore, {}, [{ id: 'user-a' }, profile, false, 0]);
  const pending = view.render().completeOnboarding({ ...details, name: ' Ana ' });
  assert.equal(view.slots[1], profile);
  assert.deepEqual(calls, [['user-a', { ...details, name: ' Ana ' }]]);
  resolve();
  await pending;
  assert.deepEqual(view.slots[1], { ...profile, onboarding_completed: true });
  assert.equal(view.slots[1].records, profile.records);
});

test('failed onboarding saves and account changes cannot incorrectly complete a local profile', async () => {
  globalThis.__entryHarness.db.completeOnboarding = async () => { throw new Error('Offline'); };
  let view = mount(useAppStore, {}, [{ id: 'user-a' }, profile, false, 0]);
  await assert.rejects(view.render().completeOnboarding(details), /Offline/);
  assert.equal(view.slots[1], profile);
  let resolve;
  globalThis.__entryHarness.db.completeOnboarding = () => new Promise(done => { resolve = done; });
  for (const nextProfile of [null, { ...profile, id: 'profile-b', user_id: 'user-b' }]) {
    view = mount(useAppStore, {}, [{ id: 'user-a' }, profile, false, 0]);
    const pending = view.render().completeOnboarding(details);
    view.slots[1] = nextProfile;
    resolve();
    await pending;
    assert.equal(view.slots[1], nextProfile);
  }
});

test('entry and onboarding respect reduced motion without hiding content', async () => {
  for (const path of ['../src/components/AuthEntry.css', '../src/components/Onboarding.css']) {
    const css = postcss.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
    const reducedRules = [];
    css.walkAtRules('media', rule => {
      if (/prefers-reduced-motion:\s*reduce/.test(rule.params)) reducedRules.push(rule);
    });
    assert.ok(reducedRules.length, `${path} supports reduced motion`);
    const declarations = reducedRules.flatMap(rule => {
      const result = [];
      rule.walkDecls(declaration => result.push([declaration.prop, declaration.value]));
      return result;
    });
    assert.ok(declarations.some(([prop, value]) => prop === 'animation' && value === 'none'));
    assert.ok(declarations.some(([prop, value]) => prop === 'transition' && value === 'none'));
    assert.ok(!declarations.some(([prop, value]) => prop === 'display' && value === 'none' || prop === 'visibility' && value === 'hidden'));
  }
});

test('landing content stays visible and optional motion respects the system preference', async () => {
  const css = postcss.parse(await readFile(new URL('../src/components/LandingPage.css', import.meta.url), 'utf8'));
  assert.doesNotMatch(css.toString(), /lp-reveal-pending/);
  css.walkDecls(/^(animation|transition)$/, declaration => {
    if (declaration.value !== 'none') assert.match(declaration.parent.parent?.params ?? '', /prefers-reduced-motion:\s*no-preference/);
  });
  let instantScroll = false;
  css.walkAtRules('media', media => {
    if (!/prefers-reduced-motion:\s*reduce/.test(media.params)) return;
    media.walkDecls('scroll-behavior', declaration => { instantScroll ||= declaration.value === 'auto'; });
  });
  assert.ok(instantScroll);
});

// Render the actual trigger returned by the screen and its portal with React DOM.
// JSDOM implements neither showModal nor the browser's Escape default action.
async function renderSignOut(t, element) {
  const dom = new JSDOM('<main></main>', { url: 'https://calori.test/app' });
  const previous = { window: globalThis.window, document: globalThis.document, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const prototype = dom.window.HTMLDialogElement.prototype;
  prototype.showModal = function () { this.open = true; };
  prototype.close = function () { this.open = false; };
  const root = createRoot(document.querySelector('main'));
  const render = next => act(async () => root.render(next));
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    globalThis.window = previous.window;
    globalThis.document = previous.document;
    globalThis.IS_REACT_ACT_ENVIRONMENT = previous.act;
  });
  await render(element);
  return {
    render, trigger: () => document.querySelector('main button'), dialog: () => document.querySelector('dialog[open]'),
    buttons: () => [...document.querySelectorAll('dialog[open] button')], click: button => act(async () => button.click()),
    escape: () => act(async () => {
      const cancel = new dom.window.Event('cancel', { cancelable: true });
      assert.equal(document.querySelector('dialog[open]').dispatchEvent(cancel), false);
    }),
  };
}

function signOutFrom(component, props = {}) {
  return node(mount(component, props).render(), element => element.type === SignOutButton);
}

test('ONB.1 real gate and plans require a confirmed owner, preserve free access on offline dismissal, and retry on reopen', async t => {
  const owner = 'synthetic-account';
  const nonce = crypto.randomUUID();
  const preferences = { diet: 'vegan', sports: ['swimming'] };
  const calls = [];
  const finished = [];
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: owner } } } }) },
    rpc: async (name, params) => {
      calls.push([name, params]);
      if (params.p_action === 'read') return { data: { owner, nonce, status: 'paywall', preferences } };
      return { error: { code: 'offline' } };
    },
  };
  globalThis.__entryHarness.client = client;
  globalThis.__entryHarness.profileStore = {
    prepareRegisteredProfile: async () => 'Ana',
    finishRegistration: (...args) => finished.push(args),
    signOut: async () => {},
  };
  const dependencies = { ...imports, react: import.meta.resolve('react'),
    '../lib/supabase': stub('export const supabase = globalThis.__entryHarness.client;'),
    './RegistrationEntry': stub('export default () => null;'),
    '../lib/onboardingHandoff.ts': new URL('../src/lib/onboardingHandoff.ts', import.meta.url).href,
    '../lib/onbDraft.ts': new URL('../src/lib/onbDraft.ts', import.meta.url).href,
    '../lib/commercialOffers.ts': new URL('../src/lib/commercialOffers.ts', import.meta.url).href,
    '../lib/commercialReferenceCatalog.ts': new URL('../src/lib/commercialReferenceCatalog.ts', import.meta.url).href,
  };
  dependencies['./OnboardingPlans'] = await moduleURL('../src/components/OnboardingPlans.tsx', dependencies);
  const { default: Gate } = await import(await moduleURL('../src/components/RegistrationGate.tsx', dependencies));
  restoreEntryProperty(t, globalThis, 'localStorage');
  const storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key),
  } });
  t.after(() => { delete globalThis.__entryHarness.client; });
  const ui = await renderSignOut(t, React.createElement(Gate, { owner }));
  assert.ok(document.querySelector('[data-testid="free"]'));
  assert.equal(document.querySelector('[data-testid="simulate"]'), null);
  assert.deepEqual(finished, []);
  await ui.click(document.querySelector('[data-testid="close"]'));
  assert.deepEqual(finished, [[owner, preferences, true]]);
  assert.deepEqual(calls, [
    ['calori_onboarding_v1', { p_action: 'read' }], ['calori_onboarding_v1', { p_action: 'dismiss', p_nonce: nonce }],
  ]);
  await ui.render(React.createElement(Gate, { owner, key: 'retry' }));
  assert.equal(document.querySelector('[data-testid="free"]'), null);
  assert.deepEqual(finished[1], [owner, preferences]);
  assert.equal(calls.at(-1)[1].p_action, 'dismiss');
  await ui.render(React.createElement(Gate, { owner: 'different-owner', key: 'mismatch' }));
  assert.ok(document.querySelector('[role="alert"]'));
  assert.equal(finished.length, 2);
});

for (const [source, component] of [['profile', ProfileView], ['sidebar', Sidebar], ['onboarding', Onboarding]]) {
  test(source + ' sign-out opens a named dialog; Cancel and Escape restore the trigger without a request', async t => {
    let calls = 0;
    const signOut = async () => { calls++; };
    globalThis.__entryHarness.profileStore = { user: { id: 'user-a' }, activeProfile: profile, signOut };
    const view = await renderSignOut(t, signOutFrom(component, { profile, onSignOut: signOut }));
    for (const dismiss of ['button', 'Escape']) {
      await view.click(view.trigger());
      const dialog = view.dialog();
      assert.equal(dialog.getAttribute('role'), 'dialog');
      assert.equal(dialog.getAttribute('aria-modal'), 'true');
      assert.equal(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent, '¿Cerrar sesión?');
      assert.equal(document.getElementById(dialog.getAttribute('aria-describedby')).textContent,
        'Podrás volver a iniciar sesión cuando quieras. Tus registros guardados se conservarán.');
      assert.equal(view.buttons()[0].textContent, 'Cancelar');
      assert.equal(document.activeElement, view.buttons()[0]);
      assert.equal(calls, 0);
      if (dismiss === 'button') await view.click(view.buttons()[0]);
      else await view.escape();
      assert.equal(view.dialog(), null);
      assert.equal(document.activeElement, view.trigger());
      assert.equal(calls, 0);
    }
    await view.click(view.trigger());
    await view.click(view.buttons()[1]);
    assert.equal(calls, 1);
    assert.equal(view.dialog(), null);
  });
}

test('profile confirmation signs out once and disables actions and dismissal while pending', async t => {
  let finish, calls = 0;
  globalThis.__entryHarness.profileStore = { user: { id: 'user-a' }, activeProfile: profile,
    signOut: () => { calls++; return new Promise(resolve => { finish = resolve; }); } };
  const initial = mount(ProfileView, {}).render();
  assert.ok(markup(initial).indexOf('Cuenta y seguridad') < markup(initial).indexOf('Gestión de datos'));
  const view = await renderSignOut(t, node(initial, item => item.type === SignOutButton));
  await view.click(view.trigger());
  const [cancel, confirm] = view.buttons();
  await act(async () => { confirm.click(); confirm.click(); });
  assert.equal(calls, 1);
  assert.ok(cancel.disabled && confirm.disabled);
  assert.equal(confirm.getAttribute('aria-busy'), 'true');
  assert.equal(confirm.textContent, 'Cerrando sesión…');
  await view.escape();
  await view.click(view.dialog());
  assert.ok(view.dialog());
  assert.equal(calls, 1);
  await act(async () => finish());
  assert.equal(view.dialog(), null);
  assert.equal(view.trigger().disabled, false);
  assert.equal(window.location.pathname, '/app');
});

test('failed profile sign-out reports the error in place and retries without changing profile data', async t => {
  let calls = 0;
  const store = { user: { id: 'user-a' }, activeProfile: profile,
    signOut: async () => { if (++calls === 1) throw new Error('Offline'); } };
  globalThis.__entryHarness.profileStore = store;
  const view = await renderSignOut(t, signOutFrom(ProfileView));
  await view.click(view.trigger());
  await view.click(view.buttons()[1]);
  assert.equal(view.dialog().querySelector('[role=alert]').textContent, 'No pudimos cerrar la sesión. Intentá nuevamente.');
  assert.equal(view.buttons()[1].disabled, false);
  assert.equal(document.activeElement, view.buttons()[1]);
  assert.equal(store.activeProfile, profile);
  assert.equal(store.user.id, 'user-a');
  assert.equal(window.location.pathname, '/app');
  await view.click(view.buttons()[1]);
  assert.equal(view.dialog(), null);
  assert.equal(calls, 2);
});

test('changing account drops an in-flight confirmation, and expiring the next session dismisses it without signing out', async t => {
  let reject, newRequests = 0;
  globalThis.__entryHarness.profileStore = { user: { id: 'user-a' }, activeProfile: profile,
    signOut: () => new Promise((_, fail) => { reject = fail; }) };
  const view = await renderSignOut(t, signOutFrom(Sidebar));
  await view.click(view.trigger());
  await view.click(view.buttons()[1]);
  globalThis.__entryHarness.profileStore = { user: { id: 'user-b' }, activeProfile: { ...profile, user_id: 'user-b' },
    signOut: async () => { newRequests++; } };
  await view.render(signOutFrom(Sidebar));
  assert.equal(view.dialog(), null);
  await view.click(view.trigger());
  await act(async () => reject(new Error('Old session')));
  assert.equal(view.dialog().querySelector('[role=alert]'), null);
  assert.equal(document.activeElement, view.buttons()[0]);
  await view.render(null);
  assert.equal(view.dialog(), null);
  assert.equal(newRequests, 0);
});

test('the session confirmation describes an unsaved profile draft and cancel preserves its value', async t => {
  globalThis.__entryHarness.profileStore = { user: { id: 'user-a' }, activeProfile: profile,
    signOut: () => assert.fail('cancel must preserve the session') };
  const view = mount(ProfileView, {});
  node(view.render(), element => element.type === 'button' && markup(element).includes('Editar perfil')).props.onClick();
  const name = () => node(view.render(), element => element.type === 'input' && element.props.type === 'text');
  name().props.onChange({ target: { value: 'Borrador sintético' } });
  const confirmation = await renderSignOut(t, node(view.render(), element => element.type === SignOutButton));
  await confirmation.click(confirmation.trigger());
  const described = confirmation.dialog().getAttribute('aria-describedby').split(' ').map(id => document.getElementById(id).textContent);
  assert.deepEqual(described, ['Podrás volver a iniciar sesión cuando quieras. Tus registros guardados se conservarán.',
    'Se perderán los cambios sin guardar.']);
  await confirmation.click(confirmation.buttons()[0]);
  assert.equal(name().props.value, 'Borrador sintético');
});

test('profile derives the displayed weight from each refreshed record snapshot while editing the base weight', async () => {
  const oldDate = '2025-11-22';
  const recentDate = '2025-11-26';
  const records = {
    [recentDate]: { dateStr: recentDate, weight: 80 },
    [oldDate]: { dateStr: oldDate, weight: 79 },
  };
  const saved = [];
  const store = {
    user: { id: 'user-a' }, activeProfile: { ...profile, weight: 77, records },
    updateProfile: async value => saved.push(value),
  };
  globalThis.__entryHarness.profileStore = store;
  const view = mount(ProfileView, {});
  const weigh = owner => mount(ProfileWeight, node(owner.render(), el => el.type === ProfileWeight).props).render();
  const checkBase = (owner, expected) => {
    node(owner.render(), el => el.type === 'button' && markup(el).includes('Editar perfil')).props.onClick();
    assert.match(markup(owner.render()), /Peso base para estimaciones/);
    assert.equal(node(owner.render(), el => el.props.name === 'weight').props.value, expected);
    node(node(owner.render(), el => el.type === 'form'), el => el.props.children === 'Cancelar').props.onClick();
  };
  const displayed = () => node(weigh(view), el => el.props.className === 'profile-weight-value');
  const selectedDate = () => nodes(weigh(view), el => el.type === 'time').map(el => el.props.dateTime);

  assert.match(markup(displayed()), /80.*kg/);
  const fact = node(weigh(view), el => el.props.className === 'profile-weigh');
  assert.match(markup(fact), /Peso actual/);
  assert.equal(nodes(fact, el => el.props.className === 'profile-weight-value').length, 1);
  assert.doesNotMatch(markup(fact), /77/);
  assert.doesNotMatch(markup(view.render()), /Peso base para estimaciones/);
  assert.match(markup(fact), /Registrar peso/);
  checkBase(view, '77');
  assert.deepEqual(selectedDate(), [recentDate]);

  const changed = { ...records, [recentDate]: { ...records[recentDate], weight: 81.5 } };
  store.activeProfile = { ...store.activeProfile, records: changed };
  assert.match(markup(displayed()), /81,5.*kg/);

  node(view.render(), el => el.type === 'button' && markup(el).includes('Editar perfil')).props.onClick();
  const input = node(view.render(), el => el.props['aria-describedby'] === 'profile-weight-help');
  assert.equal(input.props.value, '77');
  input.props.onChange({ target: { value: '78' } });
  await submit(view.render());
  assert.equal(saved.length, 1);
  assert.equal(saved[0].weight, 78);
  assert.equal(saved[0].records, changed);
  store.activeProfile = saved[0];
  assert.match(markup(displayed()), /81,5.*kg/);
  const remounted = mount(ProfileView, {});
  assert.match(markup(node(weigh(remounted), el => el.props.className === 'profile-weight-value')), /81,5.*kg/);

  store.activeProfile = { ...saved[0], records: { [oldDate]: changed[oldDate] } };
  assert.match(markup(displayed()), /79.*kg/);
  assert.deepEqual(selectedDate(), [oldDate]);
  store.activeProfile = { ...store.activeProfile, records: {} };
  assert.equal(nodes(weigh(view), el => el.props.className === 'profile-weight-value').length, 0);
  assert.match(markup(node(weigh(view), el => el.props.className === 'profile-weigh')), /Todavía no hay mediciones registradas/);
  checkBase(view, '78');
  assert.deepEqual(selectedDate(), []);

  store.user = { id: 'user-b' };
  assert.equal(nodes(view.render(), el => el.type === ProfileWeight).length, 0);
  store.activeProfile = { ...profile, user_id: 'user-b', weight: 68, records: {} };
  const secondAccount = mount(ProfileView, {});
  checkBase(secondAccount, '68');
  assert.equal(saved.length, 1);
});

test('profile v2 keeps edit fields, validation, cancel and save within the personal section', async () => {
  const saved = [];
  globalThis.__entryHarness.profileStore = {
    user: { id: 'user-a' }, activeProfile: profile, updateProfile: async value => saved.push(value),
  };
  const view = mount(ProfileView, {});
  const edit = () => node(view.render(), element => element.type === 'button' && markup(element).includes('Editar perfil')).props.onClick();
  edit();
  const fields = () => nodes(node(view.render(), element => element.type === 'form'), element => ['input', 'select'].includes(element.type));
  assert.deepEqual(fields().map(field => field.props.type || field.type), ['text', 'select', 'number', 'text', 'text']);
  assert.deepEqual([fields()[2].props.min, fields()[2].props.max], ['18', '120']);
  assert.deepEqual(fields().slice(3).map(field => [field.props.name, field.props.inputMode]), [['weight', 'decimal'], ['height', 'decimal']]);
  fields()[0].props.onChange({ target: { value: 'Draft name' } });
  node(node(view.render(), element => element.type === 'form'), element => element.type === 'button' && element.props.children === 'Cancelar').props.onClick();
  const confirmation = () => node(view.render(), element => typeof element.props.onDiscard === 'function');
  confirmation().props.onKeep();
  assert.equal(fields()[0].props.value, 'Draft name');
  node(node(view.render(), element => element.type === 'form'), element => element.props.children === 'Cancelar').props.onClick();
  confirmation().props.onDiscard();
  assert.equal(nodes(view.render(), element => element.type === 'form').length, 0);
  assert.equal(saved.length, 0);
  edit();
  assert.equal(fields()[0].props.value, profile.name);
  fields()[0].props.onChange({ target: { value: 'Ana actualizada' } });
  fields()[2].props.onChange({ target: { value: '17' } });
  let focused;
  await node(view.render(), element => element.type === 'form').props.onSubmit({
    preventDefault() {},
    currentTarget: { querySelector: selector => ({ focus() { focused = selector; } }) },
  });
  assert.equal(saved.length, 0);
  assert.equal(focused, 'input[name="age"]');
  assert.equal(fields()[2].props['aria-invalid'], true);
  fields()[2].props.onChange({ target: { value: '33' } });
  await submit(view.render());
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, 'Ana actualizada');
  assert.equal(saved[0].age, 33);
  assert.equal(saved[0].activity, profile.activity);
  assert.equal(saved[0].goal, profile.goal);
  assert.equal(saved[0].avatar_path, profile.avatar_path);
  assert.equal(saved[0].records, profile.records);
  assert.equal(nodes(view.render(), element => element.type === 'form').length, 0);
});

test('a pending personal save accepts one submit and preserves refreshed fields the user did not edit', async () => {
  let complete;
  const writes = [];
  const store = {
    user: { id: 'user-a' }, activeProfile: profile,
    updateProfile(value) { writes.push(value); return new Promise(resolve => { complete = resolve; }); },
  };
  globalThis.__entryHarness.profileStore = store;
  const view = mount(ProfileView, {});
  node(view.render(), el => el.type === 'button' && markup(el).includes('Editar perfil')).props.onClick();
  node(view.render(), el => el.type === 'input' && el.props.type === 'text').props.onChange({ target: { value: 'Ana nueva' } });
  store.activeProfile = { ...profile, age: profile.age + 1, avatar_path: 'nueva.jpg' };
  const form = node(view.render(), el => el.type === 'form');
  const event = { preventDefault() {} };
  const pending = form.props.onSubmit(event);
  await form.props.onSubmit(event);
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0], { ...store.activeProfile, name: 'Ana nueva' });
  const busy = node(view.render(), el => el.type === 'button' && el.props.type === 'submit');
  assert.equal(busy.props.disabled, true);
  assert.match(markup(busy), /Guardando…/);
  complete();
  await pending;
  assert.equal(nodes(view.render(), el => el.type === 'form').length, 0);
});

test('profile save failure retains entered fields and only confirms after a successful explicit retry', async () => {
  const successes=[],errors=[],oldSuccess=globalThis.__entryHarness.toast.success,oldError=globalThis.__entryHarness.toast.error;
  globalThis.__entryHarness.toast.success=m=>successes.push(m);
  globalThis.__entryHarness.toast.error=m=>errors.push(m);
  let fail=true,calls=0;
  globalThis.__entryHarness.profileStore={user:{id:'user-a'},activeProfile:profile,updateProfile:async value=>{
    calls++;assert.equal(value.name,'Draft retained');assert.equal(value.age,35);
    if(fail)throw Error('No confirmed row');
  }};
  try{
    const view=mount(ProfileView,{});
    node(view.render(),e=>e.type==='button'&&markup(e).includes('Editar perfil')).props.onClick();
    const fields=()=>nodes(node(view.render(),e=>e.type==='form'),e=>['input','select'].includes(e.type));
    fields()[0].props.onChange({target:{value:'Draft retained'}});
    fields()[2].props.onChange({target:{value:'35'}});
    await submit(view.render());
    assert.equal(fields()[0].props.value,'Draft retained');assert.equal(fields()[2].props.value,35);
    const alerts = () => nodes(view.render(),e=>e.props.role==='alert');
    assert.equal(alerts().length,1);
    assert.match(markup(alerts()[0]), /No se pudieron guardar los datos\. Tu borrador se conserva/);
    assert.equal(successes.length,0);assert.equal(errors.length,0);assert.equal(calls,1);
    fields()[2].props.onChange({target:{value:'36'}});
    assert.equal(alerts().length,1);
    fields()[2].props.onChange({target:{value:'35'}});
    fail=false;await submit(view.render());
    assert.equal(successes.length,1);assert.equal(calls,2);
    assert.equal(nodes(view.render(),e=>e.type==='form').length,0);
    assert.equal(alerts().length,0);
    assert.equal(globalThis.__entryHarness.profileStore.activeProfile,profile);
    fail=true;
    const edit=()=>node(view.render(),e=>e.type==='button'&&markup(e).includes('Editar perfil')).props.onClick();
    edit();
    fields()[0].props.onChange({target:{value:'Draft retained'}});
    fields()[2].props.onChange({target:{value:'35'}});
    await submit(view.render());
    assert.equal(alerts().length,1);
    node(node(view.render(),e=>e.type==='form'),e=>e.props.children==='Cancelar').props.onClick();
    node(view.render(),e=>typeof e.props.onDiscard==='function').props.onDiscard();
    edit();
    assert.equal(alerts().length,0);
    assert.equal(fields()[0].props.value,profile.name);
  }finally{globalThis.__entryHarness.toast.success=oldSuccess;globalThis.__entryHarness.toast.error=oldError;}
});

test('profile v2 password form preserves validation, loading and cancel behavior', async () => {
  const calls = [];
  let finish;
  globalThis.__entryHarness.auth.updateUser = value => {
    calls.push(value); return new Promise(resolve => { finish = resolve; });
  };
  globalThis.__entryHarness.profileStore = { user: { id: 'user-a' }, activeProfile: profile };
  const view = mount(ProfileView, {});
  const open = () => node(view.render(), element => element.props['aria-label'] === 'Cambiar contraseña').props.onClick();
  const form = () => node(view.render(), element => element.type === 'form');
  const inputs = () => nodes(form(), element => element.type === 'input');
  const validation = () => node(form(), element => element.props.role === 'alert');
  const setPasswords = (first, second) => {
    const [password, repeated] = inputs();
    assert.ok([password, repeated].every(input => input.props.minLength === 8 && input.props.required));
    password.props.onChange({ target: { value: first } });
    repeated.props.onChange({ target: { value: second } });
  };
  open();
  setPasswords('short', 'short');
  await submit(view.render());
  assert.match(markup(validation()), /La contraseña debe tener al menos 8 caracteres/);
  assert.equal(inputs()[0].props['aria-invalid'], true);
  assert.equal(inputs()[0].props['aria-describedby'], validation().props.id);
  setPasswords('preview-password', 'other-password');
  await submit(view.render());
  assert.match(markup(validation()), /Las contraseñas no coinciden/);
  assert.equal(inputs()[1].props['aria-invalid'], true);
  assert.equal(inputs()[1].props['aria-describedby'], validation().props.id);
  assert.equal(calls.length, 0);
  setPasswords('preview-password', 'preview-password');
  const pending = submit(view.render());
  assert.ok(nodes(form(), element => element.type === 'button').every(button => button.props.disabled));
  await submit(view.render());
  assert.deepEqual(calls, [{ password: 'preview-password' }]);
  finish({ error: null });
  await pending;
  assert.equal(nodes(view.render(), element => element.type === 'form').length, 0);
  open();
  assert.ok(nodes(form(), element => element.type === 'input').every(input => input.props.value === ''));
  setPasswords('another-password', 'another-password');
  node(form(), element => element.type === 'button' && element.props.children === 'Cancelar').props.onClick();
  open();
  assert.ok(nodes(form(), element => element.type === 'input').every(input => input.props.value === ''));
});

test('a profile without an energy goal can set one explicitly', async () => {
  const writes = [];
  globalThis.__entryHarness.profileStore = {
    user: { id: 'user-a' }, activeProfile: { ...profile, goal: undefined },
    updateProfile: async value => writes.push(value),
  };
  const view = mount(ProfileView, {});
  const section = () => node(view.render(), e => e.props['aria-labelledby'] === 'profile-main-goal-heading');
  assert.match(markup(section()), /Objetivo sin definir/);
  node(section(), e => e.props['aria-label'] === 'Editar objetivo energético').props.onClick();
  assert.equal(nodes(section(), e => e.props['aria-pressed'] === true).length, 0);
  assert.equal(node(section(), e => e.props.type === 'submit').props.disabled, true);
  node(section(), e => e.type === 'button' && e.props.children === 'Mantenimiento').props.onClick();
  await submit(view.render());
  assert.equal(writes[0].goal, 'Mantenimiento');
});

test('the energy goal only saves an explicit change, preserves a failed draft and guards pending writes', async () => {
  const original = { ...profile, goal: 'Mantenimiento', targetHistory: [] };
  const writes = [];
  const notices = [];
  const previousSuccess = globalThis.__entryHarness.toast.success;
  let finish;
  const store = {
    user: { id: 'user-a' }, activeProfile: original,
    updateProfile: async value => {
      writes.push(value);
      if (writes.length === 1) throw new Error('Synthetic save failure');
      await new Promise(resolve => { finish = resolve; });
      store.activeProfile = value;
    },
  };
  globalThis.__entryHarness.profileStore = store;
  globalThis.__entryHarness.toast.success = message => notices.push(message);
  try {
    const view = mount(ProfileView, {});
    const section = () => node(view.render(), e => e.props['aria-labelledby'] === 'profile-main-goal-heading');
    const open = () => node(section(), e => e.props['aria-label'] === 'Editar objetivo energético').props.onClick();
    const choice = label => node(section(), e => e.type === 'button' && e.props.children === label);
    const save = () => node(section(), e => e.props.type === 'submit');
    const value = () => node(section(), e => e.props.className === 'profile-main-goal-value').props.children;
    assert.equal(value(), 'Mantenimiento');
    open();
    assert.equal(choice('Mantenimiento').props['aria-pressed'], true);
    assert.equal(save().props.disabled, true);
    await submit(section());
    assert.equal(writes.length, 0);
    choice('Déficit').props.onClick();
    assert.match(markup(section()), /ajusta tu recomendación energética/);
    choice('Cancelar').props.onClick();
    assert.equal(value(), 'Mantenimiento');
    assert.equal(writes.length, 0);

    open();
    choice('Superávit').props.onClick();
    await submit(section());
    assert.equal(choice('Superávit').props['aria-pressed'], true);
    assert.match(markup(node(section(), e => e.props.role === 'alert')), /Tu selección se conserva/);
    assert.deepEqual(writes, [{ ...original, goal: 'Superávit' }]);
    assert.equal(writes[0].records, original.records);
    const pending = submit(section());
    assert.equal(save().props['aria-busy'], true);
    assert.equal(node(section(), e => e.type === 'fieldset').props.disabled, true);
    await submit(section());
    assert.equal(writes.length, 2);
    finish();
    await pending;
    assert.equal(value(), 'Aumento de peso');
    assert.equal(store.activeProfile.goal, 'Superávit');
    assert.deepEqual(notices, ['Objetivo actualizado.']);
    assert.equal(store.activeProfile.records, original.records);
  } finally {
    globalThis.__entryHarness.toast.success = previousSuccess;
  }
});

test('profile v2 expands energy information and preserves the record deletion confirmation', async () => {
  let calls = 0;
  let finish;
  globalThis.__entryHarness.profileStore = {
    user: { id: 'user-a' }, activeProfile: profile,
    resetData: () => { calls++; return new Promise(resolve => { finish = resolve; }); },
  };
  const view = mount(ProfileView, {});
  const toggle = () => node(view.render(), element => element.props['aria-controls'] === 'profile-energy-details');
  assert.equal(toggle().props['aria-expanded'], false);
  toggle().props.onClick();
  assert.equal(toggle().props['aria-expanded'], true);
  assert.match(markup(view.render()), /Pasos y ejercicio pueden solaparse/);
  toggle().props.onClick();
  assert.equal(toggle().props['aria-expanded'], false);
  assert.equal(nodes(view.render(), element => element.props.id === 'profile-energy-details').length, 0);
  const danger = () => node(view.render(), element => element.type === 'details' && element.props.className.includes('profile-management'));
  const deleteButton = () => node(danger(), element => element.type === 'button' && element.props.children === 'Borrar todos los registros');
  deleteButton().props.onClick();
  assert.equal(calls, 0);
  node(danger(), element => element.type === 'button' && element.props.children === 'Cancelar').props.onClick();
  assert.equal(calls, 0);
  deleteButton().props.onClick();
  const pending = node(danger(), element => element.type === 'button' && element.props.children === 'Borrar registros').props.onClick();
  assert.ok(nodes(danger(), element => element.type === 'button').every(button => button.props.disabled));
  assert.equal(calls, 1);
  finish();
  await pending;
  assert.ok(deleteButton());
});

test('BottomNav preserves labels and navigation, with exactly one current page and filled active icon', () => {
  const tabs = ['home', 'chat', 'charts', 'profile'];
  for (const activeTab of tabs) {
    const selected = [];
    const tree = mount(BottomNav, { activeTab, onTabChange: tab => selected.push(tab) }).render();
    const buttons = nodes(tree, element => element.type === 'button');
    assert.equal(nodes(tree, element => element.props.className === 'bottom-nav-indicator').length, 1);
    assert.equal(node(tree, element => element.props.style?.['--active-index'] !== undefined).props.style['--active-index'], tabs.indexOf(activeTab));
    assert.deepEqual(buttons.map(button => button.props.children[1].props.children), ['Inicio', 'Coach', 'Datos', 'Perfil']);
    assert.equal(buttons.filter(button => button.props['aria-current'] === 'page').length, 1);
    buttons.forEach((button, index) => {
      assert.equal(button.props['aria-current'], tabs[index] === activeTab ? 'page' : undefined);
      assert.equal(button.props.children[0].props.weight, tabs[index] === activeTab ? 'fill' : 'regular');
      button.props.onClick();
    });
    assert.deepEqual(selected, tabs);
  }
});

test('lazy view fallback is accessible, matches the selected tab and has no interactive placeholders', () => {
  const previousWindow = globalThis.window;
  globalThis.window = { location: { pathname: '/app' } };
  try {
    globalThis.__entryHarness.profileStore = { user: { id: 'user-a' }, activeProfile: { ...profile, onboarding_completed: true }, loading: false };
    const view = mount(App, {});
    for (const tab of ['home', 'chat', 'charts', 'profile']) {
      node(view.render(), element => !!element.props.onTabChange).props.onTabChange(tab);
      const fallback = node(view.render(), element => !!element.props.fallback).props.fallback;
      assert.equal(fallback.props.view, tab);
      const skeleton = ViewSkeleton(fallback.props);
      assert.equal(skeleton.props.role, 'status');
      assert.equal(skeleton.props['aria-live'], 'polite');
      assert.equal(skeleton.props['aria-label'], 'Cargando');
      assert.equal(skeleton.key, tab);
      const titles = nodes(skeleton, element => element.type === 'h1').map(heading => heading.props.children);
      // Inicio keeps its heading mounted in App while the skeleton replaces the body.
      assert.deepEqual(titles, {home: [], chat: ['Coach'], charts: ['Datos'], profile: ['Perfil']}[tab]);
      assert.equal(nodes(skeleton, element => ['button', 'input', 'select'].includes(element.type)).length, 0);
      if (tab === 'home') {
        const regions = nodes(skeleton, element => element.props.className?.startsWith('home-placeholder-'))
          .map(region => region.props.className.split(' ')[0]);
        assert.deepEqual(regions, ['home-placeholder-date', 'home-placeholder-balance', 'home-placeholder-journal',
          'home-placeholder-actions', 'home-placeholder-habits', 'home-placeholder-records', 'home-placeholder-history']);
        const calendar = node(skeleton, element => element.props.className === 'placeholder-calendar');
        assert.equal(calendar.props.children.length, 35);
      }
      if (tab === 'charts' || tab === 'profile') {
        const control = node(skeleton, element => Array.isArray(element.props.labels));
        const placeholder = control.type(control.props);
        assert.equal(placeholder.props['aria-hidden'], 'true');
        assert.deepEqual(nodes(placeholder, element => element.type === 'span').map(option => option.props.children),
          tab === 'charts' ? ['Semana', 'Mes', 'Año'] : ['Sistema', 'Claro', 'Oscuro']);
      }
      if (tab === 'charts') {
        assert.equal(node(skeleton, element => element.props.className === 'charts-detail').props['data-selected'], 'false');
        assert.ok(node(skeleton, element => element.props.className === 'charts-detail-prompt').props.children);
      }
    }
    globalThis.__entryHarness.profileStore.activeProfile = null;
    const profileLoading = mount(ProfileView, {}).render();
    assert.equal(profileLoading.props.view, 'profile');
  } finally { globalThis.window = previousWindow; }
});

test('the Coach skeleton uses today’s conversation for the welcome card and composer placement', t => {
  const previousStorage = globalThis.localStorage;
  const fixture = new JSDOM('', { url: 'https://synthetic.calori.test' });
  globalThis.localStorage = fixture.window.localStorage;
  t.after(() => { globalThis.localStorage = previousStorage; fixture.window.close(); });
  const ownerId = 'synthetic-coach-owner';
  const conversations = new CoachConversationStore(() => null);
  conversations.resetOwner(ownerId);
  const today = formatDateStr(new Date());
  const dailyKey = coachHistoryKey(ownerId, today);
  const legacyKey = coachHistoryKey(ownerId);
  const messages = [{ id: 'synthetic', role: 'bot', text: 'Una conversación de prueba.' }];
  const welcome = () => {
    const skeleton = ViewSkeleton({ view: 'chat', coachHistory: { ownerId, conversations } });
    const hasWelcomeCard = nodes(skeleton, element => element.props.className === 'coach-placeholder-welcome').length === 1;
    assert.equal(skeleton.props['data-desktop-welcome'], hasWelcomeCard);
    assert.equal(skeleton.props['data-welcome'], hasWelcomeCard);
    assert.equal(nodes(skeleton, element => element.props.className === 'coach-placeholder-suggestions').length, hasWelcomeCard ? 0 : 1);
    return hasWelcomeCard;
  };
  localStorage.setItem(coachHistoryKey('another-owner', today), JSON.stringify(messages));
  localStorage.setItem(coachHistoryKey(ownerId, '1999-12-31'), JSON.stringify(messages));
  localStorage.setItem(dailyKey, '[{}]');
  assert.equal(welcome(), true);
  localStorage.setItem(legacyKey, JSON.stringify(messages));
  assert.equal(welcome(), false);
  assert.equal(localStorage.getItem(legacyKey + ':migrated'), null);
  localStorage.setItem(legacyKey + ':migrated', today);
  assert.equal(welcome(), true);
  localStorage.setItem(dailyKey, JSON.stringify(messages));
  assert.equal(welcome(), false);
  conversations.open(ownerId, today, () => []);
  assert.equal(welcome(), true, 'An open conversation takes precedence over a stored snapshot');
});

test('manual goals review activity, quantity, a calendar month and step thresholds as explicit proposals', () => {
  let reviewed;
  const form = mount(GoalCreateForm, { today: '2026-11-30', onReview: proposal => { reviewed = proposal; }, onBack() {} });
  const controls = (type) => nodes(form.render(), element => element.type === type);
  const choose = (index, value) => controls('select')[index].props.onChange({ target: { value } });
  const type = (index, value) => controls('input')[index].props.onChange({ target: { value } });
  const submit = () => controls('form')[0].props.onSubmit({ preventDefault() {} });
  choose(1, 'gym');
  choose(2, 'next_month');
  type(0, '12');
  assert.equal(reviewed, undefined);
  submit();
  assert.deepEqual({ ...reviewed, id: undefined }, { operation: 'accept', id: undefined, type: 'workout_sessions',
    activity: 'gym', target: 12, startDate: '2026-12-01', endDate: '2026-12-31', stepThreshold: null });
  choose(0, 'step_days');
  choose(1, 'custom');
  type(0, '2026-12-02');
  type(1, '2026-12-06');
  type(2, '3');
  type(3, '7500');
  submit();
  assert.deepEqual({ ...reviewed, id: undefined }, { operation: 'accept', id: undefined, type: 'step_days',
    target: 3, startDate: '2026-12-02', endDate: '2026-12-06', stepThreshold: 7500 });
});

test('Perfil groups final goals by their effective month and filters verified results without edit actions', () => {
  const ownerId = 'synthetic-achievements-owner';
  const base = { type: 'workout_sessions', target: 12, version: 1, createdAt: '2026-11-01T12:00:00Z',
    startDate: '2026-11-01', endDate: '2026-11-30', updatedAt: '2026-12-01T12:00:00Z' };
  const result = { closedAt: '2026-12-01T12:00:00Z', registered: 14, observedDays: 12, percentage: 117, outcome: 'fulfilled', unresolvedEntries: 0 };
  const goals = [
    { ...base, id: 'gym', status: 'closed', activity: 'gym', result: { ...result, unresolvedEntries: 1 } },
    { ...base, id: 'running', status: 'closed', activity: 'running',
      result: { ...result, registered: 8, observedDays: 8, percentage: 67, outcome: 'not_reached' } },
    { ...base, id: 'older', status: 'closed', startDate: '2026-08-01', endDate: '2026-08-31',
      result: { ...result, registered: 3, observedDays: 3, percentage: 25, outcome: 'insufficient_evidence', unresolvedEntries: 1 } },
    { ...base, id: 'cancelled', status: 'cancelled' },
  ];
  globalThis.__entryHarness.goalHistory = (owner, filter) => {
    if (!owner) return { status: 'loading', completedCount: 0, goals: [] };
    assert.equal(owner, ownerId);
    return { status: 'ready', completedCount: 1, goals: filter === 'all' ? goals : goals.filter(goal => goal.result?.outcome === filter) };
  };
  const view = mount(ProfileAchievements, { userId: ownerId });
  const disclosure = () => node(view.render(), element => element.type === 'details' && element.props.className?.includes('profile-achievements'));
  assert.match(markup(view.render()), /Logros e historial/);
  disclosure().props.onToggle({ currentTarget: { open: true } });
  let html = markup(node(disclosure(), el => el.props.className === 'profile-achievements-history'));
  assert.match(html, /noviembre de 2026/);
  assert.match(html, /agosto de 2026/);
  assert.match(html, /14\/12/); assert.match(html, /al menos 117 %/);
  assert.match(html, /Según tus registros de Calori/);
  assert.match(html, /Evidencia insuficiente/); assert.match(html, /Cancelado/);
  assert.match(html, /3\/12/); assert.match(html, /sesiones verificables/);
  assert.doesNotMatch(html, /Editar objetivo|25 %/);
  node(view.render(), element => element.type === 'button' && element.props.children === 'No alcanzados').props.onClick();
  html = markup(node(disclosure(), el => el.props.className === 'profile-achievements-history'));
  assert.match(html, /8\/12/); assert.match(html, /67 %/);
  assert.doesNotMatch(html, /14\/12|agosto de 2026|Cancelado/);
});

test('Perfil features the latest fulfilled result independently from paged history and current filter', () => {
  const ownerId = 'synthetic-featured-owner';
  const empty = { status: 'ready', completedCount: 0, goals: [] };
  const latest = { id: 'latest-gym', type: 'workout_sessions', activity: 'gym', target: 12, version: 1,
    startDate: '2026-10-01', endDate: '2026-10-31', createdAt: '2026-10-01T12:00:00Z',
    updatedAt: '2026-11-01T12:00:00Z', status: 'closed',
    result: { closedAt: '2026-11-01T12:00:00Z', registered: 14, observedDays: 14, percentage: 117, outcome: 'fulfilled', unresolvedEntries: 0 } };
  const older = { ...latest, id: 'older-gym', startDate: '2026-09-01', endDate: '2026-09-30',
    result: { ...latest.result, registered: 12, percentage: 100 } };
  const newerUnmet = { ...latest, id: 'newer-run', activity: 'running', startDate: '2026-11-01', endDate: '2026-11-30',
    result: { ...latest.result, registered: 8, percentage: 67, outcome: 'not_reached' } };
  const reads = [];
  let pageLoads = 0;
  globalThis.__entryHarness.goalHistory = (owner, filter) => {
    if (!owner) return { status: 'loading', completedCount: 0, goals: [] };
    reads.push([owner, filter]);
    if (owner !== ownerId) return empty;
    return { status: 'ready', completedCount: 2, goals: filter === 'fulfilled' ? [latest, older] : [newerUnmet],
      hasMore: filter === 'all', loadMore() { pageLoads++; } };
  };
  const props = { userId: ownerId };
  const view = mount(ProfileAchievements, props);
  const featured = tree => node(tree, element => element.props.className === 'profile-achievements-featured');
  const disclosure = tree => node(tree, element => element.type === 'details' && element.props.className?.includes('profile-achievements'));
  const select = (tree, label) => node(tree, element => element.type === 'button' && element.props.children === label).props.onClick();
  let tree = view.render();
  assert.deepEqual(reads, [[ownerId, 'fulfilled']]);
  assert.equal(disclosure(tree).props.open, undefined);
  assert.match(markup(featured(tree)), /Último logro.*14\/12.*117 %/);
  assert.doesNotMatch(markup(featured(tree)), /100 %|67 %/);
  disclosure(tree).props.onToggle({ currentTarget: { open: true } });
  tree = view.render();
  assert.deepEqual(reads.slice(-2), [[ownerId, 'fulfilled'], [ownerId, 'all']]);
  assert.doesNotMatch(markup(node(disclosure(tree), el => el.props.className === 'profile-achievements-history')), /14\/12/);
  select(tree, 'Cargar más objetivos');
  assert.equal(pageLoads, 1);
  select(tree, 'No alcanzados');
  tree = view.render();
  assert.match(markup(node(disclosure(tree), el => el.props.className === 'profile-achievements-history')), /8\/12.*67 %/);
  assert.match(markup(featured(tree)), /14\/12.*117 %/);
  select(tree, 'Cumplidos');
  reads.length = 0;
  tree = view.render();
  assert.deepEqual(reads, [[ownerId, 'fulfilled']]);
  assert.match(markup(node(disclosure(tree), el => el.props.className === 'profile-achievements-history')), /14\/12.*117 %/);
  props.userId = 'synthetic-empty-owner';
  const nextAccount = markup(view.render());
  assert.match(nextAccount, /Acá vas a ver tu último logro/);
  assert.doesNotMatch(nextAccount, /14\/12|8\/12|117 %|67 %/);
});

test('Home uses the ready profile and existing record writer supplied by App without a second loading state', () => {
  const readyProfile = { ...profile, onboarding_completed: true };
  const updateRecord = async () => true;
  const home = mount(HomeView, { activeProfile: readyProfile, updateRecord }).render();
  const panel = node(home, element => element.props.onUpdateRecord === updateRecord);
  assert.equal(panel.props.profile, readyProfile);
  assert.equal(panel.props.records, readyProfile.records);
  assert.equal(node(home, element => !!element.props.onSelectDate && !!element.props.profile).props.profile, readyProfile);
  assert.doesNotMatch(markup(home), /Cargando perfil/);
});

test('App distinguishes public loading, authenticated skeleton, ready views, onboarding and real profile errors', async t => {
  const previousWindow = globalThis.window;
  let retries = 0;
  let signedOut = 0;
  let errorButton;
  globalThis.window = { location: { pathname: '/app', reload() { retries++; } } };
  try {
    const store = { user: null, activeProfile: null, loading: true, updateRecord: async () => true, signOut: async () => { signedOut++; } };
    globalThis.__entryHarness.profileStore = store;
    const view = mount(App, {});
    assert.match(markup(view.render()), /Cargando sesión/);
    store.user = { id: 'user-a' };
    const loading = view.render();
    assert.ok(node(loading, element => element.props.className?.split(' ').includes('app-shell')));
    assert.equal(node(loading, element => element.type === 'main').props['aria-busy'], 'true');
    assert.ok(node(loading, element => element.props.view === 'home'));
    assert.equal(nodes(loading, element => !!element.props.onTabChange).length, 2);
    assert.equal(nodes(loading, element => element.type === 'header').length, 1);
    assert.equal(nodes(loading, element => !!element.props.updateRecord).length, 0);
    const navigation = node(loading, element => !!element.props.onTabChange);
    navigation.props.onTabChange('charts');
    assert.ok(node(view.render(), element => element.props.view === 'charts'), 'Navigation selects a placeholder until the profile is ready');
    node(view.render(), element => !!element.props.onTabChange).props.onTabChange('home');
    assert.doesNotMatch(markup(loading), /Cargando perfil|Cargando sesión|No pudimos cargar/);
    store.loading = false;
    const error = view.render();
    assert.match(markup(error), /No pudimos cargar tu perfil/);
    node(error, element => element.type === 'button' && element.props.children === 'Reintentar').props.onClick();
    errorButton = node(error, element => element.type === SignOutButton);
    assert.equal(errorButton.props.signOut, store.signOut);
    assert.equal(retries, 1);
    assert.equal(signedOut, 0);
    store.activeProfile = { ...profile, onboarding_completed: false };
    assert.equal(view.render().props.children[1].type.name, 'Onboarding');
    store.activeProfile = { ...profile, onboarding_completed: true };
    const ready = view.render();
    assert.equal(nodes(ready, element => !!element.props.onTabChange).length, 2);
    assert.equal(nodes(ready, element => element.type === 'header').length, 1);
    assert.equal(node(ready, element => element.props.activeProfile === store.activeProfile).props.updateRecord, store.updateRecord);
    store.activeProfile = { ...store.activeProfile, user_id: 'someone-else' };
    assert.match(markup(view.render()), /No pudimos cargar tu perfil/);
  } finally { globalThis.window = previousWindow; }
  const confirmation = await renderSignOut(t, errorButton);
  await confirmation.click(confirmation.trigger());
  assert.equal(signedOut, 0);
  await confirmation.click(confirmation.buttons()[1]);
  assert.equal(signedOut, 1);
});

test('App preserves independent tab scroll before view paint, excludes Coach and makes repeated tab taps a no-op', () => {
  const previousWindow = globalThis.window;
  const previousObserver = globalThis.MutationObserver;
  globalThis.window = {
    location: { pathname: '/app' },
    addEventListener() {}, removeEventListener() {},
    setTimeout: () => 0, clearTimeout() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  try {
    globalThis.__entryHarness.profileStore = {
      user: { id: 'user-a' }, activeProfile: { ...profile, onboarding_completed: true }, loading: false,
    };
    const view = mount(App, {}, [], true);
    const initial = view.render();
    const main = { scrollTop: 0, querySelector: () => ({}) };
    node(initial, element => element.type === 'main').props.ref.current = main;
    const restore = tree => {
      const boundary = node(tree, element => element.type.name === 'RestoreTabScroll');
      return mount(boundary.type, boundary.props, [], true).render();
    };
    restore(view.render());
    main.scrollTop = 850;
    for (const [tab, expected, visitedScroll] of [
      ['chat', 850, 42], ['home', 850, 851], ['charts', 0, 600],
      ['profile', 0, 210], ['charts', 600, 601], ['profile', 210, 211], ['home', 851, 852],
    ]) {
      node(view.render(), element => !!element.props.onTabChange).props.onTabChange(tab);
      const tree = view.render();
      restore(tree);
      assert.equal(main.scrollTop, expected);
      assert.equal(view.slots[0], tab);
      const headers = nodes(tree, element => element.type === 'header' && element.props.className.includes('home-header'));
      assert.equal(headers.length, tab === 'home' ? 1 : 0);
      if (headers.length) assert.equal(nodes(headers[0], element => element.type === 'h1').length, 1);
      const shell = node(tree, element => element.props.className?.startsWith('app-shell '));
      assert.equal(shell.props.className.includes('app-shell-coach'), tab === 'chat');
      main.scrollTop = visitedScroll;
      node(view.render(), element => !!element.props.onTabChange).props.onTabChange(tab);
      assert.equal(main.scrollTop, visitedScroll);
    }
    assert.deepEqual(tabScrollMemory(view), { home: 851, charts: 601, profile: 211 });
    let observed;
    globalThis.MutationObserver = class {
      constructor(callback) { this.callback = callback; observed = this; }
      observe() { this.connected = true; }
      disconnect() { this.connected = false; }
    };
    node(view.render(), element => !!element.props.onTabChange).props.onTabChange('charts');
    main.scrollTop = 0;
    main.querySelector = () => null;
    const boundary = node(view.render(), element => element.type.name === 'RestoreTabScroll');
    const stop = boundary.props.onReady();
    assert.equal(observed.connected, true);
    assert.equal(main.scrollTop, 0); // Do not restore into a short loading placeholder.
    main.querySelector = () => ({});
    observed.callback();
    assert.equal(main.scrollTop, 601);
    assert.equal(observed.connected, false);
    stop();
  } finally {
    globalThis.window = previousWindow;
    globalThis.MutationObserver = previousObserver;
  }
});

test('ONB.1 first-open mobile and web registration share a single entry; login and established accounts bypass it', t => {
  const previous = globalThis.window;
  t.after(() => { globalThis.window = previous; delete globalThis.__entryHarness.mobile; });
  const store = { user: null, activeProfile: null, loading: false };
  globalThis.__entryHarness.profileStore = store;
  for (const [pathname, channel] of [['/register', null], ['/', 'lab'], ['/', 'beta']]) {
    globalThis.window = { location: { pathname }, history: {
      pushState(_state, _title, next) { globalThis.window.location.pathname = next; },
    }, scrollTo() {} };
    globalThis.__entryHarness.mobile = channel ? { channel } : null;
    const view = mount(App, {});
    node(view.render(), element => Boolean(element.props.onLogin)).props.onLogin();
    assert.equal(globalThis.window.location.pathname, '/login');
    const login = node(view.render(), element => element.props.initialMode === 'login');
    login.props.onModeChange('register');
    assert.equal(globalThis.window.location.pathname, '/register');
    assert.ok(node(view.render(), element => Boolean(element.props.onLogin)));
  }
  const view = mount(App, {});
  store.user = { id: profile.user_id };
  store.activeProfile = { ...profile, onboarding_completed: true };
  assert.ok(node(view.render(), element => !!element.props.activeProfile));
  store.user = { ...store.user, user_metadata: { onb1: crypto.randomUUID() } };
  assert.ok(node(view.render(), element => element.props.owner === profile.user_id && !element.props.recoveryOnly));
  assert.equal(nodes(view.render(), element => !!element.props.activeProfile).length, 0);
  store.registration = { owner: profile.user_id, welcome: true };
  assert.ok(node(view.render(), element => !!element.props.activeProfile));
  assert.match(markup(node(view.render(), element => element.props.role === 'status')), /Empecemos registrando tu primera comida/);
  store.registration = { owner: 'different-owner' };
  assert.equal(nodes(view.render(), element => !!element.props.activeProfile).length, 0);
});

test('App starts each new session on Home and preserves tabs for the same user', () => {
  const previousWindow = globalThis.window;
  globalThis.window = {
    location: { pathname: '/' },
    history: { replaceState(_state, _title, path) { globalThis.window.location.pathname = path; } },
    addEventListener() {}, removeEventListener() {}, scrollTo() {},
    setTimeout: () => 0, clearTimeout() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  try {
    const store = { user: null, activeProfile: null, loading: false };
    globalThis.__entryHarness.profileStore = store;
    const view = mount(App, {}, [], true);
    view.render();
    assert.equal(view.slots[0], 'home');
    store.user = { id: 'user-a' };
    store.activeProfile = { ...profile, onboarding_completed: true };
    view.render();
    assert.equal(view.slots[0], 'home');
    const navigation = () => node(view.render(), element => !!element.props.onTabChange);
    node(view.render(), element => element.type === 'main').props.ref.current = { scrollTop: 500 };
    navigation().props.onTabChange('profile');
    view.render();
    assert.equal(view.slots[0], 'profile');
    assert.equal(tabScrollMemory(view).home, 500);
    store.user = { id: 'user-a', refreshed: true };
    store.activeProfile = { ...store.activeProfile, avatar_path: 'new-avatar.jpg', name: 'Updated' };
    view.render();
    assert.equal(view.slots[0], 'profile');
    assert.equal(tabScrollMemory(view).home, 500);
    store.user = null;
    store.activeProfile = null;
    view.render();
    assert.equal(globalThis.window.location.pathname, '/');
    store.user = { id: 'user-a' };
    store.activeProfile = { ...profile, onboarding_completed: true };
    view.render();
    assert.equal(view.slots[0], 'home');
    assert.deepEqual(tabScrollMemory(view), { home: 0, charts: 0, profile: 0 });
    navigation().props.onTabChange('charts');
    store.user = { id: 'user-b' };
    store.activeProfile = { ...profile, user_id: 'user-b', onboarding_completed: false };
    view.render();
    assert.equal(view.slots[0], 'home');
    assert.deepEqual(tabScrollMemory(view), { home: 0, charts: 0, profile: 0 });
    assert.equal(globalThis.window.location.pathname, '/onboarding');
    store.activeProfile = { ...store.activeProfile, onboarding_completed: true };
    view.render();
    assert.equal(globalThis.window.location.pathname, '/app');
    assert.equal(view.slots[0], 'home');
  } finally {
    globalThis.window = previousWindow;
  }
});

function restoreEntryProperty(t, target, key) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  t.after(() => {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else delete target[key];
  });
}

function localizedEntryHarness(t, language) {
  const harness = globalThis.__entryHarness;
  restoreEntryProperty(t, harness, 'language');
  restoreEntryProperty(t, harness, 'hooks');
  harness.language = language;
  return harness;
}

const entryLocales = {
  es: {
    login: 'Iniciar sesión', register: 'Crear cuenta', loginToast: 'Sesión iniciada', signupToast: '¡Bienvenido a Calori!',
    invalidCredentials: 'Credenciales inválidas', passwordRequired: 'Ingresá tu contraseña.',
    confirmEmail: 'Revisá tu email', forgot: '¿Olvidaste tu contraseña?', reset: 'Enviar enlace', back: 'Volver a iniciar sesión',
    recoveryMessage: 'Si hay una cuenta asociada a ese email, recibirás un enlace para cambiar tu contraseña.',
    recoveryError: 'No pudimos procesar la solicitud. Intentá de nuevo.',
    nav: ['Inicio', 'Coach', 'Datos', 'Perfil'], navLabel: 'Navegación principal',
  },
  en: {
    login: 'Log in', register: 'Create account', loginToast: 'You’re logged in', signupToast: 'Welcome to Calori!',
    invalidCredentials: 'Your email or password is incorrect.', passwordRequired: 'Enter your password.',
    confirmEmail: 'Check your email', forgot: 'Forgot your password?', reset: 'Send reset link', back: 'Back to log in',
    recoveryMessage: 'If there’s an account associated with that email address, you’ll receive a link to reset your password.',
    recoveryError: 'We couldn’t process your request. Try again.',
    nav: ['Home', 'Coach', 'Insights', 'Profile'], navLabel: 'Main navigation',
  },
};

for (const [language, expected] of Object.entries(entryLocales)) {
  test(`localized access preserves credential contracts and translates login and signup in ${language}`, async t => {
    const harness = localizedEntryHarness(t, language);
    restoreEntryProperty(t, harness.auth, 'signInWithPassword');
    restoreEntryProperty(t, harness.auth, 'signUp');
    restoreEntryProperty(t, harness.toast, 'success');
    const toasts = [];
    const logins = [];
    let closed = 0;
    harness.toast.success = message => toasts.push(message);
    harness.auth.signInWithPassword = async credentials => {
      logins.push(credentials);
      return { error: logins.length === 1 ? { code: 'invalid_credentials', message: 'Provider detail' } : null };
    };
    const login = mount(AuthModal, { onClose() { closed++; } });
    const assertAlert = (view, message) => assert.equal(node(view.render(), element => element.props.role === 'alert').props.children, message);
    await submit(login.render());
    assert.equal(node(login.render(), element => element.props.id === 'auth-email').props['aria-invalid'], true);
    node(login.render(), element => element.props.id === 'auth-email').props.onChange({ target: { value: 'ana@example.com' } });
    await submit(login.render());
    assertAlert(login, expected.passwordRequired);
    assert.equal(node(login.render(), element => element.props.id === 'auth-password').props['aria-describedby'], 'auth-form-error');
    assert.deepEqual(logins, []);

    const credentials = { email: 'ana@example.com', password: 'secret123' };
    const loginTree = fillCredentials(login);
    assert.equal(node(loginTree, element => element.props.type === 'submit').props.children, expected.login);
    await submit(loginTree);
    assertAlert(login, expected.invalidCredentials);
    assert.equal(node(login.render(), element => element.props.id === 'auth-email').props.value, credentials.email);
    await submit(login.render());
    assert.deepEqual(logins, [credentials, credentials]);
    assert.equal(closed, 1);
    assert.deepEqual(toasts, [expected.loginToast]);

    const signups = [];
    harness.auth.signUp = async fields => {
      signups.push(fields);
      return { data: { session: signups.length === 1 ? null : { user: { id: 'new-user' } } }, error: null };
    };
    for (const immediateSession of [false, true]) {
      const registration = mount(AuthModal, { initialMode: 'register', onClose() { closed++; } });
      const form = fillCredentials(registration);
      const inputs = nodes(form, element => element.type === 'input');
      assert.deepEqual(inputs.map(input => input.props.name), ['email', 'password']);
      assert.equal(node(form, element => element.props.type === 'submit').props.children, expected.register);
      await submit(form);
      if (!immediateSession) {
        assert.equal(node(registration.render(), element => element.type === 'h2').props.children, expected.confirmEmail);
        assert.equal(closed, 1);
      }
    }
    assert.deepEqual(signups, [credentials, credentials]);
    assert.equal(closed, 2);
    assert.deepEqual(toasts, [expected.loginToast, expected.signupToast]);
  });

  test(`localized recovery requests have a generic account response and a retryable error in ${language}`, async t => {
    const harness = localizedEntryHarness(t, language);
    restoreEntryProperty(t, harness.auth, 'resetPasswordForEmail');
    restoreEntryProperty(t, globalThis, 'window');
    globalThis.window = { location: { origin: 'https://calori.example', pathname: '/login' } };
    const calls = [];
    const view = mount(AuthModal, { presentation: 'page', onClose() { assert.fail('Recovery must leave the user on the access screen'); } });
    const click = label => node(view.render(), element => element.type === 'button' && element.props.children === label).props.onClick();
    const email = 'ana@example.com';
    for (const outcome of [null, { status: 404, code: 'user_not_found' }, { status: 429, code: 'over_email_send_rate_limit' }]) {
      harness.auth.resetPasswordForEmail = async (...args) => {
        calls.push(args);
        return { error: outcome };
      };
      click(expected.forgot);
      const form = view.render();
      const fields = nodes(form, element => element.type === 'input');
      assert.deepEqual(fields.map(field => field.props.name), ['email']);
      assert.equal(node(form, element => element.props.type === 'submit').props.children, expected.reset);
      fields[0].props.onChange({ target: { value: email } });
      await submit(view.render());
      const status = node(view.render(), element => element.props.role === 'status');
      assert.equal(node(status, element => element.type === 'h2').props.children, expected.confirmEmail);
      assert.equal(node(status, element => element.type === 'p').props.children, expected.recoveryMessage);
      click(expected.back);
      assert.equal(node(view.render(), element => element.props.id === 'auth-password').props.autoComplete, 'current-password');
    }
    harness.auth.resetPasswordForEmail = async (...args) => {
      calls.push(args);
      return { error: { status: 503, message: 'Internal provider detail' } };
    };
    click(expected.forgot);
    await submit(view.render());
    assert.equal(node(view.render(), element => element.props.role === 'alert').props.children, expected.recoveryError);
    assert.equal(node(view.render(), element => element.props.id === 'auth-email').props.value, email);
    assert.equal(node(view.render(), element => element.props.type === 'submit').props.disabled, false);
    assert.deepEqual(calls, Array.from({ length: 4 }, () => [email, { redirectTo: 'https://calori.example/reset-password' }]));
    assert.equal(window.location.pathname, '/login');
  });
}

test('changing the onboarding language preserves the authenticated account, progress and draft values', async t => {
  const harness = localizedEntryHarness(t, 'es');
  restoreEntryProperty(t, harness, 'profileStore');
  restoreEntryProperty(t, globalThis, 'window');
  globalThis.window = { location: { pathname: '/onboarding' } };
  const saved = [];
  const user = { id: profile.user_id };
  const store = { user, activeProfile: profile, loading: false, async completeOnboarding(fields) { saved.push(fields); },
    async signOut() { assert.fail('Switching language must keep the session'); } };
  harness.profileStore = store;
  const app = mount(App, {});
  const onboarding = () => node(app.render(), element => element.type.name === 'Onboarding');
  const initial = onboarding();
  const view = mount(Onboarding, initial.props);
  const field = name => node(view.render(), element => element.props.id === `onboarding-${name}`);
  field('name').props.onChange({ target: { value: '  Álex  ' } });
  field('sex').props.onChange({ target: { value: 'Masculino' } });
  field('height').props.onChange({ target: { value: '168.5' } });
  field('weight').props.onChange({ target: { value: '' } });
  await submit(view.render());
  assert.equal(node(view.render(), element => element.props.id === 'onboarding-weight-error').props.children, 'Ingresá un peso mayor que 0, en kg.');

  harness.language = 'en';
  assert.equal(onboarding().key, initial.key);
  assert.equal(harness.profileStore.user, user);
  assert.equal(onboarding().props.profile, profile);
  assert.equal(field('name').props.value, '  Álex  ');
  assert.equal(field('height').props.value, '168.5');
  assert.equal(field('sex').props.value, 'Masculino');
  assert.equal(node(field('sex'), element => element.props.value === 'Masculino' && element.type === 'option').props.children, 'Male');
  assert.equal(node(view.render(), element => element.props.id === 'onboarding-weight-error').props.children, 'Enter a weight greater than 0 in kg.');
  field('weight').props.onChange({ target: { value: '64.25' } });
  await submit(view.render());
  assert.match(markup(view.render()), /Step 2 of 4/);
  node(view.render(), element => element.props.name === 'registration-preference' && element.props.value === 'workouts').props.onChange();
  await submit(view.render());
  assert.match(markup(view.render()), /Use AI to help estimate the calories you burned during a workout/);

  harness.language = 'es';
  assert.match(markup(view.render()), /Paso 3 de 4/);
  assert.match(markup(view.render()), /estim[aá]r las calorías de un entrenamiento/);
  await submit(view.render());
  assert.deepEqual(saved, []);
  await submit(view.render());
  assert.deepEqual(saved, [{ name: 'Álex', age: details.age, sex: 'Masculino', height: 168.5, weight: 64.25 }]);
  assert.equal(store.user, user);
  assert.equal(window.location.pathname, '/onboarding');
});

test('both authenticated navigations localize their labels without changing the active route or destination identifiers', t => {
  const harness = localizedEntryHarness(t, 'es');
  restoreEntryProperty(t, harness, 'profileStore');
  restoreEntryProperty(t, globalThis, 'window');
  globalThis.window = { location: { pathname: '/app' } };
  const user = { id: profile.user_id };
  harness.profileStore = { user, activeProfile: { ...profile, onboarding_completed: true }, loading: false };
  const app = mount(App, {});
  const getProps = name => node(app.render(), element => element.type.name === name).props;
  getProps('Sidebar').onTabChange('charts');
  const tabs = ['home', 'chat', 'charts', 'profile'];
  for (const [language, expected] of Object.entries(entryLocales)) {
    harness.language = language;
    for (const Component of [Sidebar, BottomNav]) {
      const props = getProps(Component.name);
      assert.equal(props.activeTab, 'charts');
      assert.equal(props.language, language);
      const selected = [];
      const rendered = mount(Component, { ...props, onTabChange: tab => selected.push(tab) }).render();
      const nav = node(rendered, element => element.type === 'nav');
      assert.equal(nav.props['aria-label'], expected.navLabel);
      const buttons = nodes(nav, element => element.type === 'button');
      const labels = buttons.map(button => button.props.children[1]).map(label => typeof label === 'string' ? label : label.props.children);
      assert.deepEqual(labels, expected.nav);
      assert.equal(buttons.findIndex(button => button.props['aria-current'] === 'page'), 2);
      buttons.forEach(button => button.props.onClick());
      assert.deepEqual(selected, tabs);
    }
    assert.equal(harness.profileStore.user, user);
    assert.equal(window.location.pathname, '/app');
  }
});

const profileNavigationMessages = {
  es: {
    pending: 'Esperá a que termine la operación antes de cambiar de sección.',
    title: '¿Descartar los cambios?', description: 'Los cambios sin guardar se perderán.',
    cancel: 'Seguir editando', confirm: 'Descartar cambios', avatar: 'Foto de perfil', emptyAvatar: 'Sin foto de perfil',
  },
  en: {
    pending: 'Wait for the current action to finish before switching sections.',
    title: 'Discard changes?', description: 'Unsaved changes will be lost.',
    cancel: 'Keep editing', confirm: 'Discard changes', avatar: 'Profile photo', emptyAvatar: 'No profile photo',
  },
};

for (const [language, expected] of Object.entries(profileNavigationMessages)) {
  test(`profile navigation guards pending saves and keeps or discards the draft in ${language}`, async t => {
    const harness = localizedEntryHarness(t, language);
    restoreEntryProperty(t, harness, 'profileStore');
    restoreEntryProperty(t, harness.toast, 'error');
    restoreEntryProperty(t, globalThis, 'window');
    restoreEntryProperty(t, globalThis, 'document');
    globalThis.window = { location: { pathname: '/app' } };
    globalThis.document = { activeElement: null, body: {} };
    const errors = [];
    harness.toast.error = message => errors.push(message);
    let failSave;
    harness.profileStore = {
      user: { id: profile.user_id }, activeProfile: { ...profile, onboarding_completed: true }, loading: false,
      updateProfile: () => new Promise((_, reject) => { failSave = reject; }),
    };
    const app = mount(App, {});
    const nav = () => node(app.render(), element => !!element.props.onTabChange).props;
    nav().onTabChange('profile');
    const profileProps = node(app.render(), element => !!element.props.beforeLeave).props;
    const view = mount(ProfileView, profileProps, [], true);
    const viewDraft = () => node(view.render(), element => element.type === 'input' && element.props.type === 'text');
    const viewDialog = () => {
      const element = node(view.render(), element => element.type === DiscardDraftDialog);
      assert.equal(element.props.language, language);
      return DiscardDraftDialog(element.props);
    };
    const tryCharts = () => nav().onTabChange('charts');

    node(view.render(), element => element.type === 'button' && markup(element).includes(language === 'en' ? 'Edit profile' : 'Editar perfil')).props.onClick();
    viewDraft().props.onChange({ target: { value: 'Borrador sintético' } });
    const pending = submit(view.render());
    tryCharts();
    assert.deepEqual(errors, [expected.pending]);
    assert.equal(nav().activeTab, 'profile');
    assert.equal(nodes(view.render(), element => element.type === DiscardDraftDialog).length, 0);

    failSave(new Error('Synthetic failure'));
    await pending;
    tryCharts();
    const dialog = viewDialog();
    const html = markup(dialog);
    assert.match(html, /aria-labelledby=/);
    assert.match(html, /aria-describedby=/);
    assert.deepEqual([dialog.props.title, dialog.props.description, dialog.props.cancelLabel, dialog.props.confirmLabel],
      [expected.title, expected.description, expected.cancel, expected.confirm]);
    dialog.props.onCancel();
    assert.equal(nav().activeTab, 'profile');
    assert.equal(viewDraft().props.value, 'Borrador sintético');
    assert.equal(nodes(view.render(), element => element.type === DiscardDraftDialog).length, 0);

    tryCharts();
    viewDialog().props.onConfirm();
    assert.equal(nav().activeTab, 'charts');
    assert.equal(nodes(view.render(), element => element.type === DiscardDraftDialog).length, 0);
  });

  test(`sidebar passes the locale to avatar photos and placeholders in ${language}`, t => {
    const harness = localizedEntryHarness(t, language);
    restoreEntryProperty(t, harness, 'profileStore');
    const user = { id: profile.user_id };
    const path = `${user.id}/profile.webp`;
    const revision = 2;
    harness.profileStore = { user, activeProfile: { ...profile, avatar_path: path }, avatarRevision: revision };
    const sidebar = mount(Sidebar, { activeTab: 'profile', language }).render();
    const avatar = node(sidebar, element => element.type === UserAvatar);
    assert.equal(avatar.props.language, language);
    const url = 'https://calori.test/avatar.webp';
    const view = mount(UserAvatar, avatar.props, [{ key: `${user.id}:${path}:${revision}`, url }]);
    const image = node(view.render(), element => element.type === 'img');
    assert.equal(image.props.alt, expected.avatar);
    assert.equal(image.props.src, url);

    image.props.onError();
    assert.equal(node(view.render(), element => element.props.role === 'img').props['aria-label'], expected.emptyAvatar);
    const withoutPhoto = mount(UserAvatar, { ...avatar.props, path: null }).render();
    assert.equal(node(withoutPhoto, element => element.props.role === 'img').props['aria-label'], expected.emptyAvatar);
  });
}

test('Android and iOS Beta resend through PKCE while other environments keep their access form', async t => {
  const harness = localizedEntryHarness(t, 'es');
  restoreEntryProperty(t, harness, 'mobile');
  restoreEntryProperty(t, harness, 'platform');
  restoreEntryProperty(t, harness.auth, 'resend');
  restoreEntryProperty(t, harness.auth, 'signUp');
  harness.auth.signUp = () => assert.fail('Native Beta must never attempt public signup');
  const authCallback = 'https://api-beta.caloritracker.app/mobile/auth/callback';
  harness.mobile = { channel: 'beta', authCallback };
  const calls = [];
  for (const platform of ['android', 'ios']) {
    harness.platform = platform;
    for (const error of [null, { status: 404 }, { status: 429 }, { code: 'email_address_not_authorized' }]) {
      harness.auth.resend = async options => { calls.push(options); return { error }; };
      const view = mount(AuthModal, { onClose() { assert.fail('Resend must not close access'); }, initialMode: 'register' });
      const viewForm = view.render();
      const inputs = nodes(viewForm, element => element.type === 'input');
      assert.deepEqual(inputs.map(field => field.props.name), ['email']);
      assert.equal(node(viewForm, element => element.props.type === 'submit').props.children, 'Reenviar confirmación');
      inputs[0].props.onChange({ target: { value: 'synthetic@example.test' } });
      await submit(view.render());
      const status = node(view.render(), element => element.props.role === 'status');
      assert.match(node(status, element => element.type === 'p').props.children, /^Si tu cuenta Beta está pendiente.*5 minutos desde la solicitud/);
    }
  }
  assert.deepEqual(calls, Array.from({ length: 8 }, () => ({
    type: 'signup', email: 'synthetic@example.test', options: { emailRedirectTo: authCallback },
  })));

  for (const [platform, mobile] of [['ios', { channel: 'lab' }], ['android', { channel: 'lab' }],
    ['ios', { channel: 'production' }], ['web', null]]) {
    harness.platform = platform;
    harness.mobile = mobile;
    const view = mount(AuthModal, { onClose() {}, initialMode: 'register' });
    assert.deepEqual(nodes(view.render(), element => element.type === 'input').map(field => field.props.name), ['email', 'password']);
  }
});

test('INT.1 keeps registration invitation-only on both native Betas and preserves web and Lab onboarding', async t => {
  const harness = localizedEntryHarness(t, 'es');
  restoreEntryProperty(t, harness, 'mobile');
  restoreEntryProperty(t, harness, 'platform');
  const { default: Entry } = await import(await moduleURL('../src/components/RegistrationEntry.tsx', {
    ...imports,
    '../lib/onbDraft.ts': new URL('../src/lib/onbDraft.ts', import.meta.url).href,
    './Registration': stub('export default () => null;'),
    './AuthModal': await moduleURL('../src/components/AuthModal.tsx'),
  }));
  for (const [platform, channel, closed] of [
    ['ios', 'beta', true], ['android', 'beta', true], ['web', null, false],
    ['ios', 'lab', false], ['android', 'lab', false],
  ]) {
    harness.platform = platform;
    harness.mobile = channel ? { channel } : null;
    assert.equal(mount(Entry, { onLogin() {} }).render().props.closedBeta, closed, platform);
  }
});

test('UX.4A shows the actual override independently of the energy mode and avoids stale claims', () => {
  const activeProfile = { ...profile, goal: 'Déficit', records: {}, targetStatus: 'ready',
    targetHistory: [{ version: 2, day: '2025-01-10', values: { calories: 2100, proteinG: 90 } }] };
  globalThis.__entryHarness.profileStore = { user: { id: profile.user_id }, activeProfile };
  const view = mount(ProfileView, {});
  const goals = () => node(view.render(), el => el.props.className === 'profile-main-goal');
  assert.match(markup(goals()), /Pérdida de peso.*meta manual/);
  node(goals(), e => e.props['aria-label'] === 'Editar objetivo energético').props.onClick();
  node(goals(), e => e.props.children === 'Superávit').props.onClick();
  assert.match(markup(goals()), /Aumento de peso.*meta manual/);
  assert.doesNotMatch(markup(goals()), /ajusta tu recomendación/);
  activeProfile.targetStatus = 'loading';
  assert.match(markup(goals()), /no disponible/);
  activeProfile.targetStatus = 'ready';
  activeProfile.targetHistory[0].values.calories = 0;
  assert.match(markup(goals()), /Revisá tu meta/);
  assert.equal(activeProfile.goal, 'Déficit');
});

test('UX.4A clear is draft-only, cancel restores stored targets, a revision change blocks submission', async () => {
  const { default: Targets } = await import(imports['./PersonalTargets']);
  const active = { ...profile, records: {}, targetStatus: 'ready',
    targetHistory: [{ version: 7, day: '2025-01-10', values: { calories: 2100, proteinG: 90 } }] };
  const view = mount(Targets, { profile: active, overview: true, language: 'es', save: () => assert.fail('unexpected write') });
  const select = text => node(view.render(), e => e.type === 'button' && e.props.children === text).props.onClick();
  select('Editar objetivos');
  select('Limpiar campos');
  assert.equal(nodes(view.render(), e => e.type === 'input' && e.props.value === '').length, 7);
  assert.match(markup(view.render()), /Borrador/);
  select('Cancelar');
  assert.match(markup(view.render()), /2100 kcal · Manual/);
  select('Editar objetivos');
  active.targetHistory[0].version++;
  assert.equal(node(view.render(), e => e.props.type === 'submit').props.disabled, true);
  await submit(view.render());
  assert.deepEqual(active.targetHistory[0].values, { calories: 2100, proteinG: 90 });
});

test('UX.4A a real local date and a versioned snapshot back the same weight dialog, pending changes lock it', () => {
  const today = new Date();
  const day = [today.getFullYear(), String(today.getMonth()+1).padStart(2,'0'), String(today.getDate()).padStart(2,'0')].join('-');
  let pending = true;
  const active = { ...profile, recordGeneration: 'owner-generation', records: {
    [day]: { dateStr: day, meals: [], workouts: [], version: 9, steps: 400, water: 200 },
  } };
  globalThis.__entryHarness.profileStore = { habitDrafts: { view: () => ({hasPendingChanges: pending}) } };
  const view = mount(ProfileWeight, { profile: active, language: 'en', disabled: false });
  const button = () => node(view.render(), e => e.type === 'button');
  assert.equal(button().props.disabled, true);
  pending = false;
  assert.equal(button().props.disabled, false);
  button().props.onClick();
  const initial = node(view.render(), e => e.props.initial).props.initial;
  assert.equal(initial.dateStr, day);
  assert.equal(initial.weight, undefined);
  assert.equal(initial.generation, 'owner-generation');
  active.records[day].version++;
  assert.equal(initial.version, 9);
  assert.equal(initial.water, 200);
});

test('UX.4B keeps a single closed disclosure with legacy setup and only current editable data in both languages', async () => {
  const { default: Preferences } = await import(await moduleURL('../src/components/RegistrationPreferences.tsx', preferenceImports));
  for (const language of ['es', 'en']) {
    const resource = { revision: 0, status: 'ready', values: {} };
    const view = () => mount(Preferences, { language, resource, beforeLeave: { current: null } });
    const legacy = view();
    const absent = legacy.render();
    assert.equal(absent.type, 'details');
    assert.equal(absent.props.open, undefined);
    assert.match(markup(absent), language === 'es' ? /Configurar preferencias/ : /Set up preferences/);
    node(absent, el => el.type === 'button').props.onClick();
    assert.equal(nodes(legacy.render(), el => el.props.className === 'preference-row').length, 5);
    resource.values = { frequency:'regular',sports:['gym'],diet:'any',barriers:['time'],pace:'steady',coach:['food'],reminders:false };
    const loaded = view().render();
    assert.match(markup(loaded), language === 'es' ? /Gimnasio/ : /Gym/);
    assert.match(markup(loaded), language === 'es' ? /Por ahora no/ : /Not right now/);
    assert.doesNotMatch(markup(loaded), /<input|<form|kg|undefined/);
    assert.equal(nodes(loaded, el => el.props['aria-haspopup'] === 'dialog').length, 5);
    resource.status = 'error';
    assert.match(markup(view().render()), language === 'es' ? /Reintentar/ : /Retry/);
    assert.doesNotMatch(markup(view().render()), /Gym|Gimnasio/);
  }
});

test('UX.4A sports refresh drops old progress while keeping a single operable trigger', () => {
  const harness = globalThis.__entryHarness;
  let reads = 0;
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' });
  harness.profileStore = { unsettledDates: [] };
  harness.sports = { status: 'ready', reload: async () => { reads++; }, goals: [{
    status: 'active', type: 'workout_sessions', activity: 'gym', id: 'gym', target: 3, startDate: today, endDate: today,
  }] };
  try {
    const view = mount(SportsGoals, { profile: { ...profile, records: {} }, language: 'es' });
    const trigger = () => node(view.render(), el => el.props.className === 'profile-sports');
    assert.match(markup(trigger()), /Gimnasio/);
    harness.sports.status = 'loading';
    assert.doesNotMatch(markup(trigger()), /Gimnasio/);
    assert.equal(trigger().props['aria-haspopup'], 'dialog');
    trigger().props.onClick();
    assert.equal(reads, 1);
    assert.equal(node(view.render(), e => e.props.resource === harness.sports).props.userId, profile.user_id);
  } finally { delete harness.sports; }
});

test('UX.4A.1 uses entitlement and catalog for one comparison, leaving prior goals accessible on Free', () => {
  const harness = globalThis.__entryHarness;
  let opened = 0;
  const catalog = ['free', 'pro', 'ultra'].map(plan => ({ plan, capabilities: { goals: plan !== 'free' } }));
  const entitlements = { ...catalog[0], catalog };
  harness.profileStore = { unsettledDates: [] };
  harness.sports = { status: 'ready', goals: [], reload: async () => {} };
  harness.profileCommercial = { resource: { status: 'ready', value: { entitlements } }, openPlans: () => { opened++; } };
  try {
    const view = mount(SportsGoals, { profile, language: 'es' });
    const read = () => markup(view.render());
    assert.match(read(), /Desde Pro/);
    assert.equal(opened, 0);
    let focused = false;
    node(view.render(), el => el.type === 'button' && el.props['aria-haspopup'] === 'dialog')
      .props.onClick({ currentTarget: { focus() { focused = true; } } });
    assert.equal(focused, true);
    assert.equal(opened, 1);
    assert.doesNotMatch(read(), /Ver mis objetivos/);
    harness.sports.goals = [{ status: 'active', startDate: '2999-01-01', endDate: '2999-01-07' }];
    assert.match(read(), /Ver mis objetivos/);
    harness.sports.goals = [];
    entitlements.catalog = catalog.filter(row => row.plan !== 'pro');
    assert.match(read(), /Desde Ultra/);
    for (const plan of catalog.slice(1)) {
      Object.assign(entitlements, plan);
      assert.doesNotMatch(read(), /Conocer|Desde Pro/);
      assert.equal(node(view.render(), el => el.props.className === 'profile-sports').props['aria-haspopup'], 'dialog');
    }
    assert.equal(opened, 1);
  } finally { delete harness.profileCommercial; delete harness.sports; }
});

async function preferenceDialog(t, request, language = 'es') {
  const { preferenceSession } = await import('../src/lib/personalPreferences.ts');
  const { default: Summary } = await import(imports['./RegistrationPreferences']);
  const session = preferenceSession('A', request);
  const beforeLeave = { current: null };
  function Host() {
    const resource = React.useSyncExternalStore(session.subscribe, session.snapshot);
    return React.createElement(Summary, { resource, language, beforeLeave });
  }
  const api = await renderSignOut(t, React.createElement(Host));
  await act(async () => session.snapshot().reload());
  const toast = globalThis.__entryHarness.toast;
  const previous = { remove: toast.remove, success: toast.success };
  const active = new Map([['undo','Undo'],['failure','Error'],['other','Success']]);
  const removed = [], notices = [];
  toast.remove = id => { removed.push(id); active.delete(id); };
  toast.success = (message, options) => { notices.push(options); active.set(options?.id, message); };
  t.after(() => Object.assign(toast, previous));
  const click = (selector, index=0) => api.click(document.querySelectorAll(selector)[index]);
  await click('summary');
  await click('.preference-row');
  return { ...api, select:click, active, removed, notices, beforeLeave };
}

test('UX.4B.1A · returning to the initial choice after a lost reply guards exit and requires a checked second save',async t=>{
  let response={owner:'A',conflict:false,initial:{diet:'omnivore'},overrides:{},revision:0,categoryRevisions:{}};
  let offline=false;
  const writes=[];
  const view=await preferenceDialog(t,async (_,cmd)=>{
    if(offline)throw Error('disconnected');
    if(cmd.op==='read')return response;
    writes.push(cmd);
    response={...response,overrides:{food:cmd.value},revision:cmd.revision+1,categoryRevisions:{food:cmd.revision+1}};
    if(writes.length===1)throw Error('lost reply');
    return response;
  });
  await view.select('[data-field=diet] button',1);
  await view.select('.entry-save');
  await view.select('[data-field=diet] button',0);
  const confirm=()=>document.querySelector('.entry-save');
  assert.equal(confirm().disabled,false);
  assert.equal(confirm().textContent,'Verificar');
  const unload=new window.Event('beforeunload',{cancelable:true});
  assert.equal(window.dispatchEvent(unload),false);
  await view.select('.entry-cancel');
  assert.match(view.dialog().textContent,/Cerrar sin verificar/);
  await view.click(view.buttons()[0]);
  let left=false;
  await act(async()=>view.beforeLeave.current(()=>{left=true;}));
  assert.match(view.dialog().textContent,/Cerrar sin verificar/);
  await view.escape();
  assert.equal(left,false);
  offline=true;
  await view.select('.entry-save');
  assert.equal(confirm().textContent,'Verificar');
  assert.equal(writes.length,1);
  assert.equal(view.active.size,3);
  offline=false;
  await view.select('.entry-save');
  assert.match(document.querySelector('.preference-alert').textContent,/Vegetariana/);
  assert.equal(document.querySelector('[data-field=diet] button[aria-pressed=true]').textContent,'Omnívora');
  assert.equal(confirm().textContent,'Guardar');
  assert.equal(writes.length,1);
  await view.select('.entry-save');
  assert.deepEqual(writes.map(c=>[c.revision,c.value.diet]),[[0,'vegetarian'],[1,'omnivore']]);
  assert.equal(document.querySelector('.preference-editor'),null);
});

test('UX.4B.1A · a failed send followed by the original selection checks without posting or declaring success',async t=>{
  let writes=0;
  const view=await preferenceDialog(t,async (_,cmd)=>{
    if(cmd.op==='read')return {owner:'A',conflict:false,initial:{diet:'omnivore'},overrides:{},revision:0,categoryRevisions:{}};
    writes++;
    throw Error('offline');
  },'en');
  await view.select('[data-field=diet] button',1);
  await view.select('.entry-save');
  await view.select('[data-field=diet] button',0);
  await view.select('.entry-save');
  assert.equal(document.querySelector('.entry-save').disabled,true);
  assert.match(document.querySelector('.preference-alert').textContent,/matches what/);
  assert.equal(writes,1);
  assert.equal(view.active.size,3);
  await view.select('.entry-cancel');
  assert.equal(view.dialog(),null);
  assert.equal(document.querySelector('.preference-editor'),null);
});

test('UX.4B.1A · reopening the same or another category removes only the last preferences success immediately', async t=>{
  let response={owner:'A',conflict:false,initial:{diet:'omnivore'},overrides:{},revision:0,categoryRevisions:{}};
  const view=await preferenceDialog(t,async (_,cmd)=>{
    if(cmd.op==='read')return response;
    response={...response,overrides:{food:cmd.value},revision:cmd.revision+1,categoryRevisions:{food:cmd.revision+1}};
    return response;
  });
  for(const target of [0,1]){
    await view.select('[data-field=diet] button',1-target);
    await view.select('.entry-save');
    const success=[...view.active].find(([,msg])=>msg==='Preferencias guardadas');
    assert.ok(success?.[0]);
    assert.equal(view.notices.at(-1).style.pointerEvents,'none');
    await view.select('.preference-row',target);
    assert.equal(view.removed.at(-1),success[0]);
    assert.deepEqual([...view.active.keys()],['undo','failure','other']);
    assert.ok(document.querySelector('.preference-editor'));
  }
});
