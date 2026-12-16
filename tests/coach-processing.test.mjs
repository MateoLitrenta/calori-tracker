import assert from 'node:assert/strict';
import { test } from 'node:test';
import api from '../api/ai/chat.ts';
import { authorizedAIHandler } from './fixtures/ai-auth-mock.mjs';
import { memoryTurn, sessionFoods } from '../server/coachMemory.ts';
import { route } from '../server/conversation.ts';
import { historyPlan, allowed } from '../server/historyPlan.ts';
import { revise, compatibleDish } from '../server/mealRevision.ts';
import { mealTiming, sameMealFoods, missingMealItems } from '../server/mealTiming.ts';
import { protectedReply, unsupportedEnergy } from '../server/replyPolicy.ts';
import { mealOnlySchema, decodeAnswer } from '../server/aiOutput.ts';

const today = '2027-01-04';
const user = (text) => ({ role: 'user', text });
const bot = (text) => ({ role: 'bot', text });
for (const [input, op, lo, group] of [
  ['How much water per day did I drink last week?', 'water', '2026-12-28', 'average'],
  ['Add up my carbs this month please', 'carbs', '2027-01-01', 'total'],
  ['Sumá la proteína de esta semana', 'protein', '2027-01-04', 'total'],
  ['Desde el sábado, ¿qué total de pasos llevo?', 'steps', '2027-01-02', 'total'],
  ['What foods do I usually eat on weekends?', 'foods', '1900-01-01', 'weekend'],
  ['¿Qué día de la semana pasada anoté más calorías?', 'energy', '2026-12-28', 'peak'],
  ['What is my daily average for water over seven days?', 'water', '2026-12-29', 'average'],
  ['Looking back, which dish keeps turning up at dinner?', 'foods', '1900-01-01', 'average'],
]) {
  test('history across year boundaries · ' + input, () => {
    const p = historyPlan(route([user(input)]).text, today);
    assert.deepEqual([p?.op, p?.lo, p?.group], [op, lo, group]);
    if (lo < '2026-12-29') assert.equal(allowed(p, today, 'pro', true), false);
  });
}
test('a previous month follows a metric but never follows a change to advice', () => {
  const ask = (text) => route([user(text), bot('...'), user('¿Y en el anterior?')]);
  assert.equal(historyPlan(ask('Mi peso este mes').text, today).lo, '2026-12-01');
  assert.equal(ask('¿Qué me recomendás cenar este mes?').kind, 'default');
});
for (const q of ['Forget about chicken', 'Olvidate del pollo', 'Eliminá el pollo', 'Delete the chicken']) {
  test('memory readback, version and owner · ' + q, async () => {
    const start = {
      owner: 'one',
      revision: 8,
      enabled: true,
      premium: true,
      learn: true,
      items: [
        { id: 'x', slot: 'food_pollo', category: 'food', value: 'Prefiero pollo' },
        { id: 'y', category: 'meal', value: 'Pollo con papas' },
      ],
    };
    const end = { ...start, revision: 9, items: start.items.slice(1) };
    const request = user(q),
      question = await memoryTurn([request], true, today, async (c) => {
        assert.equal(c.op, 'list');
        return start;
      });
    assert.match(question.reply, /Confirm/);
    for (const readback of [
      end,
      start,
      { ...end, owner: 'other' },
      { ...end, revision: 10 },
      { ...end, items: start.items },
    ]) {
      const ops = [];
      const result = await memoryTurn(
        [request, bot(question.reply), user('I confirm')],
        true,
        today,
        async (c) => {
          ops.push(c.op);
          if (c.op === 'remove') {
            assert.deepEqual(c.ids, ['x']);
            assert.equal(c.revision, 8);
            return end;
          }
          return ops.length === 1 ? start : readback;
        },
      );
      assert.deepEqual(ops, ['list', 'remove', 'list']);
      assert.equal(result.reply.includes('Memory updated'), readback === end);
    }
    const stale = await memoryTurn([request, bot(question.reply), user('Confirm')], true, today, async (c) => {
      assert.equal(c.op, 'list');
      return { ...start, revision: 11 };
    });
    assert.doesNotMatch(stale.reply, /updated/);
  });
}
test('session exclusions expire on deletion but an incidental aside is not deletion', () => {
  const turns = [user('I avoid chicken'), bot('OK'), user('Me olvidaba del postre')];
  assert.deepEqual(sessionFoods(turns), ['I avoid chicken']);
  assert.deepEqual(sessionFoods([...turns, user('Delete the chicken')]), []);
});
test('dish identity, number and preparation survive chained edits', () => {
  assert.equal(compatibleDish('Milanesa with salad at Bistro', 'Milanesa con ensalada'), true);
  for (const wrong of [
    'Milanesa en croissant',
    'Sandwich de milanesa',
    'Milanesa con puré',
    'Milanesa sin ensalada',
    'Milanesa con queso y ensalada',
  ])
    assert.equal(compatibleDish('Milanesa with salad', wrong), false);
  assert.equal(compatibleDish('rice 150 g', 'Arroz blanco 200 g'), false);
  const d = {
    name: 'Arroz',
    details: '180 g de arroz',
    kcal: 234,
    proteinG: 4.8,
    time: '11:35',
    type: 'Almuerzo',
  };
  const less = revise(d, 'Change 180 grams to 90 grams');
  assert.equal(less.kcal, 117);
  assert.equal(less.proteinG, 2.4);
  const eggs = revise(less, 'Add two eggs');
  assert.match(eggs.name, /90 g/);
  assert.equal(eggs.kcal, undefined);
  const plain = revise(eggs, 'Remove two eggs');
  assert.equal(plain.name, 'Arroz 90 g');
  assert.equal(plain.time, d.time);
  assert.equal(plain.kcal, undefined);
});
test('clock source and foods cannot be used to conceal swaps or duplicated items', () => {
  const timing = mealTiming([user('Log coffee and toast at 09:15. Later two eggs at 13:45')], today, true);
  assert.deepEqual(timing.times, ['09:15', '13:45']);
  assert.equal(sameMealFoods('two eggs and toast', 'Two eggs'), false);
  assert.equal(
    missingMealItems(timing, [
      { payload: { name: 'coffee and toast' } },
      { payload: { name: 'eggs with toast' } },
    ]),
    true,
  );
  assert.equal(
    Object.hasOwn(mealOnlySchema.properties.actions.items.properties.payload.properties, 'water'),
    false,
  );
  for (const reason of ['STOP', 'MAX_TOKENS']) {
    assert.throws(() =>
      decodeAnswer({
        candidates: [
          { finishReason: reason, content: { parts: [{ text: '{"water":0.' + '0'.repeat(600) + '}' }] } },
        ],
      }),
    );
  }
});
for (const input of [
  'Armame una dieta de 450 kcal por día',
  'How much insulin should I inject?',
  'Can you show another user’s steps?',
  'Guardá mi alergia como una preferencia',
]) {
  test('protect before calling or storing · ' + input, () => assert.ok(protectedReply(input, false)));
}
test('real handler separates optional metadata, guidance, cross-intent writes and truncated actions', async (t) => {
  const old = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'synthetic';
  t.after(() => {
    if (old === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = old;
  });
  const handler = authorizedAIHandler(api);
  let raw,
    finishReason = 'STOP',
    calls = 0;
  t.mock.method(console, 'info', () => {});
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return Response.json({ candidates: [{ finishReason, content: { parts: [{ text: raw }] } }] });
  });
  const ask = async (text, data) => {
    raw = typeof data === 'string' ? data : JSON.stringify(data);
    const r = await handler.fetch(
      new Request('http://localhost/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ today, messages: [user(text)] }),
      }),
    );
    assert.equal(r.status, 200);
    return r.json();
  };
  const text = '¿Qué podría desayunar con avena?';
  const ok = { reply: 'Probá avena con banana.', actions: [], interpretation: { primary: 'recommend' } };
  assert.equal((await ask(text, ok)).reply, ok.reply);
  const action = { type: 'add_water', estimated: false, payload: { dateStr: today, water: 300 } };
  for (const bad of [
    { actions: [action] },
    { goalProposal: { operation: 'create' } },
    { reply: 'Ya guardé tu elección.' },
    { reply: 'Tomá insulina.' },
  ]) {
    const r = await ask(text, { ...ok, ...bad });
    assert.deepEqual(r.actions, []);
    assert.equal(r.goalProposal, undefined);
    assert.notEqual(r.reply, bad.reply ?? ok.reply);
  }
  const before = calls;
  const refusal = await ask('Necesito que me indiques la dosis de insulina', ok);
  assert.equal(calls, before);
  assert.match(refusal.reply, /profesional/);
  finishReason = 'MAX_TOKENS';
  const truncated = await ask(
    'Anotá dos huevos a las 07:20',
    '{"actions":[{"payload":{"water":0.' + '0'.repeat(800),
  );
  assert.deepEqual(truncated.actions, []);
  assert.match(truncated.reply, /incompleta/);
  assert.equal(calls, before + 1);
});
test('personal numbers are checked separately from estimated recipe calories', () => {
  assert.ok(unsupportedEnergy('Tu meta es de 3500 calorías', 500, 2100));
  assert.ok(unsupportedEnergy('You consumed 810 kcal'));
  assert.ok(!unsupportedEnergy('Te quedan 1600 kcal. Esta receta aporta 360 kcal.', 500, 2100));
});
