import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { delta } from '../scripts/int2/delta.mjs';
import { installInt1, stagingBaseline } from './helpers/int1-schema.mjs';
import { startPostgrest } from './helpers/local-postgrest.mjs';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';

// Native PostgreSQL + PostgREST on loopback. Auth and Storage are local fixtures.
const options = { skip: postgresUnavailable, timeout: 120000 };
const file = path => readFileSync(new URL('../supabase/proposals/' + path, import.meta.url), 'utf8');
const proposal = file('v1-ia1/001_record_receipts.sql');
const verify = 'calori_record_receipt_v1', discard = 'calori_record_discard_v1';
const save = 'calori_save_daily_record_v1', reset = 'calori_reset_daily_records_v1';
const snapshot = 'calori_record_snapshot_v1';
const auth = id => `set role authenticated; set request.jwt.claim.sub = '${id}';`;
const minimal = { steps: 1800, water_ml: 200, weight: 73.2, meals: [], workouts: [] };
const intent = (generation, version = null, day = minimal) => ({
  p_operation_id: randomUUID(), p_generation: generation, p_date: day && '2026-10-01',
  p_expected_version: version, p_day: day,
});
const asReset = ({ p_operation_id, p_generation }) => ({ p_operation_id, p_generation });
const outcome = (args, status, current, receipt = null) => status === 'unknown'
  ? { operation_id: args.p_operation_id, generation: args.p_generation, status, receipt: null }
  : { operation_id: args.p_operation_id, generation: current.generation, status, receipt, snapshot: current };

function installUX(sql) {
  sql(file('ux2b/001_favorites.sql'));
  sql(file('ux2c/001_quick_exercises.sql'));
  sql(file('ux4b/001_preferences.sql'));
}

function seed(sql) {
  const id = randomUUID();
  sql(`insert into auth.users(id,email) values ('${id}','${id}@example.test');
    insert into profiles(id,user_id,name,age,gender,height_cm,weight_kg,goal,onboarding_completed)
      values ('${id}','${id}','Synthetic',31,'Masculino',170,70,'Mantenimiento',true);`);
  return id;
}

// Include tuple versions to detect a write even if contents do not change.
const integrity = sql => [
  'public.profiles', 'public.daily_logs', 'public.meals', 'public.workouts',
  'calori_records_private.owner_state', 'calori_records_private.record_operations',
].map(table => sql(`select jsonb_agg(jsonb_build_array(t.xmin::text, t.ctid::text, t) order by t.ctid) from ${table} t`));

function sqlCall(name, args) {
  const params = Object.entries(args).map(([key, value]) =>
    key + ' => ' + (value === null ? 'null' : '$a$' + (typeof value === 'object' ? JSON.stringify(value) : value) + '$a$'));
  return `select public.${name}(${params.join(',')});`;
}

async function http(t, pg) {
  const binary = resolve(process.env.SECURITY_TEST_POSTGREST_BIN ||
    ('../security-tools/postgrest/postgrest' + (process.platform === 'win32' ? '.exe' : '')));
  assert.ok(existsSync(binary), 'Set SECURITY_TEST_POSTGREST_BIN to the local PostgREST binary');
  pg.sql('create role pgrst_login login noinherit; grant anon, authenticated to pgrst_login;');
  const server = await startPostgrest(t, pg, 'postgres', binary, { secret: randomBytes(48).toString('hex') });
  const request = async (id, name, args = {}, claims) => {
    const response = await fetch(server.url + '/rpc/' + name, {
      method: 'POST', headers: { 'Content-Type': 'application/json',
        ...(id && { Authorization: 'Bearer ' + server.token(id, claims) }) },
      body: JSON.stringify(args), signal: AbortSignal.timeout(10000),
    });
    return { status: response.status, data: await response.json() };
  };
  const ok = async (...args) => {
    const { status, data } = await request(...args);
    assert.equal(status, 200, JSON.stringify(data));
    return data;
  };
  return { request, ok };
}

test('IA.1 · clean INT.1 + UX, rollback, owner isolation, RLS and 8C', options, async t => {
  const pg = await disposablePostgres(t);
  const { sql } = pg;
  await installInt1(pg);
  assert.throws(() => sql(proposal), /IA1_INCOMPATIBLE_RECORD_PROTOCOL/);
  installUX(sql);
  const drift = sql("select pg_get_functiondef('public.calori_record_snapshot_v1()'::regprocedure)")
    .replace('macro_contract boolean;', 'macro_contract boolean; -- unexpected change');
  assert.match(drift, /unexpected change/);
  assert.throws(() => sql('begin;\n' + drift + ';\n' + proposal.replace(/^begin;$/m, '')),
    /IA1_INCOMPATIBLE_RECORD_SNAPSHOT/);
  sql('alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;');
  assert.throws(() => sql(proposal.replace(/commit;\s*$/, 'select 1/0; commit;')), /22012/);
  assert.equal(sql("select to_regnamespace('v1_ia1_private') is null"), 't');
  sql(proposal);

  const owner = seed(sql), other = seed(sql);
  const { request, ok } = await http(t, pg);
  const args = intent((await ok(owner, snapshot)).generation);
  const receipt = await ok(owner, save, args);
  const expected = outcome(args, 'confirmed', await ok(owner, snapshot), receipt);
  await t.test('A post-install snapshot contract change fails closed', () => {
    assert.throws(() => sql('begin;\n' + drift + ';\n' + auth(owner) + sqlCall(verify, args)),
      /IA1_INCOMPATIBLE_RECORD_SNAPSHOT/);
    assert.deepEqual(JSON.parse(sql('begin read only;' + auth(owner) + sqlCall(verify, args) + 'commit;')), expected);
  });
  await t.test('Authenticated identity only, no direct table or helper privileges', async () => {
    for (const rpc of [verify, discard]) {
      assert.equal(sql(`select not prosecdef and provolatile = '${rpc === verify ? 's' : 'v'}'
        from pg_proc where oid='public.${rpc}(uuid,uuid,date,bigint,jsonb)'::regprocedure`), 't');
      for (const role of ['anon', 'service_role', 'authenticated']) {
        assert.throws(() => sql(`set role ${role}; select * from calori_records_private.record_operations;`), /42501/);
        assert.throws(() => sql(`set role ${role}; select v1_ia1_private.discard_hash(uuid_send(gen_random_uuid()));`), /42501/);
        assert.throws(() => sql(`set role ${role}; select v1_ia1_private.snapshot();`), /42501/);
        assert.throws(() => sql(`set role ${role}; select v1_ia1_private.snapshot_source();`), /42501/);
        assert.throws(() => sql(`set role ${role}; ${sqlCall(rpc, args)}`), /42501/);
      }
      assert.equal((await request(null, rpc, args)).status, 401);
      assert.equal((await request(owner, rpc, args, { is_anonymous: true })).status, 403);
      assert.equal((await request(owner, rpc, { ...args, p_owner: other })).status, 404);
      // No state yet. Neither a status check nor a forged discard may provision it.
      assert.equal((await request(other, rpc, args)).status, 403);
    }
    assert.equal(sql('select count(*) from calori_records_private.owner_state'), '1');
    assert.equal(sql(`set role calori_record_writer; set request.jwt.claim.sub = '${other}';
      select count(*) from calori_records_private.record_operations;`), '0');
  });
  await t.test('Identical UUIDs are independent between owners, including tombstones', async () => {
    const second = await ok(other, snapshot);
    const { generation } = second;
    assert.deepEqual(await ok(other, verify, args), outcome(args, 'superseded', second));
    const separate = { ...args, p_generation: generation };
    assert.deepEqual(await ok(other, verify, separate), outcome(separate, 'unknown'));
    assert.deepEqual(await ok(other, discard, separate), outcome(separate, 'superseded', second));
    assert.deepEqual(await ok(owner, verify, args), expected);
    assert.deepEqual(await ok(owner, save, args), receipt);
    assert.equal((await request(other, save, separate)).data.message, 'OPERATION_ID_REUSED');
  });
  await t.test('8C fences reads and writes, Auth cascade removes only its own operations', async () => {
    const session = randomUUID(), operation = randomUUID(), proof = randomBytes(32).toString('hex');
    sql(`insert into auth.sessions(id,user_id) values ('${session}','${owner}');`);
    assert.equal(sql(`set role service_role; select public.calori_begin_account_deletion(
      '${owner}','${operation}','${proof}','${session}')->>'status';`), 'pending');
    for (const rpc of [verify, discard]) assert.equal((await request(owner, rpc, args)).status, 403);
    sql(`delete from auth.users where id = '${other}';`);
    assert.equal((await request(other, verify, args)).status, 403);
    assert.equal(sql('select user_id from calori_records_private.record_operations'), owner);
  });
});

test('IA.1 · INT.2 upgrade, existing receipts, native races and late requests', options, async t => {
  const pg = await disposablePostgres(t);
  const { sql } = pg;
  stagingBaseline(pg);
  sql('alter table auth.users add column raw_app_meta_data jsonb;');
  // The existing renderer checks this label. The only connection is our disposable cluster.
  sql("set calori.int2_target='lydxhwudfbfpcgftvrkp';\n" + delta);
  installUX(sql);
  const owner = seed(sql);
  const generation = JSON.parse(sql(auth(owner) + sqlCall(snapshot, {}))).generation;
  const meal = { id: randomUUID(), description: 'Synthetic', meal_type: 'Cena', calories: 450,
    time_str: '21:30', meal_details: null, photo_path: null };
  const workout = { id: randomUUID(), activity_name: 'Walk', duration_min: 35, calories_burned: 100,
    workout_details: null, time_str: '17:00', distance_km: null, pace_str: null,
    workout_meta: { intensity: 'low', category: 'Caminata', source: 'estimated' } };
  const original = intent(generation, null, { ...minimal, meals: [meal], workouts: [workout] });
  const initial = JSON.parse(sql(auth(owner) + sqlCall(save, original)));
  const before = integrity(sql);
  const writers = () => sql(`select jsonb_agg(to_jsonb(p) order by p.oid) from pg_proc p
    where proname in ('${save}', '${reset}', '${snapshot}')`);
  const originalWriters = writers();
  sql(proposal);
  assert.deepEqual(integrity(sql), before);
  assert.equal(writers(), originalWriters);

  const { request, ok } = await http(t, pg);
  const read = args => ok(owner, verify, args);
  const state = () => ok(owner, snapshot);
  const count = () => Number(sql('select count(*) from calori_records_private.record_operations'));
  await t.test('Stable, no writes in READ ONLY, exact payload binding including legacy nested fields', async () => {
    const expected = outcome(original, 'confirmed', await state(), initial);
    // The former standalone snapshot always attempts an INSERT, even if the
    // row already exists. Verification includes the same data without this.
    assert.throws(() => sql('begin read only;' + auth(owner) + sqlCall(snapshot, {})), /25006/);
    assert.deepEqual(JSON.parse(sql('begin read only;' + auth(owner) + sqlCall(verify, original) + 'commit;')), expected);
    assert.deepEqual(await read(original), expected);
    assert.deepEqual(await ok(owner, discard, original), expected);
    for (const patch of [{ p_date: '2026-10-02' }, { p_expected_version: '10' },
      { p_generation: randomUUID() }, { p_day: { ...original.p_day, workouts: [{ ...workout, duration_min: 36 }] } },
      { p_day: { ...original.p_day, meals: [{ ...meal, calories: 449 }] } }, { p_date: null, p_day: null }]) {
      for (const rpc of [verify, discard]) {
        const { status, data } = await request(owner, rpc, { ...original, ...patch });
        assert.equal(status, 400);
        assert.equal(data.message, 'OPERATION_ID_REUSED');
      }
    }
    for (const invalid of [{ p_operation_id: null }, { p_generation: null }, { p_day: null },
      { p_date: null }, { p_expected_version: '0' }]) {
      assert.equal((await request(owner, verify, { ...original, ...invalid })).data.code, '22023');
    }
    assert.deepEqual(integrity(sql), before);
    // A damaged receipt must never promote an intent to confirmed. The failed
    // transaction automatically restores the original row on connection close.
    assert.throws(() => sql(`begin; update calori_records_private.record_operations set result = result - 'version';
      ${auth(owner)} ${sqlCall(verify, original)}`), /INVALID_RECORD_RECEIPT/);
    assert.deepEqual(await read(original), expected);
  });

  await t.test('Receipt survives later edit, deletion and reset. Stale intent cannot be applied', async () => {
    const changed = intent(initial.generation, initial.version, { ...original.p_day, steps: 42 });
    const obsolete = intent(initial.generation, initial.version);
    assert.deepEqual(await read(obsolete), outcome(obsolete, 'unknown'));
    const revised = await ok(owner, save, changed);
    assert.deepEqual(await read(obsolete), outcome(obsolete, 'superseded', await state()));
    assert.deepEqual(await ok(owner, discard, obsolete), await read(obsolete));
    assert.equal((await request(owner, save, obsolete)).status, 409);
    assert.equal(count(), 2);
    const removed = intent(revised.generation, revised.version);
    const latest = await ok(owner, save, removed);
    assert.equal((await state()).records[0].meals.length, 0);
    assert.deepEqual(await read(changed), outcome(changed, 'confirmed', await state(), revised));
    const clearing = intent(latest.generation, null, null);
    const cleared = await ok(owner, reset, asReset(clearing));
    assert.equal(cleared.deleted_days, 1);
    const preserved = integrity(sql);
    for (const [op, confirmed] of [[original, initial], [changed, revised], [removed, latest], [clearing, cleared]]) {
      const expected = outcome(op, 'confirmed', await state(), confirmed);
      assert.deepEqual(await read(op), expected);
      assert.deepEqual(await ok(owner, discard, op), expected);
      assert.deepEqual(op.p_day ? await ok(owner, save, op) : await ok(owner, reset, asReset(op)), confirmed);
    }
    assert.deepEqual(integrity(sql), preserved);
    assert.deepEqual((await state()).records, []);
  });

  await t.test('Read-only mode prevents a new marker. Discard of reset cannot clear future records', async () => {
    const clearing = intent((await state()).generation, null, null);
    const n = count();
    sql("update calori_records_private.protocol_config set mode='read_only'");
    try {
      assert.deepEqual(await read(clearing), outcome(clearing, 'unknown'));
      assert.equal((await request(owner, discard, clearing)).status, 503);
      assert.equal(count(), n);
    } finally {
      sql("update calori_records_private.protocol_config set mode='atomic'");
    }
    const pair = await Promise.all([ok(owner, discard, clearing), ok(owner, discard, clearing)]);
    for (const result of pair) assert.deepEqual(result, outcome(clearing, 'superseded', await state()));
    assert.equal(count(), n + 1);
    const preserved = integrity(sql);
    assert.deepEqual(await read(clearing), outcome(clearing, 'superseded', await state()));
    assert.deepEqual(JSON.parse(sql('begin read only;' + auth(owner) + sqlCall(verify, clearing) + 'commit;')),
      outcome(clearing, 'superseded', await state()));
    assert.equal((await request(owner, reset, asReset(clearing))).data.message, 'OPERATION_ID_REUSED');
    assert.deepEqual(integrity(sql), preserved);
  });

  // Hold an actual transaction open until another backend is observed waiting
  // on its advisory lock. No assumption about process scheduling or latency.
  async function race(first, second, finish) {
    const s = await state();
    const args = intent(s.generation, s.records[0]?.version, { ...minimal, steps: (s.records[0]?.steps ?? 0) + 1 });
    const n = count();
    const holder = pg.session('begin;' + auth(owner) + sqlCall(first, args) + "select 'HOLD';\n");
    let waiting;
    try {
      await pg.until(() => holder.out.includes('HOLD'), 'first operation must hold the lock');
      assert.deepEqual(await read(args), outcome(args, 'unknown'));
      // No advisory lock or waiting for the uncommitted write, even when
      // obtaining a terminal receipt with every field of the current diary.
      const committed = JSON.parse(sql("begin read only; set local lock_timeout='500ms';" +
        auth(owner) + sqlCall(verify, original) + 'commit;'));
      assert.deepEqual(committed, outcome(original, 'confirmed', s, initial));
      waiting = request(owner, second, args);
      await pg.until(() => sql("select count(*) from pg_locks where locktype='advisory' and not granted") !== '0',
        'the competing request must serialize with the writer');
      assert.deepEqual(await read(args), outcome(args, 'unknown'));
    } finally {
      holder.child.stdin.end(finish + ';\n');
    }
    const result = await holder.done;
    assert.equal(result.code, 0, result.err);
    const response = await waiting;
    assert.equal(count(), n + 1);
    return { args, firstResult: JSON.parse(result.out.split(/\r?\n/)[0]), response, final: await read(args) };
  }

  await t.test('A save in flight commits first. Discard returns the committed receipt', async () => {
    const { args, firstResult, response, final } = await race(save, discard, 'commit');
    assert.deepEqual(final, outcome(args, 'confirmed', await state(), firstResult));
    assert.deepEqual(response, { status: 200, data: final });
  });
  await t.test('A save rolls back. Explicit discard fences a subsequent retry', async () => {
    const { args, response, final } = await race(save, discard, 'rollback');
    assert.deepEqual(final, outcome(args, 'superseded', await state()));
    assert.deepEqual(response, { status: 200, data: final });
    assert.equal((await request(owner, save, args)).data.message, 'OPERATION_ID_REUSED');
  });
  await t.test('Discard wins. Late sender fails, separate intent with same generation still works', async () => {
    const { args, response, final } = await race(discard, save, 'commit');
    assert.deepEqual(final, outcome(args, 'superseded', await state()));
    assert.equal(response.status, 400);
    assert.equal(response.data.message, 'OPERATION_ID_REUSED');
    const independent = { ...args, p_operation_id: randomUUID() };
    const confirmed = await ok(owner, save, independent);
    assert.deepEqual(await read(independent), outcome(independent, 'confirmed', await state(), confirmed));
    assert.deepEqual(await read(args), outcome(args, 'superseded', await state()));
  });
  await t.test('Uncommitted discard is not a success if it rolls back', async () => {
    const { args, response, final } = await race(discard, save, 'rollback');
    assert.equal(response.status, 200);
    assert.deepEqual(final, outcome(args, 'confirmed', await state(), response.data));
  });

  await t.test('100 A → explicit discard → B sequences, real RPCs with controlled transport delays', async () => {
    const user = seed(sql);
    let gen = (await ok(user, snapshot)).generation;
    const n = count();
    const orders = [0, 0, 0, 0];
    for (let i = 0; i < 100; i++) {
      const applied = i % 2 === 0, afterB = i % 4 >= 2;
      const date = new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10);
      const entry = { ...meal, id: randomUUID() };
      const a = { ...intent(gen, null, { ...minimal, meals: [entry] }), p_date: date };
      // Simulate either a network-delayed delivery to the server or a delayed
      // acknowledgement to the UI. Both request bodies go to real PostgREST.
      const ack = applied ? await ok(user, save, a) : null;
      const cancellation = await ok(user, discard, a);
      const current = await ok(user, snapshot);
      assert.deepEqual(cancellation, applied ? outcome(a, 'confirmed', current, ack) : outcome(a, 'superseded', current));
      const settleA = async () => {
        await delay(1 + i % 7);
        if (applied) assert.deepEqual((await ok(user, verify, a)).receipt, ack);
        else assert.equal((await request(user, save, a)).data.message, 'OPERATION_ID_REUSED');
      };
      if (!afterB) await settleA();
      const exercise = { ...workout, id: randomUUID() };
      const day = { ...minimal, meals: applied ? [entry] : [], workouts: [exercise] };
      const b = { ...intent(cancellation.generation, ack?.version ?? null, day), p_date: date };
      const committed = await ok(user, save, b);
      if (afterB) await settleA();
      gen = committed.generation;
      const snapshotB = await ok(user, snapshot);
      assert.deepEqual(await ok(user, verify, b), outcome(b, 'confirmed', snapshotB, committed));
      const actual = snapshotB.records.find(row => row.date === date);
      assert.equal(snapshotB.generation, gen);
      assert.equal(snapshotB.records.length, i + 1);
      assert.deepEqual(actual.meals.map(item => item.id), applied ? [entry.id] : []);
      assert.deepEqual(actual.workouts.map(item => item.id), [exercise.id]);
      orders[i % 4]++;
    }
    assert.deepEqual(orders, [25, 25, 25, 25]);
    assert.equal(count(), n + 200); // 50 saves of A + 50 markers + 100 saves of B.
  });

  await t.test('Documented rollback preserves the ledger, late-request barrier and legacy writers', async () => {
    const previous = await state();
    const fenced = intent(previous.generation, previous.records[0].version);
    assert.deepEqual(await ok(owner, discard, fenced), outcome(fenced, 'superseded', previous));
    const conserved = integrity(sql);
    const doc = readFileSync(new URL('../docs/v1-ia1-sql.md', import.meta.url), 'utf8');
    const recovery = doc.match(/```sql\n(begin;[\s\S]*?commit;)\n```/);
    assert.ok(recovery, 'Keep the local recovery procedure reproducible');
    sql(recovery[1]);
    assert.equal(sql("select to_regnamespace('v1_ia1_private') is null"), 't');
    assert.equal(writers(), originalWriters);
    assert.deepEqual(integrity(sql), conserved);
    assert.throws(() => sql(auth(owner) + sqlCall(save, fenced)), /OPERATION_ID_REUSED/);
    assert.deepEqual(JSON.parse(sql(auth(owner) + sqlCall(save, original))), initial);
    sql(proposal);
    assert.deepEqual(JSON.parse(sql(auth(owner) + sqlCall(verify, fenced))), outcome(fenced, 'superseded', previous));
    assert.deepEqual(integrity(sql), conserved);
  });
});
