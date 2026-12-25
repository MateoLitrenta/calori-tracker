import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import chat from '../api/ai/chat.ts';
import { commercialReferencePlans } from '../src/lib/commercialReferenceCatalog.ts';
import { supabaseUrl } from '../src/lib/supabaseConfig.ts';
import { goalEffectiveToday } from '../src/utils/coachGoals.ts';
import { coachDates } from '../src/utils/coachDates.ts';
import { testAccessToken, testUserId } from './fixtures/ai-auth-mock.mjs';

const gym = 'Quiero crear un objetivo de ir al gimnasio 3 veces en los próximos 7 días';
const pair = 'Quiero hacer 12 entrenamientos de gimnasio y 8 sesiones de running durante los próximos siete días';
const [free, pro, ultra] = commercialReferencePlans;

// Use the public handler. Fail on every unexpected request, including provider,
// quota or persistence requests swallowed by a degraded-response path.
function fixture(t) {
  const keys = ['CALORI_COMMERCIAL_REQUIRE_SCHEMA', 'AI_COACH_GOALS_ENABLED', 'GEMINI_API_KEY'];
  const saved = keys.map(k => [k, process.env[k]]);
  process.env.CALORI_COMMERCIAL_REQUIRE_SCHEMA = 'true';
  process.env.AI_COACH_GOALS_ENABLED = 'true';
  delete process.env.GEMINI_API_KEY;
  const unexpected = [];
  t.after(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    assert.deepEqual(unexpected, []);
  });
  const f = { plan: pro, goals: [], reads: [], entitlements: [], claims: [], reservations: [] };
  t.mock.method(console, 'info', () => {});
  t.mock.method(globalThis, 'fetch', async (input, init = {}) => {
    const url = new URL(input);
    if (url.href === supabaseUrl + '/auth/v1/user') return Response.json({ id: testUserId });
    if (url.href === supabaseUrl + '/rest/v1/rpc/get_commercial_entitlements') {
      f.entitlements.push(JSON.parse(init.body).p_user_id);
      return Response.json({ ...f.plan, enabled: true, prices: [], subscription: null });
    }
    if (url.href.startsWith(supabaseUrl + '/rest/v1/coach_goals?') && (init.method ?? 'GET') === 'GET') {
      f.reads.push([url.searchParams.get('user_id'), new Headers(init.headers).get('Authorization')]);
      return f.goals instanceof Response ? f.goals : Response.json(f.goals);
    }
    if (url.href === supabaseUrl + '/rest/v1/rpc/claim_dictation_turn') {
      f.claims.push(JSON.parse(init.body));
      return Response.json({ outcome: f.claims.length === 1 ? 'claimed' : 'duplicate' });
    }
    if (url.href === supabaseUrl + '/rest/v1/rpc/reserve_commercial_ai') {
      f.reservations.push(JSON.parse(init.body));
      return Response.json({ outcome: 'daily_limit', retryAfterSeconds: 3600 });
    }
    unexpected.push([init.method ?? 'GET', url.pathname]);
    throw Error('Unexpected request');
  });
  f.ask = async (text, extra = {}, authenticated = true) => {
    const res = await chat.fetch(new Request('http://localhost/api/ai/chat', {
      method: 'POST',
      headers: { 'Idempotency-Key': randomUUID(), ...(authenticated ? { Authorization: 'Bearer ' + testAccessToken } : {}) },
      body: JSON.stringify({ language: 'es', today: goalEffectiveToday(), goalConversationId: randomUUID(),
        messages: [{ role: 'user', text }], ...extra }),
    }));
    return { status: res.status, body: await res.json(), changed: res.headers.get('X-Calori-Usage-Changed') };
  };
  return f;
}

test('explicit gym goal yields an unconfirmed owner proposal with no provider key, debit or write', async t => {
  const f = fixture(t);
  const today = goalEffectiveToday();
  const { status, body, changed } = await f.ask(gym);
  assert.equal(status, 200);
  assert.deepEqual(body.actions, []);
  assert.equal(body.presentation, 'none');
  assert.match(body.reply, /todavía no está guardada/);
  const goal = body.goalProposal;
  assert.deepEqual([goal.operation, goal.activity, goal.target, goal.startDate, goal.endDate],
    ['accept', 'gym', 3, today, coachDates(today, 1, -6)[0]]);
  assert.deepEqual(f.entitlements, [testUserId]);
  assert.deepEqual(f.reads, [['eq.' + testUserId, 'Bearer ' + testAccessToken]]);
  assert.equal(changed, null);
  assert.deepEqual(f.claims, []);
  assert.deepEqual(f.reservations, []);
});

test('explicit goal list keeps two independently confirmable proposals without a provider request', async t => {
  const f = fixture(t);
  f.plan = ultra;
  process.env.GEMINI_API_KEY = 'synthetic-unused';
  const { status, body } = await f.ask(pair);
  assert.equal(status, 200);
  assert.deepEqual(body.actions, []);
  assert.deepEqual(body.goalProposals.map(g => [g.activity, g.target]), [['gym', 12], ['running', 8]]);
  assert.notEqual(body.goalProposals[0].id, body.goalProposals[1].id);
  assert.equal(f.reads.length, 1);
  assert.deepEqual(f.reservations, []);
});

test('authentication, Coach and goals capabilities are required even for deterministic proposals', async t => {
  const f = fixture(t);
  assert.equal((await f.ask(gym, {}, false)).status, 401);
  assert.deepEqual(f.entitlements, []);
  for (f.plan of [free, { ...pro, capabilities: { ...pro.capabilities, goals: false } },
    { ...pro, capabilities: { ...pro.capabilities, coach: false } }]) {
    for (const text of [gym, pair]) {
      const { status, body } = await f.ask(text, { plan: 'ultra', capabilities: ultra.capabilities });
      assert.equal(status, 403);
      assert.equal(body.code, 'commercial_feature_unavailable');
      assert.equal(body.goalProposal ?? body.goalProposals, undefined);
    }
  }
  assert.deepEqual(f.entitlements, Array(6).fill(testUserId));
  assert.deepEqual(f.reads, []);
  assert.deepEqual(f.reservations, []);
});

test('the local path still rejects duplicates, unavailable goals and disabled goal creation', async t => {
  const f = fixture(t);
  const today = goalEffectiveToday();
  const now = new Date().toISOString();
  f.goals = [{ id: randomUUID(), user_id: testUserId, activity: 'gym', type: 'workout_sessions', target: 3,
    start_date: today, end_date: coachDates(today, 1, -6)[0], step_threshold: null, created_at: now,
    updated_at: now, status: 'active', version: 1 }];
  const check = async pattern => {
    const { body, status } = await f.ask(gym);
    assert.equal(status, 200);
    assert.match(body.reply, pattern);
    assert.deepEqual(body.actions, []);
    assert.equal(body.goalProposal ?? body.goalProposals ?? body.goalDecision, undefined);
  };
  await check(/Ya tenés esos objetivos/);
  f.goals = new Response('', { status: 503 });
  await check(/No pude consultar tus objetivos/);
  process.env.AI_COACH_GOALS_ENABLED = 'false';
  await check(/no están habilitados/);
  assert.equal(f.reads.length, 2);
  assert.deepEqual(f.reservations, []);
});

test('semantic goal interpretation still checks the commercial quota before generation', async t => {
  const f = fixture(t);
  process.env.GEMINI_API_KEY = 'synthetic-unused';
  const { status, body } = await f.ask('Quiero crear un nuevo objetivo');
  assert.equal(status, 429);
  assert.equal(body.code, 'commercial_daily_limit');
  assert.equal(f.reservations.length, 1);
  assert.equal(f.reservations[0].p_requires_goals, true);
});

test('a complete dictated goal still requires its single-use continuation without a second debit', async t => {
  const f = fixture(t);
  const dictationId = randomUUID();
  const accepted = await f.ask(gym, { dictationId });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.goalProposal.target, 3);
  assert.equal(f.claims.length, 1);
  assert.equal(f.claims[0].p_operation_id, dictationId);
  assert.equal(f.claims[0].p_user_id, testUserId);
  assert.equal(f.claims[0].p_requires_goals, true);
  const duplicate = await f.ask(gym, { dictationId });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.code, 'commercial_duplicate');
  assert.equal(duplicate.body.goalProposal, undefined);
  assert.deepEqual(f.claims, [f.claims[0], f.claims[0]]);
  assert.deepEqual(f.reservations, []);
});
