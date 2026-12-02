import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const a = '00000000-0000-0000-0000-0000000000a1';
const b = '00000000-0000-0000-0000-0000000000b2';
const c = '00000000-0000-0000-0000-0000000000c3';
const login = owner => `set role authenticated; set "request.jwt.claim.sub" = '${owner}';`;
const id = n => '20000000-0000-4000-8000-' + String(n).padStart(12, '0');
const logId = n => '50000000-0000-4000-8000-' + String(n).padStart(12, '0');
const changeClock = date => `create or replace function coach_private.today() returns date language sql stable
  security invoker set search_path = '' as $$ select date '${date}' $$;`;
const accept = ({ n, owner = a, type = 'workout_sessions', activity = null, target, start, end, threshold = null }) =>
  `insert into public.coach_goals(id,user_id,type,activity,target,start_date,end_date,step_threshold)
   values('${id(n)}','${owner}','${type}',${activity ? "'" + activity + "'" : 'null'},${target},'${start}','${end}',${threshold ?? 'null'})`;
const nov = { start: '2026-11-01', end: '2026-11-30' };
const short = { start: '2026-11-29', end: '2026-11-30' };

test('native PostgreSQL closes goals against account records and freezes the history',
  { skip: postgresUnavailable, timeout: 90000 }, async t => {
    const { sql, session, until } = await disposablePostgres(t);
    const migration = read('supabase/migrations/20261201131600_coach_goal_lifecycle.sql');
    sql("create role authenticated; create role anon; create role service_role bypassrls;");
    sql(read('tests/fixtures/staging-platform-contract.sql'));
    sql("set calori.staging_bootstrap='empty-synthetic-only';" + read('supabase/proposals/staging-v9-1/000_initial_schema.sql'));
    sql(read('supabase/migrations/202610130001_coach_goals.sql'));

    await t.test('an additive rehearsal preserves legacy goals and closes nothing during installation', () => {
      // These rows model data accepted by the previous calendar months ago.
      sql(`insert into auth.users values('${a}'),('${b}');
        alter table public.coach_goals disable trigger coach_goal_change;
        insert into public.coach_goals(id,user_id,type,target,start_date,end_date,status,version,updated_at) values
          ('${id(1)}','${a}','workout_sessions',2,'2026-08-01','2026-08-31','active',3,'2026-08-01 12:00:00Z'),
          ('${id(2)}','${a}','workout_sessions',3,'2026-11-01','2026-11-30','cancelled',2,'2026-11-02 02:30:00Z'),
          ('${id(3)}','${b}','workout_sessions',1,'2026-11-01','2026-11-30','active',1,'2026-11-01 12:00:00Z');
        alter table public.coach_goals enable trigger coach_goal_change;`);
      assert.throws(() => sql(migration.replace(/commit;\s*$/i, 'select 1/0;\ncommit;')), /division by zero/);
      assert.equal(sql("select to_regnamespace('coach_private') is null and to_regprocedure('public.regularize_coach_goals()') is null"), 't');
      sql(migration);
      assert.equal(sql("select string_agg(status||':'||version,',' order by id) from public.coach_goals where activity is null and outcome is null and closed_at is null"),
        'active:3,cancelled:2,active:1');
      assert.equal(sql(`set time zone 'Pacific/Auckland'; select archive_date from public.coach_goals where id='${id(2)}'`), '2026-11-01');
      assert.equal(sql("select relrowsecurity and relforcerowsecurity from pg_class where oid='public.coach_goals'::regclass"), 't');
      assert.equal(sql("select (not prosecdef) and proconfig = array['search_path=\"\"'] from pg_proc where oid='public.regularize_coach_goals()'::regprocedure"), 't');
      assert.equal(sql(`select count(*) from information_schema.column_privileges where table_name='coach_goals'
        and grantee='authenticated' and privilege_type in ('INSERT','UPDATE')
        and column_name in ('closed_at','outcome','final_registered','final_observed_days','final_unresolved_entries','final_percent','version','archive_date')`), '0');
    });

    await t.test('only canonical label aliases count, including accents and user-entered whitespace', () => {
      const sample = sql(`select json_agg(coach_private.workout_goal_activity(label) order by ord)
       from unnest(array['  GIMNASIO ', U&'football\\00A0americano', U&'WEIGHT\\00A0\\0009training', 'fútbol',
         'soccer', 'Football', 'gimnasio y fútbol', 'natación', 'caminar','correr','RUNNING','trote','running más fútbol']) with ordinality v(label,ord)`);
      assert.deepEqual(JSON.parse(sample), ['gym', null, 'gym', 'football', 'football', null, null, 'swimming', 'walking', 'running', 'running', 'running', null]);
    });

    await t.test('use the trusted Argentina calendar, keep open goals through the end day and recognize November history', async () => {
      assert.equal(sql("set time zone 'Pacific/Auckland'; select coach_private.today() = (statement_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date"), 't');
      sql(changeClock('2026-11-30'));
      sql(login(a) + [
        accept({ n: 4, target: 12, activity: 'gym', ...nov }),
        accept({ n: 5, target: 3, activity: 'running', ...nov }),
        accept({ n: 6, target: 5, ...short }),
        accept({ n: 7, type: 'step_days', target: 2, threshold: 9000, ...short }),
        accept({ n: 8, type: 'step_days', target: 2, threshold: 9000, start: '2026-11-28', end: '2026-11-30' }),
        accept({ n: 9, target: 3, start: '2026-12-01', end: '2026-12-31' }),
      ].join(';') + ';');
      assert.throws(() => sql(login(a) + accept({ ...nov, n: 100, target: 12, activity: 'gym' })), /duplicate key/);
      assert.throws(() => sql(login(a) + accept({ n: 100, target: 12, activity: 'football_american', ...nov })), /activity_check/);
      assert.throws(() => sql(login(a) + accept({ n: 100, type: 'step_days', activity: 'gym', target: 2, threshold: 9000, ...short })), /activity_check/);
      assert.throws(() => sql(login(a) + accept({ n: 100, target: 1, start: '2027-01-01', end: '2027-01-31' })), /acceptance window/);
      sql(`insert into public.daily_logs(id,user_id,date,steps) values
        ('${logId(1)}','${a}','2026-08-01',null),('${logId(2)}','${a}','2026-11-10',1000),
        ('${logId(3)}','${a}','2026-11-29',8500),('${logId(4)}','${a}','2026-11-30',null),
        ('${logId(5)}','${a}','2026-12-01',19000),('${logId(6)}','${b}','2026-11-30',15000);
        insert into public.workouts(user_id,daily_log_id,date,activity_name)
          select '${a}', '${logId(2)}', '2026-11-10', 'Gimnasio' from generate_series(1,13);
        insert into public.workouts(user_id,daily_log_id,date,activity_name) values
          ('${a}','${logId(1)}','2026-08-01','caminata'),
          ('${a}','${logId(3)}','2026-11-29','Gimnasio'),
          ('${a}','${logId(3)}','2026-11-29','Correr'),
          ('${a}','${logId(3)}', null,'Running'),
          ('${a}','${logId(4)}','2026-11-30','Gimnasio y Fútbol'),
          ('${a}','${logId(5)}','2026-12-01','Gimnasio'),
          ('${b}','${logId(6)}','2026-11-30','Gimnasio'),
          ('${b}','${logId(3)}','2026-11-29','Gimnasio'),
          ('${a}','${logId(6)}','2026-11-30','Gimnasio'),
          ('${a}','${logId(3)}','2026-11-30','Gimnasio');`);
      assert.throws(() => sql('set role anon; select public.regularize_coach_goals()'), /permission denied/);
      assert.throws(() => sql('set role authenticated; select public.regularize_coach_goals()'), /Authentication required/);
      assert.throws(() => sql(login(a) + `update public.coach_goals set status='closed' where id='${id(4)}'`), /cannot be closed/);
      assert.equal(sql(login(a) + 'select public.regularize_coach_goals()'), '1', 'Only the August goal closes on November 30');
      assert.equal(sql(login(a) + `select outcome||':'||final_registered from public.coach_goals where id='${id(1)}'`), 'not_reached:1');
      sql(changeClock('2026-12-01'));
      assert.throws(() => sql(login(a) + `update public.coach_goals set target=1 where id='${id(4)}'`), /ended goal cannot be modified/);
      assert.throws(() => sql(login(a) + `update public.coach_goals set status='closed',target=1 where id='${id(4)}'`), /cannot be closed/);
      const closing = session(`begin; ${login(a)} select public.regularize_coach_goals(); select 'holding_closures';\n`);
      await until(() => closing.out.includes('holding_closures'), 'The first closure holds the transaction open');
      const replay = session(`${login(a)} set application_name='goals_3f_close'; select public.regularize_coach_goals();\n`);
      replay.child.stdin.end();
      try {
        await until(() => sql("select exists(select 1 from pg_stat_activity where application_name='goals_3f_close' and wait_event_type='Lock')") === 't',
          'The concurrent closure waits on the same account');
      } finally {
        closing.child.stdin.end('commit;\n');
      }
      const firstClosure = await closing.done;
      assert.equal(firstClosure.code, 0);
      assert.equal(firstClosure.out.split(/\r?\n/)[0], '5');
      const replayedClosure = await replay.done;
      assert.equal(replayedClosure.code, 0);
      assert.equal(replayedClosure.out, '0');
      assert.equal(sql(login(a) + 'select public.regularize_coach_goals()'), '0');
      const snapshot = sql(login(a) + `select json_agg(array[outcome,final_registered::text,final_percent::text,
        final_observed_days::text,final_unresolved_entries::text,version::text] order by id)
        from public.coach_goals where id in ('${id(4)}','${id(5)}','${id(6)}','${id(7)}','${id(8)}')`);
      assert.deepEqual(JSON.parse(snapshot), [
        ['fulfilled', '14', '117', '2', '3', '2'],
        ['insufficient_evidence', '2', '67', '2', '1', '2'],
        ['insufficient_evidence', '4', '80', '2', '2', '2'],
        ['not_reached', '0', '0', '1', '0', '2'],
        ['not_reached', '0', '0', '1', '0', '2'],
      ]);
      assert.equal(sql(login(a) + `select count(*) from public.coach_goals where user_id='${b}'`), '0');
      assert.equal(sql(login(a) + `update public.coach_goals set status='closed' where id='${id(3)}' returning id`), '');
      assert.equal(sql(login(a) + `select status||':'||version from public.coach_goals where id='${id(2)}'`), 'cancelled:2');
      assert.equal(sql(login(a) + `select status from public.coach_goals where id='${id(9)}'`), 'active');
      assert.equal(sql(login(b) + 'select public.regularize_coach_goals()'), '1');
      assert.equal(sql(login(b) + `select outcome||':'||final_registered from public.coach_goals where id='${id(3)}'`), 'fulfilled:1');
    });

    await t.test('snapshots stay immutable after ordinary updates, retries, and later record edits', () => {
      assert.throws(() => sql(login(a) + `update public.coach_goals set final_registered=100 where id='${id(4)}'`), /permission denied/);
      assert.throws(() => sql(login(a) + `update public.coach_goals set final_unresolved_entries=0 where id='${id(4)}'`), /permission denied/);
      assert.throws(() => sql(login(a) + `update public.coach_goals set status='cancelled' where id='${id(4)}'`), /Immutable goal fields/);
      assert.equal(sql(login(a) + `update public.coach_goals set target=1
        where id='${id(4)}' and status='active' and version=1 returning id`), '');
      sql(login(a) + accept({ n: 4, target: 12, activity: 'gym', ...nov }) + ' on conflict(id) do nothing;');
      sql(login(a) + `update public.workouts set activity_name='correr' where daily_log_id='${logId(2)}'`);
      assert.equal(sql(login(a) + 'select public.regularize_coach_goals()'), '0');
      assert.equal(sql(login(a) + `select final_registered||':'||version||':'||archive_date from public.coach_goals where id='${id(4)}'`), '14:2:2026-11-30');
      assert.equal(sql(`begin; delete from auth.users where id='${a}';
        select count(*) filter(where user_id='${a}')||':'||count(*) filter(where user_id='${b}') from public.coach_goals; rollback;`), '0:1');
    });

    await t.test('monthly targets use verified records despite dates without activity', () => {
      sql(`insert into auth.users values('${c}');` + changeClock('2026-11-30'));
      sql(login(c) + [
        accept({ n: 40, owner: c, target: 12, ...nov }),
        accept({ n: 41, owner: c, target: 12, activity: 'gym', ...nov }),
        accept({ n: 42, owner: c, target: 12, type: 'step_days', threshold: 8000, ...nov }),
        accept({ n: 43, owner: c, target: 1, activity: 'swimming', ...nov }),
      ].join(';') + ';');
      for (let n = 1; n <= 8; n++) {
        sql(`insert into public.daily_logs(id,user_id,date,steps)
          values('${logId(40 + n)}','${c}',date '2026-11-01' + ${n * 3},9000);
          insert into public.workouts(user_id,daily_log_id,date,activity_name)
          values('${c}','${logId(40 + n)}',date '2026-11-01' + ${n * 3},'Gimnasio');`);
      }
      sql(`insert into public.daily_logs(id,user_id,date,steps) values
        ('${logId(49)}','${c}','2026-11-29',null),('${logId(50)}','${c}','2026-11-30',0);` + changeClock('2026-12-01'));
      assert.equal(sql(login(c) + 'select public.regularize_coach_goals()'), '4');
      const snapshot = sql(login(c) + `select json_agg(array[outcome,final_registered::text,final_percent::text,
        final_observed_days::text,final_unresolved_entries::text] order by id) from public.coach_goals`);
      assert.deepEqual(JSON.parse(snapshot), [
        ['not_reached', '8', '67', '8', '0'],
        ['not_reached', '8', '67', '8', '0'],
        ['not_reached', '8', '67', '8', '0'],
        ['not_reached', '0', '0', '8', '0'],
      ]);
    });

    await t.test('data errors allow retry and stored invalid values affect only relevant goals', () => {
      sql(changeClock('2026-11-30'));
      sql(login(c) + [
        accept({ n: 44, owner: c, target: 13, type: 'step_days', threshold: 8000, ...nov }),
        accept({ n: 45, owner: c, target: 4, activity: 'swimming', ...nov }),
        accept({ n: 46, owner: c, target: 13, ...nov }),
      ].join(';') + ';');
      sql(`update public.daily_logs set steps=-50 where id='${logId(50)}';
        insert into public.workouts(user_id,daily_log_id,date,activity_name)
        values('${c}','${logId(41)}',date '2026-11-30','Gimnasio');` + changeClock('2026-12-01'));
      sql('revoke select on public.daily_logs from authenticated');
      try {
        assert.throws(() => sql(login(c) + 'select public.regularize_coach_goals()'), /permission denied for table daily_logs/);
        assert.equal(sql(login(c) + `select count(*) from public.coach_goals where status='active'
          and outcome is null and closed_at is null and final_unresolved_entries is null`), '3');
      } finally {
        sql('grant select on public.daily_logs to authenticated');
      }
      assert.equal(sql(login(c) + 'select public.regularize_coach_goals()'), '3');
      assert.equal(sql(login(c) + 'select public.regularize_coach_goals()'), '0');
      const snapshot = sql(login(c) + `select json_agg(array[outcome,final_registered::text,final_unresolved_entries::text] order by id)
        from public.coach_goals where id in ('${id(44)}','${id(45)}','${id(46)}')`);
      assert.deepEqual(JSON.parse(snapshot), [
        ['insufficient_evidence', '8', '1'],
        ['not_reached', '0', '0'],
        ['insufficient_evidence', '8', '1'],
      ]);
      assert.equal(sql(login(c) + `select outcome||':'||final_registered||':'||version from public.coach_goals where id='${id(42)}'`),
        'not_reached:8:2');
    });

    await t.test('released slots accept new goals and the cap remains atomic across devices', async () => {
      const dec = { start: '2026-12-01', end: '2026-12-31' };
      for (let target = 4; target < 10; target++) sql(login(a) + accept({ n: 20 + target, target, ...dec }));
      const first = session(`begin; ${login(a)} ${accept({ n: 30, target: 10, ...dec })}; select 'holding_eighth';\n`);
      await until(() => first.out.includes('holding_eighth'), 'The eighth insert is held uncommitted');
      const second = session(`begin; ${login(a)} set application_name='goals_3f_cap'; ${accept({ n: 31, target: 11, ...dec })}; commit;\n`);
      second.child.stdin.end();
      try {
        await until(() => sql("select exists(select 1 from pg_stat_activity where application_name='goals_3f_cap' and wait_event_type='Lock')") === 't',
          'The ninth insert waits on the per-account lock');
      } finally {
        first.child.stdin.end('commit;\n');
      }
      assert.equal((await first.done).code, 0);
      const rejected = await second.done;
      assert.notEqual(rejected.code, 0);
      assert.match(rejected.err, /Too many active goals/);
      assert.equal(sql(login(a) + "select count(*) from public.coach_goals where status='active'"), '8');
    });
  });
