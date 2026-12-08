import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const root = new URL('../', import.meta.url);
const proposals = new URL('supabase/proposals/', root);
const recordProposals = new URL('transactional-records-v9-2/', proposals);
const owner = '77777777-7777-4777-8777-777777777771';
const control = '77777777-7777-4777-8777-777777777772';
const date = '2026-11-11';

function expandSql(file) {
  return readFileSync(file, 'utf8').replace(/^\\set[^\n]*$/gm, '')
    .replace(/^\\ir (\S+)[^\n]*$/gm, (_, child) => expandSql(new URL(child, file)));
}

async function asAuthenticated(db, userId, operation) {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId]);
  await db.exec('set role authenticated');
  try {
    return await operation();
  } finally {
    await db.exec('reset role; reset "request.jwt.claim.sub";');
  }
}

test('meal macros preserve legacy records and use the existing owner-scoped atomic save', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await db.exec(readFileSync(new URL('tests/fixtures/staging-platform-contract.sql', root), 'utf8'));
  await db.exec(expandSql(new URL('staging-v9-1/010_bootstrap.psql', proposals)));
  await db.exec(expandSql(new URL('security-rls-v9-1/020_upgrade.sql', proposals)));
  await db.query('insert into auth.users (id) values ($1), ($2)', [owner, control]);
  await db.query("insert into public.profiles (id,user_id,name) values ($1,$1,'Owner'), ($2,$2,'Control')", [owner, control]);
  const logId = randomUUID();
  const mealId = randomUUID();
  await db.query('insert into public.daily_logs (id,user_id,profile_id,date) values ($1,$2,$2,$3)', [logId, owner, date]);
  await db.query("insert into public.meals (id,user_id,daily_log_id,date,description,calories) values ($1,$2,$3,$4,'Legacy meal',375)",
    [mealId, owner, logId, date]);
  await db.exec(expandSql(new URL('001_prepare.sql', recordProposals)));
  await db.exec(expandSql(new URL('002_activate.sql', recordProposals)));
  const snapshot = userId => asAuthenticated(db, userId, async () => {
    const { rows: [{ value }] } = await db.query('select public.calori_record_snapshot_v1() as value');
    return value;
  });
  const save = (userId, state, entries, operationId = randomUUID()) => asAuthenticated(db, userId, async () => {
    const payload = { meals: entries, workouts: [], steps: 500, water_ml: null, weight: null };
    const { rows: [{ value }] } = await db.query(
      'select public.calori_save_daily_record_v1($1,$2,$3,$4,$5::jsonb) as value',
      [operationId, date, state.records[0]?.version ?? null, state.generation, JSON.stringify(payload)]);
    return value;
  });
  const macros = row => [row.protein_g, row.carbs_g, row.fat_g];
  const legacyMeal = { id: mealId, description: 'Legacy meal', calories: 375 };
  const beforeProposal = await snapshot(owner);
  assert.deepEqual(macros(beforeProposal.records[0].meals[0]), [undefined, undefined, undefined]);
  assert.equal(beforeProposal.mealMacrosWritable, undefined);
  const definition = async signature => (await db.query('select pg_get_functiondef($1::regprocedure) as ddl', [signature])).rows[0].ddl;
  const oldWriter = await definition('public.calori_save_daily_record_v1(uuid,date,bigint,uuid,jsonb)');
  const oldValidator = await definition('calori_records_private.validate_day(jsonb)');
  // Preview against the old schema rejects new data instead of silently discarding it.
  await assert.rejects(save(owner, beforeProposal, [{ ...legacyMeal, protein_g: 12.3 }]), { code: '22023' });
  assert.deepEqual(await snapshot(owner), beforeProposal);
  const legacyOperation = randomUUID();
  const legacyReceipt = await save(owner, beforeProposal, [legacyMeal], legacyOperation);

  await db.exec(expandSql(new URL('005_meal_macronutrients.sql', recordProposals)));
  assert.deepEqual(await save(owner, beforeProposal, [legacyMeal], legacyOperation), legacyReceipt);
  const initial = await snapshot(owner);
  assert.equal(initial.mealMacrosWritable, true);
  assert.equal((await snapshot(control)).mealMacrosWritable, true, 'capability does not depend on existing meals');
  assert.equal(initial.generation, legacyReceipt.generation);
  assert.deepEqual(macros(initial.records[0].meals[0]), [null, null, null]);
  assert.equal(initial.records[0].meals[0].calories, 375);

  const newMeal = { id: randomUUID(), description: 'New meal', calories: 316,
    protein_g: 4.1, carbs_g: 100000, fat_g: 0 };
  const entries = [{ ...legacyMeal, protein_g: 12.3, carbs_g: 0, fat_g: 9.1 }, newMeal];
  const operationId = randomUUID();
  const firstReceipt = await save(owner, initial, entries, operationId);
  assert.deepEqual(await save(owner, initial, entries, operationId), firstReceipt);
  await assert.rejects(save(owner, initial, [{ ...legacyMeal, protein_g: 3 }], operationId), { code: '22023' });
  const saved = await snapshot(owner);
  const savedMeals = saved.records[0].meals;
  assert.deepEqual(macros(savedMeals.find(row => row.id === mealId)), [12.3, 0, 9.1]);
  assert.deepEqual(macros(savedMeals.find(row => row.id === newMeal.id)), [4.1, 100000, 0]);
  assert.equal(savedMeals.find(row => row.id === newMeal.id).calories, 316);
  assert.equal(saved.generation, firstReceipt.generation);
  assert.equal((await db.query('select count(*)::int as count from calori_records_private.record_operations')).rows[0].count, 2);

  for (const invalid of [-0.01, 1.25, 100000.1, 'NaN', 'Infinity', '1.2', true]) {
    await assert.rejects(save(owner, saved, [legacyMeal, { ...newMeal, protein_g: invalid }]), { code: '22023' });
    assert.deepEqual(await snapshot(owner), saved);
  }
  assert.equal((await db.query('select count(*)::int as count from calori_records_private.record_operations')).rows[0].count, 2);

  await save(owner, saved, [{ ...legacyMeal, description: 'Edited without macros' }, newMeal]);
  const oldClientSave = await snapshot(owner);
  const preserved = oldClientSave.records[0].meals.find(row => row.id === mealId);
  assert.equal(preserved.description, 'Edited without macros');
  assert.deepEqual(macros(preserved), [12.3, 0, 9.1]);

  await save(owner, oldClientSave, [{ ...legacyMeal, protein_g: null }, newMeal]);
  const cleared = await snapshot(owner);
  const clearedMeal = cleared.records[0].meals.find(row => row.id === mealId);
  assert.deepEqual(macros(clearedMeal), [null, 0, 9.1]);
  assert.equal(clearedMeal.calories, 375);

  // The existing restrictive RLS and writer RPC still protect both clients.
  const controlSnapshot = await snapshot(control);
  assert.deepEqual(controlSnapshot.records, []);
  const { rows: foreignRows } = await asAuthenticated(db, control,
    () => db.query('select protein_g,carbs_g,fat_g from public.meals where id=$1', [mealId]));
  assert.deepEqual(foreignRows, []);
  await assert.rejects(save(control, controlSnapshot, [legacyMeal]), { code: 'PT409' });
  assert.deepEqual(await snapshot(control), controlSnapshot);
  await assert.rejects(asAuthenticated(db, owner, () => db.query('update public.meals set protein_g=4 where id=$1', [mealId])), { code: '42501' });
  await assert.rejects(db.query('update public.meals set protein_g=-0.01 where id=$1', [mealId]), { code: '23514' });
  assert.deepEqual(await snapshot(owner), cleared);

  for (const partial of [oldWriter, oldValidator, 'alter table public.meals drop column fat_g']) {
    await db.exec('begin');
    try {
      await db.exec(partial);
      const degraded = await snapshot(owner);
      assert.equal(degraded.mealMacrosWritable, false);
      assert.equal(degraded.generation, cleared.generation);
      assert.equal(degraded.records[0].meals.find(row => row.id === mealId).carbs_g, 0);
      await asAuthenticated(db, owner, async () => {
        await db.exec('savepoint stale_macro_form');
        try {
          await assert.rejects(db.query('select public.calori_save_daily_record_v1($1,$2,$3,$4,$5::jsonb)',
            [randomUUID(), date, cleared.records[0].version, cleared.generation, JSON.stringify({
              meals: [{ ...legacyMeal, protein_g: 7 }, newMeal], workouts: [], steps: 500, water_ml: null, weight: null,
            })]), { code: partial === oldValidator ? '22023' : 'PT503' });
        } finally {
          await db.exec('rollback to savepoint stale_macro_form');
        }
      });
      assert.deepEqual(await snapshot(owner), degraded);
    } finally {
      await db.exec('rollback');
    }
    assert.equal((await snapshot(owner)).mealMacrosWritable, true);
  }

  await db.exec("update calori_records_private.protocol_config set mode='read_only'");
  const readOnly = await snapshot(owner);
  assert.equal(readOnly.mealMacrosWritable, false);
  assert.equal(readOnly.records[0].meals.find(row => row.id === mealId).carbs_g, 0);
});
