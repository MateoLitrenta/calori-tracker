import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { buildCoachCard } from '../src/utils/coachPresentation.ts';
import { buildCoachContext } from '../src/utils/coachContext.ts';
import { CoachConversationStore } from '../src/lib/coachConversation.ts';
import apiHandler from '../api/ai/chat.ts';
import { authorizedAIHandler } from './fixtures/ai-auth-mock.mjs';
import { installDictationDevice, replaceDictationGlobal } from './fixtures/coach-dictation.mjs';
const chatHandler = authorizedAIHandler(apiHandler);

const stub = code => `data:text/javascript,${encodeURIComponent(code)}`;
const profile = { id: 'profile-a', user_id: 'user-a', name: 'Ana', age: 32,
  sex: 'Femenino', height: 167.5, weight: 63.2, activity: 'Moderado', goal: 'Mantenimiento', records: {} };
globalThis.__chatViewHarness = { profile };
const withoutIcons = source => source.replace(/import\s+\{([^}]+)\}\s+from ['"]@phosphor-icons\/react['"];?/g, (_, names) =>
  names.split(',').map(name => name.trim()).filter(Boolean).map(name => `const ${name} = () => null;`).join('\n'));
async function presentationComponent(component, dependencies = {}) {
  const file = new URL(`../src/components/${component}.tsx`, import.meta.url);
  const source = withoutIcons(await readFile(file, 'utf8')).replace(/import ['"][^'"]+\.css['"];?/g, '');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2023,
  } }).outputText.replace(/from ["']([^"']+)["']/g, (_, specifier) => {
    const target = dependencies[specifier] ?? (specifier.startsWith('.')
      ? new URL(specifier.endsWith('.ts') ? specifier : specifier + '.ts', file).href : import.meta.resolve(specifier));
    return `from ${JSON.stringify(target)}`;
  });
  return 'data:text/javascript;base64,' + Buffer.from(compiled).toString('base64');
}
const mealMacroReadout = await presentationComponent('MealMacroReadout');
const imports = {
  './CommercialNotice.tsx': stub('export default () => null;'),
  '../lib/commercialExperience.ts': stub('export * from ' +
    JSON.stringify(new URL('../src/lib/commercialExperience.ts', import.meta.url).href) +
    '; export const useCommercialExperience = () => null;'),
  './CoachInsightCard': await presentationComponent('CoachInsightCard'),
  './CoachRecordContent': await presentationComponent('CoachRecordContent', { './MealMacroReadout': mealMacroReadout }),
  './MealMacroFields': await presentationComponent('MealMacroFields'),
  './CoachGoalConfirmation': stub('export default () => null;'),
  './CoachGoalDecisionCard': stub('export const goalDecisionLabels = {}; export default () => null;'),
  './CoachGoalsPanel': stub('export default () => null;'),
  './CoachGoalCard': stub('export const CoachGoalCards = () => null;'),
  '../hooks/useCoachGoals': stub('export const useCoachGoals = () => ({status:"ready",goals:[],hasMore:false,reload:async()=>{}});'),
  '../services/coachGoals': stub('export const confirmCoachGoal = () => { throw new Error("Goal confirmation uses its dedicated integration harness"); };'),
  react: stub(`export const useState = (...args) => globalThis.__chatViewHarness.hooks.useState(...args);
    export const useRef = (...args) => globalThis.__chatViewHarness.hooks.useRef(...args);
    export const useCallback = callback => callback;
    export const useMemo = callback => callback();
    export const useSyncExternalStore = (_subscribe, getSnapshot) => getSnapshot();
    export const useId = () => 'test-photo-options';
    export const useEffect = (...args) => globalThis.__chatViewHarness.hooks.useEffect(...args);
    export const useLayoutEffect = (...args) => globalThis.__chatViewHarness.hooks.useEffect(...args);`),
  '../hooks/useAppStore': stub(`export const useAppStore = () => ({
    user: { id: 'user-a' }, activeProfile: globalThis.__chatViewHarness.profile,
    coachConversations: globalThis.__chatViewHarness.coachConversations,
    avatarRevision: 0, updateRecord: (...args) => globalThis.__chatViewHarness.updateRecord?.(...args) ?? true
  });`),
  '../services/aiService': stub(`export * from ${JSON.stringify(new URL('../src/services/aiService.ts', import.meta.url).href)};
    export const generateAIResponse = (...args) => globalThis.__chatViewHarness.generateAIResponse(...args);
    export const transcribeAudio = (...args) => globalThis.__chatViewHarness.transcribeAudio(...args);`),
  '../lib/mobileEnvironment.ts': stub('export const isNativePlatform = () => globalThis.__chatViewHarness.isNative === true;'),
  '../lib/nativePhoto.ts': stub('export const pickNativePhoto = (...args) => globalThis.__chatViewHarness.pickNativePhoto(...args);'),
  './UserAvatar': stub('export default () => null;'),
  'react-hot-toast': stub('export default { error(message) { globalThis.__chatViewHarness.reportError?.(message); }, success() {} };'),
};
const source = withoutIcons(await readFile(new URL('../src/components/ChatView.tsx', import.meta.url), 'utf8'))
  .replace(/import ['"][^'"]+\.css['"];?/g, '');
const code = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2023,
} }).outputText.replace(/from ["']([^"']+)["']/g, (_, specifier) => {
  const target = imports[specifier] || (specifier.startsWith('../')
    ? new URL(`../src/${specifier.slice(3)}${specifier.endsWith('.ts') ? '' : '.ts'}`, import.meta.url).href : import.meta.resolve(specifier));
  return `from ${JSON.stringify(target)}`;
});
const { default: ChatView } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

function mount(component, props) {
  let cursor = 0;
  const slots = [];
  let effects = [];
  const hooks = {
    useState(value) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof value === 'function' ? value() : value;
      return [slots[index], next => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }];
    },
    useEffect(callback, deps) { effects.push({ callback, deps }); },
    useRef(value) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: value };
      return slots[index];
    },
  };
  return {
    updateProps(next) { props = { ...props, ...next }; },
    render() { cursor = 0; effects = []; globalThis.__chatViewHarness.hooks = hooks; return component(props); },
    flushAnchor() { effects.find(effect => Array.isArray(effect.deps?.[0]) && typeof effect.deps.at(-1) === 'string')?.callback(); },
  };
}
function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, predicate));
  if (!React.isValidElement(tree)) return [];
  return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props.children, predicate)];
}
const hasClass = (element, name) => element.props.className?.split(' ').includes(name);
function conversation(messages = [], language = 'es') {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key),
  };
  // One authenticated session owns its conversations; persistence happens when
  // the real controller publishes messages, not when the fake view flushes effects.
  globalThis.__chatViewHarness.coachConversations = new CoachConversationStore(() => globalThis.__chatViewHarness.profile);
  globalThis.__chatViewHarness.coachConversations.resetOwner('user-a');
  const outer = mount(ChatView, { scrollContainer: { current: null }, language }).render();
  storage.set(`calori:assistant:messages:user-a:${outer.props.today}`, JSON.stringify(messages));
  storage.set('calori:assistant:messages:user-a:migrated', outer.props.today);
  return mount(outer.type, outer.props);
}
const render = (messages = []) => conversation(messages).render();

function dictationFixture(t, language = 'es') {
  const replace = (object, name, value) => replaceDictationGlobal(t, object, name, value);
  replace(globalThis, 'window', new EventTarget());
  replace(globalThis, 'document', Object.assign(new EventTarget(), { visibilityState: 'visible', hidden: false }));
  replace(globalThis, 'requestAnimationFrame', cb => { cb(); return 1; });
  const { device, tracks, recorders } = installDictationDevice(t);
  const transcripts = [], languages = [], errors = [];
  device.transcript = async () => 'Texto sintético';
  replace(globalThis.__chatViewHarness, 'reportError', text => errors.push(text));
  replace(globalThis.__chatViewHarness, 'transcribeAudio', (attachment, selectedLanguage) => {
    transcripts.push(attachment);
    languages.push(selectedLanguage);
    return device.transcript();
  });
  const view = conversation([], language);
  const find = predicate => nodes(view.render(), predicate)[0];
  const mic = () => find(el => el.props['aria-label'] === (language === 'en' ? 'Start voice dictation' : 'Iniciar dictado por voz'));
  const editor = () => find(el => el.type === 'textarea');
  editor().props.onChange({ target: { value: 'Borrador sintético' } });
  return { device, recorders, tracks, transcripts, languages, errors, find, mic, editor };
}

test('canceling an active take releases the input, discards bytes, and preserves the draft', async t => {
  const { recorders, tracks, transcripts, errors, mic, editor, find } = dictationFixture(t);
  await mic().props.onClick();
  recorders[0].chunk();
  const cancel = find(element => hasClass(element, 'chat-cancel-dictation')).props.onClick;
  cancel(); cancel();
  await new Promise(setImmediate);
  assert.equal(tracks[0].readyState, 'ended');
  assert.equal(transcripts.length, 0);
  assert.equal(errors.length, 0);
  assert.equal(mic().props.disabled, false);
  assert.equal(editor().props.value, 'Borrador sintético');
});

test('leaving the page discards a pending transcript and frees the next take', async t => {
  const { recorders, tracks, mic, editor, find } = dictationFixture(t);
  let complete, context, started;
  const dispatched = new Promise(resolve => { started = resolve; });
  replaceDictationGlobal(t, globalThis.__chatViewHarness, 'transcribeAudio', (_audio, _language, request) => {
    context = request;
    started();
    return new Promise(resolve => { complete = resolve; });
  });
  await mic().props.onClick();
  recorders[0].chunk();
  find(element => hasClass(element, 'chat-finish-dictation')).props.onClick();
  await dispatched;
  assert.equal(context.expectedOwner, 'user-a');
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(tracks[0].readyState, 'ended');
  assert.equal(context.signal.aborted, true);
  await mic().props.onClick();
  complete('Texto tardío del primer intento');
  await new Promise(setImmediate);
  assert.equal(editor().props.value, 'Borrador sintético');
  assert.ok(find(element => hasClass(element, 'chat-finish-dictation')));
  find(element => hasClass(element, 'chat-cancel-dictation')).props.onClick();
});

test('dictation rejects an unsolicited stop with partial bytes and can immediately start again', async t => {
  const { recorders, tracks, transcripts, errors, mic, editor } = dictationFixture(t);
  await mic().props.onClick();
  const first = recorders[0];
  first.chunk();
  first.state = 'inactive';
  await first.onstop();
  await new Promise(setImmediate);
  assert.equal(transcripts.length, 0);
  assert.equal(errors.length, 1);
  assert.equal(tracks[0].readyState, 'ended');
  assert.equal(mic().props.disabled, false);
  assert.equal(editor().props.value, 'Borrador sintético');
});

test('dictation releases after a recorder error even when an inactive device never dispatches stop', async t => {
  const { recorders, tracks, transcripts, errors, mic } = dictationFixture(t);
  await mic().props.onClick();
  const first = recorders[0];
  first.state = 'inactive';
  first.onerror(new Event('error'));
  try {
    assert.equal(mic().props.disabled, false);
    assert.equal(tracks[0].readyState, 'ended');
    assert.equal(errors.length, 1);
    assert.equal(transcripts.length, 0);
  } finally { await first.onstop?.(); }
});

test('dictation releases a disconnected input once and ignores late events from the previous device', async t => {
  const { recorders, tracks, transcripts, errors, mic, find } = dictationFixture(t);
  await mic().props.onClick();
  const previous = recorders[0];
  previous.chunk();
  const lateStop = previous.onstop;
  tracks[0].readyState = 'ended';
  tracks[0].dispatchEvent(new Event('ended'));
  assert.equal(mic().props.disabled, false);
  await mic().props.onClick();
  await lateStop();
  assert.equal(recorders.length, 2);
  assert.equal(tracks[1].readyState, 'live');
  assert.equal(mic().props.disabled, true);
  assert.equal(errors.length, 1);
  find(el => el.type === 'button' && el.props.children === 'Cancelar').props.onClick();
  await new Promise(setImmediate);
  assert.equal(tracks[1].readyState, 'ended');
  assert.equal(transcripts.length, 0);
});

test('dictation chooses supported MP4, appends a single transcript on explicit finish and never sends the chat', async t => {
  const { device, recorders, tracks, transcripts, mic, editor, find } = dictationFixture(t);
  device.supported = ['audio/mp4'];
  const start = mic().props.onClick;
  await Promise.all([start(), start()]);
  assert.equal(device.reads, 1);
  const capture = recorders[0];
  // Recorders may reset their own MIME when they become inactive. The final
  // nonempty data event describes the actual bytes that are being uploaded.
  assert.equal(capture.mimeType, 'audio/mp4');
  capture.chunk();
  capture.mimeType = '';
  const finish = find(el => hasClass(el, 'chat-finish-dictation')).props.onClick;
  finish(); finish();
  await new Promise(setImmediate);
  assert.equal(tracks[0].readyState, 'ended');
  assert.deepEqual(transcripts.map(({ kind, mimeType }) => [kind, mimeType]), [['audio', 'audio/mp4']]);
  assert.equal(editor().props.value, 'Borrador sintético Texto sintético');
  assert.equal(mic().props.disabled, false);
  assert.equal(find(el => el.props['data-coach-message-id']), undefined);
});

test('English dictation passes the selected language and appends the original transcript without translating or sending it', async t => {
  const { device, recorders, transcripts, languages, mic, editor, find } = dictationFixture(t, 'en');
  device.transcript = async () => 'Comí una manzana y tomé agua.';
  await mic().props.onClick();
  recorders[0].chunk();
  find(element => hasClass(element, 'chat-finish-dictation')).props.onClick();
  await new Promise(setImmediate);
  assert.equal(transcripts.length, 1);
  assert.deepEqual(languages, ['en']);
  assert.equal(editor().props.value, 'Borrador sintético Comí una manzana y tomé agua.');
  assert.equal(find(element => element.props['data-coach-message-id']), undefined);
});

test('dictation discards a late permission grant after the page was hidden, including when visible again', async t => {
  const { device, recorders, tracks, transcripts, errors, mic, editor } = dictationFixture(t);
  let grant;
  device.permissionGate = new Promise(resolve => { grant = resolve; });
  const pending = mic().props.onClick();
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(errors.length, 0);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  grant();
  await pending;
  assert.equal(recorders.length, 0);
  assert.equal(tracks[0].readyState, 'ended');
  assert.equal(transcripts.length, 0);
  assert.equal(errors.length, 1);
  assert.equal(mic().props.disabled, false);
  assert.equal(editor().props.value, 'Borrador sintético');
});

test('dictation finalizes the valid take once at the existing sixty-second limit', async t => {
  const { recorders, tracks, transcripts, mic, editor } = dictationFixture(t);
  let atLimit;
  const schedule = globalThis.setTimeout;
  replaceDictationGlobal(t, globalThis, 'setTimeout', (callback, ms, ...args) => {
    if (ms === 60_000) atLimit = callback;
    return schedule(callback, ms, ...args);
  });
  await mic().props.onClick();
  recorders[0].chunk();
  assert.equal(typeof atLimit, 'function');
  atLimit(); atLimit();
  await new Promise(setImmediate);
  assert.equal(transcripts.length, 1);
  assert.equal(tracks[0].readyState, 'ended');
  assert.equal(editor().props.value, 'Borrador sintético Texto sintético');
});

test('dictation discards an active take on hiding the document, preserving the draft', async t => {
  const { recorders, tracks, transcripts, errors, mic, editor } = dictationFixture(t);
  await mic().props.onClick();
  recorders[0].chunk();
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  await new Promise(setImmediate);
  assert.equal(tracks[0].readyState, 'ended');
  assert.equal(transcripts.length, 0);
  assert.equal(errors.length, 0);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(errors.length, 1);
  assert.equal(mic().props.disabled, false);
  assert.equal(editor().props.value, 'Borrador sintético');
});

for (const [name, fragment] of [['NotAllowedError', /permiso/i], ['NotFoundError', /encontr/i], ['NotReadableError', /disponible|ocupado/i]]) {
  test('dictation reports ' + name + ' and retains the draft for retry', async t => {
    const { device, transcripts, errors, mic, editor } = dictationFixture(t);
    device.permissionError = name;
    await mic().props.onClick();
    assert.match(errors[0], fragment);
    assert.equal(transcripts.length, 0);
    assert.equal(mic().props.disabled, false);
    assert.equal(editor().props.value, 'Borrador sintético');
  });
}

for (const [issue, fragment] of [['empty', /vacía/i], ['size', /3 MB/], ['encoding', /vacío/i],
  ['file-read', /leer el audio/i], ['file-abort', /leer el audio/i], ['start', /formato/i], ['format', /formato/i]]) {
  test('dictation rejects ' + issue + ' locally and releases the input', async t => {
    const { device, recorders, tracks, transcripts, errors, mic, editor, find } = dictationFixture(t);
    if (issue === 'format') device.supported = [];
    if (issue === 'encoding') device.encoded = '';
    if (issue === 'file-read') device.fileEvent = 'error';
    if (issue === 'file-abort') device.fileEvent = 'abort';
    if (issue === 'start') device.failStart = true;
    await mic().props.onClick();
    if (mic().props.disabled) {
      recorders[0].chunk(issue === 'empty' ? 0 : issue === 'size' ? 3 * 1024 * 1024 + 1 : 1);
      find(el => hasClass(el, 'chat-finish-dictation')).props.onClick();
    }
    await new Promise(setImmediate);
    assert.match(errors[0], fragment);
    assert.equal(tracks[0].readyState, 'ended');
    assert.equal(mic().props.disabled, false);
    assert.equal(transcripts.length, 0);
    assert.equal(editor().props.value, 'Borrador sintético');
  });
}

test('Coach empty state contains at most three suggestions and disappears with stored messages', () => {
  const empty = render();
  const emptyState = nodes(empty, element => hasClass(element, 'chat-empty'))[0];
  assert.ok(emptyState);
  assert.match(renderToStaticMarkup(emptyState), /Preguntas sugeridas/);
  assert.equal(nodes(empty, element => hasClass(element, 'chat-proactive')).length, 1);
  const suggestions = nodes(emptyState, element => hasClass(element, 'chat-empty-suggestions'))[0];
  assert.ok(suggestions);
  const buttons = nodes(suggestions, element => element.type === 'button');
  assert.ok(buttons.length > 0 && buttons.length <= 3);
  const questions = buttons.map(button => button.props.children[0]);
  assert.ok(questions.every(question => typeof question === 'string' && question.trim().length > 0));
  assert.equal(new Set(questions).size, buttons.length);
  const conversation = render([
    { id: 'user-message', role: 'user', text: '¿Cómo estuvo mi día?' },
    { id: 'coach-message', role: 'bot', text: 'Revisemos tus registros de hoy.' },
  ]);
  assert.equal(nodes(conversation, element => hasClass(element, 'chat-empty')).length, 0);
  const observation = nodes(conversation, element => hasClass(element, 'chat-proactive'))[0];
  assert.equal(nodes(observation, element => element.type === 'details')[0].props.open, false);
  const shortcuts = nodes(conversation, element => hasClass(element, 'chat-composer-suggestions'))[0];
  assert.equal(shortcuts.type, 'details');
  const markup = renderToStaticMarkup(conversation);
  assert.match(markup, /¿Cómo estuvo mi día\?/);
  assert.match(markup, /Revisemos tus registros de hoy\./);
  assert.equal(nodes(conversation, element => hasClass(element, 'chat-message-new')).length, 0);
});

test('ordinary turns identify the author and preserve the complete Markdown document', () => {
  const text = '## Mi lectura\n\n**Resumen** de registros.\n\n- Un registro\n- Otro registro\n\n[Referencia](https://example.test/datos)';
  const screen = render([{ id:'consulta', role:'user', text:'Consulta de prueba' }, { id:'respuesta', role:'bot', text }]);
  const turns = nodes(screen, el => el.props['data-coach-message-id']);
  assert.deepEqual(turns.map(el => [el.props.role, el.props['aria-label']]), [['group','Vos'],['group','Coach']]);
  const markdown = nodes(turns[1], el => hasClass(el,'chat-markdown'))[0];
  assert.ok(markdown);
  const markup = renderToStaticMarkup(markdown);
  assert.match(markup, /<h2>Mi lectura<\/h2>/);
  assert.match(markup, /<strong>Resumen<\/strong> de registros\./);
  assert.match(markup, /<li>Un registro<\/li>\s*<li>Otro registro<\/li>/);
  assert.match(markup, /href="https:\/\/example.test\/datos">Referencia<\/a>/);
});

test('a previously selected date with no messages stays read-only and cannot offer today’s welcome', () => {
  const view = conversation();
  view.updateProps({ dateStr: '2001-01-02' });
  const past = view.render();
  const html = renderToStaticMarkup(past);
  assert.equal(past.props['data-welcome'], false);
  assert.match(html, /No hay mensajes en esta conversación/);
  assert.match(html, /Solo lectura/);
  assert.match(html, /Volver a hoy/);
  assert.equal(nodes(past, el => hasClass(el, 'chat-composer') || hasClass(el, 'chat-empty-suggestions')).length, 0);
});

test('the full suggestion names its button once and is sent exactly once', async t => {
  const previous = globalThis.__chatViewHarness.generateAIResponse;
  t.after(() => { globalThis.__chatViewHarness.generateAIResponse = previous; });
  const calls = [];
  globalThis.__chatViewHarness.generateAIResponse = async history => {
    calls.push(history);
    return { reply: 'Respuesta sintética.', actions: [], presentation: 'none' };
  };
  const view = conversation();
  const suggestion = nodes(view.render(), e => hasClass(e, 'chat-suggestion'))[0];
  const question = '¿Cómo puedo empezar a registrar mis comidas sin complicarme?';
  assert.equal(suggestion.props.children[0], question);
  assert.equal(suggestion.props.title, undefined);
  assert.equal(suggestion.props['aria-description'], undefined);
  await suggestion.props.onClick();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].at(-1).text, question);
});

test('opening Coach is deterministic; only an explicit observation click sends its reference and relevant evidence', async t => {
  const previous = globalThis.__chatViewHarness.generateAIResponse;
  t.after(() => { globalThis.__chatViewHarness.generateAIResponse = previous; });
  const calls = [];
  globalThis.__chatViewHarness.generateAIResponse = async (...args) => {
    calls.push(args); return { reply: 'Revisemos tus registros disponibles.', actions: [], presentation: 'none' };
  };
  const view = conversation();
  const get = predicate => nodes(view.render(), predicate)[0];
  view.render(); view.render();
  assert.equal(calls.length, 0);
  assert.equal(nodes(view.render(), e => hasClass(e, 'chat-proactive')).length, 1);
  await get(e => hasClass(e, 'chat-proactive-action')).props.onClick();
  assert.equal(calls.length, 1);
  assert.match(calls[0][5], /^proactive-v1-/);
  assert.deepEqual(calls[0][4], buildCoachContext(profile, calls[0][2]));
  assert.equal(nodes(view.render(), e => e.type === 'details')[0].props.open, false);
  for (const text of ['¿Por qué me sugerís eso?', '¿Qué puedo cenar hoy?']) {
    get(e => e.type === 'textarea').props.onChange({ target: { value: text } });
    get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
    await new Promise(setImmediate);
  }
  assert.equal(calls.length, 3);
  assert.equal(calls[1][5], calls[0][5]);
  assert.equal(calls[2][5], undefined);
});

test('observation and suggestions refresh with records and cannot display a different account profile', t => {
  const original = globalThis.__chatViewHarness.profile;
  t.after(() => { globalThis.__chatViewHarness.profile = original; });
  const date = new Date().toLocaleDateString('en-CA');
  const view = conversation();
  const opening = renderToStaticMarkup(view.render());
  globalThis.__chatViewHarness.profile = { ...profile, records: { [date]: { meals: [], workouts: [
    { activity: 'Fútbol', duration: 60, calories: 400 }, { activity: 'Gimnasio', duration: 40, calories: 200 },
  ], steps: 0, water: 0 } } };
  view.updateProps({ activeProfile: globalThis.__chatViewHarness.profile });
  const updated = renderToStaticMarkup(view.render());
  assert.notEqual(updated, opening);
  assert.match(updated, /Fútbol/); assert.match(updated, /Gimnasio/);
  globalThis.__chatViewHarness.profile = { ...profile, user_id: 'other-account', records: {} };
  view.updateProps({ activeProfile: globalThis.__chatViewHarness.profile });
  assert.equal(nodes(view.render(), e => hasClass(e, 'chat-proactive')).length, 0);
  assert.equal(nodes(view.render(), e => hasClass(e, 'chat-suggestion')).length, 0);
  assert.match(renderToStaticMarkup(view.render()), /Cargando tus registros/);
});

test('only new interaction messages animate, while confirmation still edits and persists after approval', async () => {
  const view = conversation([{ id: 'stored-message', role: 'bot', text: 'Mensaje anterior.' }]);
  const get = predicate => nodes(view.render(), predicate)[0];
  let finish;
  const saved = [];
  const today = new Date().toLocaleDateString('en-CA');
  globalThis.__chatViewHarness.generateAIResponse = () => new Promise(resolve => { finish = resolve; });
  globalThis.__chatViewHarness.updateRecord = async (...args) => { saved.push(args); return true; };
  get(element => element.type === 'textarea' && element.props['aria-label'] === 'Mensaje para Coach')
    .props.onChange({ target: { value: 'Comí una manzana.' } });
  get(element => element.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(nodes(view.render(), element => hasClass(element, 'chat-message-new')).length, 1);
  const typing = get(element => element.props['aria-label'] === 'Coach está respondiendo');
  assert.equal(nodes(typing, element => hasClass(element, 'chat-typing-dot')).length, 3);
  assert.equal(saved.length, 0);
  finish({ presentation: 'today_summary', reply: 'Revisá esta estimación.', actions: [{ type: 'add_meal', estimated: true,
    payload: { dateStr: today, name: 'Manzana', type: 'Snack', calories: 80, time: '12:30' } }] });
  await new Promise(setImmediate);
  assert.equal(nodes(view.render(), element => hasClass(element, 'chat-message-new')).length, 2);
  assert.ok(get(element => hasClass(element, 'chat-confirmation')));
  assert.equal(nodes(view.render(), element => element.type.name === 'CoachInsightCard').length, 0);
  assert.equal(saved.length, 0);
  get(element => element.type === 'button' && element.props.children === 'Editar').props.onClick();
  assert.ok(get(element => hasClass(element, 'chat-proposal-edit')));
  get(element => element.type === 'input' && element.props.value === '80').props.onChange({ target: { value: '90' } });
  await get(element => element.type === 'button' && element.props.children === 'Confirmar').props.onClick();
  assert.equal(saved.length, 1);
  assert.equal(saved[0][1].meals.at(-1).calories, 90);
  assert.equal(nodes(view.render(), element => hasClass(element, 'chat-confirmation')).length, 0);
  assert.match(renderToStaticMarkup(view.render()), /Registrado hoy/);
});

test('failed Coach confirmation retains the proposal and reuses the same meal/workout IDs and snapshot', async t => {
  const original = globalThis.__chatViewHarness.profile;
  t.after(() => { globalThis.__chatViewHarness.profile = original; });
  const today = new Date().toLocaleDateString('en-CA');
  const base = { dateStr: today, date: new Date(), meals: [], workouts: [], steps: 0, water: 0, version: '1', generation: 'generation-one' };
  globalThis.__chatViewHarness.profile = { ...profile, recordGeneration: 'generation-one', records: { [today]: base } };
  const actions = [
    { type: 'add_meal', estimated: false, payload: { name: 'Comida\ncon detalles', type: 'Almuerzo', calories: 400, time: '12:00', details: 'Texto largo\n'.repeat(30), dateStr: today } },
    { type: 'add_workout', estimated: false, payload: { activity: 'Caminata', duration: 30, calories: 150, time: '15:00', details: '', dateStr: today } },
  ];
  const saved = []; globalThis.__chatViewHarness.generateAIResponse = async () => ({ reply: 'Revisá la propuesta.', actions });
  globalThis.__chatViewHarness.updateRecord = async (date, record) => { saved.push({ date, record: structuredClone(record) }); return saved.length > 1; };
  const view = conversation(), get = predicate => nodes(view.render(), predicate)[0];
  get(element => element.type === 'textarea' && element.props['aria-label'] === 'Mensaje para Coach').props.onChange({ target: { value: 'Registrar comida y entrenamiento.' } });
  get(element => element.type === 'form').props.onSubmit({ preventDefault() {} }); await new Promise(setImmediate);
  await get(element => element.type === 'button' && element.props.children === 'Confirmar').props.onClick();
  assert.equal(saved.length, 1); assert.ok(get(element => hasClass(element, 'chat-confirmation')));
  assert.doesNotMatch(renderToStaticMarkup(view.render()), /Registrado hoy/);
  await get(element => element.type === 'button' && element.props.children === 'Confirmar').props.onClick();
  assert.equal(saved.length, 2); assert.deepEqual(saved[0], saved[1]);
  assert.equal(saved[1].record.meals.length, 1); assert.equal(saved[1].record.workouts.length, 1);
  assert.equal(saved[1].record.meals[0].details, actions[0].payload.details);
  assert.equal(nodes(view.render(), element => hasClass(element, 'chat-confirmation')).length, 0);
  assert.match(renderToStaticMarkup(view.render()), /Registrado hoy/);
});

test('Coach conflict review preserves another device entries and never duplicates its recovered stable ID', async t => {
  const original = globalThis.__chatViewHarness.profile, previousWindow = globalThis.window;
  t.after(() => { globalThis.__chatViewHarness.profile = original; globalThis.window = previousWindow; });
  const today = new Date().toLocaleDateString('en-CA');
  const base = { dateStr: today, date: new Date(), meals: [], workouts: [], steps: 0, water: 0, version: '1', generation: 'generation-one' };
  globalThis.__chatViewHarness.profile = { ...profile, recordGeneration: 'generation-one', records: { [today]: base } };
  const actions = [{ type: 'add_meal', estimated: false, payload: { name: 'Sopa de verduras', type: 'Almuerzo', calories: 400, time: '12:00', dateStr: today } }];
  const saved = []; globalThis.__chatViewHarness.generateAIResponse = async () => ({ reply: 'Revisá la propuesta.', actions });
  globalThis.__chatViewHarness.updateRecord = async (date, record) => { saved.push({ date, record: structuredClone(record) }); return saved.length > 1; };
  const view = conversation(), get = predicate => nodes(view.render(), predicate)[0];
  get(element => element.type === 'textarea' && element.props['aria-label'] === 'Mensaje para Coach').props.onChange({ target: { value: 'Registrar comida.' } });
  get(element => element.type === 'form').props.onSubmit({ preventDefault() {} }); await new Promise(setImmediate);
  await get(element => element.type === 'button' && element.props.children === 'Confirmar').props.onClick();
  const recovered = saved[0].record.meals[0], remote = { id: 'remote-meal', name: 'Otra comida', type: 'Cena', calories: 200 };
  globalThis.__chatViewHarness.profile.records = { [today]: { ...base, version: '2', meals: [remote, recovered] } };
  let prompts = 0; globalThis.window = { confirm: () => { prompts++; return false; } };
  await get(element => element.type === 'button' && element.props.children === 'Confirmar').props.onClick();
  assert.equal(saved.length, 1); assert.ok(get(element => hasClass(element, 'chat-confirmation')));
  globalThis.window.confirm = () => { prompts++; return true; };
  await get(element => element.type === 'button' && element.props.children === 'Confirmar').props.onClick();
  assert.equal(prompts, 2); assert.equal(saved.length, 2); assert.equal(saved[1].record.version, '2');
  assert.deepEqual(saved[1].record.meals, [remote, recovered]);
});

test('Coach keeps header, accessible message area and composer in layout order', () => {
  const tree = render();
  const layout = React.Children.toArray(tree.props.children).filter(child => React.isValidElement(child));
  const header = layout.findIndex(element => element.type === 'header' && hasClass(element, 'chat-heading'));
  const messages = layout.findIndex(element => hasClass(element, 'chat-messages'));
  const composer = layout.findIndex(element => element.type === 'footer' && hasClass(element, 'chat-composer'));
  assert.ok(header >= 0 && messages > header && composer > messages);
  assert.equal(layout[messages].props.role, 'log');
  assert.equal(layout[messages].props['aria-label'], 'Conversación con Coach');
  for (const label of ['Historial', 'Nueva conversación', 'Adjuntar foto de comida',
    'Iniciar dictado por voz', 'Enviar mensaje']) {
    assert.equal(nodes(tree, element => element.type === 'button' && element.props['aria-label'] === label).length, 1);
  }
  const textarea = nodes(layout[composer], element => element.type === 'textarea')[0];
  assert.ok(textarea);
  assert.ok(textarea.props['aria-label']);
});

test('Coach photo menu only exposes its choices while open and keeps the supported gallery types', () => {
  const view = conversation();
  const get = predicate => nodes(view.render(), predicate)[0];
  const trigger = () => get(el => el.props['aria-label'] === 'Adjuntar foto de comida');
  const menu = () => get(el => el.props.role === 'menu');

  assert.equal(trigger().props['aria-controls'], menu().props.id);
  assert.equal(trigger().props['aria-expanded'], false);
  assert.equal(menu().props.inert, true);
  assert.equal(menu().props['aria-hidden'], true);
  trigger().props.onClick();
  assert.equal(trigger().props['aria-expanded'], true);
  assert.equal(menu().props.inert, false);
  assert.equal(menu().props['aria-hidden'], false);
  assert.equal(nodes(menu(), el => el.props.role === 'menuitem').length, 2);
  assert.equal(get(el => el.props.type === 'file').props.accept, 'image/jpeg,image/png,image/webp');
});

test('native Coach gallery attaches one reviewed draft and does not send a request on selection', async t => {
  const replace = (object, name, value) => replaceDictationGlobal(t, object, name, value);
  const harness = globalThis.__chatViewHarness;
  const choices = [];
  let complete;
  replace(harness, 'isNative', true);
  replace(harness, 'pickNativePhoto', (source, signal) => {
    choices.push({ source, signal });
    return new Promise(resolve => { complete = resolve; });
  });
  replace(harness, 'generateAIResponse', () => assert.fail('selecting a photo must not start an estimate'));
  replace(globalThis, 'Image', class {
    naturalWidth = 200;
    naturalHeight = 100;
    set src(value) { if (value) queueMicrotask(() => this.onload()); }
  });
  replace(globalThis, 'document', {
    createElement: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }),
      toBlob: callback => callback(new Blob(['processed'], { type: 'image/jpeg' })) }),
  });

  const view = conversation();
  nodes(view.render(), el => el.props['aria-label'] === 'Adjuntar foto de comida')[0].props.onClick();
  const gallery = nodes(view.render(), el => el.props.role === 'menuitem')[1];
  gallery.props.onClick();
  gallery.props.onClick();
  assert.equal(choices.length, 1);
  assert.equal(choices[0].source, 'gallery');
  complete({ status: 'selected', file: new File(['fixture'], 'fixture.jpg', { type: 'image/jpeg' }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nodes(view.render(), el => el.type === 'img' && String(el.props.src).startsWith('blob:')).length, 1);
});

test('native Coach camera cancellation leaves the draft empty and permission denial is visible', async t => {
  const harness = globalThis.__chatViewHarness;
  const errors = [], sources = [];
  let status = 'cancelled';
  replaceDictationGlobal(t, harness, 'isNative', true);
  replaceDictationGlobal(t, harness, 'pickNativePhoto', async source => {
    sources.push(source);
    return { status };
  });
  replaceDictationGlobal(t, harness, 'reportError', message => errors.push(message));
  const view = conversation();
  const open = () => {
    nodes(view.render(), el => el.props['aria-label'] === 'Adjuntar foto de comida')[0].props.onClick();
    nodes(view.render(), el => el.props.role === 'menuitem')[0].props.onClick();
  };
  open();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(errors.length, 0);
  assert.equal(nodes(view.render(), el => el.type === 'img' && String(el.props.src).startsWith('blob:')).length, 0);
  status = 'denied';
  open();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(sources, ['camera', 'camera']);
  assert.match(errors[0], /permisos/);
});

test('pending proposals neutralize automatic future save claims without changing confirmation', async () => {
  const today = new Date().toLocaleDateString('en-CA');
  for (const reply of ['Registraré un café negro solo.', 'Lo registraré.', 'Voy a registrar un café.', 'Lo voy a registrar.', 'Voy a cargarlo.']) {
    const view = conversation();
    const get = predicate => nodes(view.render(), predicate)[0];
    let writes = 0;
    globalThis.__chatViewHarness.updateRecord = async () => { writes++; return true; };
    globalThis.__chatViewHarness.generateAIResponse = async () => ({ reply, presentation: 'none', actions: [
      { type: 'add_meal', estimated: true, payload: { dateStr: today, name: 'Café negro', type: 'Snack', calories: 3, time: '10:15' } },
    ] });
    get(e => e.type === 'textarea').props.onChange({ target: { value: 'recién tomé un café negro' } });
    await get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
    const html = renderToStaticMarkup(view.render());
    assert.match(html, /Preparé este registro para que lo confirmes\./);
    assert.ok(!html.includes(reply));
    assert.ok(get(e => hasClass(e, 'chat-confirmation')));
    assert.equal(writes, 0);
    assert.equal(nodes(view.render(), e => e.type.name === 'CoachInsightCard').length, 0);
  }
});

test('coffee sequence asks preparation, proposes with first message time, and saves only on Confirmar', async t => {
  const oldFetch = globalThis.fetch;
  const oldKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'mock';
  t.after(() => {
    globalThis.fetch = oldFetch;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldKey;
  });
  const view = conversation();
  const get = predicate => nodes(view.render(), predicate)[0];
  const requests = [];
  const saved = [];
  globalThis.__chatViewHarness.updateRecord = async (...args) => { saved.push(args); return true; };
  globalThis.fetch = async (_url, options) => {
    const payload = JSON.parse(options.body);
    const result = requests.length === 1
      ? { reply: '¿Era café solo o llevaba leche/azúcar?', actions: [] }
      : { reply: 'Te propongo este registro.', actions: [{ type: 'add_meal', estimated: true,
        payload: { dateStr: requests.at(-1).today, name: 'Café negro solo', type: 'Snack', calories: 3, details: '' } }] };
    assert.match(payload.contents[0].parts[0].text, /Inmediatez explícita: sí/);
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }] });
  };
  globalThis.__chatViewHarness.generateAIResponse = async (messages, systemInstruction, today, attachment, coachContext) => {
    const body = { messages, systemInstruction, today, attachment, coachContext };
    requests.push(body);
    const response = await chatHandler.fetch(new Request('http://localhost/api/ai/chat', { method: 'POST', body: JSON.stringify(body) }));
    assert.equal(response.status, 200);
    return response.json();
  };
  for (const text of ['recien me tome un cafe', 'era negro solo']) {
    get(e => e.type === 'textarea').props.onChange({ target: { value: text } });
    await get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
    await new Promise(setImmediate);
  }
  assert.equal(requests.length, 2);
  const html = renderToStaticMarkup(view.render());
  assert.ok(!html.includes('¿A qué hora'));
  assert.ok(!html.includes('calorías estimas'));
  assert.match(html, /Café negro solo/);
  assert.equal(saved.length, 0);
  await get(e => e.type === 'button' && e.props.children === 'Confirmar').props.onClick();
  assert.equal(saved.length, 1);
  const record = saved[0][1].meals.at(-1);
  assert.equal(record.name, 'Café negro solo');
  assert.equal(record.time, requests[0].messages[0].localTime);
  assert.equal(record.calories, 3);
  assert.match(renderToStaticMarkup(view.render()), /Registrado hoy/);
});

test('stored card is a sibling of reply, stays stable and historical messages do not animate', () => {
  const date = new Date().toLocaleDateString('en-CA');
  const card = buildCoachCard('today_summary', buildCoachContext(profile, date));
  const message = { id: 'historic-card', role: 'bot', text: 'Faltan comidas registradas.', coachCard: card };
  const view = conversation([message, { id: 'old', role: 'bot', text: 'Texto antiguo.' }]);
  const stack = nodes(view.render(), e => hasClass(e, 'chat-coach-stack'))[0];
  assert.ok(stack);
  assert.equal(stack.props.children[0].type.name, 'CoachInsightCard');
  assert.ok(hasClass(stack.props.children[1], 'chat-bubble'));
  const html = renderToStaticMarkup(stack);
  assert.match(html, /Resumen de hoy|Sin datos todavía|Faltan comidas registradas\./);
  assert.doesNotMatch(html, /0 kcal|Mantenimiento/);
  assert.equal(nodes(view.render(), e => hasClass(e, 'chat-message-new')).length, 0);
  const saved = JSON.parse(localStorage.getItem(`calori:assistant:messages:user-a:${date}`));
  assert.deepEqual(saved[0].coachCard, card);
  const reloaded = render(saved);
  assert.deepEqual(nodes(reloaded, e => e.type.name === 'CoachInsightCard')[0].props.card, card);
  assert.match(renderToStaticMarkup(reloaded), /Texto antiguo\./);
});

test('malformed cards and user card metadata are dropped without losing any message text', () => {
  const date = new Date().toLocaleDateString('en-CA');
  const card = buildCoachCard('today_summary', buildCoachContext(profile, date));
  const tree = render([
    { id: 'bad-card', role: 'bot', text: 'Texto conservado.', coachCard: { ...card, type: 'unknown' } },
    { id: 'user-card', role: 'user', text: 'Mensaje del usuario.', coachCard: card },
  ]);
  assert.equal(nodes(tree, e => e.type.name === 'CoachInsightCard').length, 0);
  const html = renderToStaticMarkup(tree);
  assert.match(html, /Texto conservado\.|Mensaje del usuario\./);
  assert.equal(nodes(tree, e => hasClass(e, 'chat-bubble')).length, 2);
});

test('new response snapshot uses the request context even when records change before the response', async t => {
  const oldWindow = globalThis.window;
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  t.after(() => { globalThis.window = oldWindow; });
  const oldProfile = globalThis.__chatViewHarness.profile;
  const date = new Date().toLocaleDateString('en-CA');
  const current = { ...profile, records: { [date]: { meals: [{ name: 'Comida', type: 'Almuerzo', calories: 500 }], workouts: [], steps: 8500, water: 0 } } };
  globalThis.__chatViewHarness.profile = current;
  t.after(() => { globalThis.__chatViewHarness.profile = oldProfile; });
  const view = conversation();
  let finish;
  let sentContext;
  globalThis.__chatViewHarness.generateAIResponse = (...args) => {
    sentContext = args[4];
    return new Promise(resolve => { finish = resolve; });
  };
  const get = predicate => nodes(view.render(), predicate)[0];
  get(e => e.type === 'textarea').props.onChange({ target: { value: '¿Cómo vengo hoy?' } });
  get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
  current.records[date].meals.push({ name: 'Otra comida', type: 'Cena', calories: 900 });
  finish({ reply: 'Hay un déficit registrado.', actions: [], presentation: 'today_summary', consumed: 99999 });
  await new Promise(setImmediate);
  const rendered = get(e => e.type.name === 'CoachInsightCard');
  assert.deepEqual(rendered.props.card, buildCoachCard('today_summary', sentContext));
  assert.equal(rendered.props.card.consumed, 500);
  assert.match(renderToStaticMarkup(view.render()), /Hay un déficit registrado\./);
  const stored = JSON.parse(localStorage.getItem(`calori:assistant:messages:user-a:${date}`));
  assert.deepEqual(stored.at(-1).coachCard, rendered.props.card);
});

test('rejected actions cannot create a card even if the model supplied a hint', async () => {
  const view = conversation();
  globalThis.__chatViewHarness.generateAIResponse = async () => ({ reply: 'No debe mostrarse.', presentation: 'today_summary',
    actions: [{ type: 'set_steps', estimated: false, payload: { dateStr: new Date().toLocaleDateString('en-CA'), steps: -1 } }] });
  const get = predicate => nodes(view.render(), predicate)[0];
  get(e => e.type === 'textarea').props.onChange({ target: { value: 'Pasos' } });
  get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
  await new Promise(setImmediate);
  assert.equal(nodes(view.render(), e => e.type.name === 'CoachInsightCard').length, 0);
  assert.match(renderToStaticMarkup(view.render()), /Revisá la fecha y los datos necesarios/);
});

test('insight cards use existing balance labels, recorded averages and accessible empty states', () => {
  const date = new Date().toLocaleDateString('en-CA');
  const todayCard = buildCoachCard('today_summary', buildCoachContext(profile, date));
  for (const [balance, label] of [[-1, 'Déficit Leve'], [-373, 'Déficit Moderado'], [1, 'Superávit Leve'], [0, 'Mantenimiento']]) {
    const html = renderToStaticMarkup(render([{ id: 'balance', role: 'bot', text: 'Explicación.',
      coachCard: { ...todayCard, consumed: 1800 + balance, expenditure: 1800, balance } }]));
    assert.ok(html.includes(label));
    assert.match(html, /aria-label="Resumen de hoy"/);
  }
  for (const type of ['nutrition_recent', 'training_recent']) {
    const html = renderToStaticMarkup(render([{ id: type, role: 'bot', text: 'Explicación.',
      coachCard: buildCoachCard(type, buildCoachContext(profile, date)) }]));
    assert.match(html, /Últimos 7 días/);
    assert.doesNotMatch(html, /0 kcal|Esta semana/);
    assert.match(html, type === 'nutrition_recent' ? /No hay comidas registradas/ : /Sin actividad registrada/);
  }
});

test('incoming cards and text replies preserve a reader above the end and follow the current anchor when near it', async t => {
  const oldWindow = globalThis.window;
  const oldFrame = globalThis.requestAnimationFrame;
  globalThis.window = { matchMedia: query => ({ matches: query.includes('max-width') }) };
  globalThis.requestAnimationFrame = callback => { callback(); return 1; };
  t.after(() => { globalThis.window = oldWindow; globalThis.requestAnimationFrame = oldFrame; });
  for (const presentation of ['today_summary', 'none']) for (const [readingPosition, expected] of [[150, 150], [1480, 1500]]) {
    let scrollTop = 0;
    let completeResponse;
    const view = conversation([{ id: 'previous', role: 'bot', text: 'Anterior.' }]);
    const get = predicate => nodes(view.render(), predicate)[0];
    // No proposal field owns focus in this reading-only scenario.
    const container = { ownerDocument: { activeElement: null },
      scrollHeight: 2000, clientHeight: 500, get scrollTop() { return scrollTop; },
      set scrollTop(value) { scrollTop = Math.min(1500, value); } };
    get(e => hasClass(e, 'chat-messages')).props.ref.current = container;
    view.flushAnchor();
    assert.equal(container.scrollTop, 1500);
    globalThis.__chatViewHarness.generateAIResponse = () => new Promise(resolve => { completeResponse = resolve; });
    get(e => e.type === 'textarea').props.onChange({ target: { value: '¿Cómo vengo hoy?' } });
    get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
    await new Promise(setImmediate);
    const log = get(e => hasClass(e, 'chat-messages'));
    view.flushAnchor();
    scrollTop = readingPosition;
    log.props.onScroll({ currentTarget: container });
    completeResponse({ reply: 'Resumen.', actions: [], presentation });
    await new Promise(setImmediate);
    view.render();
    view.flushAnchor();
    assert.equal(container.scrollTop, expected);
  }
});

test('weekly interpretations persist with their snapshots and remain isolated by user and date', () => {
  const today = new Date().toLocaleDateString('en-CA');
  for (const [type, text] of [
    ['nutrition_recent', 'Los registros de los últimos siete días son insuficientes para evaluar tu alimentación.'],
    ['training_recent', 'En los últimos siete días falta información para identificar una tendencia de entrenamiento.'],
  ]) {
    const card = buildCoachCard(type, buildCoachContext(profile, today));
    const view = conversation([{ id: type, role: 'bot', text, coachCard: card }]);
    view.render();
    globalThis.__chatViewHarness.coachConversations.resetOwner('user-a');
    const outer = mount(ChatView, { scrollContainer: { current: null } }).render();
    const reload = mount(outer.type, outer.props).render();
    assert.deepEqual(nodes(reload, e => e.type.name === 'CoachInsightCard')[0].props.card, card);
    assert.ok(renderToStaticMarkup(reload).includes(text));
    for (const props of [{ ...outer.props, userId: 'user-b' }, { ...outer.props, dateStr: '2020-01-01' }]) {
      outer.props.coachConversations.resetOwner(props.userId);
      const other = mount(outer.type, props).render();
      assert.equal(nodes(other, e => e.type.name === 'CoachInsightCard').length, 0);
      assert.ok(!renderToStaticMarkup(other).includes(text));
    }
  }
});

test('cardless and invalid-hint replies retain explicit numeric details through persistence', async () => {
  for (const presentation of ['none', undefined, 'unknown']) {
    const view = conversation();
    const reply = 'El martes registraste 700 kcal.\nEl miércoles no hay comidas registradas; eso no significa que no hayas comido.';
    globalThis.__chatViewHarness.generateAIResponse = async () => ({ reply, actions: [], presentation });
    const get = predicate => nodes(view.render(), predicate)[0];
    get(e => e.type === 'textarea').props.onChange({ target: { value: 'Decime las calorías de cada día.' } });
    await get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
    assert.equal(nodes(view.render(), e => e.type.name === 'CoachInsightCard').length, 0);
    assert.match(renderToStaticMarkup(view.render()), /700 kcal/);
    const date = new Date().toLocaleDateString('en-CA');
    const stored = JSON.parse(localStorage.getItem(`calori:assistant:messages:user-a:${date}`));
    assert.equal(stored.at(-1).text, reply);
    assert.equal(stored.at(-1).coachCard, undefined);
    assert.match(renderToStaticMarkup(render(stored)), /eso no significa que no hayas comido/);
  }
});

test('new conversation clears structured history and sends only the new temporal context', async () => {
  const date = new Date().toLocaleDateString('en-CA');
  const card = buildCoachCard('training_recent', buildCoachContext(profile, date));
  const view = conversation([
    { id: 'old-user', role: 'user', text: 'Recién tomé un café.', localTime: '10:15' },
    { id: 'old-bot', role: 'bot', text: '¿Era solo?', coachCard: card },
  ]);
  const get = predicate => nodes(view.render(), predicate)[0];
  get(e => e.type === 'button' && e.props['aria-label'] === 'Nueva conversación').props.onClick();
  assert.equal(nodes(view.render(), e => e.type.name === 'CoachInsightCard').length, 0);
  assert.equal(localStorage.getItem(`calori:assistant:messages:user-a:${date}`), null);
  let sent;
  globalThis.__chatViewHarness.generateAIResponse = async (...args) => {
    sent = args;
    return { reply: '¿Cuánto duró la sesión?', actions: [], presentation: 'none' };
  };
  get(e => e.type === 'textarea').props.onChange({ target: { value: 'Acabo de entrenar gimnasio.' } });
  await get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(sent[0].length, 1);
  assert.equal(sent[0][0].text, 'Acabo de entrenar gimnasio.');
  assert.match(sent[0][0].localTime, /^\d{2}:\d{2}$/);
  assert.equal(sent[2], date);
  assert.equal(sent[4].today.date, date);
  assert.equal(nodes(view.render(), e => hasClass(e, 'chat-confirmation')).length, 0);
});

test('session, quota and provider errors preserve saved history/cards and cannot create duplicate records on retry', async () => {
  const date = new Date().toLocaleDateString('en-CA');
  const card = buildCoachCard('training_recent', buildCoachContext(profile, date));
  for (const message of ['Tu sesión expiró. Volvé a iniciar sesión.', 'Alcanzaste el límite de consultas por hoy.',
    'No pudimos conectar con el asistente. Intentá nuevamente.']) {
    const view = conversation([{ id: 'old', role: 'bot', text: 'Historial anterior.', coachCard: card }]);
    const saved = [];
    let calls = 0;
    globalThis.__chatViewHarness.updateRecord = async (...args) => { saved.push(args); return true; };
    globalThis.__chatViewHarness.generateAIResponse = async () => {
      calls++;
      if (calls === 1) throw new Error(message);
      return { reply: 'Revisá esta propuesta.', actions: [{ type: 'add_meal', estimated: true,
        payload: { dateStr: date, name: 'Manzana', type: 'Snack', calories: 80, time: '12:30' } }], presentation: 'none' };
    };
    const get = predicate => nodes(view.render(), predicate)[0];
    const send = async () => {
      get(e => e.type === 'textarea').props.onChange({ target: { value: 'Comí una manzana.' } });
      await get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
    };
    await send();
    const stored = JSON.parse(localStorage.getItem(`calori:assistant:messages:user-a:${date}`));
    assert.equal(stored[0].text, 'Historial anterior.');
    assert.deepEqual(stored[0].coachCard, card);
    assert.match(renderToStaticMarkup(view.render()), /Historial anterior/);
    assert.equal(saved.length, 0); assert.equal(calls, 1);
    await send();
    assert.equal(saved.length, 0);
    await get(e => e.type === 'button' && e.props.children === 'Confirmar').props.onClick();
    assert.equal(saved.length, 1);
    assert.equal(calls, 2);
  }
});

test('a later Coach batch reviews an already confirmed lunch instead of saving it again with a dinner', async t => {
  const original = globalThis.__chatViewHarness.profile;
  t.after(() => { globalThis.__chatViewHarness.profile = original; });
  const date = new Date().toLocaleDateString('en-CA');
  const current = { ...profile, recordGeneration: 'generation-one', records: {} };
  globalThis.__chatViewHarness.profile = current;
  const lunch = { type: 'add_meal', estimated: true, payload: { dateStr: date,
    name: 'Sorrentinos, limonada y torta', type: 'Almuerzo', calories: 900, time: '13:00' } };
  const dinner = { type: 'add_meal', estimated: true, payload: { dateStr: date,
    name: 'Milanesa con papas y cerveza', type: 'Cena', calories: 1000, time: '21:00' } };
  const writes = [];
  globalThis.__chatViewHarness.updateRecord = async (_, record) => {
    writes.push(structuredClone(record));
    current.records = { [date]: { ...record, version: String(writes.length) } };
    return true;
  };
  const view = conversation(), get = predicate => nodes(view.render(), predicate)[0];
  const send = async actions => {
    globalThis.__chatViewHarness.generateAIResponse = async () => ({ reply: 'Revisá la propuesta.', actions });
    get(e => e.type === 'textarea').props.onChange({ target: { value: 'Registrá la comida.' } });
    await get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
  };
  await send([lunch]);
  await get(e => e.type === 'button' && e.props.children === 'Confirmar').props.onClick();
  assert.equal(writes[0].meals.length, 1);
  await send([lunch, dinner]);
  const review = renderToStaticMarkup(get(e => hasClass(e, 'chat-confirmation')));
  await get(e => e.type === 'button' && e.props.children === 'Confirmar').props.onClick();
  assert.equal(writes.length, 2);
  assert.equal(writes[1].meals.length, 2);
  assert.equal(new Set(writes[1].meals.map(meal => meal.id)).size, 2);
  assert.equal(writes[1].meals.reduce((total, meal) => total + meal.calories, 0), 1900);
  assert.match(review, /Ya registrado/);
  const success = nodes(view.render(), e => hasClass(e, 'chat-saved')).at(-1);
  assert.match(renderToStaticMarkup(success), /Milanesa con papas y cerveza/);
  assert.doesNotMatch(renderToStaticMarkup(success), /Sorrentinos/);
});

test('a confirmed identical meal remains available as a separate explicit intention after conversation reload', async t => {
  const original = globalThis.__chatViewHarness.profile;
  t.after(() => { globalThis.__chatViewHarness.profile = original; });
  const date = new Date().toLocaleDateString('en-CA');
  const current = { ...profile, recordGeneration: 'generation-one', records: {} };
  globalThis.__chatViewHarness.profile = current;
  const action = { type: 'add_meal', estimated: true, payload: { dateStr: date,
    name: 'Comida idéntica', type: 'Almuerzo', calories: 900, time: '13:00' } };
  const writes = [];
  globalThis.__chatViewHarness.updateRecord = async (_, record) => {
    writes.push(structuredClone(record)); current.records = { [date]: { ...record, version: String(writes.length) } }; return true;
  };
  globalThis.__chatViewHarness.generateAIResponse = async () => ({ reply: 'Revisá la propuesta.', actions: [action] });
  let view = conversation();
  const get = predicate => nodes(view.render(), predicate)[0];
  const send = async () => {
    get(e => e.type === 'textarea').props.onChange({ target: { value: 'Registrá esta comida.' } });
    await get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
  };
  await send(); await get(e => e.type === 'button' && e.props.children === 'Confirmar').props.onClick();
  view.render();
  const stored = JSON.parse(localStorage.getItem(`calori:assistant:messages:user-a:${date}`));
  assert.equal(stored.at(-1).recordedActions[0].entryId, writes[0].meals[0].id);
  view = conversation(stored);
  await send();
  assert.equal(get(e => e.type === 'button' && e.props.children === 'Confirmar').props.disabled, true);
  assert.equal(writes.length, 1);
  const checkbox = get(e => e.type === 'input' && e.props.type === 'checkbox');
  assert.equal(checkbox.props.checked, false);
  checkbox.props.onChange({ target: { checked: true } });
  assert.equal(get(e => e.type === 'button' && e.props.children === 'Confirmar').props.disabled, false);
  await get(e => e.type === 'button' && e.props.children === 'Confirmar').props.onClick();
  assert.equal(writes[1].meals.length, 2);
  assert.notEqual(writes[1].meals[0].id, writes[1].meals[1].id);
  assert.equal(writes[1].meals.reduce((total, meal) => total + meal.calories, 0), 1800);
});

for (const [scenario, details] of [['descriptive notes', 'Milanesa con papas'], ['ambiguous notes', 'Porción mediana']]) {
  test(`a receipt-backed generic meal from an earlier version retains replay protection with ${scenario}`, async t => {
    const previous = { profile: globalThis.__chatViewHarness.profile, ai: globalThis.__chatViewHarness.generateAIResponse,
      write: globalThis.__chatViewHarness.updateRecord };
    t.after(() => { Object.assign(globalThis.__chatViewHarness, { profile: previous.profile,
      generateAIResponse: previous.ai, updateRecord: previous.write }); });
    const date = new Date().toLocaleDateString('en-CA');
    const originalMeal = { id: '10000000-0000-4000-8000-000000000001', name: 'Almuerzo', type: 'Almuerzo',
      calories: 900, time: '13:00', details };
    const current = { ...profile, recordGeneration: 'generation-one', records: { [date]: {
      dateStr: date, date: new Date(`${date}T12:00:00`), meals: [structuredClone(originalMeal)], workouts: [],
      steps: 0, water: 0, version: 'legacy', generation: 'generation-one',
    } } };
    globalThis.__chatViewHarness.profile = current;
    const action = { type: 'add_meal', estimated: true,
      payload: { dateStr: date, name: originalMeal.name, type: originalMeal.type,
        calories: originalMeal.calories, time: originalMeal.time, details } };
    const writes = [];
    globalThis.__chatViewHarness.updateRecord = async (_, record) => {
      writes.push(structuredClone(record)); current.records = { [date]: { ...record, version: String(writes.length) } }; return true;
    };
    globalThis.__chatViewHarness.generateAIResponse = async () => ({ reply: 'Revisá esta propuesta.', actions: [action] });
    const view = conversation([{ id: 'legacy-receipt', role: 'bot', text: 'Registrado hoy: Almuerzo.',
      recordedActions: [{ type: 'add_meal', dateStr: date, entryId: originalMeal.id }] }]);
    const get = predicate => nodes(view.render(), predicate)[0];
    const confirm = () => get(e => e.type === 'button' && e.props.children === 'Confirmar');
    const send = async () => {
      get(e => e.type === 'textarea' && e.props['aria-label'] === 'Mensaje para Coach').props.onChange({ target: { value: 'Revisá este registro.' } });
      await get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
    };
    await send();
    assert.match(renderToStaticMarkup(get(e => hasClass(e, 'chat-already-recorded'))), /Ya registrado/);
    assert.equal(confirm().props.disabled, true);
    assert.equal(nodes(view.render(), e => hasClass(e, 'chat-proposal-edit')).length, 0,
      'A previously confirmed generic title must not become an empty draft');
    await confirm().props.onClick();
    assert.equal(writes.length, 0);
    assert.deepEqual(current.records[date].meals, [originalMeal]);
    const checkbox = get(e => e.type === 'input' && e.props.type === 'checkbox');
    assert.equal(checkbox.props.checked, false);
    checkbox.props.onChange({ target: { checked: true } });
    assert.equal(confirm().props.disabled, false);
    await confirm().props.onClick();
    assert.equal(writes.length, 1); assert.equal(writes[0].meals.length, 2);
    assert.deepEqual(writes[0].meals[0], originalMeal);
    assert.notEqual(writes[0].meals[1].id, originalMeal.id);
    assert.equal(writes[0].meals[1].name, 'Almuerzo');
    assert.equal(writes[0].meals[1].details, details);

    await send();
    assert.equal(confirm().props.disabled, true);
    await get(e => e.type === 'button' && e.props.children === 'Editar').props.onClick();
    get(e => e.type === 'input' && e.props.type === 'text' && e.props.value === 'Almuerzo').props.onChange({ target: { value: 'Milanesa revisada' } });
    assert.equal(nodes(view.render(), e => hasClass(e, 'chat-already-recorded')).length, 0,
      'An explicit edited name still represents a new intention');
    assert.equal(confirm().props.disabled, false);
    await confirm().props.onClick();
    assert.equal(writes.length, 2); assert.equal(writes[1].meals.length, 3);
    assert.deepEqual(writes[1].meals[0], originalMeal);
    assert.equal(writes[1].meals[2].name, 'Milanesa revisada');
    assert.equal(writes[1].meals[2].details, details);
  });
}

test('similar meals without an exact confirmed match are saved normally', async t => {
  const original = globalThis.__chatViewHarness.profile;
  t.after(() => { globalThis.__chatViewHarness.profile = original; });
  const date = new Date().toLocaleDateString('en-CA');
  const current = { ...profile, recordGeneration: 'generation-one', records: {} };
  globalThis.__chatViewHarness.profile = current;
  const lunch = { type: 'add_meal', estimated: true, payload: { dateStr: date,
    name: 'Sorrentinos', type: 'Almuerzo', calories: 900, time: '13:00' } };
  const writes = [];
  globalThis.__chatViewHarness.updateRecord = async (_, record) => {
    writes.push(structuredClone(record)); current.records = { [date]: { ...record, version: String(writes.length) } }; return true;
  };
  const view = conversation(), get = predicate => nodes(view.render(), predicate)[0];
  for (const calories of [900, 950]) {
    globalThis.__chatViewHarness.generateAIResponse = async () => ({ reply: 'Revisá la propuesta.', actions: [{ ...lunch, payload: { ...lunch.payload, calories } }] });
    get(e => e.type === 'textarea').props.onChange({ target: { value: 'Registrá esta comida.' } });
    await get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
    assert.equal(nodes(view.render(), e => hasClass(e, 'chat-already-recorded')).length, 0);
    await get(e => e.type === 'button' && e.props.children === 'Confirmar').props.onClick();
  }
  assert.equal(writes[1].meals.length, 2);
  assert.equal(writes[1].meals.reduce((total, meal) => total + meal.calories, 0), 1850);
});

test('Coach uses one contextual persistence failure and keeps the unconfirmed proposal', async t => {
  const original = globalThis.__chatViewHarness.profile;
  t.after(() => { globalThis.__chatViewHarness.profile = original; });
  const date = new Date().toLocaleDateString('en-CA');
  globalThis.__chatViewHarness.profile = { ...profile, recordGeneration: 'generation-one', records: {} };
  const failure = 'Tu sesión expiró. Volvé a iniciar sesión; el borrador se conserva.';
  let options;
  globalThis.__chatViewHarness.updateRecord = async (_date, _record, feedback) => {
    options = feedback; feedback.onFailure({ kind: 'session', message: failure }); return false;
  };
  globalThis.__chatViewHarness.generateAIResponse = async () => ({ reply: 'Revisá la propuesta.', actions: [
    { type: 'add_meal', estimated: false, payload: { dateStr: date, name: 'Manzana', type: 'Snack', calories: 80, time: '12:30' } },
  ] });
  const view = conversation(), get = predicate => nodes(view.render(), predicate)[0];
  get(e => e.type === 'textarea').props.onChange({ target: { value: 'Registrá esta comida.' } });
  await get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
  await get(e => e.type === 'button' && e.props.children === 'Confirmar').props.onClick();
  assert.equal(options.feedback, 'contextual');
  assert.ok(get(e => hasClass(e, 'chat-confirmation')));
  const html = renderToStaticMarkup(view.render());
  assert.equal(html.split(failure).length - 1, 1);
  assert.doesNotMatch(html, /Registrado hoy/);
});

test('proposal presentation separates estimates, pending acknowledgement and receipt-backed success', async t => {
  const original = globalThis.__chatViewHarness.profile;
  t.after(() => { globalThis.__chatViewHarness.profile = original; });
  const date = new Date().toLocaleDateString('en-CA');
  globalThis.__chatViewHarness.profile = { ...profile, recordGeneration: 'generation-one', records: {} };
  let finish, submitted;
  globalThis.__chatViewHarness.updateRecord = (_date, record) => { submitted = record; return new Promise(resolve => { finish = resolve; }); };
  globalThis.__chatViewHarness.generateAIResponse = async () => ({ reply: 'Revisá la propuesta.', actions: [
    { type: 'add_workout', estimated: true, payload: { dateStr: date, activity: 'Entrenamiento propuesto', duration: 30,
      calories: 900, time: '13:00', details: '', distance: 2.12345 } },
  ] });
  const view = conversation([{ id: 'unverified-model-text', role: 'bot', text: 'Registrado hoy: afirmación sin confirmación del backend.' }]);
  const get = predicate => nodes(view.render(), predicate)[0];
  assert.equal(nodes(view.render(), e => hasClass(e, 'chat-saved')).length, 0, 'Model wording is not proof of a save');
  get(e => e.type === 'textarea').props.onChange({ target: { value: 'Registrá el almuerzo.' } });
  await get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
  // The original fixture offered a workout in response to lunch. This
  // mismatch must be rejected before testing the valid workout receipt.
  assert.equal(get(e => hasClass(e, 'chat-confirmation')), undefined);
  assert.equal(submitted, undefined);
  get(e => e.type === 'textarea').props.onChange({ target: { value: 'Registrá el entrenamiento.' } });
  await get(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
  const proposal = get(e => hasClass(e, 'chat-confirmation'));
  assert.equal(proposal.props.role, 'region'); assert.equal(proposal.props['aria-busy'], false);
  const html = renderToStaticMarkup(proposal);
  assert.match(html, /Propuesta pendiente/); assert.match(html, /Propuesta con estimaciones/);
  assert.match(html, /<time dateTime="13:00">13:00<\/time>/);
  assert.match(html, /2,12345 km/);
  assert.ok(!html.includes('13:00 (estimado)'));
  const buttons = nodes(proposal, e => e.type === 'button');
  assert.deepEqual(buttons.map(button => button.props.children), ['Confirmar', 'Editar', 'Cancelar']);
  const confirmation = get(e => e.type === 'button' && e.props.children === 'Confirmar').props.onClick();
  assert.equal(get(e => hasClass(e, 'chat-confirmation')).props['aria-busy'], true);
  assert.match(renderToStaticMarkup(get(e => hasClass(e, 'chat-proposal-state'))), /Confirmando el guardado/);
  assert.equal(nodes(view.render(), e => e.props['aria-label'] === 'Coach está respondiendo').length, 0);
  assert.equal(nodes(view.render(), e => hasClass(e, 'chat-save-status')).length, 0);
  finish(true); await confirmation;
  assert.equal(submitted.workouts[0].distance, 2.12345);
  assert.equal(nodes(view.render(), e => hasClass(e, 'chat-confirmation')).length, 0);
  assert.equal(nodes(view.render(), e => hasClass(e, 'chat-saved')).length, 1);
  assert.match(renderToStaticMarkup(get(e => hasClass(e, 'chat-save-status'))), /Guardado confirmado/);
});

test('English Coach sends the selected language, keeps the draft and historical message, and confirms canonical meal fields explicitly', async t => {
  const harness = globalThis.__chatViewHarness;
  const snapshots = { profile: harness.profile, generateAIResponse: harness.generateAIResponse, updateRecord: harness.updateRecord,
    localStorage: globalThis.localStorage };
  t.after(() => {
    const { localStorage, ...state } = snapshots;
    Object.assign(harness, state);
    globalThis.localStorage = localStorage;
  });
  const dateStr = new Date().toLocaleDateString('en-CA');
  const day = { dateStr, date: new Date(), meals: [], workouts: [], steps: 0, water: 0 };
  harness.profile = { ...profile, records: { [dateStr]: day } };
  const historical = 'Anoté esto antes del cambio de idioma.';
  const view = conversation([{ id: 'existing-es', role: 'bot', text: historical }]);
  const get = predicate => nodes(view.render(), predicate)[0];
  const draft = 'Log my lunch: roasted chicken and vegetables.';
  const input = () => get(element => element.type === 'textarea');
  input().props.onChange({ target: { value: draft } });
  view.updateProps({ language: 'en' });
  assert.equal(input().props['aria-label'], 'Message for Coach');
  assert.equal(input().props.value, draft);
  assert.match(renderToStaticMarkup(view.render()), /Anoté esto antes del cambio de idioma\./);

  let requested;
  const writes = [];
  const claim = 'I’ve logged your lunch.';
  harness.generateAIResponse = async (...args) => {
    requested = args;
    return { reply: claim, actions: [{ type: 'add_meal', estimated: true,
      payload: { dateStr, name: 'Roasted chicken and vegetables', type: 'Almuerzo', calories: 525, time: '13:45', details: 'My original note' } }] };
  };
  harness.updateRecord = async (date, record) => { writes.push({ date, record }); return true; };
  get(element => element.type === 'form').props.onSubmit({ preventDefault() {} });
  await new Promise(setImmediate);
  assert.equal(requested[7], 'en');
  assert.equal(requested[9], profile.user_id);
  assert.equal(requested[0].at(-1).text, draft);
  const markup = renderToStaticMarkup(view.render());
  assert.ok(!markup.includes(claim));
  assert.match(markup, /I prepared this record for you to confirm/);
  assert.match(markup, /Lunch.*1:45 PM/);
  assert.equal(writes.length, 0);
  const confirmation = get(element => element.type === 'button' && element.props.children === 'Confirm');
  await confirmation.props.onClick();
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].record.meals.map(({ name, type, time, details }) => ({ name, type, time, details })),
    [{ name: 'Roasted chicken and vegetables', type: 'Almuerzo', time: '13:45', details: 'My original note' }]);
  assert.match(renderToStaticMarkup(view.render()), /Logged today:.*Lunch/);
});

test('a bare English affirmation cannot apply a direct action even if a service returns one', async t => {
  const harness = globalThis.__chatViewHarness;
  const snapshots = { generateAIResponse: harness.generateAIResponse, updateRecord: harness.updateRecord, localStorage: globalThis.localStorage };
  t.after(() => {
    const { localStorage, ...state } = snapshots;
    Object.assign(harness, state);
    globalThis.localStorage = localStorage;
  });
  let writes = 0;
  harness.updateRecord = async () => { writes++; return true; };
  harness.generateAIResponse = async () => ({ reply: 'I will save 500 steps.',
    actions: [{ type: 'set_steps', estimated: false, payload: { dateStr: new Date().toLocaleDateString('en-CA'), steps: 500 } }] });
  const view = conversation([], 'en');
  const get = predicate => nodes(view.render(), predicate)[0];
  get(element => element.type === 'textarea').props.onChange({ target: { value: 'Yes.' } });
  get(element => element.type === 'form').props.onSubmit({ preventDefault() {} });
  await new Promise(setImmediate);
  assert.equal(writes, 0);
  const markup = renderToStaticMarkup(view.render());
  assert.match(markup, /Tell me what you want to log/);
  assert.doesNotMatch(markup, /I will save 500 steps/);
});

test('the Coach workout proposal keeps a decimal draft across languages and writes its numeric value only on confirmation', async t => {
  const harness = globalThis.__chatViewHarness;
  const previousStorage = globalThis.localStorage;
  const snapshots = { profile: harness.profile, generateAIResponse: harness.generateAIResponse, updateRecord: harness.updateRecord };
  t.after(() => { Object.assign(harness, snapshots); globalThis.localStorage = previousStorage; });
  harness.profile = { ...profile, records: {} };
  const dateStr = new Date().toLocaleDateString('en-CA');
  const name = 'Tarde con sol y viento';
  harness.generateAIResponse = async () => ({ reply: 'Review your workout.',
    actions: [{ type: 'add_workout', estimated: true,
      payload: { dateStr, activity: name, duration: 30, calories: 160, time: '16:00', details: '', distance: 2.25 } }] });
  const writes = [];
  harness.updateRecord = async (date, record) => { writes.push({ date, record }); return true; };
  const view = conversation([], 'en');
  const get = predicate => nodes(view.render(), predicate)[0];
  get(element => element.type === 'textarea').props.onChange({ target: { value: 'Log my afternoon workout of 30 minutes.' } });
  get(element => element.type === 'form').props.onSubmit({ preventDefault() {} });
  await new Promise(setImmediate);
  get(element => element.type === 'button' && element.props.children === 'Edit').props.onClick();
  const distance = () => get(element => element.type === 'input' && element.props.inputMode === 'decimal');
  assert.equal(distance().props.value, '2.25');
  distance().props.onChange({ target: { value: '5,25' } });
  const duration = get(element => element.type === 'input' && element.props.type === 'number' && String(element.props.value) === '30');
  duration.props.onChange({ target: { value: '45' } });
  view.updateProps({ language: 'es' });
  assert.equal(distance().props.value, '5,25');
  assert.equal(writes.length, 0);
  await get(element => element.type === 'button' && element.props.children === 'Confirmar').props.onClick();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].date, dateStr);
  assert.equal(writes[0].record.workouts[0].duration, 45);
  assert.deepEqual(writes[0].record.workouts.map(({ activity, distance }) => [activity, distance]), [[name, 5.25]]);
});
