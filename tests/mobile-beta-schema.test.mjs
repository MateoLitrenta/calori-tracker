import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';

const database = 'calori_beta_8d1';
const rehearsal = '\\i scripts/staging/mobile-beta-schema-local.psql\n';
const acknowledged = '\\set mobile_beta_lab_ack local-synthetic-8d1\n' + rehearsal;
const postflight = '\\i scripts/staging/mobile-beta-schema-check.sql\n';
const shim = readFileSync(new URL('./fixtures/staging-platform-contract.sql', import.meta.url), 'utf8');
const ownerA = '6ec45178-d2e7-4afe-9ea0-000000000001';
const ownerB = '6ec45178-d2e7-4afe-9ea0-000000000002';

test('fresh mobile staging supports isolated synthetic records, private photos and technical quotas',
  { skip: postgresUnavailable, timeout: 60_000 }, async t => {
    // The isolated PostgreSQL instance is real. The managed Auth and Storage contract is a SQL shim.
    const { sql } = await disposablePostgres(t);
    sql('create role anon; create role authenticated; create role service_role bypassrls;');
    sql('create database ' + database);
    const inBeta = query => sql(query, database);
    const user = owner => 'set role authenticated; set "request.jwt.claim.sub" = \'' + owner + '\';\n';

    await t.test('refuses the default database, missing acknowledgement and pre-existing Auth identities', () => {
      assert.throws(() => sql(acknowledged), /requires the disposable calori_beta_8d1 database/);
      inBeta(shim);
      assert.throws(() => inBeta(rehearsal), /explicit rehearsal acknowledgement/);
      inBeta(`insert into auth.users values ('${ownerA}')`);
      assert.throws(() => inBeta(acknowledged), /requires an empty synthetic target/);
      assert.equal(inBeta("select to_regclass('public.profiles') is null"), 't');
      inBeta(`delete from auth.users where id = '${ownerA}'`);
    });

    await t.test('installs, verifies and refuses to rerun the clean chain', () => {
      const output = inBeta(acknowledged);
      assert.match(output, /on\|before\|atomic/);
      assert.match(output, /on\|after\|atomic/);
      assert.match(output, /mobile-beta-schema-ok/);
      assert.throws(() => inBeta(acknowledged), /already exist/);
      assert.match(inBeta(postflight), /mobile-beta-schema-ok/);
    });

    await t.test('accepts atomic records with nullable macros, workouts, goals and owner-bound photos', () => {
      inBeta(`insert into auth.users values ('${ownerA}'), ('${ownerB}')`);
      const snapshot = owner => JSON.parse(inBeta(user(owner) + 'select public.calori_record_snapshot_v1()'));
      function record(owner, description) {
        const day = {
          steps: 2400, water_ml: 750, weight: null,
          meals: [{ id: randomUUID(), description, calories: 350, protein_g: 0, carbs_g: 12.3, fat_g: null }],
          workouts: [{ id: randomUUID(), activity_name: 'Synthetic workout', duration_min: 22, calories_burned: 140 }],
        };
        inBeta(user(owner) + `
          insert into profiles(id, user_id, name) values ('${owner}', '${owner}', 'Synthetic profile');
          insert into coach_goals(id, user_id, type, target, step_threshold, start_date, end_date)
          values ('${randomUUID()}', '${owner}', 'step_days', 1, 5000, coach_private.today(), coach_private.today());
          insert into storage.objects(bucket_id, name)
          values ('avatars', '${owner}/profile.webp'), ('meal-photos', '${owner}/meal.jpg');
        `);
        const initial = snapshot(owner);
        assert.equal(initial.protocol, 'atomic');
        assert.equal(initial.mealMacrosWritable, true);
        assert.deepEqual(initial.records, []);
        inBeta(user(owner) + `
          select public.calori_save_daily_record_v1('${randomUUID()}', current_date, null,
            '${initial.generation}', '${JSON.stringify(day)}'::jsonb);
        `);
      }
      record(ownerA, 'Synthetic meal A');
      record(ownerB, 'Synthetic meal B');
      const viewA = snapshot(ownerA).records;
      const viewB = snapshot(ownerB).records;
      assert.deepEqual(viewA.map(day => day.meals.map(meal => meal.description)), [['Synthetic meal A']]);
      assert.deepEqual(viewB.map(day => day.meals.map(meal => meal.description)), [['Synthetic meal B']]);
      assert.deepEqual([viewA[0].meals[0].protein_g, viewA[0].meals[0].carbs_g, viewA[0].meals[0].fat_g], [0, 12.3, null]);
      assert.equal(viewA[0].workouts[0].duration_min, 22);
      assert.equal(inBeta(user(ownerA) + `select count(*) from public.coach_goals where user_id = '${ownerB}'`), '0');
      assert.equal(inBeta(user(ownerB) + 'select count(*) from public.coach_goals'), '1');
      assert.equal(inBeta(user(ownerA) + 'select count(*) from storage.objects'), '2');
      assert.equal(inBeta(user(ownerB) + `select count(*) from storage.objects where name like '${ownerA}/%'`), '0');
      assert.throws(() => inBeta(user(ownerB) + `insert into storage.objects(bucket_id, name)
        values ('meal-photos', '${ownerA}/other.jpg')`), /row-level security/);
      assert.throws(() => inBeta(user(ownerB) + "update public.meals set description = 'Direct edit'"), /permission denied/);
      assert.throws(() => inBeta('set role anon; select public.calori_record_snapshot_v1()'), /permission denied/);
    });

    await t.test('enforces technical quotas without exposing or activating commercial or account deletion tables', () => {
      assert.throws(() => inBeta(user(ownerA) + `select public.reserve_ai_quota('${ownerA}', 'audio', 1)`),
        /permission denied/);
      const reserve = owner => inBeta(`set role service_role; select public.reserve_ai_quota('${owner}', 'audio', 1)->>'allowed'`);
      assert.equal(reserve(ownerA), 'true');
      assert.equal(reserve(ownerA), 'false');
      assert.equal(reserve(ownerB), 'true');
      assert.match(inBeta(postflight), /mobile-beta-schema-ok/);
      inBeta("update storage.buckets set public = true where id = 'avatars'");
      assert.throws(() => inBeta(postflight), /Unexpected private bucket contract/);
    });
  });
