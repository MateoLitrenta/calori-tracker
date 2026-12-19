import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';

const file = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const zone = 'America/Argentina/Buenos_Aires';
const answers = {
  goal:'lose', name:'Ana', sex:'Femenino', birth:'1995-05-06', height:167, weight:72.4,
  target:68.5, activity:'light', frequency:'few', sports:['gym','tennis'], diet:'vegetarian',
  extras:['plant'], barriers:['food'], pace:'steady', coach:['progress'], reminders:false, consent:true
};
const actor = () => ({ id:randomUUID(), nonce:randomUUID() });
const signup = ({id,nonce}) => `insert into auth.users(id,email,raw_user_meta_data)
  values ('${id}','ana@example.invalid','{"onb1":"${nonce}"}');`;
const seed = ({id}) => `insert into public.profiles(id,user_id,name,age,gender,height_cm,weight_kg,goal)
  values ('${id}','${id}','ana',25,'Masculino',170,70,'Mantenimiento');`;
const auth = ({id}) => `set role authenticated; set request.jwt.claim.sub='${id}';`;
const rpc = (user,action='read',data,nonce=user.nonce,tz=zone) => auth(user) +
  `select public.calori_onboarding_v1('${action}',${action==='read'?'null':"'" + nonce + "'"},
    ${data ? "$json$"+JSON.stringify(data)+"$json$" : 'null'},'${tz}');`;

test('ONB.1 · disposable PostgreSQL, synthetic Auth only', {skip:postgresUnavailable,timeout:120000}, async t => {
  const {sql,session} = await disposablePostgres(t);
  sql('create role anon; create role authenticated; create role service_role bypassrls;');
  sql(file('tests/fixtures/staging-platform-contract.sql'));
  sql('alter table auth.users add column raw_user_meta_data jsonb, add column email text;');
  for(const migration of [
    'proposals/data-integrity-v9-1/001_clean_baseline.sql',
    'migrations/202609100001_profile_activity_level.sql',
    'migrations/202609250001_profile_avatar.sql',
    'migrations/202609290002_profile_onboarding.sql',
    'migrations/202610130001_coach_goals.sql',
    'proposals/ia2b/001_personal_targets.sql'
  ]) sql(file('supabase/'+migration));
  const old = actor();
  sql(signup(old)+seed(old));
  sql(file('supabase/proposals/onb1_registration.sql'));
  const call = (...args) => JSON.parse(sql(rpc(...args)));
  const a = actor(), b = actor();
  sql(signup(a)+seed(a)+signup(b));

  await t.test('Only authenticated owner. One signup ticket, unaffected by editable metadata', () => {
    for (const role of ['anon','authenticated','service_role']) {
      assert.throws(()=>sql(`set role ${role}; select * from onb1_private.registrations;`), /42501/);
      assert.throws(()=>sql(`set role ${role}; select public.calori_onboarding_v1();`), /42501/);
    }
    const duplicate = {...actor(),nonce:a.nonce};
    sql(signup(duplicate)+`update auth.users set raw_user_meta_data='{}' where id='${a.id}';`);
    assert.equal(call(duplicate).status,'legacy');
    assert.deepEqual(call(a), {owner:a.id,status:'pending',nonce:a.nonce,preferences:null});
    assert.throws(()=>call(b,'complete',answers,a.nonce), /42501/);
    assert.throws(()=>call(a,'dismiss',undefined,b.nonce), /42501/);
    assert.equal(call(b,'dismiss').status,'pending');
  });

  await t.test('Existing profiles and history are never replaced by draft data', () => {
    const edited=actor(), logged=actor(), completed=actor(), targeted=actor();
    sql([edited,logged,completed,targeted].map(user=>signup(user)+seed(user)).join('')+`
      update public.profiles set name='EDITED' where id='${edited.id}';
      update public.profiles set onboarding_completed=true where id='${completed.id}';
      insert into public.daily_logs(id,user_id,profile_id,date)
        values (gen_random_uuid(),'${logged.id}','${logged.id}',current_date);
      update public.profiles set goal='Déficit' where id='${targeted.id}';
      update public.profiles set goal='Mantenimiento' where id='${targeted.id}';`);
    for(const user of [old,edited,logged,completed,targeted]) {
      assert.deepEqual(call(user,'complete',answers), {owner:user.id,status:'legacy',preferences:null});
    }
    assert.equal(sql(`select name from public.profiles where id='${edited.id}'`),'EDITED');
    assert.equal(sql('select count(*) from public.profiles where weight_kg<>70'),'0');
  });

  await t.test('Reject invalid or extra fields before writing anything', () => {
    for (const patch of [
      {owner:b.id}, {plan:'Ultra'}, {birth:'2020-01-01'}, {birth:'1996-02-30'}, {name:'<script>'},
      {height:170.5}, {consent:false}, {target:75}, {target:undefined}, {weight:70.12},
      {reminders:'true'}, {coach:[]}, {coach:['food','food']}, {sports:['none','gym']},
      {frequency:'none'}, {diet:'unknown'}, {barriers:[null]}, {extras:[['quick']]}, {activity:null}
    ]) assert.throws(()=>call(a,'complete',{...answers,...patch}), /22023/);
    assert.throws(()=>call(a,'complete',answers,a.nonce,'Mars'), /22023/);
    assert.throws(()=>call(a,'reset'), /22023/);
    assert.equal(call(a).status,'pending');
    assert.equal(sql(auth(a)+'select name from public.profiles;'),'ana');
    assert.equal(sql(auth(a)+'select public.calori_targets_v1();'),'[]');
  });

  await t.test('Concurrent completion, retry and dismissal only save once with IA.2B', async () => {
    const writers = [session(rpc(a,'complete',answers)),session(rpc(a,'complete',answers))];
    writers.forEach(w=>w.child.stdin.end());
    const results = await Promise.all(writers.map(w=>w.done));
    for(const result of results) assert.equal(result.code,0,result.err);
    const saved = call(a);
    results.forEach(result=>assert.deepEqual(JSON.parse(result.out),saved));
    const preferences = {...answers};
    for(const key of ['name','sex','birth','height','weight','consent']) delete preferences[key];
    assert.deepEqual(saved,{owner:a.id,nonce:a.nonce,status:'paywall',preferences});
    assert.deepEqual(call(a,'complete',{...answers,name:'Other',target:62}),saved);
    assert.equal(sql(auth(a)+`select name,gender,height_cm,weight_kg,goal,activity_level,onboarding_completed,
      age=extract(year from age((now() at time zone '${zone}')::date,date '1995-05-06')) from public.profiles;`),
      'Ana|Femenino|167|72.4|Déficit|Moderado|t|t');
    assert.equal(sql(auth(a)+'select count(*) from public.daily_logs;'),'0');
    const day = sql(`select (now() at time zone '${zone}')::date;`);
    assert.deepEqual(JSON.parse(sql(auth(a)+'select public.calori_targets_v1();')),
      [{version:1,day,values:{weight:68.5},priorGoal:null}]);
    assert.equal(sql(auth(b)+'select count(*) from public.profiles;'),'0');
    assert.equal(sql(auth(b)+'select public.calori_targets_v1();'),'[]');
    assert.throws(()=>call(a,'dismiss',undefined,b.nonce), /42501/);
    const done = {status:'done',owner:a.id,preferences};
    assert.deepEqual(call(a,'dismiss'),done);
    assert.deepEqual(call(a,'dismiss'),done);
    assert.deepEqual(call(a,'complete',answers),done);
    assert.deepEqual(call(a),done);
  });

  await t.test('Missing profile, optional goal, deletion guard and cascade', () => {
    const gain = actor();
    sql(signup(gain));
    assert.equal(call(gain,'complete',{...answers,goal:'gain',target:75}).status,'paywall');
    assert.equal(sql(auth(gain)+'select goal from public.profiles;'),'Superávit');
    assert.equal(JSON.parse(sql(auth(gain)+'select public.calori_targets_v1();'))[0].values.weight,75);
    const habits = {...answers,goal:'habits',target:undefined,frequency:'none',sports:['none'],extras:[]};
    sql(`create schema account_deletion_private;
      create function account_deletion_private.check_write(uuid) returns void language plpgsql as $$
        begin if $1='${b.id}' then raise insufficient_privilege; end if; end $$;`);
    assert.throws(()=>call(b,'complete',habits), /42501/);
    assert.equal(sql(auth(b)+'select count(*) from public.profiles;'),'0');
    sql('drop function account_deletion_private.check_write(uuid);');
    assert.equal(call(b,'complete',habits).status,'paywall');
    assert.equal(sql(auth(b)+'select goal from public.profiles;'),'Mantenimiento');
    assert.equal(sql(auth(b)+'select public.calori_targets_v1();'),'[]');
    sql(`delete from auth.users where id='${a.id}';`);
    assert.equal(sql(`select count(*) from onb1_private.registrations where owner='${a.id}';`),'0');
    assert.equal(call(b).owner,b.id);
  });
});
