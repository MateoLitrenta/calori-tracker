import assert from 'node:assert/strict';
import { test } from 'node:test';
import api from '../api/ai/chat.ts';
import { authorizedAIHandler } from './fixtures/ai-auth-mock.mjs';
import { generateAIResponse } from '../src/services/aiService.ts';
import { validActions } from '../src/lib/coachActions.ts';

const today = '2026-12-24';
const weight = (value, dateStr = today) => ({
  type: 'set_weight', estimated: false, payload: { dateStr, weight: value },
});
const es = 'Me pesé hoy. Anotá 74,2 kg.';
const en = 'I weighed myself today. Log 74.2 kg.';

const politeEs = [
  'Me pesé hoy. Anotá 74,2 kg por favor.', 'Me pesé hoy. Por favor anotá 74,2 kg.',
  'Me pesé hoy. Guardá 74,2 kg.', 'Hoy me pesé. Registrame 74,2 kg.',
  'Hoy, me pesé. Por favor, anotame 74,20 kilogramos.',
  'Me pesé esta mañana, cargá 74,2kg, gracias.',
  'Hoy me pesé. ¿Podrías registrar 74,2 kg, por favor?',
];
const politeEn = [
  'I weighed myself today. Log 74.2 kg please.', 'I weighed myself today. Please log 74.2 kg.',
  'This morning I weighed myself. Please, record 74.20 kilograms.',
  'I weighed myself today; save 74.2 kg, thanks!',
  'I weighed myself today. Could you please log 74.2 kg?',
];

for (const text of [
  es, en, ...politeEs, ...politeEn, 'Hoy me pesé, registrá 74,2 kilos.', 'Today I weighed myself. Record 74.2 kilograms.',
  'ME PESE HOY. ANOTA 74,20kg', 'I weighed myself today; log 74.20 kg!',
]) test('IA.2A.1 · explicit personal reading and imperative · ' + text, () => {
  assert.deepEqual(validActions([weight(74.2)], today, text), [weight(74.2)]);
  assert.deepEqual(validActions([weight(74)], today, text), []);
  assert.deepEqual(validActions([weight(74.2, '2026-12-23')], today, text), []);
});

for (const text of [
  'Anotá 74,2 kg.', 'Log 74.2 kg.', 'Pesé hoy. Anotá 74,2 kg.',
  'Hoy entrené. Anotá 74,2 kg.', 'Me pesé hoy. Anotá 74,2 kg de sentadillas.',
  'I weighed myself today. Log 74.2 kg for deadlifts.',
  'Me pesé hoy. Anotá 74,2 kg como meta.', 'I weighed myself today. Log 74.2 kg as my goal.',
  'No me pesé hoy. Anotá 74,2 kg.', 'I weighed myself today. Do not log 74.2 kg.',
  'Mi hijo se pesó hoy. Anotá 74,2 kg.', 'I weighed myself today. Log 74.2 kg for my brother.',
  'Me pesé ayer. Anotá 74,2 kg.', 'I weighed myself today. Log 74.2 kg for yesterday.',
  'Me pesé hoy. Anotá 74,2 kg o 73,5 kg.', 'I weighed myself today. Log 74.2 kg and 300 steps.',
  'Me pesé hoy. Anotá 74,2.', 'I weighed myself today. Log 74.2 lbs.',
  'Me pesé hoy. Anotá -74,2 kg.', 'I weighed myself today. Log 74.2 kg?',
  'Ayer me pesé. Por favor, anotame 74,2 kg.', 'I weighed myself today. Please log 74.2 kg for yesterday.',
  'Me pesé hoy. Por favor guardá 74,2 kg para Lucía.', 'I weighed myself today. Please log 74.2 kg for Sam.',
  'Me pesé hoy. Por favor anotá 74,2.', 'I weighed myself today. Please record 74.2 lb.',
  'Hoy me pesé. Por favor no anotes 74,2 kg.', 'I weighed myself today. Please do not record 74.2 kg.',
  'Hoy me pesé. Registrame 74,2 kg de peso muerto, gracias.',
  'I weighed myself today. Could you please log 74.2 kg of rice?',
  'Hoy me pesé. Registrame 74,2 kg, por favor, como meta.',
  'I weighed myself today. Please log 74.2 kg or 73 kg.',
  'Me pesé hoy. Anotá 74,2 kg por favor y 500 pasos.', 'I weighed myself today. Please log 74.2 kg. Cancel.',
  'Hoy me pesé. ¿Podrías guardar 74,2 kg para mañana?', 'I weighed myself today. Did you log 74.2 kg?',
]) test('IA.2A.1 · reject unsupported imperative · ' + text, () => {
  assert.deepEqual(validActions([weight(74.2)], today, text), []);
});

test('IA.2A.1 · server and client require confirmation despite a synthetic claim of success', async t => {
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'synthetic';
  t.after(() => {
    if (key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = key;
  });
  t.mock.method(console, 'info', () => {});
  const handler = authorizedAIHandler(api);
  let model, server;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/api/ai/chat') {
      const response = await handler.fetch(new Request('http://localhost' + url, options));
      assert.equal(response.status, 200);
      server = await response.clone().json();
      return response;
    }
    assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com');
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(model) }] } }] });
  });
  for (const [language, text, reply] of [
    ...[es, ...politeEs].map(text => ['es', text, 'Ya se guardó tu peso.']),
    ...[en, ...politeEn].map(text => ['en', text, 'Your weight was saved.']),
  ]) {
    model = { reply, actions: [weight(74.2)], presentation: 'none' };
    server = undefined;
    const client = await generateAIResponse([{ role: 'user', text }], '', today, undefined, undefined, undefined, undefined, language);
    for (const result of [server, client]) {
      assert.notEqual(result.reply, reply);
      assert.match(result.reply, /confirm/i, text);
      assert.deepEqual(result.actions, model.actions, text);
    }
  }
});
