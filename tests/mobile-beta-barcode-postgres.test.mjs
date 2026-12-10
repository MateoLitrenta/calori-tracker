import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { startPostgrest } from './helpers/local-postgrest.mjs';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';

const migration = new URL('../supabase/proposals/mobile-beta-barcode-rate-limit/001_reserve_barcode_quota.sql', import.meta.url);
const aiQuotaMigration = new URL('../supabase/migrations/202610090001_ai_usage_quotas.sql', import.meta.url);
const userA = '00000000-0000-4000-8000-000000000001';
const userB = '00000000-0000-4000-8000-000000000002';
const userC = '00000000-0000-4000-8000-000000000003';
const userD = '00000000-0000-4000-8000-000000000004';
const missingUser = '00000000-0000-4000-8000-000000000005';
const accepted = { allowed: true, retry_after_seconds: 0 };
const rpc = 'public.reserve_beta_barcode_quota';
const table = 'barcode_private.reservations';
const fixtureCall = user => `select ${rpc}('${user}');`;
const quotaCall = user => `set role service_role; ${fixtureCall(user)}`;
const expectSqlstate = code => error => error.status !== 0 && String(error.stderr).includes(code);

function assertDenied(result, min = 1, max = 60) {
  assert.equal(result.allowed, false);
  assert.ok(Number.isInteger(result.retry_after_seconds));
  assert.ok(result.retry_after_seconds >= min && result.retry_after_seconds <= max, JSON.stringify(result));
}

// Release independent psql processes from the same barrier. This is separate
// from the reservation lock and ensures the requests overlap at PostgreSQL.
async function race(pg, users) {
  const gate = '1833, 981244';
  const gatekeeper = pg.session(`select pg_advisory_lock(${gate}); select 'quota_test_gate_open';\n`);
  const sessions = [];
  let released = false;
  try {
    await pg.until(() => gatekeeper.out.includes('quota_test_gate_open'), 'Race barrier acquired');
    for (const user of users) {
      const client = pg.session(`
        set role service_role;
        set application_name = 'barcode_quota_test_race';
        select pg_advisory_lock_shared(${gate});
        ${fixtureCall(user)}
      `);
      client.child.stdin.end();
      sessions.push(client);
    }
    await pg.until(() => Number(pg.sql(`
      select count(*) from pg_stat_activity
      where application_name = 'barcode_quota_test_race' and wait_event = 'advisory';
    `)) === users.length, 'All independent psql processes reached the barrier');
    gatekeeper.child.stdin.end(`select pg_advisory_unlock(${gate});\n`);
    released = true;
    const result = await Promise.all(sessions.map(client => client.done));
    for (const process of result) assert.equal(process.code, 0, process.err);
    return result.map(process => JSON.parse(process.out.split('\n').at(-1)));
  } finally {
    if (!released) gatekeeper.child.stdin.end();
    await gatekeeper.done;
    await Promise.all(sessions.map(client => client.done));
  }
}

test('Beta barcode quota uses native PostgreSQL and PostgREST', { timeout: 90000 }, async t => {
  assert.equal(postgresUnavailable, false, 'Native PostgreSQL is required for the quota race test');
  const binary = resolve(process.env.SECURITY_TEST_POSTGREST_BIN ||
    ('../security-tools/postgrest/postgrest' + (process.platform === 'win32' ? '.exe' : '')));
  assert.ok(existsSync(binary), 'Native PostgREST is required for the quota ACL test');
  const pg = await disposablePostgres(t);
  const sql = pg.sql;
  sql(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create role no_quota_access;
    create role pgrst_login login noinherit;
    grant anon, authenticated, service_role to pgrst_login;
    create schema auth;
    create table auth.users (id uuid primary key);
    insert into auth.users values ('${userA}'), ('${userB}'), ('${userC}'), ('${userD}');
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  `);
  sql(readFileSync(aiQuotaMigration, 'utf8'));
  const aiAcl = () => sql("select proacl::text from pg_proc where oid = 'public.reserve_ai_quota(uuid,text,integer)'::regprocedure;");
  const previousAiAcl = aiAcl();
  sql(readFileSync(migration, 'utf8'));
  assert.equal(aiAcl(), previousAiAcl);
  const postgrest = await startPostgrest(t, pg, 'postgres', binary);

  const reserve = user => JSON.parse(sql(quotaCall(user)));
  const total = () => Number(sql(`select count(*) from ${table};`));
  const reset = () => sql(`truncate ${table};`);
  const counts = () => JSON.parse(sql(`
    select jsonb_object_agg(user_id, amount) from (select user_id, count(*) as amount from ${table} group by user_id) s;
  `));

  await t.test('only service_role executes the RPC through HTTP; no caller can access the private table', async () => {
    for (const role of ['anon', 'authenticated', 'no_quota_access', 'service_role']) {
      assert.equal(sql(`select has_function_privilege('${role}', '${rpc}(uuid)', 'execute');`), role === 'service_role' ? 't' : 'f');
      assert.equal(sql(`select has_schema_privilege('${role}', 'barcode_private', 'usage');`), 'f');
      for (const permission of ['select', 'insert', 'update', 'delete', 'truncate']) {
        assert.equal(sql(`select has_table_privilege('${role}', '${table}', '${permission}');`), 'f');
      }
    }
    assert.equal(sql(`select relrowsecurity from pg_class where oid = '${table}'::regclass;`), 't');
    assert.throws(() => sql(`set role service_role; select * from ${table};`), expectSqlstate('42501'));

    // Local PostgREST receives a synthetic role JWT. The hosted gateway's
    // sb_secret_ translation is exercised by adapter tests and Staging later.
    async function call(token, user = userA) {
      const reply = await fetch(postgrest.url + '/rpc/reserve_beta_barcode_quota', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: JSON.stringify({ p_user_id: user }),
        signal: AbortSignal.timeout(10000),
      });
      return { status: reply.status, data: await reply.json() };
    }
    const anonymous = await call();
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.data.code, '42501');
    const authenticated = await call(postgrest.token(userA));
    assert.equal(authenticated.status, 403);
    assert.equal(authenticated.data.code, '42501');
    assert.equal(total(), 0);
    const serviceRole = postgrest.token(userA, { role: 'service_role' });
    assert.deepEqual(await call(serviceRole), { status: 200, data: accepted });
    const databaseFailure = await call(serviceRole, missingUser);
    assert.equal(databaseFailure.status, 409);
    assert.equal(databaseFailure.data.code, '23503');
    assert.equal(total(), 1);
  });

  await t.test('a single account admits only five simultaneous calls across independent processes', async () => {
    reset();
    const result = await race(pg, Array(10).fill(userA));
    assert.deepEqual(result.filter(value => value.allowed), Array(5).fill(accepted));
    result.filter(value => !value.allowed).forEach(value => assertDenied(value));
    assert.deepEqual(counts(), { [userA]: 5 });
    assert.deepEqual(reserve(userB), accepted);
    assert.equal(total(), 6);
  });

  await t.test('three independent accounts share one global cap while each retains its own cap', async () => {
    reset();
    const accounts = Array.from({ length: 7 }, () => [userA, userB, userC]).flat();
    const result = await race(pg, accounts);
    assert.deepEqual(result.filter(value => value.allowed), Array(12).fill(accepted));
    result.filter(value => !value.allowed).forEach(value => assertDenied(value));
    const persisted = counts();
    for (const user of [userA, userB, userC]) {
      const admitted = result.filter((value, index) => accounts[index] === user && value.allowed).length;
      assert.ok(admitted >= 2 && admitted <= 5);
      assert.equal(persisted[user], admitted);
    }
    assertDenied(reserve(userD));
    assert.equal(total(), 12);
  });

  await t.test('Retry-After picks the longer blocking window and expiration admits the next call', () => {
    reset();
    sql(`
      insert into ${table} (user_id, reserved_at)
      select '${userA}'::uuid, clock_timestamp() - interval '2 seconds' from generate_series(1,5)
      union all select '${userB}'::uuid, clock_timestamp() - interval '52 seconds' from generate_series(1,5)
      union all select '${userC}'::uuid, clock_timestamp() - interval '52 seconds' from generate_series(1,2);
    `);
    const blockedOnBoth = reserve(userA);
    const blockedOnlyOnGlobal = reserve(userD);
    assertDenied(blockedOnBoth, 54, 58);
    assertDenied(blockedOnlyOnGlobal, 4, 8);
    assert.ok(blockedOnBoth.retry_after_seconds > blockedOnlyOnGlobal.retry_after_seconds);
    assert.equal(total(), 12);

    // Shift only local fixture timestamps across the rolling cutoff, without
    // weakening the RPC with an overridable clock or sleeping for a minute.
    sql(`update ${table} set reserved_at = clock_timestamp() - interval '61 seconds' where user_id = '${userB}';`);
    assert.deepEqual(reserve(userD), accepted);
    assertDenied(reserve(userA));
    assert.deepEqual(counts(), { [userA]: 5, [userC]: 2, [userD]: 1 });

    sql(`update ${table} set reserved_at = clock_timestamp() - interval '61 seconds' where user_id = '${userA}';`);
    assert.deepEqual(reserve(userA), accepted);
    assert.deepEqual(counts(), { [userA]: 1, [userC]: 2, [userD]: 1 });
  });

  await t.test('database rejection rolls back expiry and requires read committed visibility', () => {
    reset();
    sql(`insert into ${table} (user_id, reserved_at) values ('${userA}', clock_timestamp() - interval '61 seconds');`);
    assert.throws(() => sql(quotaCall(missingUser)), expectSqlstate('23503'));
    assert.equal(total(), 1);
    assert.throws(() => sql(`set role service_role; select ${rpc}(null);`), expectSqlstate('22023'));
    assert.throws(() => sql(`begin isolation level repeatable read; ${quotaCall(userB)} commit;`), expectSqlstate('25001'));
    assert.equal(total(), 1);
    assert.deepEqual(reserve(userB), accepted);
    assert.deepEqual(counts(), { [userB]: 1 });
  });

  await t.test('waiting for the shared quota lock is bounded and leaves no reservation on failure', async () => {
    reset();
    const lock = pg.session("select pg_advisory_lock(18072026, 83002); select 'quota_lock_held';\n");
    try {
      await pg.until(() => lock.out.includes('quota_lock_held'), 'Quota lock held by another connection');
      assert.throws(() => sql(quotaCall(userA)), expectSqlstate('55P03'));
    } finally {
      lock.child.stdin.end();
      await lock.done;
    }
    assert.equal(total(), 0);
    assert.deepEqual(reserve(userA), accepted);
  });
});
