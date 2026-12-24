import assert from 'node:assert/strict';
import { test } from 'node:test';
import api from '../api/ai/chat.ts';
import { authorizedAIHandler } from './fixtures/ai-auth-mock.mjs';
import { generateAIResponse } from '../src/services/aiService.ts';
import { validActions } from '../src/lib/coachActions.ts';

const today = '2026-12-23';
const weight = value => ({ type: 'set_weight', estimated: false, payload: { dateStr: today, weight: value } });

for (const [value, variants] of [
  [80, [
    'Hoy me pesé: 80 kg', 'Me pesé hoy: 80 kg', 'Me pesé hoy y estoy en 80 kg.',
    'Mi peso actual es de 80 kg.', 'Me pesé esta mañana, 80 kg.', 'Estoy pesando 80 kilos.',
    'Esta mañana me pesé, 80 kg', 'Me pesé hoy. 80 kg.', 'Me pese hoy, 80kg', 'Hoy me pesé y estoy en 80 kilos.',
    'Today I weighed myself: 80 kg', 'I weighed myself today: 80 kg',
    'I weighed myself today and I’m at 80 kg.', 'I weighed myself this morning, 80 kg.',
    'My current body weight is 80 kg.', 'I am currently weighing 80 kilos.', 'I weighed in today at 80 kg.',
  ]],
  [80.5, [
    'Hoy peso 80,5 kg.', 'Me pesé hoy a las 08:45 y estoy en 80,5 kg.',
    'I weigh 80.5 kg today.', 'I weighed myself today and I am at 80.5 kilograms.',
  ]],
]) {
  for (const text of variants) test('IA.1A.1 · personal reading · ' + text, () => {
    assert.deepEqual(validActions([weight(value)], today, text), [weight(value)]);
    assert.deepEqual(validActions([weight(value + 1)], today, text), []);
  });
}

for (const [text, value] of [
  ['Sentadillas con 80 kg.', 80], ['Peso muerto con 100 kg.', 100],
  ['Pesé hoy 2 kg de manzanas.', 2], ['Estoy pesando 2 kilos de arroz.', 2],
  ['Hoy pesó 80 kg.', 80], ['HOY PESÓ 80 kg.'.normalize('NFD'), 80],
  ['Él hoy pesó 80 kg.', 80], ['El paquete hoy pesó 80 kg.', 80],
  ['Mi hermano se pesó hoy: 80 kg', 80], ['Mi objetivo es pesar 80 kg.', 80],
  ['Peso base del perfil: 80 kg', 80], ['Ayer me pesé y estoy en 80 kg.', 80],
  ['Me pesé hoy y estoy entre 79 y 81 kg.', 80], ['Me pesé hoy: 80 kg o 81 kg.', 80],
  ['Peso 80 kg y 82.', 80], ['Me pesé hoy y estoy en 80 kg, 82 kg.', 80],
  ['Hice sentadillas. Peso: 80 kg.', 80], ['Squats. Weight: 80 kg', 80],
  ['Me pesé hoy y estoy en 80 kg y 82 libras.', 80], ['Today I weigh 80 kg and 81 lbs.', 80],
  ['I weighed 2 kilograms of rice today.', 2], ['My brother weighed 80 kg today.', 80],
  ['I weighed myself yesterday: 80 kg.', 80], ['I weighed in today at 180 pounds.', 180],
  ['My weight was 80 kg.', 80], ['My starting weight is 80 kg.', 80],
  ['I weighed myself today: 80 kg or 79 kg.', 80], ['I weigh 80 kg and 79.', 80],
]) test('IA.1A.1 · reject unsupported personal reading · ' + text, () => {
  assert.deepEqual(validActions([weight(value)], today, text), []);
});

test('IA.1A.1 · the position of today never binds a workout load to the personal reading', () => {
  for (const text of [
    'Me pesé hoy: 80 kg e hice sentadillas con 100 kg.',
    'Levanté 100 kilos y me pesé hoy, 80 kg.',
    'I lifted 100 kg and I weighed myself today at 80 kg.',
  ]) {
    assert.deepEqual(validActions([weight(80)], today, text), [weight(80)], text);
    assert.deepEqual(validActions([weight(100)], today, text), [], text);
  }
});

test('IA.1A.1 · both word orders reach the same pending proposal through server and client', async t => {
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'synthetic';
  t.after(() => { if (key === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = key; });
  t.mock.method(console, 'info', () => {});
  const handler = authorizedAIHandler(api);
  let legacy, model, server;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/api/ai/chat') {
      if (legacy) return Response.json(model);
      const response = await handler.fetch(new Request('http://localhost' + url, options));
      assert.equal(response.status, 200);
      server = await response.clone().json();
      return response;
    }
    // No other RPC, including a write, is possible in this fixture.
    assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com');
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(model) }] } }] });
  });
  for (const [language, variants, incorrect] of [
    ['es', ['Hoy me pesé: 80 kg', 'Me pesé hoy: 80 kg', 'Me pesé hoy y estoy en 80 kg.'], 'Él hoy pesó 80 kg.'],
    ['en', ['Today I weighed myself: 80 kg', 'I weighed myself today: 80 kg', 'I weighed myself today and I’m at 80 kg.'], 'I weighed 80 kg of rice.'],
  ]) {
    model = { reply: language === 'es' ? 'Ya se guardó tu peso.' : 'Your weight was saved.', actions: [weight(80)], presentation: 'none' };
    for (legacy of [false, true]) {
      let first;
      for (const text of [...variants, incorrect]) {
        const client = await generateAIResponse([{ role: 'user', text }], '', today, undefined, undefined, undefined, undefined, language);
        for (const result of legacy ? [client] : [server, client]) {
          assert.notEqual(result.reply, model.reply, text);
          assert.deepEqual(result.actions, text === incorrect ? [] : model.actions, text);
          if (text === incorrect) continue;
          assert.match(result.reply, /confirm/i, text);
          first ??= result.reply;
          assert.equal(result.reply, first);
        }
      }
    }
  }
});
