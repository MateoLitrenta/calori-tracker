import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';

const file = path => new URL(`../${path}`, import.meta.url);
const read = path => readFileSync(file(path), 'utf8');
const month = '2026-12-';
const instant = `${month}16T10:30:00Z`;
const own = () => randomUUID();
const actor = {
  voice: own(), free: own(), pro: own(), ultra: own(), rollover: own(), legacy: own(), change: own(),
};
const login = user => `set role authenticated; set "request.jwt.claim.sub" = '${user}';`;
const service = 'set role service_role;';
const time = (value = instant) => `set "commercial_test.now" = '${value}';`;
const baseFingerprint = 'a'.repeat(64);

function reserve(owner, id, opts = {}) {
  return `public.reserve_commercial_ai('${owner}', '${id}', '${opts.modality ?? 'text'}', '${opts.operation ?? 'meal_estimate'}',
    '${opts.fingerprint ?? baseFingerprint}', ${opts.days ?? 'null'}, ${opts.goals ?? 'false'})`;
}

const settle = (owner, id, usable) => `public.settle_commercial_ai('${owner}', '${id}', ${usable})`;
const outcome = expr => `select ${expr}->>'outcome';`;
const usage = user => `select public.get_commercial_ai_usage('${user}');`;
const insertGoal = (user, id, target, start = `${month}15`, end = `${month}28`) =>
  `insert into public.coach_goals(id,user_id,type,target,start_date,end_date,activity)
   values ('${id}','${user}','workout_sessions',${target},'${start}','${end}','gym')`;

const paid = (user, plan) => `insert into commercial_private.subscriptions
  (user_id,plan_id,price_id,billing_period,status,source,period_starts_at,period_ends_at)
  values ('${user}','${plan}','${plan}-month-usd-v1','month','active','manual',now()-interval '1 day',now()+interval '29 days');`;

test('commercial proposals on the main schema with native PostgreSQL',
  { skip: postgresUnavailable, timeout: 180000 }, async t => {
    const { sql, session, until } = await disposablePostgres(t);
    sql('create role anon; create role authenticated; create role service_role bypassrls;');
    sql(read('tests/fixtures/staging-platform-contract.sql'));
    sql("set calori.staging_bootstrap = 'empty-synthetic-only';" + read('supabase/proposals/staging-v9-1/000_initial_schema.sql'));
    for (const migration of readdirSync(file('supabase/migrations/')).filter(name => name.endsWith('.sql')).sort()) {
      sql(read(`supabase/migrations/${migration}`));
    }
    sql(`insert into auth.users(id) values ${Object.values(actor).map(id => `('${id}')`).join(',')};`);
    sql(`create or replace function coach_private.today() returns date language sql stable security invoker set search_path = ''
      as $$ select date '${month}16' $$;`);
    const legacyGoal = own();
    sql(login(actor.legacy) + insertGoal(actor.legacy, legacyGoal, 1));
    sql(`insert into public.daily_logs(user_id,date,water_ml) values('${actor.legacy}','${month}10',1350);`);
    const technicalBaseline = sql(service + outcome("jsonb_build_object('outcome',public.reserve_ai_quota('" + actor.free + "','text',30)->>'allowed')"));
    assert.equal(technicalBaseline, 'true');
    sql(read('supabase/proposals/commercial-v7-a/001_catalog.sql'));
    sql(read('supabase/proposals/commercial-v7-a/002_ai_quota.sql'));
    sql(read('supabase/proposals/ai-reliability/dictation.sql'));
    sql(`create or replace function commercial_private.quota_now() returns timestamptz language sql volatile
      security invoker set search_path = '' as $$ select current_setting('commercial_test.now')::timestamptz $$;`);
    const run = (query, date = instant) => sql(service + time(date) + query);
    const reserveAs = (user, id, opts, date) => run(outcome(reserve(user, id, opts)), date);
    const settleAs = (user, id, usable, date) => run(outcome(settle(user, id, usable)), date);
    const currentUsage = (user, date) => JSON.parse(run(usage(user), date));
    const goalsOf = user => Number(sql(login(user) + 'select count(*) from public.coach_goals;'));

    await t.test('proposals default off, preserve existing data and reject direct client quota access', () => {
      assert.equal(reserveAs(actor.free, own()), 'disabled');
      assert.equal(sql(login(actor.legacy) + `select status||':'||version from public.coach_goals where id='${legacyGoal}';`), 'active:1');
      assert.equal(sql(`select water_ml from public.daily_logs where user_id='${actor.legacy}';`), '1350');
      sql(login(actor.free) + insertGoal(actor.free, own(), 4));
      assert.equal(goalsOf(actor.free), 1);
      const sevenArgs = reserve(actor.free, own());
      for (const prefix of ['set role anon;', login(actor.free)]) {
        for (const query of [outcome(sevenArgs), outcome(settle(actor.free, own(), true)), usage(actor.pro),
          'select public.reconcile_commercial_ai();', 'select count(*) from commercial_private.ai_operations;',
          'update commercial_private.settings set enabled = true;']) {
          assert.throws(() => sql(prefix + time() + query), /permission denied/);
        }
      }
      assert.throws(() => sql(service + 'select count(*) from commercial_private.ai_operations;'), /permission denied/);
      assert.throws(() => sql(service + 'update commercial_private.settings set enabled=true;'), /permission denied/);
      sql(`update commercial_private.settings set enabled=true; ${paid(actor.pro, 'pro')} ${paid(actor.ultra, 'ultra')} ${paid(actor.change, 'ultra')}`);
    });

    await t.test('one owner-bound interpretation per consumed dictation even with concurrent submissions', async () => {
      sql(paid(actor.voice, 'pro'));
      const id = own();
      const claim = user => outcome(`public.claim_dictation_turn('${user}', '${id}', null, false)`);
      assert.equal(reserveAs(actor.voice, id, { operation: 'transcribe', modality: 'audio' }), 'reserved');
      assert.equal(run(claim(actor.voice)), 'duplicate');
      assert.equal(settleAs(actor.voice, id, true), 'consumed');
      assert.equal(run(claim(actor.pro)), 'duplicate');
      assert.throws(() => sql(login(actor.voice) + claim(actor.voice)), /permission denied/);
      const race = [1, 2].map(() => session(service + time() + claim(actor.voice)));
      race.forEach(worker => worker.child.stdin.end());
      assert.deepEqual((await Promise.all(race.map(worker => worker.done))).map(x => x.out).sort(), ['claimed', 'duplicate']);
      assert.equal(currentUsage(actor.voice).daily.used, 1);
      assert.equal(currentUsage(actor.voice).audioDaily.used, 1);
    });

    await t.test('daily and modality reservations compose atomically and unused results refund idempotently', () => {
      const first = own();
      const second = own();
      const forbidden = (operation, modality = 'text') => reserveAs(actor.free, own(), { operation, modality });
      assert.equal(forbidden('coach'), 'feature_unavailable');
      assert.equal(forbidden('transcribe', 'audio'), 'feature_unavailable');
      assert.equal(forbidden('workout_estimate'), 'feature_unavailable');
      assert.equal(reserveAs(actor.free, first, { modality: 'image' }), 'reserved');
      assert.deepEqual(JSON.parse(run(`select ${reserve(actor.free, first, { modality: 'image' })};`)), { outcome: 'duplicate', operationStatus: 'reserved' });
      assert.equal(reserveAs(actor.free, first, { modality: 'image', fingerprint: 'c'.repeat(64) }), 'conflict');
      assert.equal(reserveAs(actor.free, first), 'conflict');
      assert.equal(reserveAs(actor.free, own(), { modality: 'image' }), 'modality_limit');
      assert.equal(reserveAs(actor.free, second), 'reserved');
      const full = JSON.parse(run(`select ${reserve(actor.free, own())};`));
      assert.deepEqual(full, { outcome: 'daily_limit', retryAfterSeconds: 48600 });
      assert.deepEqual(currentUsage(actor.free).daily, { limit: 2, used: 2, remaining: 0 });
      assert.deepEqual(currentUsage(actor.free).photoDaily, { limit: 1, used: 1, remaining: 0 });
      assert.equal(settleAs(actor.pro, first, false), 'missing');
      assert.equal(settleAs(actor.free, first, false), 'released');
      assert.equal(settleAs(actor.free, first, false), 'released');
      assert.equal(settleAs(actor.free, first, true), 'conflict');
      assert.deepEqual(JSON.parse(run(`select ${reserve(actor.free, first, { modality: 'image' })};`)), { outcome: 'duplicate', operationStatus: 'released' });
      assert.equal(settleAs(actor.free, second, true), 'consumed');
      assert.equal(settleAs(actor.free, second, true), 'consumed');
      assert.equal(settleAs(actor.free, second, false), 'conflict');
      assert.equal(sql(`select used from ai_private.daily_usage where user_id='${actor.free}' and category='text';`), '1');
      assert.deepEqual(currentUsage(actor.free).photoDaily, { limit: 1, used: 0, remaining: 1 });
    });

    await t.test('month and day use UTC while refunds and lease expiration preserve earlier buckets', () => {
      const id = own();
      const clauses = `do $$ declare day int; op uuid; begin
        for day in 1..15 loop
          perform set_config('commercial_test.now',make_timestamptz(2026,12,day,18,30,0,'UTC')::text,true);
          for slot in 1..2 loop
            op := gen_random_uuid();
            if (public.reserve_commercial_ai('${actor.rollover}',op,'text','meal_estimate','${baseFingerprint}')->>'outcome') <> 'reserved' then
              raise exception 'Fixture could not reserve';
            end if;
            if (public.settle_commercial_ai('${actor.rollover}',op,true)->>'outcome') <> 'consumed' then
              raise exception 'Fixture could not settle';
            end if;
          end loop;
        end loop;
      end $$;`;
      run(clauses);
      const endOfMonth = '2026-12-31T23:59:59Z';
      assert.deepEqual(JSON.parse(run(`set time zone 'Pacific/Auckland'; select ${reserve(actor.rollover, id)};`, endOfMonth)),
        { outcome: 'monthly_limit', retryAfterSeconds: 1 });
      const dec = JSON.parse(run(`set time zone 'Pacific/Auckland'; ${usage(actor.rollover)}`, endOfMonth));
      assert.deepEqual(dec.monthly, { limit: 30, used: 30, remaining: 0 });
      assert.deepEqual(dec.daily, { limit: 2, used: 0, remaining: 2 });
      assert.equal(new Date(dec.nextDailyReset).toISOString(), '2027-01-01T00:00:00.000Z');
      assert.equal(new Date(dec.nextMonthlyReset).toISOString(), '2027-01-01T00:00:00.000Z');
      const firstJanuary = '2027-01-01T00:00:00Z';
      assert.equal(reserveAs(actor.rollover, id, {}, firstJanuary), 'reserved');
      assert.equal(currentUsage(actor.rollover, '2027-01-01T00:04:59Z').monthly.used, 1);
      assert.equal(currentUsage(actor.rollover, '2027-01-01T00:05:00Z').monthly.used, 0);
      assert.equal(JSON.parse(run(`select ${reserve(actor.rollover, id)};`, '2027-01-01T00:05:00Z')).operationStatus, 'expired');
      assert.equal(run('select public.reconcile_commercial_ai(1);', '2027-01-01T00:05:00Z'), '1');
      assert.equal(run('select public.reconcile_commercial_ai(1);', '2027-01-01T00:05:00Z'), '0');
      assert.equal(settleAs(actor.rollover, id, true, '2027-01-01T00:05:00Z'), 'expired');
      const crossing = own();
      assert.equal(reserveAs(actor.rollover, crossing, {}, '2027-01-01T23:59:59Z'), 'reserved');
      assert.equal(settleAs(actor.rollover, crossing, true, '2027-01-02T00:00:00Z'), 'consumed');
      const afterMidnight = currentUsage(actor.rollover, '2027-01-02T00:00:00Z');
      assert.equal(afterMidnight.monthly.used, 1);
      assert.equal(afterMidnight.daily.used, 0);
    });

    await t.test('paid modality limits and capabilities use the effective plan at reservation', () => {
      const coach = { operation: 'coach' };
      assert.equal(reserveAs(actor.pro, own(), { ...coach, days: 14 }), 'feature_unavailable');
      assert.equal(reserveAs(actor.pro, own(), { ...coach, days: 30 }), 'feature_unavailable');
      assert.equal(reserveAs(actor.pro, own(), { ...coach, days: 7, goals: true }), 'reserved');
      assert.equal(reserveAs(actor.ultra, own(), { ...coach, days: 30, goals: true }), 'reserved');
      for (const [user, photo, audio] of [[actor.pro, 2, 3], [actor.ultra, 6, 10]]) {
        for (let index = 0; index < photo; index++) assert.equal(reserveAs(user, own(), { modality: 'image' }), 'reserved');
        assert.equal(reserveAs(user, own(), { modality: 'image' }), 'modality_limit');
        for (let index = 0; index < audio; index++) assert.equal(reserveAs(user, own(), { operation: 'transcribe', modality: 'audio' }), 'reserved');
        assert.equal(reserveAs(user, own(), { operation: 'transcribe', modality: 'audio' }), 'modality_limit');
        assert.equal(currentUsage(user).daily.used, photo + audio + 1);
      }
      assert.throws(() => run(outcome(reserve(actor.pro, own(), { operation: 'transcribe', modality: 'image' }))), /Invalid commercial quota reservation/);
      assert.throws(() => sql(`begin isolation level repeatable read; ${service}${time()}${outcome(reserve(actor.pro, own()))}`), /require read committed/);
    });

    async function race(first, second, label) {
      const holding = session(`begin; ${first}\nselect 'held';\n`);
      try {
        await until(() => /\bheld\b/.test(holding.out), 'Owner transaction holds lock');
        const waiting = session(`set application_name='${label}'; ${second}\n`);
        waiting.child.stdin.end();
        try {
          await until(() => sql(`select exists(select 1 from pg_stat_activity where application_name='${label}' and wait_event_type='Lock');`) === 't',
            'Contending session waits on the database lock');
        } finally { holding.child.stdin.end('commit;\n'); }
        return [await holding.done, await waiting.done];
      } finally { if (!holding.child.stdin.writableEnded) holding.child.stdin.end('rollback;\n'); }
    }

    await t.test('concurrent reservations and replays share the same owner lock', async () => {
      for (let index = 0; index < 3; index++) assert.equal(reserveAs(actor.pro, own()), 'reserved');
      const [winner, loser] = await race(service + time() + outcome(reserve(actor.pro, own())),
        service + time() + outcome(reserve(actor.pro, own())), 'commercial_quota_last_slot');
      assert.equal(winner.code, 0);
      assert.match(winner.out, /reserved/);
      assert.equal(loser.code, 0);
      assert.equal(loser.out, 'daily_limit');
      assert.equal(currentUsage(actor.pro).daily.used, 10);
      const sameId = own();
      const [original, duplicate] = await race(service + time() + outcome(reserve(actor.ultra, sameId)),
        service + time() + outcome(reserve(actor.ultra, sameId)), 'commercial_quota_same_id');
      assert.match(original.out, /reserved/);
      assert.equal(duplicate.out, 'duplicate');
      assert.equal(currentUsage(actor.ultra).daily.used, 18);
    });

    await t.test('downgrade shares the lock, preserves usage and blocks only unsupported operations', async () => {
      const subject = actor.change;
      const reservations = [own(), own(), own()];
      for (const id of reservations) {
        assert.equal(reserveAs(subject, id), 'reserved');
        assert.equal(settleAs(subject, id, true), 'consumed');
      }
      const endPlan = `update commercial_private.subscriptions set status='expired' where user_id='${subject}';`;
      const [oldPlanWrite, laterRequest] = await race(endPlan,
        service + time() + outcome(reserve(subject, own(), { operation: 'coach', days: 30 })), 'commercial_quota_plan_race');
      assert.equal(oldPlanWrite.code, 0);
      assert.equal(laterRequest.out, 'feature_unavailable');
      assert.deepEqual(currentUsage(subject).daily, { limit: 2, used: 3, remaining: 0 });
      assert.equal(reserveAs(subject, own()), 'daily_limit');
      sql(paid(subject, 'pro'));
      assert.deepEqual(currentUsage(subject).daily, { limit: 10, used: 3, remaining: 7 });
    });

    await t.test('goal inserts are serialized, capped, replayable and preserve grandfathered rows and closure', async () => {
      const pro = actor.pro;
      const ultra = actor.ultra;
      const legacy = actor.legacy;
      const legacyUid = actor.free;
      assert.throws(() => sql(login(legacyUid) + insertGoal(legacyUid, own(), 2)), /commercial_active_goal_limit/);
      assert.throws(() => sql(login(legacyUid) + insertGoal(legacy, own(), 2)), /Goal owner required|row-level security/);
      const proGoals = [own(), own(), own()];
      sql(login(pro) + proGoals.slice(0, 2).map((id, index) => insertGoal(pro, id, index + 1)).join(';'));
      const [created, blocked] = await race(login(pro) + insertGoal(pro, proGoals[2], 3) + ';',
        login(pro) + insertGoal(pro, own(), 4) + ';', 'commercial_goal_last_slot');
      assert.equal(created.code, 0);
      assert.match(blocked.err, /PT403.*commercial_active_goal_limit/);
      assert.equal(goalsOf(pro), 3);
      const ultraGoals = Array.from({ length: 8 }, own);
      sql(login(ultra) + ultraGoals.map((id, index) => insertGoal(ultra, id, index + 1)).join(';'));
      assert.equal(goalsOf(ultra), 8);
      assert.throws(() => sql(login(ultra) + insertGoal(ultra, own(), 11)), /Too many active goals|commercial_active_goal_limit/);
      sql(`update commercial_private.subscriptions set status='expired' where user_id='${ultra}'; ${paid(ultra, 'pro')}`);
      assert.equal(goalsOf(ultra), 8);
      assert.throws(() => sql(login(ultra) + insertGoal(ultra, own(), 11)), /Too many active goals|commercial_active_goal_limit/);
      sql(login(ultra) + insertGoal(ultra, ultraGoals[0], 1) + ' on conflict (id) do nothing;');
      sql(login(ultra) + `update public.coach_goals set target=10 where id='${ultraGoals[0]}';`);
      sql(login(ultra) + `update public.coach_goals set status='cancelled' where id='${ultraGoals[7]}';`);
      assert.equal(sql(login(ultra) + 'select count(*) from public.coach_goals where status=\'active\';'), '7');
      assert.throws(() => sql(login(ultra) + insertGoal(ultra, own(), 11)), /commercial_active_goal_limit/);
      sql(`create or replace function coach_private.today() returns date language sql stable security invoker set search_path = ''
        as $$ select date '${month}29' $$;`);
      assert.equal(sql(login(legacy) + 'select public.regularize_coach_goals();'), '1');
      assert.equal(sql(login(legacy) + `select status||':'||outcome from public.coach_goals where id='${legacyGoal}';`), 'closed:not_reached');
      assert.equal(goalsOf(legacy), 1);
    });
  });
