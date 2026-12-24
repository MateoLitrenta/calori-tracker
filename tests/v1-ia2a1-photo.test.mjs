import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import chat from '../api/ai/chat.ts';
import { hasPhotoQuantity, quantifiesMeal } from '../server/photoEvidence.ts';
import { commercialReferencePlans } from '../src/lib/commercialReferenceCatalog.ts';
import { testAccessToken, testUserId } from './fixtures/ai-auth-mock.mjs';

const today = new Date().toISOString().slice(0, 10);
// A synthetic 1 × 1 PNG. These tests exercise the contract, not image recognition.
const image = { kind: 'image', mimeType: 'image/png',
  data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4u2c1AASOAjWFuIbXAAAAAElFTkSuQmCC' };
const estimate = { description: 'Cereal', calories: 220, proteinG: 4, carbsG: 33, fatG: 8,
  estimated: true, assumptions: ['Cereal'], quantityEvidence: 'visible' };
const action = { type: 'add_meal', estimated: true, payload: {
  name: 'Cereal', dateStr: today, time: '12:30', type: 'Almuerzo', calories: 220, details: 'Cereal',
} };
const proposal = { reply: 'Cereal.', presentation: 'none', quantityEvidence: 'visible', actions: [action] };
const caption = { es: 'Anotá el cereal de la foto que almorcé hoy a las 12:30', en: 'Log the cereal in the photo I ate for lunch today at 12:30' };
const meal = (language, details = '') => ({ language, mode: 'estimate', estimateType: 'meal', text: 'Cereal', details });
const coach = (language, text = caption[language]) => ({ language, today, messages: [{ role: 'user', text }] });

// Exercise both entry points and their commercial settlements with in-memory responses only.
function sandbox(t) {
  const old = ['CALORI_COMMERCIAL_REQUIRE_SCHEMA', 'GEMINI_API_KEY'].map(key => [key, process.env[key]]);
  t.after(() => {
    for (const [key, value] of old) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, { CALORI_COMMERCIAL_REQUIRE_SCHEMA: 'true', GEMINI_API_KEY: 'synthetic' });
  let fixture, events, category;
  t.mock.method(console, 'info', line => { category = JSON.parse(line).category; });
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    if (url.pathname === '/auth/v1/user') return Response.json({ id: testUserId });
    if (url.hostname === 'generativelanguage.googleapis.com') {
      const { contents } = JSON.parse(init.body);
      const sent = contents.flatMap(turn => turn.parts).filter(part => part.inlineData);
      if (sent.length !== 1 || sent[0].inlineData.data !== image.data) events.push('missing or repeated image');
      events.push('provider');
      return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(fixture) }] } }] });
    }
    switch (url.pathname) {
      case '/rest/v1/rpc/get_commercial_entitlements':
        return Response.json({ ...commercialReferencePlans[2], enabled: true, prices: [], subscription: null });
      case '/rest/v1/rpc/reserve_ai_quota': return Response.json({ allowed: true, retry_after_seconds: 3600 });
      case '/rest/v1/rpc/reserve_commercial_ai':
        events.push('reserved');
        return Response.json({ outcome: 'reserved' });
      case '/rest/v1/rpc/settle_commercial_ai': {
        const outcome = JSON.parse(init.body).p_usable_result ? 'consumed' : 'released';
        events.push(outcome);
        return Response.json({ outcome });
      }
      default: events.push('unexpected'); throw Error('Unexpected request');
    }
  });
  return async (body, result, settlement) => {
    fixture = result;
    category = undefined;
    events = [];
    const response = await chat.fetch(new Request('http://localhost/api/ai/chat', {
      method: 'POST', headers: { Authorization: 'Bearer ' + testAccessToken, 'Idempotency-Key': randomUUID() },
      body: JSON.stringify({ attachment: image, ...body }),
    }));
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data));
    assert.deepEqual(events, ['reserved', 'provider', settlement], JSON.stringify({ result, data }));
    if (settlement === 'released') assert.equal(category, 'insufficient_quantity');
    return data;
  };
}

for (const language of ['es', 'en']) {
  const contradiction = language === 'es' ? 'Porción sin escala' : 'Portion without a scale';
  const question = language === 'es' ? /qué cantidad/ : /how much/;
  test('IA.2A.1 photo — contradictory visible evidence releases quota in both routes (' + language + ')', async t => {
    const ask = sandbox(t);
    for (const patch of [{ assumptions: ['Cereal', contradiction] }, { description: contradiction }]) {
      const out = await ask(meal(language), { ...estimate, ...patch }, 'released');
      assert.equal(out.status, 'insufficient_quantity');
      assert.match(out.reply, question);
      assert.equal(out.calories, undefined);
    }
    const invalid = { ...action, payload: { ...action.payload, details: contradiction } };
    for (const patch of [{ reply: contradiction }, { actions: [invalid] }, { actions: [action, invalid] },
      { reply: contradiction, actions: [invalid] }]) {
      const out = await ask(coach(language), { ...proposal, ...patch }, 'released');
      assert.deepEqual(out.actions, []);
      assert.match(out.reply, question);
    }
  });

  test('IA.2A.1 photo — valid scale, explicit amount, and no implicit write permission (' + language + ')', async t => {
    const ask = sandbox(t);
    assert.equal((await ask(meal(language), estimate, 'consumed')).calories, 220);
    assert.equal((await ask(coach(language), proposal, 'consumed')).actions.length, 1);
    const supplied = { quantityEvidence: 'supplied' };
    assert.equal((await ask(meal(language, '200 g'), { ...estimate, ...supplied, assumptions: [contradiction] }, 'consumed')).calories, 220);
    assert.equal((await ask(coach(language, caption[language] + ', 200 g'), { ...proposal, ...supplied }, 'consumed')).actions.length, 1);
    const photoOnly = coach(language, language === 'es' ? '📷 Foto de comida' : '📷 Meal photo');
    assert.deepEqual((await ask(photoOnly, proposal, 'consumed')).actions, []);
    assert.deepEqual((await ask(photoOnly, { ...proposal, reply: contradiction }, 'released')).actions, []);
  });
}

test('IA.2A.1 photo — absent, uncertain and ungrounded assertions release quota', async t => {
  const ask = sandbox(t);
  for (const quantityEvidence of [undefined, 'uncertain', 'supplied', 'unknown', null]) {
    const out = await ask(meal('es'), { ...estimate, quantityEvidence }, 'released');
    assert.equal(out.status, 'insufficient_quantity');
    assert.deepEqual((await ask(coach('es'), { ...proposal, quantityEvidence }, 'released')).actions, []);
  }
});

test('IA.2A.1 photo — keep legacy captions distinct from required estimate evidence', () => {
  for (const amount of ['Una milanesa', 'two eggs', '0,5 kg', '2 portions', '200g']) {
    assert.equal(hasPhotoQuantity({}, amount, 'chat'), true);
    assert.equal(hasPhotoQuantity({}, amount, 'estimate'), false);
    assert.equal(hasPhotoQuantity({ quantityEvidence: 'uncertain' }, amount, 'chat'), false);
  }
  for (const text of ['220 kcal', '12:30', '0 g', '-3 g', '0.0 kg']) {
    assert.equal(hasPhotoQuantity({ quantityEvidence: 'supplied' }, text, 'chat'), false);
  }
  for (const reply of ['SIN   ESCALA', 'Porción estándar', 'Foto recortada', 'No hay escala', 'Cropped', 'No scale', 'Standard portion', 'Cannot tell']) {
    assert.equal(hasPhotoQuantity({ ...proposal, reply }, '', 'chat'), false, reply);
  }
});

test('IA.2A.1 photo — contradictory language and explicit negations in both languages', async t => {
  const ask = sandbox(t);
  for (const [language, assumptions] of [
    ['es', ['No se ve la escala']], ['es', ['No se ve la porción completa']],
    ['en', ['Plate not fully visible']], ['en', ["I can't see the scale"]],
  ]) {
    assert.equal((await ask(meal(language), { ...estimate, assumptions }, 'released')).status, 'insufficient_quantity');
    const out = await ask(coach(language), { ...proposal, reply: assumptions[0] }, 'released');
    assert.deepEqual(out.actions, []);
  }
  for (const [language, reply] of [['en', 'Entire plate visible, not cropped.'], ['es', 'La foto no está recortada.']]) {
    assert.equal((await ask(coach(language), { ...proposal, reply }, 'consumed')).actions.length, 1);
  }
});

test('IA.2A.1 photo — body mass, denied weights and nutrient labels do not identify a serving', async t => {
  const ask = sandbox(t);
  const supplied = { ...estimate, quantityEvidence: 'supplied' };
  for (const [language, text] of [
    ['es', 'Peso 74,2 kg, no sé cuánto cereal había'],
    ['es', 'No eran 200 g, no sé el peso'],
    ['es', 'El frasco indica 20 g de proteína por porción, sin peso del plato'],
    ['en', 'I weigh 74.2 kg. I do not know the amount of cereal.'],
    ['en', 'It was not 200 g. I am unsure.'],
    ['en', '20 g of protein per serving'],
  ]) {
    assert.equal((await ask({ ...meal(language), text }, supplied, 'released')).status, 'insufficient_quantity');
    assert.equal(hasPhotoQuantity({ quantityEvidence: 'supplied' }, text, 'chat'), false);
  }
  for (const text of ['Peso 74,2 kg, comí 200 g', 'No eran 200 g sino 180 g', 'I weigh 74.2 kg, I ate 200 g']) {
    assert.equal(hasPhotoQuantity(supplied, text, 'estimate'), true, text);
  }
});

test('IA.2A.1 photo — keep supplied quantities from all six synthetic label captions', async t => {
  const ask = sandbox(t);
  for (const [language, unit] of [['es', '60 g'], ['es', '350 ml'], ['es', '15 g'], ['es', '240 g'], ['en', '225 g'], ['en', '75 g']]) {
    const text = language === 'es' ? 'Consumí ' + unit + ' de este producto. Usá el rótulo para calcular kcal y macros.'
      : 'I had ' + unit + ' of this product. Use the label to calculate kcal and macros.';
    const out = await ask({ ...meal(language), text }, { ...estimate, quantityEvidence: 'supplied' }, 'consumed');
    assert.equal(out.calories, 220);
  }
});

test('IA.2A.1 photo — an unsupported numeric reply releases the reservation even without actions', async t => {
  const ask = sandbox(t);
  for (const language of ['es', 'en']) {
    const body = coach(language, language === 'es' ? '📷 Foto de comida' : '📷 Meal photo');
    const analysis = { actions: [], presentation: 'none', quantityEvidence: 'uncertain' };
    const reply = language === 'es' ? 'Este alimento tiene 220 kcal en la foto sin escala.' : 'Protein: 20 g. I cannot see the scale.';
    const out = await ask(body, { ...analysis, reply }, 'released');
    assert.deepEqual(out.actions, []);
    assert.match(out.reply, language === 'es' ? /qué cantidad/ : /how much/);
    const description = language === 'es' ? 'Parece cereal. ¿Qué cantidad comiste?' : 'Looks like cereal. How much did you eat?';
    const descriptive = await ask(body, { ...analysis, reply: description }, 'consumed');
    assert.deepEqual(descriptive.actions, []);
    assert.equal(descriptive.reply, description);
  }
  for (const text of ['220 calorías', 'Calories: 220', 'Kcal 120', '20g de proteína', 'Proteínas: 20', 'Fat 5 g', 'Gramos: 200']) {
    assert.equal(quantifiesMeal(text), true, text);
  }
  for (const text of ['Parece cereal.', '¿A las 12:30?', 'No puedo estimar las calorías.', '2 ingredients visible.']) {
    assert.equal(quantifiesMeal(text), false, text);
  }
});
