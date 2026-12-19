import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

function sql(file) {
  return readFileSync(file, 'utf8').replace(/^\\set[^\n]*$/gm, '')
    .replace(/^\\ir (\S+)[^\n]*$/gm, (_, child) => sql(new URL(child, file)));
}

test('NUT.2 · origin flags are optional, scoped to the holder and included in the atomic receipt', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const owner = randomUUID(), other = randomUUID(), date = (await db.query('select current_date::text as day')).rows[0].day;
  const install = file => db.exec(sql(new URL('../supabase/proposals/' + file, import.meta.url)));
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await db.exec(sql(new URL('fixtures/staging-platform-contract.sql', import.meta.url)));
  await install('staging-v9-1/010_bootstrap.psql');
  await install('security-rls-v9-1/020_upgrade.sql');
  await db.query('insert into auth.users(id) values ($1), ($2)', [owner, other]);
  await db.query("insert into public.profiles(id,user_id,name) values ($1,$1,'A'), ($2,$2,'B')", [owner, other]);
  for (const sql of ['001_prepare.sql','002_activate.sql','005_meal_macronutrients.sql'])
    await install('transactional-records-v9-2/' + sql);
  const run = async (id, statement, params=[]) => {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    await db.exec('set role authenticated');
    try { return (await db.query(statement, params)).rows[0]?.value; }
    finally { await db.exec('reset role; reset "request.jwt.claim.sub";'); }
  };
  const snapshot = (id=owner) => run(id,'select public.calori_record_snapshot_v1() as value');
  const save = (state, meal, op=randomUUID(), id=owner) => run(id,
    'select public.calori_save_daily_record_v1($1,$2,$3,$4,$5::jsonb) as value',
    [op,date,state.records[0]?.version ?? null,state.generation,
      JSON.stringify({steps:0,water_ml:0,weight:null,workouts:[],meals:[meal]})]);
  const old = { id: randomUUID(), description:'Example', calories:240, protein_g:20, carbs_g:0, fat_g:null };
  const proposed = {...old, estimated_macros:['proteinG','carbsG']};
  const first = await snapshot();
  assert.equal(first.estimatedMacrosWritable, undefined);
  await assert.rejects(save(first,proposed), {code:'22023'});
  await save(first,old);
  await install('transactional-records-v9-2/006_estimated_macros.sql');
  const initial = await snapshot();
  assert.equal(initial.mealMacrosWritable,true);
  assert.equal(initial.estimatedMacrosWritable,true);
  assert.equal(initial.records[0].meals[0].estimated_macros,null);
  for (const flags of [null, 'proteinG', ['proteinG','proteinG'], ['carbs'], ['fatG'], [null]]) {
    await assert.rejects(save(initial,{...old,estimated_macros:flags}), {code:'22023'});
  }
  assert.deepEqual(await snapshot(),initial);
  const op = randomUUID();
  const receipt = await save(initial,proposed,op);
  assert.deepEqual(await save(initial,proposed,op),receipt);
  await assert.rejects(save(initial,{...old,estimated_macros:[]},op),{code:'22023'});
  const stored = await snapshot();
  const flags = state => state.records[0].meals[0].estimated_macros;
  assert.deepEqual(flags(stored),proposed.estimated_macros);
  const peer = await snapshot(other);
  assert.equal(peer.records.length,0);
  await assert.rejects(save(peer,proposed,randomUUID(),other),{code:'PT409'});
  assert.deepEqual(await snapshot(),stored);
  await save(stored,{id:old.id,description:old.description,calories:old.calories});
  assert.deepEqual(flags(await snapshot()),proposed.estimated_macros);
  await save(await snapshot(),{...old,protein_g:2});
  assert.deepEqual(flags(await snapshot()),['carbsG']);
  await save(await snapshot(),{...old,estimated_macros:[]});
  assert.deepEqual(flags(await snapshot()),[]);
  const estimated = {...proposed,id:randomUUID()};
  await save(await snapshot(),estimated);
  assert.deepEqual(flags(await snapshot()),proposed.estimated_macros);

  // Install NUT.2 over the 005 + 006 chain and verify the same owner, meal
  // provenance, subtotal and coverage in the diary and history RPCs.
  await db.exec('alter table auth.users add column raw_user_meta_data jsonb, add column email text;');
  for (const file of ['ia2b/001_personal_targets.sql','ia2c_history.sql','onb1_registration.sql',
    'nut2/001_profile_context.sql','nut2/002_history.sql']) await install(file);
  const state = await snapshot();
  await run(owner, 'select public.calori_save_daily_record_v1($1,$2,$3,$4,$5::jsonb) as value',
    [randomUUID(),date,state.records[0].version,state.generation,
      JSON.stringify({steps:0,water_ml:0,weight:null,workouts:[],meals:[estimated,
        {id:randomUUID(),description:'Unknown',calories:100,carbs_g:0}]})]);
  const history = (op,id=owner) => run(id,'select public.calori_history_v1($1,$2,$2) as value',[op,date]);
  const day = (await history('protein')).days[0];
  assert.equal(day.mealCount,2);
  assert.equal(day.protein,undefined);
  assert.equal(day.meals,undefined);
  assert.deepEqual(day.macroSummary,{grams:20,knownMeals:1,estimatedMeals:1});
  assert.deepEqual((await history('carbs')).days[0].macroSummary,{grams:0,knownMeals:2,estimatedMeals:1});
  const recent = await history('recent');
  assert.deepEqual(recent.days[0].meals.find(m=>m.id===estimated.id).estimatedMacros,estimated.estimated_macros);
  assert.deepEqual((await history('protein',other)).days,[]);
  await db.query("update public.profiles set age=30,gender='Femenino',height_cm=165,weight_kg=60,goal='Mantenimiento' where user_id=$1",[owner]);
  const prior = {age:30,sex:'Femenino',height:165,weight:60,goal:'Mantenimiento'};
  const updated = await run(owner,"select public.calori_update_profile_v1($1,$2,'UTC') as value",
    [JSON.stringify(prior),JSON.stringify({...prior,name:'A',height:166,activity:'Moderado'})]);
  assert.deepEqual(updated[0].priorProfile,prior);
  assert.equal(updated[0].currentProfile.height,166);
});
