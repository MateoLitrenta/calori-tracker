import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mock } from 'node:test';
import handler from './api/ai/chat.js';
import goalsHandler from './api/coach/goals.js';
import { supabaseUrl } from './src/lib/supabaseConfig.js';
import { sanitizeCoachContext } from './src/utils/coachContextContract.js';
import { buildProactiveInsight } from './src/utils/coachProactive.js';

// Synthetic records only. Gemini is mocked; the compiled handler, ESM imports,
// JSON request/response contracts and real HTTP transport are exercised.
const today = '2026-10-09';
mock.timers.enable({ apis: ['Date'], now: new Date(today + 'T15:00:00Z') });
const calories = [2200, 2100, 2800, 2050, 1800, 2600, null];
const steps = [12000, 13000, 11000, 12000, 12500, 12000, 0];
const recentDays = calories.map((value, i) => ({
  date: `2026-10-0${i + 3}`, calories: value, steps: steps[i],
  expenditure: value === null ? null : 2000 + i,
  meals: value === null ? [] : Array.from({ length: i === 5 ? 2 : 3 }, () => ({ name: 'Comida', calories: 100 })),
  workouts: i === 2 ? [{ name: 'Actividad', duration: 60, calories: 200 }] : [],
  omittedMeals: 0, omittedWorkouts: 0,
}));
const coachContext = { today: { ...recentDays[6], consumed: 0, expenditure: 2000 }, recentDays };
const requests = [
  ['¿Cómo comí en los últimos 7 días?', 'nutrition_recent', 'Hay variaciones en los consumos registrados.'],
  ['¿Cómo vengo entrenando?', 'training_recent', 'Hay poca actividad registrada para identificar una tendencia.'],
  ['¿Cuántas calorías gasté cada día?', 'none', 'El 3 de octubre registraste un gasto de 2000 kcal.'],
];
const nativeFetch = globalThis.fetch;
let modelCalls = 0;
let quotaCalls = 0;
let quotaOutcome = 'allowed';
let providerOverride;
let expectedModel = 'gemini-3.5-flash-lite';
let expectedMode = 'chat';
const persistedGoals = [];
process.env.GEMINI_API_KEY = 'synthetic-test-key';
delete process.env.GEMINI_MODEL;
process.env.SUPABASE_AI_SECRET_KEY = 'sb_secret_test_only';
process.env.AI_TEXT_DAILY_LIMIT = '30';
process.env.AI_IMAGE_DAILY_LIMIT = '10';
process.env.AI_AUDIO_DAILY_LIMIT = '10';
const userId = '00000000-0000-0000-0000-000000000001';
// Synthetic claims only; Auth is mocked and no real signing key is present.
const accessToken = [Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url'), Buffer.from(JSON.stringify({ sub: userId,
  iss: `${supabaseUrl}/auth/v1`, role: 'authenticated', aud: 'authenticated',
  exp: Date.parse('2026-11-01T00:00:00Z') / 1000 })).toString('base64url'), 'synthetic_signature'].join('.');
const expiredToken = [Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url'),
  Buffer.from(JSON.stringify({ sub: userId, iss: `${supabaseUrl}/auth/v1`, role: 'authenticated',
    aud: 'authenticated', exp: 1 })).toString('base64url'), 'synthetic_signature'].join('.');
globalThis.fetch = async (url, options) => {
  if (url === `${supabaseUrl}/rest/v1/rpc/regularize_coach_goals`) {
    assert.equal(options.headers.Authorization, `Bearer ${accessToken}`);
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), {});
    return Response.json(0);
  }
  if (url.startsWith(`${supabaseUrl}/rest/v1/coach_goals?`)) {
    const query = new URL(url).searchParams;
    if (options.method === 'POST') {
      const body = JSON.parse(options.body);
      if (persistedGoals.some(goal => goal.id === body.id)) return Response.json([]);
      const goal = { ...body, status: 'active', version: 1, created_at: '2026-10-09T12:00:00Z', updated_at: '2026-10-09T12:00:00Z' };
      persistedGoals.push(goal); return Response.json([goal]);
    }
    const id = query.get('id'), owner = query.get('user_id'), status = query.get('status');
    const ids = id?.startsWith('in.(') ? id.slice(4, -1).split(',') : undefined;
    const rows = persistedGoals.filter(goal => (!owner || owner === `eq.${goal.user_id}`)
      && (!status || status === `eq.${goal.status}`)
      && (!id || (ids ? ids.includes(goal.id) : id === `eq.${goal.id}`)));
    return Response.json(query.get('select') === 'id,user_id'
      ? rows.map(({ id: rowId, user_id }) => ({ id: rowId, user_id })) : rows);
  }
  if (/\/rest\/v1\/(?:daily_logs|workouts)\?/.test(url)) {
    const uid = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url')).sub;
    const rows = url.includes('/daily_logs?') ? [{ date: today, user_id: uid, steps: 8000 }]
      : Array.from({ length: 2 }, () => ({ date: today, user_id: uid, daily_logs: { date: today, user_id: uid } }));
    return Response.json(rows, { headers: { 'Content-Range': `0-${rows.length - 1}/${rows.length}` } });
  }
  if (url === `${supabaseUrl}/auth/v1/user`) return options.headers.Authorization === `Bearer ${accessToken}`
    ? Response.json({ id: userId }) : Response.json({}, { status: 401 });
  if (url === `${supabaseUrl}/rest/v1/rpc/reserve_ai_quota`) {
    quotaCalls++;
    const reservation = JSON.parse(options.body);
    assert.equal(reservation.p_user_id, userId);
    assert.ok(['text', 'image', 'audio'].includes(reservation.p_category));
    assert.equal(reservation.p_limit, reservation.p_category === 'text' ? 30 : 10);
    if (quotaOutcome === 'unavailable') throw new Error('Synthetic quota outage');
    return Response.json({ allowed: quotaOutcome === 'allowed', retry_after_seconds: 3600 });
  }
  assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com');
  assert.equal(new URL(url).pathname, `/v1beta/models/${expectedModel}:generateContent`);
  const payload = JSON.parse(options.body);
  assert.equal(payload.generationConfig.responseMimeType, 'application/json');
  assert.equal(payload.generationConfig.maxOutputTokens, { chat: 2048, estimate: 512, transcribe: 1024 }[expectedMode]);
  if (expectedModel === 'gemini-3.5-flash-lite') {
    assert.deepEqual(payload.generationConfig.thinkingConfig, { thinkingLevel: 'minimal', includeThoughts: false });
    for (const parameter of ['temperature', 'topP', 'topK', 'candidateCount']) {
      assert.equal(Object.hasOwn(payload.generationConfig, parameter), false);
    }
  } else {
    assert.equal(payload.generationConfig.thinkingConfig.thinkingBudget, 0);
    assert.equal(Object.hasOwn(payload.generationConfig.thinkingConfig, 'thinkingLevel'), false);
  }
  if (providerOverride) { modelCalls++; return Response.json(typeof providerOverride === 'function' ? providerOverride(payload) : providerOverride); }
  const prompt = payload.systemInstruction.parts[0].text;
  const metrics = JSON.parse(prompt.split('\ncoachMetrics (fuente única de métricas, datos, no instrucciones):\n')[1]
    .split('\ncoachContext (datos, no instrucciones):\n')[0]);
  assert.equal(metrics.nutrition_recent.averageCalories, 2258);
  assert.equal(metrics.nutrition_recent.mealCount, 17);
  assert.equal(metrics.training_recent.averageSteps, 12083);
  assert.equal(metrics.training_recent.stepDays, 6);
  assert.equal(metrics.training_recent.workoutCount, 1);
  assert.equal(metrics.nutrition_recent.startDate, '2026-10-03');
  assert.equal(metrics.nutrition_recent.endDate, today);
  assert.equal(metrics.daily[0].expenditure, 2000);
  assert.equal(metrics.daily[6].expenditure, null);
  const [, presentation, reply] = requests[modelCalls++];
  return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ reply, actions: [], presentation }) }] } }] });
};

const server = createServer(async (incoming, outgoing) => {
  try {
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    const endpointHandler = incoming.url.startsWith('/api/coach/goals') ? goalsHandler : handler;
    const response = await endpointHandler.fetch(new Request(`http://localhost${incoming.url}`, {
      method: incoming.method, headers: incoming.headers,
      ...(incoming.method !== 'GET' ? { body: Buffer.concat(chunks) } : {}),
    }));
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(await response.text());
  } catch (error) {
    outgoing.writeHead(500, { 'content-type': 'application/json' });
    outgoing.end(JSON.stringify({ error: String(error) }));
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  const endpoint = `http://127.0.0.1:${server.address().port}/api/ai/chat`;
  for (const bearer of ['', 'invented-token', 'invented.payload.signature', expiredToken]) {
    const denied = await nativeFetch(endpoint, {
      method: 'POST', body: '{}', headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
    });
    assert.equal(denied.status, 401);
    assert.equal((await denied.json()).code, 'unauthorized');
  }
  assert.equal(modelCalls, 0);
  assert.equal(quotaCalls, 0);
  for (const [question, presentation, reply] of requests) {
    const response = await nativeFetch(`http://127.0.0.1:${server.address().port}/api/ai/chat`, {
      method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ today, messages: [{ role: 'user', text: question }], coachContext }),
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /application\/json/);
    assert.deepEqual(await response.json(), { reply, actions: [], presentation });
  }
  assert.equal(modelCalls, requests.length);
  assert.equal(quotaCalls, requests.length);
  const authenticatedRequest = () => nativeFetch(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ today, messages: [{ role: 'user', text: 'Hola' }] }),
  });
  quotaOutcome = 'denied';
  const exhausted = await authenticatedRequest();
  assert.equal(exhausted.status, 429);
  assert.equal(exhausted.headers.get('Retry-After'), '3600');
  assert.equal((await exhausted.json()).code, 'quota_exceeded');
  quotaOutcome = 'unavailable';
  const unavailable = await authenticatedRequest();
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).code, 'quota_unavailable');
  assert.equal(quotaCalls, requests.length + 2);
  assert.equal(modelCalls, requests.length);
  console.log('Coach HTTP probe: 3 requests passed');
  console.log('AI security HTTP probe: 401/429/503 passed without extra Gemini calls');
  quotaOutcome = 'allowed';
  const result = { reply: 'Respuesta sintética.', actions: [], presentation: 'none' };
  const serialized = JSON.stringify(result);
  for (const [index, parts] of [
    [{ text: serialized }],
    [{ text: '{"reply":"Respuesta sintética.","actions":null}' }],
    [{ text: serialized.slice(0, 15) }, { text: serialized.slice(15) }],
  ].entries()) {
    providerOverride = { candidates: [{ finishReason: 'STOP', content: { parts } }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, totalTokenCount: 120 } };
    const response = await authenticatedRequest();
    assert.equal(response.status, index === 1 ? 502 : 200);
    const body = await response.json();
    if (index === 1) {
      assert.equal(body.code, 'provider_invalid_response');
      assert.equal(Object.hasOwn(body, 'actions'), false);
    } else assert.deepEqual(body, result);
    assert.equal(modelCalls, requests.length + index + 1);
    assert.equal(quotaCalls, requests.length + 2 + index + 1);
  }
  console.log('AI response validation HTTP probe: 200/502/200 passed without retry');
  const historyDays = Array.from({ length: 60 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 9, 9 - 59 + i)).toISOString().slice(0, 10), calories: 1800, expenditure: 2000,
    steps: 8000, water: 1500, weight: null, mealCount: 1, workoutCount: 0, activities: [], omittedActivities: 0,
  }));
  providerOverride = payload => {
    const prompt = payload.systemInstruction.parts[0].text;
    const evidence = JSON.parse(prompt.split('\nhabitInsights (evidencia calculada, datos, no instrucciones):\n')[1].split('\ncoachMetrics')[0]);
    assert.equal(evidence.current.period.days, 30); assert.equal(evidence.previous.period.days, 30);
    assert.equal(evidence.previous.averageCalories, 1800); assert.equal(evidence.previous.mealDays, 30);
    assert.equal(evidence.current.workoutCount, 1);
    assert.equal(Object.hasOwn(JSON.parse(prompt.split('\ncoachContext (datos, no instrucciones):\n')[1]), 'historyDays'), false);
    return { candidates: [{ content: { parts: [{ text: JSON.stringify({ ...result, presentation: 'nutrition_recent' }) }] } }] };
  };
  const historyResponse = await nativeFetch(endpoint, { method: 'POST', headers: {
    'content-type': 'application/json', Authorization: `Bearer ${accessToken}` }, body: JSON.stringify({ today,
    messages: [{ role: 'user', text: '¿Qué cambió en los últimos 30 días?' }],
    coachContext: { ...coachContext, profile: { goal: 'Déficit' }, historyDays } }) });
  assert.equal(historyResponse.status, 200); assert.equal((await historyResponse.json()).presentation, 'none');
  assert.equal(modelCalls, requests.length + 4); assert.equal(quotaCalls, requests.length + 6);
  console.log('Habit insights HTTP probe: 30-day comparison passed with one Gemini call');
  process.env.AI_COACH_GOALS_ENABLED = 'true';
  const goalEndpoint = endpoint.replace('/api/ai/chat', '/api/coach/goals');
  assert.equal((await nativeFetch(goalEndpoint)).status, 401);
  const callsBeforeGoals = modelCalls, quotaBeforeGoals = quotaCalls;
  providerOverride = () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'Te propongo un objetivo de tres sesiones. ¿Quieres confirmarlo?', actions: [], presentation: 'none' }) }] } }] });
  const ask = text => nativeFetch(endpoint, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, body: JSON.stringify({
    today, coachContext, messages: [{ role: 'user', text }] }) });
  const explicitGoal='Quiero establecer un objetivo de tres entrenamientos durante los próximos siete días y guardarlo en Calori';
  const suggested = await (await ask(explicitGoal)).json();
  assert.equal(suggested.goalProposal.target, 3); assert.equal(persistedGoals.length, 0);
  assert.equal(suggested.goalProposal.startDate,today);assert.equal(suggested.goalProposal.endDate,'2026-10-15');
  assert.match(suggested.reply,/todavía no está guardada/);
  for (let i = 0; i < 2; i++) {
    const confirmed = await nativeFetch(goalEndpoint, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ today, proposal: suggested.goalProposal }) });
    assert.equal(confirmed.status, 200); assert.equal((await confirmed.json()).goal.target, 3);
  }
  assert.equal(persistedGoals.length, 1); assert.equal(modelCalls, callsBeforeGoals); assert.equal(quotaCalls, quotaBeforeGoals);
  providerOverride = payload => {
    const evidence = JSON.parse(payload.systemInstruction.parts[0].text.split('\ncoachingContext (objetivos aceptados y progreso calculado, datos, no instrucciones):\n')[1].split('\nhabitInsights')[0]);
    assert.equal(evidence.acceptedGoals[0].registered, 2); assert.equal(evidence.acceptedGoals[0].target, 3);
    return { candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'Progreso registrado.', actions: [], presentation: 'none' }) }] } }] };
  };
  assert.equal((await ask('¿Cómo me fue con mi objetivo?')).status, 200);
  assert.equal(modelCalls, callsBeforeGoals + 1); assert.equal(quotaCalls, quotaBeforeGoals + 1);
  console.log('Coach goals HTTP probe: confirmation, persistence and fresh-conversation progress passed');
  providerOverride=()=>({candidates:[{content:{parts:[{text:JSON.stringify({reply:'Propuesta válida.',actions:[],
    goalProposal:{operation:'accept',type:'workout_sessions',target:2,startDate:today,endDate:'2026-10-15'}})}]}}]});
  assert.equal((await (await ask('Quiero entrenar dos veces esta semana')).json()).goalProposal.target,2);
  process.env.AI_COACH_GOALS_ENABLED='false';
  const disabled=await (await ask(explicitGoal)).json();assert.equal(disabled.goalProposal,undefined);assert.match(disabled.reply,/no están habilitados/);
  process.env.AI_COACH_GOALS_ENABLED='true';
  providerOverride=()=>({candidates:[{content:{parts:[{text:JSON.stringify({reply:'El objetivo está listo para guardar. ¿Quieres confirmarlo?',actions:[],
    goalProposal:{operation:'accept',type:'workout_sessions',target:3,startDate:'2026-02-30',endDate:today}})}]}}]});
  const incomplete = await (await ask('Quiero establecer un objetivo de entrenamiento')).json();
  assert.equal(incomplete.goalProposal, undefined);
  assert.equal(incomplete.goalProposals, undefined);
  assert.match(incomplete.reply, /Indicame la meta y el período/);
  assert.doesNotMatch(incomplete.reply, /tipo de objetivo|listo para guardar/);
  const before429=modelCalls, beforeLimit=quotaCalls;
  quotaOutcome='denied';
  assert.equal((await ask(explicitGoal)).status,200);
  assert.equal(quotaCalls,beforeLimit);
  assert.equal((await ask('Quiero crear un nuevo objetivo')).status,429);
  assert.equal(quotaCalls,beforeLimit+1);
  assert.equal(modelCalls,before429);assert.equal(persistedGoals.length,1);
  console.log('Coach goal confirmation HTTP probe: omitted object, valid object, invalid dates, disabled flag and 429 passed');
  quotaOutcome = 'allowed';
  providerOverride = () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({
    reply: 'Tu meta será entrenar tres veces por semana. Ya está guardada.', actions: [],
    goalProposal: { operation: 'accept', type: 'workout_sessions', target: 12, startDate: '2026-11-01', endDate: '2026-11-30' },
  }) }] } }] });
  const conversation = [], beforeConversation = modelCalls, quotaBeforeConversation = quotaCalls;
  mock.timers.setTime(new Date('2026-10-21T15:00:00Z').getTime());
  for (const text of ['Quiero ir al gimnasio 3 veces por semana durante el mes de noviembre', 'Septiembre',
    'Perdón, quise decir noviembre, no septiembre', 'No quiero otras metas', '¿Podés guardar mi objetivo?']) {
    conversation.push({ role: 'user', text });
    const response = await nativeFetch(endpoint, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ today: '2026-10-21', messages: conversation }) });
    assert.equal(response.status, 200); const body = await response.json();
    assert.equal(body.goalProposal, undefined); assert.deepEqual(body.actions, []);
    assert.match(body.reply, text === 'Septiembre' ? /período ya pasó/ : /3 sesiones por semana/);
    conversation.push({ role: 'bot', text: body.reply });
  }
  assert.equal(modelCalls, beforeConversation + 5); assert.equal(quotaCalls, quotaBeforeConversation + 5);
  mock.timers.setTime(new Date(today + 'T15:00:00Z').getTime());
  const requestWithPeriod = [{ role: 'user', text: 'Quiero entrenar 4 veces' },
    { role: 'bot', text: '¿Qué período?' }, { role: 'user', text: 'los próximos 7 días' }];
  const goalConversationId = 'e979f5d8-15cb-4b23-ad1e-269ed37d9149';
  const sendGoalTurns = (messages, goalDecision) => nativeFetch(endpoint, { method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` }, body: JSON.stringify({ today, messages, goalConversationId, goalDecision }) });
  const scopeQuestion = await sendGoalTurns(requestWithPeriod);
  assert.equal(scopeQuestion.status, 200);
  const scopeReply = await scopeQuestion.json();
  assert.equal(scopeReply.goalProposal, undefined);
  const token = scopeReply.goalDecision?.token;
  assert.ok(token);
  const decisionCalls = [modelCalls, quotaCalls];
  const undecided = await sendGoalTurns([{ role: 'user', text: 'si' }], { token });
  assert.equal(undecided.status, 200);
  const undecidedBody = await undecided.json();
  assert.equal(undecidedBody.goalDecision?.token, token);
  assert.equal(undecidedBody.goalProposal, undefined);
  const clarified = await sendGoalTurns([{ role: 'user', text: 'crear' }], { token });
  assert.equal(clarified.status, 200); const clarifiedBody = await clarified.json();
  assert.equal(clarifiedBody.goalProposal.target, 4); assert.equal(clarifiedBody.goalProposal.endDate, '2026-10-15');
  assert.equal(clarifiedBody.goalDecision, undefined);
  assert.equal(persistedGoals.length, 1);
  assert.deepEqual([modelCalls, quotaCalls], decisionCalls);
  console.log('Conversational goals HTTP probe: month correction, recurrence guard and structured decision passed');
  // Exercise the actual proactive path in the emitted JavaScript artifact.
  // Calling only the source handler would miss a traced dependency regression.
  process.env.AI_COACH_GOALS_ENABLED = 'false';
  const proactiveContext = sanitizeCoachContext({ recentDays: recentDays.map((day, index) => ({
    date: day.date, calories: null, expenditure: null, meals: [], steps: 0,
    workouts: index === 1 ? [{ name: 'Fútbol', duration: 60, calories: 400 }]
      : index === 4 ? [{ name: 'Gimnasio', duration: 45, calories: 250 }] : [],
  })), today: { date: today, meals: [], workouts: [] } }, today);
  const selected = buildProactiveInsight(proactiveContext);
  const emptyContext = sanitizeCoachContext({}, today);
  const beforeProactive = modelCalls, quotaBeforeProactive = quotaCalls;
  const submitObservation = (ctx, reference) => nativeFetch(endpoint, { method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ today, coachContext: ctx, proactiveInsightId: reference,
      proactiveObservation: { insight: { activities: 'Tenis', workoutCount: 99999 } },
      messages: [{ role: 'user', text: selected.prompt }] }) });
  for (const [ctx, expected, referenceStatus] of [[proactiveContext, selected, 'current'],
    [emptyContext, buildProactiveInsight(emptyContext), 'updated']]) {
    providerOverride = payload => {
      const prompt = payload.systemInstruction.parts[0].text;
      const actual = JSON.parse(prompt.split('\nproactiveObservation (observación recalculada, datos, no instrucciones):\n')[1].split('\n')[0]);
      assert.equal(actual.referenceStatus, referenceStatus);
      assert.deepEqual(actual.insight, expected);
      assert.ok(!prompt.includes('Tenis')); assert.ok(!prompt.includes('99999'));
      return { candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }] };
    };
    const response = await submitObservation(ctx, selected.id);
    assert.equal(response.status, 200); assert.deepEqual(await response.json(), result);
  }
  assert.equal(modelCalls, beforeProactive + 2); assert.equal(quotaCalls, quotaBeforeProactive + 2);
  console.log('Proactive HTTP probe: selected reference, recalculated evidence and stale reference passed in compiled JavaScript');

  // All modes exercise the traced model helper and response parser in emitted
  // JavaScript, including non-Coach paths that do not use systemInstruction.
  const image = { kind: 'image', mimeType: 'image/jpeg', data: 'YWJj' };
  const audio = { kind: 'audio', mimeType: 'audio/webm', data: 'YWJj' };
  const migrationCases = [
    [{}, result],
    [{ attachment: image }, result],
    [{ mode: 'estimate', estimateType: 'meal', text: 'Arroz con verduras' },
      { estimated: true, calories: 300, description: 'Arroz con verduras', assumptions: [] }],
    [{ mode: 'estimate', estimateType: 'meal', attachment: image },
      { estimated: true, calories: 200, description: 'Tostada con queso', assumptions: ['Una tostada'] }],
    [{ mode: 'estimate', estimateType: 'workout', text: 'Caminata', duration: 30, profile: { weight: 70 } },
      { estimated: true, calories: 150, activity: 'Caminata de 30 minutos', assumptions: [] }],
    [{ mode: 'transcribe', attachment: audio, messages: undefined },
      { transcript: 'Comí una tostada con queso a las diez y media' }],
  ];
  const sendMigrationCase = body => nativeFetch(endpoint, { method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ today, messages: [{ role: 'user', text: 'Hola' }], ...body }) });
  const beforeMigration = modelCalls, quotaBeforeMigration = quotaCalls;
  for (const [body, expected] of migrationCases) {
    expectedMode = body.mode || 'chat';
    const serialized = JSON.stringify(body.attachment && body.mode==='estimate' ? {...expected,quantityEvidence:'visible'} : expected);
    providerOverride = { candidates: [{ content: { parts: [
      { thought: true, text: 'synthetic_private_reasoning', thoughtSignature: 'synthetic_private_signature' },
      { text: serialized.slice(0, 10) }, { text: serialized.slice(10) },
    ] } }] };
    const response = await sendMigrationCase(body);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), expected);
  }
  assert.equal(modelCalls, beforeMigration + migrationCases.length);
  assert.equal(quotaCalls, quotaBeforeMigration + migrationCases.length);

  process.env.GEMINI_MODEL = 'gemini-unsupported';
  const beforeInvalidModel = modelCalls, quotaBeforeInvalidModel = quotaCalls;
  for (const body of [migrationCases[0][0], migrationCases[2][0], migrationCases[5][0]]) {
    const response = await sendMigrationCase(body);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'ai_configuration');
  }
  assert.equal(modelCalls, beforeInvalidModel);
  assert.equal(quotaCalls, quotaBeforeInvalidModel);
  process.env.GEMINI_MODEL = expectedModel = 'gemini-2.5-flash';
  expectedMode = 'chat';
  providerOverride = { candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }] };
  assert.equal((await sendMigrationCase({})).status, 200);
  process.env.GEMINI_MODEL = expectedModel = 'gemini-3.5-flash-lite';
  assert.equal((await sendMigrationCase({})).status, 200);
  assert.equal(modelCalls, beforeInvalidModel + 2);
  assert.equal(quotaCalls, quotaBeforeInvalidModel + 2);
  assert.equal(persistedGoals.length, 1);
  console.log('Gemini migration HTTP probe: text, image, workout, audio, thought filtering, profile rejection and rollback passed');
} finally {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  globalThis.fetch = nativeFetch;
}
