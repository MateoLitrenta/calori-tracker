import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import chat from '../api/ai/chat.ts';
import { authorizedAIHandler } from './fixtures/ai-auth-mock.mjs';
import { buildCoachContext } from '../src/utils/coachContext.ts';
import { getRemainingCalories } from '../src/utils/helpers.ts';
import { validActions } from '../src/lib/coachActions.ts';

const { transcripts, answers, interpretations } = JSON.parse(readFileSync(new URL('./fixtures/ia1-synthetic.json', import.meta.url)));
const today = '2026-12-16';
const image = { kind: 'image', mimeType: 'image/jpeg', data: 'YWJj' };
const meal = { mode: 'estimate', estimateType: 'meal' };
const ask = (text, options = {}) => ({ today, messages: [{ role: 'user', text, localTime: '21:00' }], ...options });
const proposal = (time, details = 'Una banana de 100 gramos') => ({ type: 'add_meal', estimated: true,
  payload: { dateStr: today, time, name: 'Banana', type: 'Almuerzo', details, calories: 89 } });

function harness(t) {
  const old = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'synthetic';
  t.after(() => { if (old === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = old; });
  const handler = authorizedAIHandler(chat);
  const calls = [], logs = [];
  t.mock.method(console, 'info', log => logs.push(JSON.parse(log)));
  let answer;
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    calls.push(JSON.parse(options.body));
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: answer }] } }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 12, totalTokenCount: 112 } });
  });
  return { calls, logs, async request(body, result) {
    answer = typeof result === 'string' ? result : JSON.stringify(result);
    const res = await handler.fetch(new Request('http://localhost/api/ai/chat', { method:'POST', body:JSON.stringify(body) }));
    return { status:res.status, data:await res.json() };
  } };
}

test('eight retained synthetic benchmark answers, including abstention, exact weights and advisory reply', async t => {
  const mock = harness(t);
  for (const id of [38,75,110,133,136]) {
    const response = await mock.request({ ...meal, attachment:image }, answers[id]);
    assert.deepEqual(response, {status:200, data:{status:'insufficient_food'}});
    assert.equal(mock.logs.at(-1).category,'insufficient_food');
  }
  for (const id of [1,129]) {
    const answer = answers[id];
    const request = { ...meal, text:answer.description };
    assert.deepEqual((await mock.request(request, answer)).data, { ...answer, estimated:true });
    for (const changes of [{proteinG:-1},{carbsG:null},{fatG:1000},{calories:2500},{description:'100 kg de banana'},
      {description:'200 g de banana'}, {estimated:'false'}]) {
      assert.equal((await mock.request(request, { ...answer,...changes })).status,502);
    }
  }
  const advisory = await mock.request(ask('Tengo fútbol y cena con amigos, organizame el día'), answers[59]);
  assert.equal(advisory.data.reply,answers[59].reply);
  assert.deepEqual(advisory.data.actions,[]);
  assert.equal((await mock.request(ask('Registrá mi peso'), answers[59])).status,502);
});

test('IDs 22, 86, 125, 155 had no raw body. Synthetic malformed payloads never create partial writes', async t => {
  const mock = harness(t);
  for (const bad of ['{','{"reply":"oops"', 'invalid', '{"actions":[', {reply:'ok',actions:[proposal('12:00'),{}]},
    {reply:'ok',actions:[proposal('12:00'),proposal('12:00')]}, '```json\n'+JSON.stringify({reply:'ok',actions:[proposal('12:00')]})+'\n```']) {
    const response = await mock.request(ask('Hola'),bad);
    assert.equal(response.status,502);
    assert.equal(response.data.code,'provider_invalid_response');
    assert.equal(response.data.actions,undefined);
    assert.equal(mock.logs.at(-1).tokens.total,112);
    assert.equal(mock.logs.at(-1).providerCalls,1);
  }
  const safe = await mock.request(ask('Hola'), '```json\n{"reply":"Hola","actions":[]}\n```');
  assert.equal(safe.status,200);
  assert.deepEqual(validActions([proposal('12:00'),{}],today),[]);
});

test('15 real transcripts of synthetic speech use the same editable text path and never invent a time', async t => {
  const mock = harness(t);
  assert.equal(transcripts.length,15);
  for (const [j,text] of transcripts.entries()) {
    const count = mock.calls.length;
    const res = await mock.request(ask(text), interpretations[j] ?? {reply:'Review',actions:[proposal('17:00')]});
    assert.equal(res.status,200);
    assert.equal(res.data.actions.length, [1,5,13].includes(j) ? 1 : 0);
    if (res.data.actions.length) assert.equal(res.data.actions[0].payload.time,'12:00');
    if (j === 9) assert.match(res.data.reply,/todos los alimentos/);
    if (j%4===1) {
      assert.equal(mock.calls.length,count+1);
      assert.ok(mock.calls.at(-1).contents.at(-1).parts[0].text.includes(text));
    } else {
      assert.equal(mock.calls.length,count);
      assert.match(res.data.reply,/hora/i);
    }
  }
  for (const text of ['Anotame una banana de 100 gramos hoy a las 12:00','Log a 100 g banana at noon']) {
    const result = await mock.request(ask(text),{reply:'Review',actions:[proposal('12:00')]});
    assert.deepEqual(result.data.actions,[proposal('12:00')]);
  }
});

test('local day, target, unknown nutrients, owner context and registered-day denominators bypass Gemini', async t => {
  const mock = harness(t);
  const record = { meals:[{name:'Arroz',calories:300,proteinG:6,carbsG:60,fatG:2}],workouts:[{activity:'Running',duration:45,calories:100}],steps:1234,weight:70 };
  const profile = { name:'Lab', age:32, sex:'Masculino', goal:'Déficit', weight:70,height:175,
    records:{[today]:record,'2026-12-15':{...record,meals:[{name:'Manzana',calories:80}]}} };
  const ctx = buildCoachContext(profile,today);
  const query = async (text,coachContext=ctx,language='es') => (await mock.request(ask(text,{coachContext,language}))).data.reply;
  for (const [target,consumed] of [[1962,1645],[1122,0],[2272,1795]]) {
    const current = {...ctx.today, target,consumed,calories:consumed||null};
    const answer = await query('¿Cuántas calorías me quedan?',{...ctx,today:current});
    if (current.calories == null) {
      assert.match(answer,/Sin datos/);
      assert.doesNotMatch(answer,/1122/);
    } else assert.match(answer,new RegExp((target-consumed)+' kcal'));
  }
  assert.match(await query('How many calories do I have left today?',ctx,'en'),new RegExp(getRemainingCalories(record,ctx.today.target)+' kcal'));
  for (const [question,expected] of [
    ['¿Cuántas calorías consumí hoy?','300 kcal'],['Objetivo calórico',ctx.today.target+' kcal'],
    ['¿Cuántas proteínas me faltan?','No hay una meta'],['¿Cuántos carbohidratos consumí?','60 g'],
    ['¿Cuántas grasas consumí?','2 g'],['¿Cuánto peso hoy?','70 kg'],['¿Cuántos pasos hice hoy?','1234'],
    ['¿Qué actividad física hice hoy?','Running'],['¿Qué comidas registré ayer?','Manzana'],
    ['Promedio de calorías de los últimos 7 días','190 kcal'],['Total de pasos de los últimos siete días','2468'],
  ]) assert.ok((await query(question)).includes(expected),question);
  assert.match(await query('How much protein do I have left?',ctx,'en'),/6 g recorded.*No nutrient target/);
  assert.match(await query('Promedio semanal de calorías'),/190 kcal/);
  const personal = { ...ctx, targets:{ proteinG:80, fatG:25, steps:8000, weight:65 } };
  assert.match(await query('¿Cómo voy con mis objetivos?',personal),/Proteínas · 6 \/ 80 g/);
  for (const [question,pattern] of [
    ['¿Cuántas proteínas me faltan?',/74 g/],['¿Estoy cumpliendo mi objetivo de grasas?',/23 g/],
    ['¿Cuánto me falta para alcanzar mi peso objetivo?',/5 kg/],['¿Cuánta agua tomé hoy?',/Sin datos/],
    ['¿Cuántos pasos me faltan?',/6766/],['¿Qué promedio de calorías tuve esta semana?',/190 kcal/],
    ['¿Cuántos días registré comidas este mes?',/2\/16/],['¿Cuántos entrenamientos me quedan esta semana?',/objetivo|meta/],
    ['How many steps do I have left?',/6766/],['How many days did I log meals this month?',/2\/16/],
    ['Am I meeting my fat goal?',/23 g/],['How much protein do I have left?',/74 g/],
  ]) assert.match(await query(question,personal,question.startsWith('¿')?'es':'en'),pattern,question);
  assert.match(await query('¿Cuántas proteínas consumí ayer?'),/Sin datos/);
  assert.match(await query('¿Cuánto peso hoy?',buildCoachContext({...profile,records:{}},today)),/Sin datos/);
  assert.equal(mock.calls.length,0);
});

test('same-day and previous-day meal groups preserve exact times, order, units and user confirmation', async t => {
  const mock = harness(t);
  const body = ask('Anotame una banana de 100 g ayer a las 12:30. Después una banana de 200 g a las 17:00');
  const batch = [proposal('12:30'),proposal('17:00','200 g de banana')];
  for (const a of batch) a.payload.dateStr='2026-12-15';
  const response = actions => mock.request(body,{reply:'Revisá las propuestas.',actions});
  assert.deepEqual((await response(batch)).data.actions,batch);
  assert.equal((await response(batch.slice(0,1))).status,502);
  batch[1].payload.details='200 ml de banana';
  assert.equal((await response(batch)).status,502);
  batch[1].payload.details='200 g de banana';
  batch[0].payload.dateStr=today;
  assert.equal((await response(batch)).status,502);
});
