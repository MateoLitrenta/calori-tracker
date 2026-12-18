import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { dailyEnergy } from '../src/utils/helpers.ts';
import { profileOn, resolveWeight } from '../src/utils/profileWeight.ts';

const previous={age:25,height:160,weight:55,sex:'Femenino',goal:'Mantenimiento'};
const current={age:35,height:170,weight:70,sex:'Masculino',goal:'Superávit'};
test('NUT.2 · same-day profile edits preserve previous days, manual revisions and recorded weigh-ins',()=>{
  const before={...previous,records:{'2026-05-10':{dateStr:'2026-05-10',weight:58}}};
  const after={...current,records:before.records,targetHistory:[
    {version:4,day:'2026-05-11',values:{},priorProfile:{...current,age:31}},
    {version:3,day:'2026-05-11',values:{},priorProfile:previous},
    {version:2,day:'2026-05-10',values:{}},
    {version:1,day:'2026-05-08',values:{calories:1700},priorGoal:'Déficit'},
  ]};
  assert.equal(profileOn(after,'2026-05-07').goal,'Déficit');
  assert.equal(dailyEnergy(after,undefined,'2026-05-08').target,1700);
  assert.equal(dailyEnergy(after,undefined,'2026-05-09').rest,1264);
  assert.equal(resolveWeight(after,'2026-05-09'),55);
  assert.equal(resolveWeight(after,'2026-05-11'),58);
  assert.deepEqual(dailyEnergy(after,undefined,'2026-05-10'),dailyEnergy(before,undefined,'2026-05-10'));
  assert.equal(profileOn(after,'2026-05-11').age,35);
  assert.equal(after.age,35);
  assert.equal(profileOn({...current,records:{}},'2020-01-01').age,35);
});

const file = f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('NUT.2 · local target and history contracts rewind profile changes with ownership and calorie safeguards', {timeout:90000}, async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  const a=randomUUID(),b=randomUUID(),c=randomUUID(),nonce=randomUUID();
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await db.exec(file('tests/fixtures/staging-platform-contract.sql'));
  await db.exec(`
    alter table auth.users add column raw_user_meta_data jsonb, add column email text;
    create table public.profiles(id uuid primary key,user_id uuid unique references auth.users(id) on delete cascade,
      name text,goal text,gender text,age int,height_cm numeric,weight_kg numeric,activity_level text,avatar_path text,onboarding_completed boolean);
    alter table public.profiles enable row level security;
    create policy only_owner on public.profiles using (auth.uid()=user_id and id=user_id);
    grant select,update on public.profiles to authenticated;
    create table daily_logs(id uuid default gen_random_uuid(),user_id uuid,date date,steps int,water_ml int,weight numeric);
    create table meals(id uuid default gen_random_uuid(),daily_log_id uuid,user_id uuid,description text,calories int,
      protein_g numeric,carbs_g numeric,fat_g numeric,time_str text,meal_type text);
    create table workouts(id uuid default gen_random_uuid(),daily_log_id uuid,user_id uuid,activity_name text,duration_min int,calories_burned int);
    create table coach_goals(user_id uuid,type text,target int,end_date date,final_registered int,status text,outcome text);
    insert into auth.users(id) values ('${a}'),('${b}');
    insert into profiles(id,user_id,name,age,height_cm,weight_kg,gender,goal,activity_level,onboarding_completed)
      values ('${a}','${a}','A',25,160,55,'Femenino','Mantenimiento','Activo',true),
      ('${b}','${b}','B',17,160,55,'Femenino','Mantenimiento','Activo',true);
    insert into daily_logs(user_id,date,steps) values ('${a}',current_date-1,0);
    insert into meals(daily_log_id,user_id,calories) select id,user_id,500 from daily_logs;
    insert into meals(daily_log_id,user_id,calories) select id,user_id,null from daily_logs;
    insert into workouts(daily_log_id,user_id,calories_burned) select id,user_id,300 from daily_logs;
  `);
  for(const name of ['ia2b/001_personal_targets.sql','ia2c_history.sql','onb1_registration.sql','nut2/001_profile_context.sql','nut2/002_history.sql'])
    await db.exec(file('supabase/proposals/'+name));
  await assert.rejects(db.query("insert into public.profiles(id,user_id,age,onboarding_completed) values ($1,$1,17,true)",[randomUUID()]),{code:'22023'});
  const login=async id=>{
    await db.exec('reset role; set role authenticated;');
    await db.query("select set_config('request.jwt.claim.sub', $1,false)",[id]);
  };
  const rpc=async (query,params=[]) => (await db.query('select public.'+query+' as data',params)).rows[0].data;
  const setTargets=(ver,values)=>rpc("calori_targets_v1($1,$2,'UTC',(now() at time zone 'UTC')::date)",[ver,JSON.stringify(values)]);
  const edit=()=>rpc("calori_update_profile_v1($1,$2,'UTC')",[JSON.stringify(previous),JSON.stringify({...current,name:'Test',activity:'Activo'})]);
  await db.exec('set role anon');
  await assert.rejects(edit(),{code:'42501'});
  await login(b);
  await assert.rejects(setTargets(0,{calories:2000}),{code:'22023'});
  await assert.rejects(edit(),{code:'PT409'});
  await login(a);
  for (const values of [{calories:1},{calories:1200},{calories:3160},{weight:40}])
    await assert.rejects(setTargets(0,values),{code:'22023'});
  assert.equal((await setTargets(0,{calories:1650})).length,1);
  const rows=await edit();
  assert.equal(rows.length,2);
  assert.deepEqual(rows[0].priorProfile,previous);
  assert.deepEqual(rows[0].currentProfile,current);
  assert.equal(rows[0].values.calories,1650);
  await assert.rejects(edit(),{code:'PT409'});
  await assert.rejects(setTargets(1,{calories:1800}),{code:'PT409'});
  assert.deepEqual(await rpc('calori_targets_v1()'),rows);
  const recent=await rpc("calori_history_v1('recent',current_date-1,current_date-1)");
  assert.deepEqual(recent.targets[0].priorProfile,previous);
  assert.equal(recent.days[0].calories,undefined);
  assert.ok(recent.days[0].meals.every(m=>m.id));
  assert.ok(recent.days[0].workouts[0].id);
  assert.equal((await rpc("calori_history_v1('energy',current_date-1,current_date-1)")).days[0].calories,undefined);
  await login(b);
  assert.deepEqual(await rpc('calori_targets_v1()'),[]);
  await assert.rejects(db.query('select * from ia2b_private.target_history'),{code:'42501'});

  // Do not turn an initial declared preference into an obstacle to registration.
  await db.exec(`reset role; insert into auth.users values ('${c}','{"onb1":"${nonce}"}','trial@example.invalid');`);
  await login(c);
  const answers={name:'Trial',goal:'lose',sex:'Femenino',birth:'2000-02-01',height:160,weight:55,target:40,
    activity:'low',frequency:'none',sports:['none'],diet:'any',extras:[],barriers:['food'],pace:'steady',
    coach:['food'],reminders:false,consent:true};
  await rpc("calori_onboarding_v1('complete',$1,$2,'UTC')",[nonce,JSON.stringify(answers)]);
  const history=await rpc('calori_targets_v1()');
  assert.deepEqual(history[0].values,{weight:40});
  assert.equal(dailyEnergy({...previous,records:{},targetHistory:history}).target,null);
  await assert.rejects(setTargets(1,{weight:39}),{code:'22023'});
  assert.equal((await setTargets(1,{weight:40,water:1700})).length,2);
  await db.exec(`reset role; delete from auth.users where id='${a}'`);
  await login(a);
  assert.deepEqual(await rpc('calori_targets_v1()'),[]);
});
