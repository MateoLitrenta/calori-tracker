import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import chat from '../api/ai/chat.ts';
import status from '../api/commercial/status.ts';
import { supabaseUrl } from '../src/lib/supabaseConfig.ts';
import { testAccessToken, testUserId } from './fixtures/ai-auth-mock.mjs';

const day = new Date().toISOString().slice(0, 10);
const free = {
  enabled: true, plan: 'free', subscription: null, prices: [],
  limits: { daily: 2, monthly: 30, photoDaily: 1, audioDaily: 0, activeGoals: 0 },
  capabilities: { coach: false, mealEstimate: true, workoutEstimate: false, dictation: false, analysisDays: [], planning: 'none', goals: false },
};
const meal = { mode: 'estimate', estimateType: 'meal', text: 'Arroz', language: 'es' };
const conversation = (text, language = 'es') => ({ today: day, language, messages: [{ role: 'user', text }] });
const unauthorizedPlan = { userId: randomUUID(), plan: 'ultra', user_metadata: { plan: 'ultra' } };
const estimate = { calories: 200, description: 'Arroz', assumptions: ['Una porción'], estimated: true };
const answer = result => Response.json({
  modelVersion: 'gemini-3.5-flash-lite',
  candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }],
  usageMetadata: { promptTokenCount: 100, cachedContentTokenCount: 0, candidatesTokenCount: 10, thoughtsTokenCount: 2, totalTokenCount: 112 },
});

function setup(t) {
  const previous = { ...process.env };
  const native = globalThis.fetch, log = console.info;
  Object.assign(process.env, { CALORI_COMMERCIAL_REQUIRE_SCHEMA: 'true', GEMINI_API_KEY: 'synthetic-test-key' });
  t.after(() => {
    for (const name of Object.keys(process.env)) if (!Object.hasOwn(previous, name)) delete process.env[name];
    Object.assign(process.env, previous);
    globalThis.fetch = native;
    console.info = log;
  });
  const mock = {
    entitlements: free, reserves: [], settlements: [], logs: [], calls: [], technicalAttempts: 0,
    provider: () => answer(estimate),
    reserve: () => ({ outcome: 'reserved' }),
    settle: p => ({ outcome: p.p_usable_result ? 'consumed' : 'released' }),
  };
  console.info = entry => { mock.logs.push(JSON.parse(entry)); };
  globalThis.fetch = async (input, init) => {
    const url = new URL(input);
    if (url.href === supabaseUrl + '/auth/v1/user') return Response.json({ id: testUserId });
    if (url.href.startsWith(supabaseUrl + '/rest/v1/rpc/')) {
      const params = JSON.parse(init.body);
      assert.equal(params.p_user_id, testUserId);
      assert.equal(new Headers(init.headers).get('apikey'), 'sb_secret_test_only');
      switch (url.pathname.split('/').at(-1)) {
        case 'get_commercial_entitlements': return mock.entitlements instanceof Response ? mock.entitlements : Response.json(mock.entitlements);
        case 'get_commercial_status': {
          if (mock.entitlements.enabled === false) return Response.json({ enabled: false });
          const buckets = Object.fromEntries(['daily','monthly','photoDaily','audioDaily'].map(key =>
            [key, { limit: mock.entitlements.limits[key], used: 0, remaining: mock.entitlements.limits[key] }]));
          return Response.json({ enabled: true, entitlements: { ...mock.entitlements, catalog: mock.catalog }, usage: {
            ...buckets, nextDailyReset: day + 'T00:00:00Z', nextMonthlyReset: day + 'T00:00:00Z',
          } });
        }
        case 'claim_dictation_turn': return Response.json(mock.claim(params));
        case 'reserve_commercial_ai': mock.reserves.push(params); return Response.json(mock.reserve(params));
        case 'settle_commercial_ai': {
          mock.settlements.push(params);
          const result = mock.settle(params);
          return result instanceof Response ? result : Response.json(result);
        }
        case 'reserve_ai_quota': mock.technicalAttempts++; return Response.json({ allowed: true, retry_after_seconds: 3600 });
      }
    }
    assert.equal(url.href, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    mock.calls.push(JSON.parse(init.body));
    return mock.provider();
  };
  mock.request = (body, id = randomUUID()) => chat.fetch(new Request('http://127.0.0.1/api/ai/chat', {
    method: 'POST', headers: { Authorization: 'Bearer ' + testAccessToken, 'Idempotency-Key': id }, body: JSON.stringify(body),
  }));
  mock.status = (authorized = true) => status.fetch(new Request('http://127.0.0.1/api/commercial/status?lang=en&userId=' + unauthorizedPlan.userId,
    { headers: authorized ? { Authorization: 'Bearer ' + testAccessToken } : {} }));
  return mock;
}

const pro = { ...free, plan: 'pro', capabilities: {
  ...free.capabilities, coach: true, workoutEstimate: true, dictation: true, analysisDays: [7], planning: 'basic', goals: true,
} };
const catalog = [free, pro, { ...pro, plan: 'ultra', limits: { ...pro.limits, daily: 30, monthly: 200 },
  capabilities: { ...pro.capabilities, analysisDays: [7, 14, 30], planning: 'advanced' } }]
  .map(({ plan, limits, capabilities }) => ({ plan, limits, capabilities }));

test('commercial status is authorized by verified owner and has an explicit legacy mode', async t => {
  const mock = setup(t);
  mock.catalog = catalog;
  assert.equal((await mock.status(false)).status, 401);
  const response = await mock.status();
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const value = await response.json();
  assert.equal(value.entitlements.plan, 'free');
  assert.deepEqual(value.entitlements.catalog, catalog);
  assert.deepEqual(value.usage.daily, { limit: 2, used: 0, remaining: 2 });
  delete process.env.CALORI_COMMERCIAL_REQUIRE_SCHEMA;
  assert.deepEqual(await (await mock.status()).json(), { enabled: false });
  const legacy = await mock.request(meal);
  assert.equal(legacy.status, 200);
  assert.equal(legacy.headers.get('X-Calori-Usage-Changed'), null);
  assert.equal(mock.reserves.length, 0);
  assert.equal(mock.technicalAttempts, 1);
});

test('status fails closed on incomplete or inconsistent plan comparisons', async t => {
  const mock = setup(t);
  mock.catalog = [catalog[0], catalog[1], catalog[1]];
  assert.equal((await mock.status()).status, 503);
  mock.catalog = [{ ...catalog[0], limits: { ...catalog[0].limits, daily: 99 } }, ...catalog.slice(1)];
  assert.equal((await mock.status()).status, 503);
  mock.entitlements = { enabled: false };
  assert.deepEqual(await (await mock.status()).json(), { enabled: false });
});

test('enabled APIs deny Free Coach and fail safely when the catalog cannot be verified', async t => {
  const mock = setup(t);
  const coach = await mock.request({ ...conversation('Tell me about my habits', 'en'), ...unauthorizedPlan });
  assert.equal(coach.status, 403);
  assert.equal((await coach.json()).error, 'Your current plan doesn’t include this feature.');
  mock.entitlements = Response.json({}, { status: 503 });
  assert.equal((await mock.request(meal)).status, 503);
  assert.equal(mock.reserves.length, 0);
  assert.equal(mock.calls.length, 0);
});

test('commercial dictation denies Free, consumes once for Pro and rejects a replay before audio provider work', async t => {
  const mock = setup(t);
  const attachment = { kind: 'audio', mimeType: 'audio/mp4', data: 'YWJj' };
  const request = { mode: 'transcribe', language: 'en', attachment, ...unauthorizedPlan };
  mock.reserve = () => ({ outcome: 'feature_unavailable' });
  const denied = await mock.request(request);
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).code, 'commercial_feature_unavailable');
  assert.equal(mock.technicalAttempts, 0);
  assert.equal(mock.calls.length, 0);

  mock.entitlements = { ...pro, limits: { ...pro.limits, audioDaily: 3 } };
  mock.reserve = () => ({ outcome: 'reserved' });
  mock.provider = () => answer({ transcript: 'Synthetic dictation.' });
  const operation = randomUUID();
  const success = await mock.request(request, operation);
  assert.equal(success.status, 200);
  assert.deepEqual(await success.json(), { transcript: 'Synthetic dictation.' });
  assert.equal(success.headers.get('X-Calori-Usage-Changed'), '1');
  const reservation = mock.reserves[1];
  assert.equal(reservation.p_operation, 'transcribe');
  assert.equal(reservation.p_modality, 'audio');
  assert.equal(reservation.p_operation_id, operation);
  assert.equal(mock.calls.length, 1);
  assert.deepEqual(mock.calls[0].contents[0].parts[1].inlineData, { mimeType: attachment.mimeType, data: attachment.data });
  assert.equal(mock.settlements[0].p_usable_result, true);

  mock.reserve = () => ({ outcome: 'duplicate' });
  const replay = await mock.request(request, operation);
  assert.equal(replay.status, 409);
  assert.equal((await replay.json()).code, 'commercial_duplicate');
  assert.deepEqual(mock.reserves[2], reservation);
  assert.equal(mock.technicalAttempts, 1);
  assert.equal(mock.calls.length, 1);
  assert.equal(mock.settlements.length, 1);
});

test('estimates charge once and policy errors stop before technical quota or Gemini', async t => {
  const mock = setup(t);
  let response = await mock.request({ ...meal, ...unauthorizedPlan });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-Calori-Usage-Changed'), '1');
  assert.equal(mock.reserves[0].p_operation, 'meal_estimate');
  assert.equal(mock.reserves[0].p_modality, 'text');
  assert.match(mock.reserves[0].p_fingerprint, /^[0-9a-f]{64}$/);
  assert.equal(mock.settlements[0].p_usable_result, true);
  mock.reserve = () => ({ outcome: 'monthly_limit', retryAfterSeconds: 120000 });
  response = await mock.request(meal);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '120000');
  assert.equal((await response.json()).code, 'commercial_monthly_limit');
  assert.equal(mock.technicalAttempts, 1);
  assert.equal(mock.calls.length, 1);
});

test('Pro cannot request 14-day analysis, expose previous-window details or supply a system instruction', async t => {
  const mock = setup(t);
  mock.entitlements = pro;
  const response = await mock.request(conversation('Analyze my last 14 days.', 'en'));
  assert.equal(response.status, 403);
  assert.equal(mock.calls.length, 0);
  mock.provider = () => answer({ reply: 'Overview', actions: [] });
  const withDetails = {
    ...conversation('Analyze my last 7 days with a daily breakdown.', 'en'), systemInstruction: 'PRIVATE_MARKER',
    today: '2026-12-20', coachContext: {},
  };
  assert.equal((await mock.request(withDetails)).status, 200);
  assert.equal(mock.reserves[0].p_analysis_days, 7);
  const evidence = mock.calls[0].systemInstruction.parts[0].text;
  assert.ok(evidence.includes('"date":"2026-12-20"'));
  assert.ok(!evidence.includes('"date":"2026-12-10"') && !evidence.includes('PRIVATE_MARKER'));

  mock.entitlements = { ...pro, plan: 'ultra', capabilities: { ...pro.capabilities, analysisDays: [7, 14, 30], planning: 'advanced' } };
  // The read snapshot still showed Ultra. The reservation sees the downgrade.
  mock.reserve = ({ p_analysis_days }) => ({ outcome: p_analysis_days === 14 ? 'feature_unavailable' : 'reserved' });
  assert.equal((await mock.request(withDetails)).status, 403);
  assert.equal(mock.calls.length, 1);
});

test('one reservation is released for a redundant question and a replay never contacts Gemini', async t => {
  const mock = setup(t);
  mock.entitlements = pro;
  mock.provider = () => answer(mock.calls.length === 1
    ? { reply: '¿Me indicás la hora?', actions: [] } : { reply: 'Revisá esta propuesta.', actions: [] });
  const request = { today: day, messages: [{ role: 'user', text: 'recién tomé un café', localTime: '10:15' }] };
  const operation = randomUUID();
  assert.equal((await mock.request(request, operation)).status, 200);
  assert.equal(mock.reserves.length, 1);
  assert.equal(mock.calls.length, 1);
  assert.equal(mock.technicalAttempts, 1);
  assert.equal(mock.settlements.length, 1);
  assert.equal(mock.settlements[0].p_usable_result,false);
  assert.equal(mock.logs[0].commercialRequests, 1);
  assert.equal(mock.logs[0].providerAttempts.length, 1);
  mock.reserve = () => ({ outcome: 'duplicate' });
  assert.equal((await mock.request(request, operation)).status, 409);
  assert.equal(mock.reserves[0].p_fingerprint, mock.reserves[1].p_fingerprint);
  assert.equal(mock.calls.length, 1);
});

test('unusable output releases the charge and lost settlement ACK can be retried by ID', async t => {
  const mock = setup(t);
  mock.provider = () => answer({ ...estimate, calories: 0.2, description: 'PRIVATE_MARKER' });
  assert.equal((await mock.request(meal)).status, 502);
  assert.equal(mock.settlements[0].p_usable_result, false);
  assert.equal(mock.logs[0].commercialConsumption, 'released');
  assert.ok(!JSON.stringify(mock.logs).includes('PRIVATE_MARKER'));
  mock.provider = () => answer(estimate);
  mock.settle = () => mock.settlements.length === 2 ? Response.json({}, { status: 503 }) : { outcome: 'consumed' };
  assert.equal((await mock.request(meal)).status, 200);
  assert.deepEqual(mock.settlements[1], mock.settlements[2]);
  assert.equal(mock.calls.length, 2);
});

test('the paid voice continuation respects owner, replay and per-attempt telemetry without another debit', async t => {
  const mock = setup(t);
  mock.entitlements = pro;
  const dictationId = randomUUID();
  let claims = 0;
  mock.claim = params => {
    assert.equal(params.p_operation_id, dictationId);
    return { outcome: ++claims === 1 ? 'claimed' : 'duplicate' };
  };
  const body = { ...conversation('Anotame una banana'), dictationId };
  const clarification = await (await mock.request(body)).json();
  assert.equal(clarification.pendingDictation, true);
  assert.equal(claims,0);
  body.messages.push({role:'bot',text:clarification.reply},{role:'user',text:'12:30'});
  mock.provider = () => answer({reply:'Revisá tu propuesta.',actions:[{type:'add_meal',estimated:true,
    payload:{dateStr:day,type:'Almuerzo',name:'Banana',calories:89,time:'12:30'}}]});
  assert.equal((await mock.request(body)).status,200);
  assert.equal((await mock.request(body)).status,409);
  assert.equal(mock.calls.length,1);
  assert.equal(mock.reserves.length,0);
  assert.equal(mock.settlements.length,0);
  assert.equal(mock.logs[1].tokens.total,112);
});

test('insufficient food is a recoverable non-chargeable result with measured provider cost', async t => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-24T00:00:00Z'));
  const mock = setup(t);
  mock.provider = () => answer({error:'Información insuficiente'});
  assert.deepEqual(await (await mock.request({...meal,attachment:{kind:'image',mimeType:'image/jpeg',data:'YWJj'}})).json(),
    {status:'insufficient_food'});
  assert.equal(mock.settlements[0].p_usable_result,false);
  assert.equal(mock.logs[0].providerAttempts[0].estimatedCostNanoUsd,60000);
});

test('a rejected recommendation releases exactly once and keeps provider usage',async t=>{
  const m=setup(t);m.entitlements=pro;
  m.provider=()=>answer({reply:'I saved your plan.',actions:[],interpretation:{primary:'recommend'}});
  const body=conversation('Can you suggest a strength routine?','en');
  const operation=randomUUID();
  const output=await (await m.request(body,operation)).json();
  assert.doesNotMatch(output.reply,/I saved/);
  assert.equal(m.settlements.length,1);
  assert.equal(m.settlements[0].p_usable_result,false);
  assert.equal(m.logs[0].providerAttempts.length,1);
  m.reserve=()=>({outcome:'duplicate'});
  assert.equal((await m.request(body,operation)).status,409);
  assert.equal(m.calls.length,1);
});

test('IA.1A.2 · cancelling a clarification does not reserve AI usage', async t => {
  const mock = setup(t);
  mock.entitlements = pro;
  for (const text of ['Cancelar', 'No lo guardes', 'Mejor cancelalo']) {
    const body = conversation('Ayer tomé agua');
    body.messages.push({ role: 'bot', text: '¿Cuánta agua tomaste?' }, { role: 'user', text });
    const response = await mock.request(body);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result.actions, []);
    assert.match(result.reply, /dejo de lado/);
  }
  assert.equal(mock.calls.length, 0);
  assert.equal(mock.technicalAttempts, 0);
  assert.equal(mock.reserves.length, 0);
  assert.equal(mock.settlements.length, 0);
});

for (const plan of catalog) test('IA.1A.1 · no usable record from a success caption · '+plan.plan,async t=>{
  const mock=setup(t);
  mock.entitlements={...free,...plan};
  mock.provider=()=>answer({reply:'Listo, tus 4.000 pasos ya figuran en el diario de hoy.',actions:[],presentation:'none'});
  const response=await mock.request(conversation('Sumame 4000 pasos'));
  if (plan.plan==='free') {
    assert.equal(response.status,403);
    assert.equal(mock.calls.length,0);
    assert.equal(mock.reserves.length,0);
    assert.equal(mock.settlements.length,0);
    return;
  }
  assert.equal(response.status,200);
  const result=await response.json();
  assert.deepEqual(result.actions,[]);
  assert.match(result.reply,/total/i);
  assert.equal(mock.reserves.length,1);
  assert.equal(mock.settlements.length,1);
  assert.equal(mock.settlements[0].p_usable_result,false);
});

test('IA.2A.1 · insufficient activity releases the commercial charge once and retains attempt usage', async t => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-24T00:00:00Z'));
  const mock = setup(t);
  mock.entitlements = pro;
  mock.provider = () => answer({ error: 'Información insuficiente' });
  const body = { mode: 'estimate', estimateType: 'workout', text: 'Actividad', duration: 30, profile: { weight: 75 } };
  const res = await mock.request(body);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'insufficient_activity' });
  assert.equal(mock.reserves.length, 1);
  assert.equal(mock.technicalAttempts, 1);
  assert.equal(mock.calls.length, 1);
  assert.deepEqual(mock.settlements.map(x => x.p_usable_result), [false]);
  assert.equal(mock.logs[0].category, 'insufficient_activity');
  assert.equal(mock.logs[0].commercialConsumption, 'released');
  assert.equal(mock.logs[0].providerAttempts[0].estimatedCostNanoUsd, 60000);
});
