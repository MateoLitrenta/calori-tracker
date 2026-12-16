import assert from 'node:assert/strict';
import { test } from 'node:test';
import { supabase } from '../src/lib/supabase.ts';
import { generateAIResponse, transcribeAudio, estimateMeal, estimateWorkout } from '../src/services/aiService.ts';
import { AIRequestError } from '../src/services/aiTransport.ts';

function client(t, response) {
  const oldFetch = globalThis.fetch;
  const oldSession = supabase.auth.getSession;
  let requests = [];
  supabase.auth.getSession = async () => ({ data: { session: { access_token: 'test-access-token' } }, error: null });
  globalThis.fetch = async (url, options) => { requests.push({ url, ...options }); return response(); };
  t.after(() => { globalThis.fetch = oldFetch; supabase.auth.getSession = oldSession; });
  return { get requests() { return requests; } };
}

test('all AI modes send the current session bearer and never a client user ID', async t => {
  const mock = client(t, () => Response.json({ reply: 'Hola', actions: [], transcript: 'Audio',
    estimated: true, calories: 100, description: 'Comida', activity: 'Actividad', assumptions: [] }));
  await generateAIResponse([{ role: 'user', text: 'Hola' }], 'contexto', '2026-10-09');
  await transcribeAudio({ kind: 'audio', mimeType: 'audio/webm', data: 'YWJj' });
  const image = { kind: 'image', mimeType: 'image/jpeg', data: 'YWJj' };
  await estimateMeal({ name: 'Comida', details: '', type: 'Snack', attachment: image });
  await estimateWorkout({ activity: 'Actividad', duration: 10, details: '', profile: { sex: 'Masculino', age: 30, weight: 80, height: 180 } });
  assert.equal(mock.requests.length, 4);
  assert.ok(mock.requests.every(request => JSON.parse(request.body).language === 'es'));
  assert.deepEqual(JSON.parse(mock.requests[2].body).attachment, image);
  assert.equal(JSON.parse(mock.requests[1].body).mode, 'transcribe');
  for (const request of mock.requests) {
    assert.equal(request.headers.Authorization, 'Bearer test-access-token');
    assert.equal(JSON.parse(request.body).userId, undefined);
  }
});

test('a take cannot be uploaded with a different account or after canceling while resolving the session', async t => {
  const mock = client(t, () => Response.json({ transcript: 'Audio de prueba' }));
  const audio = { kind: 'audio', mimeType: 'audio/mp4', data: 'YWJj' };
  const session = { access_token: 'synthetic-access-token', user: { id: 'account-b' } };
  supabase.auth.getSession = async () => ({ data: { session }, error: null });
  await assert.rejects(transcribeAudio(audio, 'es', { expectedOwner: 'account-a' }), error => error.status === 401);
  assert.equal(mock.requests.length, 0);

  let finishSession;
  const controller = new AbortController();
  supabase.auth.getSession = () => new Promise(resolve => { finishSession = resolve; });
  const pending = transcribeAudio(audio, 'es', { expectedOwner: 'account-b', signal: controller.signal });
  controller.abort();
  finishSession({ data: { session }, error: null });
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(mock.requests.length, 0);
});

test('goal decisions round-trip only an opaque token and a choice, then accept valid mixed proposals', async t => {
  const goal = { type: 'workout_sessions', activity: 'gym', target: 10,
    startDate: '2026-10-01', endDate: '2026-10-31', stepThreshold: null };
  const existing = { ...goal, id: '10000000-0000-4000-8000-000000000001', version: 5 };
  const requested = { ...goal, target: 15 };
  const decision = { matches: [{ existing, requested }], token: 'synthetic-token', canModify: true };
  const update = { ...requested, id: existing.id, operation: 'update', expectedVersion: existing.version };
  const accept = { ...goal, id: '10000000-0000-4000-8000-000000000002', activity: 'running', operation: 'accept' };
  const conversationId = '10000000-0000-4000-8000-000000000003';
  let payload = { reply: 'Elegí cómo seguir.', actions: [], goalDecision: decision };
  const mock = client(t, () => Response.json(payload));
  const send = (text, decision) => generateAIResponse([{ role: 'user', text }], '', '2026-10-09', undefined,
    undefined, undefined, { conversationId, decision });
  assert.deepEqual((await send('Quiero una meta nueva')).goalDecision, decision);
  payload = { reply: 'Revisá tus propuestas.', actions: [], goalProposals: [update, accept] };
  const submission = { token: decision.token, choice: 'update' };
  assert.deepEqual((await send('Modificar objetivo', submission)).goalProposals, [update, accept]);
  const body = JSON.parse(mock.requests.at(-1).body);
  assert.equal(body.goalConversationId, conversationId);
  assert.deepEqual(body.goalDecision, submission);
  payload.goalProposals = [update, update];
  assert.equal((await send('Modificar objetivo', submission)).goalProposals, undefined);
  payload = { reply: 'Elegí cómo seguir.', actions: [],
    goalDecision: { ...decision, matches: [{ existing, requested: { ...requested, activity: 'running' } }] } };
  assert.equal((await send('Quiero una meta nueva')).goalDecision, undefined);
});

test('missing session does not call endpoint or sign out; renewed session is reused', async t => {
  const mock = client(t, () => Response.json({ reply: 'Hola', actions: [] }));
  supabase.auth.getSession = async () => ({ data: { session: null }, error: null });
  await assert.rejects(generateAIResponse([], '', '2026-10-09'), error => error.status === 401 && /sesión expiró/.test(error.message));
  assert.equal(mock.requests.length, 0);
  supabase.auth.getSession = async () => ({ data: { session: { access_token: 'renewed-token' } }, error: null });
  await generateAIResponse([], '', '2026-10-09');
  assert.equal(mock.requests[0].headers.Authorization, 'Bearer renewed-token');
  supabase.auth.getSession = async () => { throw new Error('private auth network detail'); };
  await assert.rejects(generateAIResponse([], '', '2026-10-09'), error => error.status === 503 && !error.message.includes('sesión expiró'));
  assert.equal(mock.requests.length, 1);
});

test('HTTP status takes precedence over malformed/HTML error bodies and messages contain no external secrets', async t => {
  let status = 401;
  client(t, () => new Response('private secret <html>', { status, headers: { 'Retry-After': '60' } }));
  for (const [value, message] of [[400, /Revisá los datos/], [401, /sesión expiró/], [429, /límite/],
    [500, /Intentá nuevamente/], [502, /Intentá nuevamente/], [503, /Intentá nuevamente/]]) {
    status = value;
    for (const call of [() => generateAIResponse([], '', '2026-10-09'),
      () => transcribeAudio({ kind: 'audio', mimeType: 'audio/webm', data: 'YWJj' }),
      () => estimateMeal({ name: 'Comida', details: '', type: 'Snack', attachment: { kind: 'image', mimeType: 'image/jpeg', data: 'YWJj' } })]) {
      await assert.rejects(call(), error => {
        assert.ok(error instanceof AIRequestError); assert.equal(error.status, status);
        assert.equal(error.retryAfterSeconds, 60); assert.match(error.message, message);
        assert.ok(!error.message.includes('secret')); return true;
      });
    }
  }
});

test('network and malformed success responses are actionable and do not retry requests automatically', async t => {
  const mock = client(t, () => { throw new Error('private network detail'); });
  const messages = [{ role: 'bot', text: 'Historial previo' }, { role: 'user', text: 'Hola' }];
  await assert.rejects(generateAIResponse(messages, '', '2026-10-09'), /No pudimos conectar/);
  assert.equal(mock.requests.length, 1);
  assert.equal(messages.length, 2);
  globalThis.fetch = async () => new Response('malformed', { status: 200 });
  await assert.rejects(generateAIResponse(messages, '', '2026-10-09'), /Intentá nuevamente/);
  assert.equal(messages[0].text, 'Historial previo');
});

test('all four request paths carry the effective English preference and localize safe errors', async t => {
  const mock = client(t, () => Response.json({ reply: 'Hello', actions: [], transcript: 'Hola, good morning.',
    calories: 120, estimated: true, description: 'Soup', activity: 'Walking', assumptions: ['Small portion'] }));
  await generateAIResponse([{ role: 'user', text: 'Hola' }], '', '2026-10-09', undefined, undefined, undefined, undefined, 'en');
  assert.equal(await transcribeAudio({ kind: 'audio', mimeType: 'audio/webm', data: 'YWJj' }, 'en'), 'Hola, good morning.');
  await estimateMeal({ name: 'Soup', details: '', type: 'Almuerzo' }, 'en');
  await estimateWorkout({ activity: 'Walking', duration: 30, details: '', profile: { weight: 75 } }, 'en');
  assert.ok(mock.requests.every(request => JSON.parse(request.body).language === 'en'));
  globalThis.fetch = async () => new Response(null, { status: 429, headers: { 'Retry-After': '30' } });
  await assert.rejects(estimateMeal({ name: 'Soup', details: '', type: 'Almuerzo' }, 'en'),
    error => /today’s request limit/.test(error.message) && error.retryAfterSeconds === 30);
});

test('dictation carries only the paid operation ID into editable text and rejects a changed owner', async t => {
  let id;
  const mock = client(t, () => Response.json({transcript:'Banana',reply:'OK',actions:[]},
    {headers:{'X-Calori-Usage-Changed':'1'}}));
  supabase.auth.getSession = async () => ({data:{session:{user:{id:'a'},access_token:'fixture'}}});
  await transcribeAudio({kind:'audio',mimeType:'audio/mp4',data:'YWJj'},'es',{expectedOwner:'a',onDictation:value=>{id=value;}});
  assert.equal(id,mock.requests[0].headers['Idempotency-Key']);
  const send = owner => generateAIResponse([{role:'user',text:'Banana a las 12'}],'','2026-12-16',
    undefined,undefined,undefined,undefined,'es',id,owner);
  await assert.rejects(send('b'),error=>error.status===401);
  await send('a');
  assert.equal(mock.requests.length,2);
  assert.equal(JSON.parse(mock.requests[1].body).dictationId,id);
});

test('insufficient food remains distinct from offline and invalid JSON in both languages',async t=>{
  client(t,()=>Response.json({status:'insufficient_food'}));
  for(const language of ['es','en']) await assert.rejects(estimateMeal({name:'',details:'',type:'Snack'},language),
    error=>error.code==='insufficient_food');
});
