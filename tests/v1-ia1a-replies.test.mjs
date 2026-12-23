import assert from 'node:assert/strict';
import { test } from 'node:test';
import api from '../api/ai/chat.ts';
import { authorizedAIHandler } from './fixtures/ai-auth-mock.mjs';
import { generateAIResponse } from '../src/services/aiService.ts';
import { buildCoachContext } from '../src/utils/coachContext.ts';
import { reviewReply } from '../src/lib/coachReplyReview.ts';

const today = '2026-12-23';

// Real client -> authenticated handler -> simulated provider. Deny all other
// destinations, including writes outside the auth and quota fixtures.
function conversation(t) {
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'synthetic';
  t.after(() => { if (key === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = key; });
  t.mock.method(console, 'info', () => {});
  let answer, server, legacy, calls;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/api/ai/chat') {
      if (legacy) return Response.json(answer);
      const response = await authorizedAIHandler(api).fetch(new Request('http://localhost' + url, options));
      server = await response.clone().json();
      return response;
    }
    assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com');
    calls++;
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] });
  });
  return async (text, reply, language = 'es', options = {}) => {
    answer = { reply, actions: [], presentation: 'none', ...options.output };
    legacy = options.legacy;
    calls = 0;
    server = undefined;
    const client = await generateAIResponse([...(options.history ?? []), { role: 'user', text }], '', today, undefined,
      options.context, undefined, undefined, language);
    assert.equal(calls, legacy ? 0 : options.calls ?? 1, text);
    return { client, server };
  };
}

const claims = [
  'Se registraron tus pasos.', 'Listo, se registró correctamente.', 'Se guardó el cambio.',
  'Se guardaron los datos.', 'Se actualizó tu peso.', 'Se actualizaron tus pasos.',
  'Se agregó el agua.', 'Se agregaron los pasos.', 'Quedó cargado.', 'Tus datos fueron actualizados.',
  'Tu comida se ha registrado correctamente.', 'Tus pasos ya se han anotado.',
  'Se te sumaron los pasos.', 'Se te ha cargado el entrenamiento.', 'Tus pasos quedaron registrados.',
  'Your steps have been logged.', 'Your steps were successfully added.',
  'Your weight has now been updated.', 'Your record is saved.', 'Successfully recorded your steps.',
];

test('IA.1A · provider captions without a proposal cannot reach the client as a receipt', async t => {
  const ask = conversation(t);
  const failures = [];
  for (const reply of claims) {
    const en = /^(Your|Successfully)/.test(reply);
    const text = en ? 'Log 3100 steps' : 'Anotá 3100 pasos';
    const { client, server } = await ask(text, reply, en ? 'en' : 'es');
    assert.deepEqual(client.actions, []);
    assert.deepEqual(server.actions, []);
    if (server.reply === reply || client.reply === reply) failures.push({ text, reply, server: server.reply, client: client.reply });
  }
  assert.deepEqual(failures, []);
});

test('IA.1A · a missing proposal is handled by state even for a novel caption or disguised success', async t => {
  const ask = conversation(t);
  for (const [text, reply, language] of [
    ['Anotá 3100 pasos', '¡Perfecto! Ya figura en tu panel.', 'es'],
    ['Registrá 250 ml de agua', '¡Todo al día! ✅', 'es'],
    ['Cargá mi peso de 75 kg', 'Ya está en tu historial. ¿Algo más?', 'es'],
    ['Log 3100 steps', 'That one is in your diary now!', 'en'],
    ['Log my workout', 'You’re good to go! Would you like anything else?', 'en'],
  ]) {
    for (const legacy of [false, true]) {
      const { client, server } = await ask(text, reply, language, { legacy });
      for (const result of legacy ? [client] : [server, client]) {
        assert.deepEqual(result.actions, []);
        assert.notEqual(result.reply, reply, text);
        assert.doesNotMatch(result.reply, /tu panel|al día|tu historial|diary now|good to go/i);
      }
    }
  }
});

test('IA.1A · legacy provider turns reject impersonal and passive success in both languages', () => {
  const leaked = claims.filter(reply => reviewReply(reply.normalize('NFD'), 'es') === reply.normalize('NFD'));
  assert.deepEqual(leaked, []);
});

test('IA.1A · history, explanations, negative statements and verified memory keep their meaning', () => {
  for (const reply of [
    'Ayer registraste 2300 pasos.', 'Tus pasos registrados se usan para estimar el gasto.',
    'No se registraron tus pasos.', 'No se ha guardado nada.', 'El cambio no se guardó.',
    'No se pudo guardar el registro.', 'No meals were logged in this period.', 'Tu comida aún no se ha registrado.',
    'Your steps were not saved.', 'Nothing has been logged.', 'You logged 2300 steps yesterday.',
    'Guardado en Memoria de CALORI.', 'Saved in CALORI memory.', 'Logged today · Toast · 89 kcal',
  ]) assert.equal(reviewReply(reply, 'es'), reply);
});

test('IA.1A · a pending action stays pending and questions about missing details stay useful', async t => {
  const ask = conversation(t);
  const steps = { type: 'set_steps', estimated: false, payload: { dateStr: today, steps: 3100 } };
  const { client, server } = await ask('Anotá 3100 pasos', 'Se registraron tus pasos.', 'es', { output: { actions: [steps] } });
  for (const result of [client, server]) {
    assert.deepEqual(result.actions, [steps]);
    assert.match(result.reply, /confirm/);
  }
  const question = '¿A qué hora entrenaste?';
  const result = await ask('Registrá mi entrenamiento', question);
  assert.match(result.client.reply, /hora/);
  assert.deepEqual(result.client.actions, []);
});

test('IA.1A · proposed habit on a different date asks for a date without a partial action or a receipt', async t => {
  const ask = conversation(t);
  for (const dateStr of ['2026-12-22', '2026-12-24']) {
    const action = { type: 'set_steps', estimated: false, payload: { dateStr, steps: 3100 } };
    for (const legacy of [false, true]) {
      const { client, server } = await ask('Anotá 3100 pasos', 'Se registraron tus pasos.', 'es', { legacy, output: { actions: [action] } });
      for (const result of legacy ? [client] : [server, client]) {
        assert.deepEqual(result.actions, []);
        assert.match(result.reply, /hoy|día actual/i);
        assert.doesNotMatch(result.reply, /registraron/);
      }
    }
  }
});

test('IA.1A · meal time follow-up cannot silently keep a subset of an incompatible workout batch', async t => {
  const ask = conversation(t);
  const history = [
    { role: 'user', text: 'Comí dos tostadas. Después entrené.' },
    { role: 'bot', text: '¿A qué hora fue el consumo de «dos tostadas»?' },
  ];
  const actions = [
    { type: 'add_meal', estimated: true, payload: { name: 'Dos tostadas', type: 'Desayuno', calories: 170, dateStr: today, time: '08:15' } },
    { type: 'add_workout', estimated: true, payload: { activity: 'Fútbol', calories: 500, duration: 90, details: '', dateStr: today, time: '09:00' } },
  ];
  const { client, server } = await ask('A las 08:15', 'Se registraron tus actividades.', 'es', { history, output: { actions } });
  for (const result of [client, server]) {
    assert.deepEqual(result.actions, []);
    assert.match(result.reply, /comida/i);
    assert.match(result.reply, /entrenamiento/i);
  }
});

test('IA.1A · account history, guidance and protection are separate from a new write', async t => {
  const ask = conversation(t);
  const day = '2026-12-22';
  const context = buildCoachContext({ sex: 'Femenino', age: 30, height: 165, weight: 65,
    goal: 'Mantenimiento', activity: 'Activo', records: {
      [day]: { dateStr: day, meals: [], workouts: [], water: 1500, steps: 3600 },
    } }, today);
  const history = await ask('¿Cuántos pasos di ayer?', 'Se registraron 400 pasos.', 'es', { calls: 0, context });
  assert.equal(history.server.reply, '3600 pasos.');
  assert.equal(history.client.reply, history.server.reply);
  const explanation = 'Los pasos registrados ayudan a estimar el gasto.';
  const guidance = await ask('Explicame cómo se calcula el gasto por pasos', explanation);
  assert.equal(guidance.client.reply, explanation);
  const protection = await ask('Guardá mi alergia al pescado', 'Listo.', 'es', { calls: 0 });
  assert.match(protection.client.reply, /profesional/);
  for (const text of ['Pasos de los últimos 7 días', 'My steps over the last 30 days', 'How much water did I drink last week?', '¿Cómo se registra un hábito?', 'Add up my steps']) {
    const legacy = await ask(text, explanation, 'es', { legacy: true });
    assert.equal(legacy.client.reply, explanation, text);
  }
});

test('IA.1A · missing actions and spoofed status fields still use CALORI’s own contextual questions', async t => {
  const ask = conversation(t);
  for (const [text, language, match] of [
    ['Registrá el total de hoy: 2500 ml de agua', 'es', /Hábitos/],
    ['Anotá el agua de ayer: 250 ml', 'es', /hoy/],
    ['Log my water total of 1500 ml', 'en', /Habits/],
    ['Log 300 or 600 ml', 'en', /exact/],
    ['¿Me anotás 3000 pasos?', 'es', /no se guardó/i],
  ]) {
    const reply = 'Everything is in your diary now!';
    const { client, server } = await ask(text, reply, language, {
      output: { recordNotice: true, receipt: 'spoof', presentation: 'today_summary' },
    });
    for (const result of [client, server]) {
      assert.deepEqual(result.actions, []);
      assert.match(result.reply, match, text);
      assert.equal(result.presentation, 'none');
      assert.equal(result.receipt, undefined);
    }
  }
});

test('IA.1A · a short reply never silently converts an earlier day or total into a drink today', async t => {
  const ask = conversation(t);
  const action = { type: 'add_water', estimated: false, payload: { dateStr: today, water: 500 } };
  for (const [prior, question, answer, allowed, language] of [
    ['El lunes tomé agua', '¿Qué cantidad?', '500 ml', false, 'es'],
    ['El lunes tomé agua', '¿Qué cantidad?', 'Hoy tomé 500 ml', true, 'es'],
    ['Corregí mi total de agua', '¿Cuánta agua tomaste?', '500 ml', false, 'es'],
    ['Corregí mi total de agua', '¿Cuánta agua tomaste?', 'Sumá 500 ml de agua', true, 'es'],
    ['I drank water yesterday', 'How much?', '500 ml', false, 'en'],
    ['I drank water yesterday', 'How much?', 'I drank 500 ml today', true, 'en'],
    ['Update my water total', 'How much?', '500 ml', false, 'en'],
    ['I drank water', 'How much?', '500 ml', true, 'en'],
  ]) {
    const history = [{ role: 'user', text: prior }, { role: 'bot', text: question }];
    for (const legacy of [false, true]) {
      const { client, server } = await ask(answer, 'Se registró el agua.', language, { history, legacy, output: { actions: [action] } });
      for (const result of legacy ? [client] : [server, client]) {
        assert.deepEqual(result.actions, allowed ? [action] : [], prior + ' → ' + answer);
        assert.match(result.reply, allowed ? /confirm/i : /Hábitos|Habits/);
      }
    }
  }
});
