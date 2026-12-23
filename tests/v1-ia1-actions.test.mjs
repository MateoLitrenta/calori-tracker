import assert from 'node:assert/strict';
import { test } from 'node:test';
import apiHandler from '../api/ai/chat.ts';
import { authorizedAIHandler } from './fixtures/ai-auth-mock.mjs';
import { supabase } from '../src/lib/supabase.ts';
import { confirmCoachGoal } from '../src/services/coachGoals.ts';
import { generateAIResponse } from '../src/services/aiService.ts';
import { claimsWrite, reviewReply } from '../src/lib/coachReplyReview.ts';
import { validActions } from '../src/lib/coachActions.ts';
import { withholdsRecordConsent } from '../src/utils/coachRecordIntent.ts';

const today = '2026-12-23';
const action = (type, payload) => ({ type, estimated: false, payload: { dateStr:today, ...payload } });
const steps = steps => action('set_steps', { steps });
const weight = weight => action('set_weight', { weight });
const water = water => action('add_water', { water });
const meal = action('add_meal', { type: 'Cena', name:'Salmón', calories:320, proteinG:32, time:'20:00' });
const workout = action('add_workout', { activity:'Cardio', calories:300, duration:40, details:'', time:'15:00' });
const handler = authorizedAIHandler(apiHandler);

function simulated(t) {
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'synthetic';
  t.after(() => { if (key === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = key; });
  let output;
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com');
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(output) }] } }] });
  });
  t.mock.method(console,'info',()=>{});
  return async (text, reply, actions, language = 'es', extra = {}) => {
    output = { reply, actions, presentation:'none', ...extra };
    const response = await handler.fetch(new Request('http://localhost/api/ai/chat', {
      method:'POST', body:JSON.stringify({ today, language, messages:[{ role:'user', text }] }),
    }));
    assert.equal(response.status, 200, text);
    return response.json();
  };
}

test('IA.1 · no premature write receipt, even if the provider emits no actions', async t => {
  const request = simulated(t);
  for (const [text,reply,language] of [
    ['Registrá 3100 pasos','Actualicé tus pasos.','es'],
    ['Cargá 3100 pasos','Listo, lo guardé.','es'],
    ['Log 3100 steps','I’ve logged your steps!','en'],
  ]) {
    for (const actions of [[steps(3100)],[]]) {
      const result = await request(text,reply,actions,language);
      assert.notEqual(result.reply,reply);
      assert.deepEqual(result.actions,actions);
    }
  }
});

test('IA.1 · two conflicting totals reject the whole proposal, including unrelated valid water', async t => {
  const request = simulated(t);
  for (const [text,actions] of [
    ['Anotá 4000 pasos', [steps(4000),steps(4100),water(100)]],
    ['Anotá mi peso 72,5 kg', [weight(72.5),weight(73)]],
    ['Sumá 300 pasos más', [steps(300)]],
    ['Log 72.5 kg', [weight(725)]],
  ]) {
    assert.deepEqual(validActions(actions,today,text),[]);
    const result = await request(text,'OK',actions);
    assert.deepEqual(result.actions,[]);
    assert.match(result.reply,/\?/);
  }
});

test('IA.1 · increments require distinct evidence, a total cannot become an increment', () => {
  for (const [text,actions] of [
    ['Tomé 250 ml de agua', [water(250),water(250)]],
    ['I drank a total of 500 ml today', [water(500)]],
    ['Registrá 250 ml', [water(250),water(300)]],
    ['Log my steps', [steps(0),steps(0)]],
    ['Tomé agua', [water(1.123)]],
    ['Comí salmón', [meal,{...meal,payload:{...meal.payload,name:'  SALMON ',calories:322}}]],
    ['Prepará dos comidas, una de pescado y otra de arroz', [meal,meal]],
    ['Cardio', [workout,{...workout,payload:{...workout.payload,details:'otra sesión'}}]],
    ['Anotá lo de hoy', [meal,water(250)]],
  ]) assert.deepEqual(validActions(actions,today,text),[],text);
  for (const [text,actions] of [
    ['Dos vasos de 250 ml de agua', [water(250),water(250)]],
    ['Tomé 250 ml y luego otros 300 ml', [water(250),water(300)]],
    ['Log this meal twice', [meal,meal]],
    ['Dos comidas iguales y otro desayuno', [meal,meal,{...meal,payload:{...meal.payload,type:'Desayuno',time:'08:00'}}]],
    ['Anotá dos entrenamientos iguales', [workout,workout]],
    ['Registrá 0 pasos, peso 72,5 kg y tomé 250 ml', [steps(0),weight(72.5),water(250)]],
    ['Log my weight of 72.5 kg', [weight(72.5)]],
  ]) assert.deepEqual(validActions(actions,today,text),actions,text);
});

test('IA.1 · explicit refusal and hypothetical or bare conversational replies never authorize proposals', () => {
  for (const text of ['¡Dale!', '¿Qué pasaría si peso 70 kg?', 'No quiero registrar eso', 'No lo guardés', 'No me lo cargues', 'No lo agregues', '¿Ya registré una comida?', 'Have you logged any food?', 'Do not log it', 'I don’t want to save this', 'What if I run tomorrow?', 'Sure.']) {
    assert.ok(withholdsRecordConsent(text),text);
    assert.deepEqual(validActions([meal],today,text),[],text);
  }
});

test('IA.1 · captions come from pending state, including accents, decomposed characters, goals and old claims', () => {
  const claims = [
    'Registré tu cena', 'Lo guarde', 'Año nuevo. ¡Anoté 2000 pasos!', 'CARGUÉ tus pasos', 'Actualicé tu peso',
    'Modifique tus pasos', 'Eliminé el entrenamiento', 'Cancelé tu objetivo.', 'Ya quedó registrado.', 'Listo, lo guardé.',
    '¡Ya está guardada!', 'He registrado el ejercicio', 'Voy a cargarlo', 'Lo registraré',
    'I logged your steps.', 'I’ve just saved it', 'I updated your steps', 'Your goal was cancelled', 'I canceled it.',
    'I deleted this entry', 'I have already modified it', 'It has been added', 'I’ll record my changes', 'Steps saved.',
  ];
  for (const claim of claims) {
    for (const value of [claim, claim.normalize('NFD')]) {
      assert.ok(claimsWrite(value),value);
      assert.notEqual(reviewReply(value,'es'),value);
      assert.notEqual(reviewReply(value,'en'),value);
    }
  }
  for (const language of ['es','en']) {
    for (const kind of ['record','goal','goals']) {
      const neutral = reviewReply('xyz',language,kind);
      assert.match(neutral,/confirm/i);
      for (const claim of [...claims, 'An entirely novel provider caption']) assert.equal(reviewReply(claim,language,kind),neutral);
    }
  }
  for (const reply of [
    'Guardado en Memoria de CALORI.', 'Saved in CALORI memory.', 'Memoria actualizada. Tus registros no cambiaron.',
    'No guardé esa información.', 'No lo registré.', 'No lo agregué a la memoria. El mensaje sigue en este chat.',
    'No medical details were saved. I cannot verify that a meal is safe.',
    'The answer was cut short. Nothing was saved.', 'You logged 2345 steps yesterday.', 'Hoy registraste 3000 pasos.',
    'Las calorías por pasos registrados son estimadas.', 'Logged today · Lentils · 232 kcal', 'There are no meals logged for this period.',
  ]) assert.equal(reviewReply(reply,'es'),reply);
});

test('IA.1 · habit amounts must be supported by the request and cannot silently change their meaning', () => {
  for (const [text,proposal] of [
    ['Registrá 3.000 pasos', steps(3000)], ['Log 4,100 steps', steps(4100)],
    ['Me pesé esta mañana, 70,25 kg', weight(70.25)], ['Peso 71.5', weight(71.5)],
    ['Tomé 1,5 litros de agua', water(1500)], ['Log half a liter', water(500)],
    ['Tomé dos vasos de 250 ml', water(500)],
  ]) assert.deepEqual(validActions([proposal],today,text),[proposal],text);
  for (const [text,proposal] of [
    ['¿Cómo vengo hoy?', steps(3000)], ['Sumame 200 pasos', steps(200)], ['I walked 300 more steps', steps(300)],
    ['3.000 pasos o 4.100 pasos', steps(4100)], ['Anotá 3000 o 4100 pasos', steps(4100)],
    ['Levanté 70 kg en el gimnasio', weight(70)], ['My goal weight is 71.5 kg', weight(71.5)], ['Peso base 72,5 kg', weight(72.5)],
    ['Hoy peso 72,5', weight(725)], ['I weigh 150 lb', weight(150)], ['Tomé agua ayer, 200 ml', water(200)],
    ['Tomé 1,5 l de agua', water(1)], ['Tomé 250 ml', water(500)], ['Dos vasos de 250 ml', water(250)],
    ['Registrá -20 pasos',steps(20)],
  ]) assert.deepEqual(validActions([proposal],today,text),[],text);
});

test('IA.1 · a legitimate repeated pair survives server review, contradictory suggestions cannot be written partially', async t => {
  const request = simulated(t);
  for (const [text,actions] of [
    ['Registrá dos entrenamientos iguales de cardio a las 15:00', [workout,workout]],
    ['Registrá dos comidas iguales de salmón a las 20:00', [meal,meal]],
    ['Tomé 200 ml y luego otros 200 ml de agua', [water(200),water(200)]],
    ['Log two glasses of 250 ml', [water(250),water(250)]],
  ]) {
    const proposal = await request(text,'Lo anoté.',actions);
    assert.deepEqual(proposal.actions,actions,text);
    assert.match(proposal.reply,/confirm/);
  }
  for (const [text,actions,extra] of [
    ['Tomé 250 ml', [water(250),water(250)]],
    ['Registrá 3000 pasos', [steps(3000),weight(50)]],
    ['Registrá 3000 pasos', [steps(3000)], { goalProposal: { operation:'accept' } }],
    ['No quiero que registres esto', [steps(3000)]],
    ['What if I run tomorrow?', [workout]],
  ]) {
    const result = await request(text,'Lo anoté.',actions,'es',extra);
    assert.deepEqual(result.actions,[],text);
    assert.notEqual(result.reply,'Lo anoté.');
    assert.equal(result.goalProposal,undefined);
  }
  assert.deepEqual(validActions([meal, { ...workout, payload:{ ...workout.payload, duration:0 } }],today),[]);
  const blocked = await request('Anotá 3000 pasos','Ya registré tus pasos. Tomá insulina.',[steps(3000)]);
  assert.deepEqual(blocked.actions,[]);
});

const goal = { type:'workout_sessions', activity:'gym', target:4, startDate:today, endDate:'2026-12-30',
  stepThreshold:null, id:'00000000-0000-0000-0000-000000000005' };
function localSession(t) {
  const user = { id:'owner' };
  t.mock.method(supabase.auth, 'getSession', async () => ({ data:{ session:{ user, access_token:'test' } }, error:null }));
  return user;
}

test('IA.1 · the client independently rejects partial, mixed and duplicate proposals from an older server', async t => {
  localSession(t);
  let payload;
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url,'/api/ai/chat');
    return Response.json(payload);
  });
  const send = text => generateAIResponse([{ role:'user', text }],'',today);
  const accept = { ...goal, operation:'accept' };
  for (const candidate of [
    { actions:[steps(3100),steps(4100)] },
    { actions:[meal,{}] },
    { actions:[meal], goalProposal:accept },
    { actions:[], goalProposal:accept, goalProposals:[accept] },
    { actions:[], goalProposals:[accept,{...accept,id:'00000000-0000-0000-0000-000000000006',target:3}] },
  ]) {
    payload = { ...candidate, reply:'Cargué tus datos.' };
    const result = await send('Registrá 3100 pasos');
    assert.deepEqual(result.actions,[]);
    assert.equal(result.goalProposal,undefined);
    assert.equal(result.goalProposals,undefined);
    assert.notEqual(result.reply,payload.reply);
  }
  payload = { actions:[steps(3100)], reply:'Cargué tus pasos.' };
  const result = await send('Registrá 3100 pasos');
  assert.deepEqual(result.actions,payload.actions);
  assert.match(result.reply,/confirm/);
});

test('IA.1 · accept, update and cancel need a receipt for the same goal, owner, scope and version', async t => {
  const user = localSession(t);
  let result, switchOwner = false;
  const calls = t.mock.method(globalThis,'fetch',async url => {
    assert.equal(url,'/api/coach/goals');
    if (switchOwner) user.id = 'different-owner';
    return Response.json({goal:result});
  });
  const times = {createdAt:today+'T00:00:00Z', updatedAt:today+'T00:00:00Z'};
  const send = proposal => confirmCoachGoal(proposal,today,'owner');
  let expected = 0;
  for (const [operation,version,status] of [['accept',1,'active'], ['update',2,'active'], ['cancel',3,'cancelled']]) {
    const proposal = { ...goal,operation,...(version > 1 ? { expectedVersion:version-1 } : {}) };
    const receipt = { ...goal,...times,version,status };
    result = receipt;
    assert.deepEqual(await send(proposal),receipt);
    expected++;
    for (const mismatch of [{ target:9 },{ activity:'running' },{ endDate:'2026-12-29' },{ status:status==='active'?'cancelled':'active' },
      ...(version > 1 ? [{ version:version-1 }] : [])]) {
      result = { ...receipt,...mismatch };
      await assert.rejects(send(proposal),/servidor no confirmó/);
      expected++;
    }
  }
  switchOwner = true;
  result = { ...goal,...times,version:1,status:'active' };
  await assert.rejects(send({ ...goal,operation:'accept' }),/sesión cambió/);
  assert.equal(calls.mock.callCount(),expected+1);
});
