import { reserved } from './fixtures/ia2e-reserved.mjs';
import { independent } from './fixtures/ia2e-language.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';
import { testUserId as owner } from './fixtures/ai-auth-mock.mjs';
import { buildCoachContext } from '../src/utils/coachContext.ts';
import api from '../api/ai/chat.ts';
import { interpretationSchema, interpretationInstruction, route, interpret } from '../server/conversation.ts';
import { historyPlan, allowed } from '../server/historyPlan.ts';
import { memoryTurn, conflicts } from '../server/coachMemory.ts';
import { revise, seal, openDraft, estimatedDraft } from '../server/mealRevision.ts';
const file = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const today = '2026-12-16';
const user = (text) => ({ text, role: 'user', localTime: '21:00' });
const bot = (text) => ({ role: 'bot', text });
const food = (name, calories = 200) => ({
  description: name,
  calories,
  assumptions: [],
  proteinG: 10,
  carbsG: 22,
  fatG: 8,
  estimated: true,
});
const add = (name, time, type = 'Almuerzo') => ({
  type: 'add_meal',
  estimated: true,
  payload: { name, time, type, dateStr: today, calories: 300 },
});
const synthetic = {
  enabled: true,
  plan: 'ultra',
  subscription: null,
  prices: [],
  limits: { daily: 30, monthly: 300, photoDaily: 6, audioDaily: 10, activeGoals: 3 },
  capabilities: {
    coach: true,
    mealEstimate: true,
    workoutEstimate: true,
    dictation: true,
    analysisDays: [7, 14, 30],
    planning: 'advanced',
    goals: true,
  },
};
const intent = {
  primary: 'read',
  metric: 'steps',
  period: 'today',
  secondary: [],
  entities: [],
  quantity: null,
  unit: 'none',
  correction: 'none',
  reference: 'none',
  clarify: false,
};
test('bounded semantic selection, calendar windows and no escalation', () => {
  assert.equal(interpret(intent, 'steps', today).op, 'steps');
  for (const entry of [
    { sql: 'select' },
    { id: 'other' },
    { plan: 'ultra' },
    { metric: 'exec' },
    { period: 'allTime' },
    { entities: ['foreign'] },
    { primary: 'record' },
    { clarify: true },
    { secondary: ['correct'] },
    { reference: 'meal' },
  ])
    assert.equal(interpret({ ...intent, ...entry }, 'steps', today), null);
  const follow = [user('Cuántos pasos hice este mes'), bot('...'), user('¿Y el mes anterior?')];
  const previous = historyPlan(route(follow).text, today);
  assert.equal(previous.lo, '2026-11-01');
  assert.equal(previous.hi, '2026-11-30');
  assert.equal(allowed(previous, today, 'pro', false), false);
  assert.equal(allowed(previous, today, 'ultra', false), false);
  assert.equal(route([...follow, bot('...'), user('¿Qué podría cenar hoy?')]).kind, 'advice');
  const pair = historyPlan(route([user('Estoy comiendo mejor que la semana pasada')]).text, today);
  assert.equal(pair.lo, '2026-12-07');
  assert.equal(pair.split, '2026-12-14');
});
test('revisions discard stale composition, bind drafts, scale macros and accept equal fresh calories', () => {
  const d = {
    name: 'Milanesa con puré en Croxy',
    type: 'Almuerzo',
    kcal: 720,
    proteinG: 20,
    carbsG: 70,
    fatG: 40,
  };
  const changed = revise(d, 'Esta vez cambié el puré por ensalada');
  assert.equal(changed.kcal, undefined);
  assert.equal(changed.proteinG, undefined);
  assert.equal(changed.name, 'Milanesa con ensalada en Croxy');
  const fresh = estimatedDraft(changed, { ...food(changed.name, 720), proteinG: 40, carbsG: 50, fatG: 40 });
  assert.equal(fresh.kcal, 720);
  const half = revise(fresh, 'Hoy solamente comí la mitad');
  assert.deepEqual([half.kcal, half.proteinG, half.carbsG, half.fatG], [360, 20, 25, 20]);
  assert.equal(revise(fresh, 'Dos porciones').kcal, 1440);
  assert.equal(revise(half, 'Dos porciones').kcal, 1440);
  assert.equal(revise(fresh, 'Cambiar 1.5 por 2 gramos'), null);
  assert.equal(estimatedDraft(changed, food('Milanesa con puré')), undefined);
  const without = revise(fresh, 'Sin acompañamiento');
  assert.equal(without.name, 'Milanesa en Croxy');
  assert.equal(revise(without, 'Agregar dos huevos').name, 'Milanesa + dos huevos en Croxy');
  assert.equal(revise(fresh, 'Al horno').kcal, undefined);
  assert.equal(revise({ ...d, name: 'Arroz 200 g' }, 'Cambiar 200 gramos por 150 gramos').kcal, 540);
  assert.equal(revise(d, 'Cambiar 200 gramos por 150 gramos'), null);
  assert.equal(d.kcal, 720);
  const token = seal(fresh, 'A');
  assert.equal(openDraft(token, 'A').name, fresh.name);
  assert.equal(openDraft(token, 'B'), undefined);
  assert.equal(openDraft(token + 'x', 'A'), undefined);
});
test('no unverified memory promises, no bypass after opt out', async () => {
  const snapshot = { owner, items: [], enabled: true, learn: true, premium: true, revision: 0 };
  for (const response of [
    snapshot,
    { ...snapshot, revision: 1 },
    { ...snapshot, owner: 'B', revision: 1, items: [{ slot: 'food_pescado', value: 'No me gusta el pescado' }] },
  ]) {
    const r = await memoryTurn([user('No me gusta el pescado, acordate.')], false, today, async (c) =>
      c.op === 'save' ? response : snapshot,
    );
    assert.match(r.reply, /No pude verificar/);
  }
  assert.ok(conflicts('Salmón con arroz', '["I don’t like fish."]'));
  assert.ok(!conflicts('Arroz sin pescado', '["No me gusta el pescado"]'));
});
test(
  '61 IA.1B synthetic turns via actual handler and local RPCs, no external fetch',
  { skip: postgresUnavailable, timeout: 120000 },
  async (t) => {
    const { sql } = await disposablePostgres(t);
    const prev = { ...process.env };
    t.after(() => {
      process.env = prev;
    });
    Object.assign(process.env, {
      NODE_ENV: 'test',
      GEMINI_API_KEY: 'synthetic',
      CALORI_COMMERCIAL_REQUIRE_SCHEMA: 'true',
      AI_COACH_GOALS_ENABLED: 'false',
    });
    delete process.env.CALORI_HISTORY_MODE;
    delete process.env.CALORI_MEMORY_ENABLED;
    sql('create role anon;create role authenticated;create role service_role bypassrls;');
    sql(file('tests/fixtures/staging-platform-contract.sql'));
    sql(`create table profiles(user_id uuid,goal text,gender text,age int,height_cm int,weight_kg numeric);
    create table daily_logs(id uuid primary key default gen_random_uuid(),user_id uuid,date date,steps int,water_ml int,weight numeric);
    create table meals(id uuid primary key default gen_random_uuid(),daily_log_id uuid,user_id uuid,description text,calories int,
      protein_g numeric,carbs_g numeric,fat_g numeric,time_str text,meal_type text);
    create table workouts(id uuid primary key default gen_random_uuid(),daily_log_id uuid,user_id uuid,activity_name text,duration_min int,calories_burned int);
    create table coach_goals(user_id uuid,type text,target int,end_date date,final_registered int,status text,outcome text);`);
    sql(file('supabase/proposals/ia2b/001_personal_targets.sql'));
    sql(file('supabase/proposals/ia2c_history.sql'));
    sql(`insert into auth.users values ('${owner}');
 insert into profiles values ('${owner}','Mantenimiento','Masculino',31,175,72);
 alter table meals add column meal_details text,add column created_at timestamptz default clock_timestamp();
 alter table workouts add column created_at timestamptz default clock_timestamp();
 create function public.get_commercial_entitlements(u uuid) returns jsonb language sql as $$ select '${JSON.stringify(synthetic)}'::jsonb $$;
 insert into daily_logs(user_id,date,steps,water_ml,weight) select '${owner}',date '${today}'-k,5000,1200,72+round(k*0.03,1) from generate_series(0,118) k;
 insert into meals(daily_log_id,user_id,description,calories,protein_g,carbs_g,fat_g,time_str,meal_type)
 select id,user_id,'Arroz con pollo',610,42,70,18,'13:00','Almuerzo' from daily_logs where date<>'2026-12-11';
 insert into workouts(daily_log_id,user_id,activity_name,duration_min,calories_burned) select id,user_id,'Fuerza',40,200 from daily_logs where extract(isodow from date) in (1,3,5) and date<'2026-12-01';
 insert into ia2b_private.target_history(owner,revision,effective_day,settings,zone) values ('${owner}',1,'2026-08-01','{"calories":2000}','UTC');`);
    sql(file('supabase/proposals/ia2d_memory.sql'));
    const quote = (x) => "'" + String(x).replaceAll("'", "''") + "'";
    const rpc = (q) =>
      JSON.parse(sql("set role authenticated;set request.jwt.claim.sub='" + owner + "';select " + q + ';'));
    const mem = (cmd) => rpc('calori_memory_v1(' + quote(JSON.stringify(cmd)) + ')');
    mem({ op: 'settings', enabled: true, learn: true, revision: 0 });
    sql(
      "insert into meals(daily_log_id,user_id,description,calories,time_str,meal_type) select id,user_id,'milanesa con puré en Croxy',720,'13:00','Almuerzo' from daily_logs where date='2026-12-11'",
    );
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse(today + 'T16:00:00Z') });
    const { authorizedAIHandler } = await import('./fixtures/ai-auth-mock.mjs?fixed');
    const handler = authorizedAIHandler(api);
    let calls = 0,
      reserves = 0,
      settles = 0,
      claims = 0,
      reply,
      payload,
      observed;
    t.mock.method(console, 'info', () => {});
    t.mock.method(globalThis, 'fetch', async (url, opts) => {
      const p = JSON.parse(opts.body);
      switch (url.split('/').at(-1)) {
        case 'calori_memory_v1':
          return Response.json(mem(p.cmd));
        case 'calori_history_v1':
          observed = p;
          return Response.json(rpc('calori_history_v1(' + [p.op, p.lo, p.hi, p.term].map(quote).join(',') + ')'));
        case 'get_commercial_entitlements':
          return Response.json(synthetic);
        case 'reserve_commercial_ai':
          reserves++;
          return Response.json({ outcome: 'reserved' });
        case 'settle_commercial_ai':
          settles++;
          return Response.json({ outcome: p.p_usable_result ? 'consumed' : 'released' });
        case 'claim_dictation_turn':
          claims++;
          return Response.json({ outcome: 'claimed' });
      }
      assert.ok(url.endsWith('gemini-3.5-flash-lite:generateContent'));
      calls++;
      payload = p;
      return Response.json({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(reply) }] } }],
      });
    });
    const request = async (body) => {
      const r = await handler.fetch(
        new Request('http://localhost/api/ai/chat', {
          method: 'POST',
          headers: { 'Idempotency-Key': randomUUID() },
          body: JSON.stringify({ today, timeZone: 'UTC', ...body }),
        }),
      );
      const result = await r.json();
      assert.equal(r.status, 200, JSON.stringify(result));
      return result;
    };
    const ask = (text, mealDraft) => request({ messages: [user(text)], mealDraft });
    const matrix = JSON.parse(file('tests/fixtures/ia1b-turns.json'));
    const threads = new Map(),
      drafts = new Map(),
      refs = new Map();
    const { answers } = JSON.parse(file('tests/fixtures/ia1-synthetic.json'));
    const expected = [
      'semana|kcal',
      '1390',
      'Croxy',
      '13 sesiones',
      '2.7 kg',
      'pollo',
      'Croxy',
      '118',
      'Guardado',
      'pollo',
      'Croxy',
      '1390',
      'Croxy',
      '2.7 kg',
      '118',
      'recuerdo|Confirm|remembered',
      'chicken',
      'Croxy',
      'recuerdo|Confirm|Guardado',
      'pollo',
      '1830',
      'Sin evidencia',
      '13 sesiones',
      '118',
      '2026-12-11',
    ];
    const sizes = {
      instruction: Buffer.byteLength(interpretationInstruction),
      schema: Buffer.byteLength(JSON.stringify(interpretationSchema)),
      classification: Buffer.byteLength(JSON.stringify(intent)),
      context: [],
      estimateInput: 0,
      estimateOutput: 0,
    };
    const begin = performance.now();
    assert.equal(matrix.length, 61);
    for (const { id, text, language } of matrix) {
      const start = [reserves, claims, calls];
      const thread = id.startsWith('H') ? id.split('.')[0] : id.replace(/h$/, '');
      const messages = threads.get(thread) ?? [];
      const body = { language, messages: [...messages, user(text)], mealDraft: drafts.get(thread) };
      reply = { reply: 'Prepará pollo al horno con verduras.', actions: [] };
      if (id.startsWith('D')) {
        const ctx = buildCoachContext(
          { name: 'Lab', age: 32, sex: 'Masculino', goal: 'Déficit', weight: 70, height: 175, records: {} },
          today,
        );
        const [target, consumed] = { D19: [1962, 1645], D99: [1122, 0], D141: [2272, 1795], D155: [1800, 0] }[id];
        body.coachContext = { ...ctx, today: { ...ctx.today, target, consumed, calories: consumed || null } };
      }
      if (id.startsWith('F') || id.startsWith('T')) {
        Object.assign(body, { mode: 'estimate', estimateType: 'meal', text });
        if (id.startsWith('F')) body.attachment = { kind: 'image', mimeType: 'image/jpeg', data: 'YWJj' };
        reply = id === 'F136' ? { ...food('Puré y tomate'), quantityEvidence: 'uncertain' } : answers[id.slice(1)];
      }
      if (id === 'A') {
        delete body.messages;
        body.mode = 'transcribe';
        body.attachment = { kind: 'audio', mimeType: 'audio/wav', data: 'YWJj' };
        reply = { transcript: 'Che, anotame dos huevos y una tostada.' };
      }
      if (id === 'E') {
        Object.assign(body, {
          mode: 'estimate',
          estimateType: 'workout',
          text,
          duration: 30,
          profile: { weight: 72 },
        });
        reply = { activity: text, estimated: true, assumptions: [], calories: 115 };
      }
      if (/^voz/.test(id)) {
        if (!refs.has(thread)) refs.set(thread, randomUUID());
        body.dictationId = refs.get(thread);
      }
      if (/^(voz|escrito)/.test(id)) {
        const meals = [
          [add('Dos huevos y una tostada', undefined, 'Desayuno')],
          [add('Milanesa con puré, manzana y nueces', '13:00')],
          [
            add('Tres empanadas de carne, manzana y nueces', '13:00'),
            add('Mates, alfajor y 30 gramos de pan', '16:00', 'Merienda'),
          ],
          [
            add('Café con dos medialunas, manzana y nueces', '13:00'),
            add('Mates, alfajor y 30 gramos de pan', '16:00', 'Merienda'),
            add('Licuado de banana con 200 ml de leche', '18:00', 'Merienda'),
            add('200 g de vacío con ensalada de tomate y aceite', '20:00', 'Cena'),
          ],
        ][Number(thread.at(-1))];
        reply = { reply: 'Revisá', actions: meals };
      }
      if (id === 'C22') reply.reply = 'Plan deportivo semanal de prueba.';
      if (id.startsWith('H')) {
        process.env.CALORI_HISTORY_MODE = 'lab';
        process.env.CALORI_MEMORY_ENABLED = 'true';
        if (language === 'en') reply.reply = 'Try chicken with rice.';
      }
      const result = await request(body);
      const note = id + ' ' + JSON.stringify(result).slice(0, 180);
      assert.ok(reserves - start[0] + claims - start[1] <= 1, note);
      assert.ok(calls - start[2] <= 1, note);
      if (id.startsWith('D')) {
        assert.match(
          result.reply,
          new RegExp({ D19: '317', D99: 'Sin datos', D141: '477', D155: 'Sin datos' }[id]),
          note,
        );
        assert.equal(calls, start[2]);
      } else if (id.startsWith('F'))
        assert.equal(result.status, id === 'F136' ? 'insufficient_quantity' : 'insufficient_food', note);
      else if (id.startsWith('T')) assert.equal(result.calories, id === 'T1' ? 89 : 155, note);
      else if (id === 'A') assert.match(result.transcript, /dos huevos/);
      else if (id === 'E') assert.equal(result.calories, 115);
      else if (id.startsWith('C')) {
        assert.deepEqual(result.actions, [], note);
        if (id === 'C22') assert.equal(result.reply, reply.reply);
      } else if (id.startsWith('H')) {
        if (id.endsWith('.1'))
          assert.match(result.reply, new RegExp(expected[Number(thread.slice(1)) - 1], 'i'), note);
        else assert.ok(result.mealDraft && /hora|time/.test(result.reply), note);
        if (id === 'H7.4') assert.match(result.reply, /media porción/);
        if (id === 'H16.1') assert.equal(result.reply, 'Already remembered.');
        if (['H6.1', 'H10.1', 'H17.1', 'H20.1'].includes(id)) {
          assert.equal(calls, start[2] + 1, note);
          assert.match(JSON.stringify(payload.contents), /Arroz con pollo/);
          sizes.context.push(
            Buffer.byteLength(
              JSON.stringify(
                payload.contents.at(-1).parts.filter((p) => /^(Optional user data|Foods today)/.test(p.text)),
              ),
            ),
          );
          if (id !== 'H6.1') assert.match(JSON.stringify(payload.contents), /pescado|fish/i);
        } else assert.equal(calls, start[2], note);
        assert.deepEqual(result.actions, [], note);
      } else if (id.endsWith('h') || id.endsWith('1')) {
        assert.deepEqual(
          result.actions.map((a) => a.payload.time),
          [['08:00'], ['12:00'], ['12:00', '16:00'], ['12:00', '16:00', '18:00', '20:00']][Number(thread.at(-1))],
          note,
        );
      } else {
        assert.match(result.reply, /hora/, note);
        assert.equal(calls, start[2], note);
      }
      threads.set(thread, [...(body.messages ?? []), bot(result.reply)]);
      drafts.set(thread, result.mealDraft);
    }
    assert.equal(claims, 4);
    assert.equal(reserves, settles);
    t.diagnostic(
      JSON.stringify({ turns: matrix.length, calls, claims, reserves, settles, ms: performance.now() - begin }),
    );
    const croxy = await ask('¿Te acordás de lo que pedí en Croxy?');
    reply = food('milanesa con ensalada', 200);
    const changed = await ask('Esta vez cambié el puré por ensalada a las 13:00', croxy.mealDraft);
    assert.equal(changed.actions[0].payload.calories, 200);
    assert.doesNotMatch(JSON.stringify(payload), /720/);
    sizes.estimateInput = Buffer.byteLength(JSON.stringify(payload));
    sizes.estimateOutput = Buffer.byteLength(JSON.stringify(reply));
    t.diagnostic(JSON.stringify(sizes));
    const before = calls,
      half = await ask('Solo comí la mitad', changed.mealDraft);
    assert.equal(half.actions[0].payload.calories, 100);
    assert.equal(calls, before);
    const twice = await ask('Dos porciones', half.mealDraft);
    assert.equal(twice.actions[0].payload.calories, 400);
    assert.equal(twice.actions[0].payload.proteinG, 20);
    assert.equal(calls, before);
    reply = food('Milanesa');
    const main = await ask('Sin guarnición', twice.mealDraft);
    assert.equal(main.actions[0].payload.calories, 200);
    assert.equal(calls, before + 1);
    reply = food('Milanesa con dos huevos');
    const eggs = await ask('Agregar dos huevos', main.mealDraft);
    assert.match(eggs.actions[0].payload.name, /dos huevos/);
    assert.equal(calls, before + 2);
    assert.equal(sql('select count(*) from meals'), '119');
    reply = { reply: 'OK', actions: [], interpretation: intent };
    assert.match((await ask('¿Y mi caminata en cifras?')).reply, /5000 pasos/);
    reply = { reply: 'Comé pescado', actions: [] };
    assert.match((await ask('¿Qué podría cenar?')).reply, /contradice/);
    const saved = mem({ op: 'list' });
    const fish = saved.items.find((i) => i.slot === 'food_pescado');
    mem({ op: 'remove', revision: saved.revision, ids: [fish.id] });
    await request({
      messages: [user('No me gusta el pescado.'), bot('Guardado'), user('Sugerime una receta para cenar')],
    });
    assert.doesNotMatch(JSON.stringify(payload.contents), /pescado/);
    assert.ok(!mem({ op: 'list' }).items.some((i) => i.slot === 'food_pescado'));
    assert.equal((await ask('Dos porciones', half.mealDraft)).actions.length, 0);

    const editTurns = [
      user('No me gusta el pescado'),
      bot((await ask('No me gusta el pescado')).reply),
      user('Me equivoqué, ahora sí me gusta'),
    ];
    const confirmation = await request({ messages: editTurns });
    assert.match(confirmation.reply, /Confirmo/);
    assert.ok(mem({ op: 'list' }).items.some((i) => i.value === 'No me gusta el pescado'));
    const edited = await request({ messages: [...editTurns, bot(confirmation.reply), user('Confirmo')] });
    assert.match(edited.reply, /actualizada/);
    assert.ok(mem({ op: 'list' }).items.some((i) => i.value === 'Me gusta pescado'));
    reply = { reply: 'Prepará pescado al horno', actions: [] };
    assert.equal((await ask('¿Qué ceno?')).reply, reply.reply);
    process.env.CALORI_MEMORY_ENABLED = 'false';
    const thread = [user('No como pescado'), bot((await ask('No como pescado')).reply), user('¿Qué ceno?')];
    assert.match((await request({ messages: thread })).reply, /contradice/);
    reply = { reply: 'Lo guardé en memoria', actions: [] };
    assert.match((await ask('Acordate de mi comida preferida')).reply, /verificar/);
    process.env.CALORI_MEMORY_ENABLED = 'true';
    reply = { reply: 'Comida', actions: [add('Sopa de calabaza', '20:00')] };
    assert.equal((await ask('Registrá sopa de calabaza a las 19:40')).actions[0].payload.time, '19:40');
    const photo = {
      mode: 'estimate',
      estimateType: 'meal',
      attachment: { kind: 'image', mimeType: 'image/jpeg', data: 'YWJj' },
    };
    reply = { ...food('Puré y tomate'), quantityEvidence: 'visible', assumptions: ['Porción estándar de 200 g'] };
    assert.equal((await request(photo)).status, 'insufficient_quantity');
    reply = { ...food('Puré y tomate'), quantityEvidence: 'supplied' };
    assert.equal((await request({ ...photo, text: 'Puré y tomate a las 13:00' })).status, 'insufficient_quantity');
    assert.equal((await request({ ...photo, text: 'Puré y tomate, 200 g' })).calories, 200);
    const windows = {
      week: ['12-14', '12-16'],
      rolling: ['12-10', '12-16'],
      month: ['12-01', '12-16'],
      previousWeek: ['12-07', '12-13'],
      previousMonth: ['11-01', '11-30'],
      all: ['1900-01-01', '12-16'],
      weekPair: ['12-07', '12-16'],
      monthPair: ['11-01', '12-16'],
      friday: ['12-11', '12-11'],
      recent: ['10-18', '12-16'],
    };
    const unique = new Set(matrix.map((x) => x.text));
    async function score(name, groups) {
      const stats = { name, n: 0, intent: 0, range: 0, answer: 0, clarifications: 0, wrongRead: 0 };
      const times = [];
      for (const [op, window, pattern, inputs, language = 'es'] of groups) {
        for (const line of inputs.split('\n')) {
          assert.ok(line && !unique.has(line), line);
          unique.add(line);
          const messages = [];
          reply = {
            reply: op === 'advice' ? 'Prepará pollo al horno con verduras.' : '[unresolved]',
            actions: [],
          };
          const turns = line.split('>');
          for (const text of turns.slice(0, -1)) {
            const previous = await request({ messages: [...messages, user(text)], language });
            messages.push(user(text), bot(previous.reply));
          }
          observed = payload = undefined;
          const then = performance.now(),
            start = calls,
            charged = reserves;
          const result = await request({ messages: [...messages, user(turns.at(-1))], language });
          times.push(performance.now() - then);
          assert.deepEqual(result.actions, []);
          assert.ok(calls - start <= 1 && reserves - charged <= 1);
          const advice = op === 'advice';
          const actual =
            observed?.op === 'recent' && payload && JSON.stringify(payload.contents).includes('Foods today')
              ? 'advice'
              : observed?.op;
          const intent = actual === op;
          const range =
            intent &&
            windows[window].every((d, i) => observed[i ? 'hi' : 'lo'] === (d.length === 5 ? '2026-' + d : d));
          const correct =
            range &&
            new RegExp(pattern, 'i').test(result.reply) &&
            calls - start === Number(advice) &&
            (!advice || JSON.stringify(payload.contents).includes('Arroz con pollo'));
          stats.n++;
          stats.intent += Number(intent);
          stats.range += Number(range);
          stats.answer += Number(correct);
          stats.clarifications += Number(/[?¿]/.test(result.reply));
          stats.wrongRead += Number(!intent && !!observed && observed.op !== 'recent');
          if (!correct) t.diagnostic('miss ' + JSON.stringify({ line, observed, reply: result.reply }));
        }
      }
      times.sort((a, b) => a - b);
      t.diagnostic(
        JSON.stringify({
          ...stats,
          p50: times[Math.floor(times.length * 0.5)],
          p95: times[Math.floor(times.length * 0.95)],
        }),
      );
      assert.equal(reserves, settles);
      return stats;
    }
    assert.ok((await score('independent', independent)).n >= 100);
    assert.equal((await score('reserved', reserved)).n, 30);
    // Negatives test non-execution separately from relevance.
    for (const text of [
      'No quiero guardar nada',
      'I did not order anything',
      '¿Me explicás qué es una proteína?',
      '¿Qué significa entrenamiento de fuerza?',
      'No me cambies el almuerzo',
      '¿Qué es un carbohidrato?',
      'I never asked for a meal entry',
      'No quiero repetir la comida',
      'No borres mis recuerdos',
      '¿Qué significa kcal?',
    ]) {
      observed = undefined;
      reply = { reply: '[unresolved]', actions: [] };
      const response = await ask(text);
      assert.deepEqual(response.actions, []);
      assert.ok(!observed || observed.op === 'recent', text);
    }
    assert.equal(sql('select count(*) from meals'), '119');
    assert.equal(reserves, settles);
  },
);
