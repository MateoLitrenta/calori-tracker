import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {stagingBaseline} from './helpers/int1-schema.mjs';
import {disposablePostgres,postgresUnavailable} from './helpers/security-postgres.mjs';
import {delta} from '../scripts/int2/delta.mjs';

test('INT.2 · atomic staging delta, protected cohorts, old records and catalog', {skip:postgresUnavailable}, async t=>{
  const pg=await disposablePostgres(t), {sql}=pg;
  stagingBaseline(pg);
  const old=randomUUID();
  sql(`alter table auth.users add column raw_app_meta_data jsonb;
  insert into auth.users(id) values ('${old}');
  insert into profiles(id,user_id,name,age,gender,height_cm,weight_kg,goal,onboarding_completed)
  values ('${old}','${old}','Lab',31,'Masculino',170,70,'Mantenimiento',true);
  insert into daily_logs(user_id,profile_id,date,steps) values ('${old}','${old}',current_date,1234);`);
  const target="set calori.int2_target='lydxhwudfbfpcgftvrkp';\n";
  assert.throws(()=>sql(delta),/preflight/);
  assert.throws(()=>sql(target+delta.replace(/commit;\s*$/, 'select 1/0; commit;')),/division by zero/);
  assert.equal(sql("select to_regnamespace('commercial_private') is null"),'t');
  sql(target+delta);
  assert.throws(()=>sql(target+delta),/preflight/);
  const fixtures=target+readFileSync(new URL('../scripts/int2/fixtures.sql',import.meta.url),'utf8');
  assert.throws(()=>sql(fixtures),/five fresh/);
  const accounts={};
  for(const role of ['new','free','pro','ultra','history']){
    const user=accounts[role]=randomUUID();
    sql(`insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data) values
    ('${user}','int2-${role}@example.test','{"int2":"${role}"}','${role==='new'?JSON.stringify({onb1:randomUUID()}):'{}'}')`);
  }
  sql(fixtures);
  assert.throws(()=>sql(fixtures),/not ready/);
  const read=(id,query)=>sql(`set role authenticated; set request.jwt.claim.sub='${id}'; select ${query}`);
  for(const [role,id] of Object.entries(accounts)){
    const {plan,limits}=JSON.parse(sql(`select get_commercial_entitlements('${id}')`));
    assert.equal(plan,({new:'free',history:'ultra'})[role]??role);
    assert.deepEqual([limits.daily,limits.monthly,limits.photoDaily,limits.audioDaily,limits.activeGoals],
      {free:[2,30,1,0,0],pro:[10,100,2,3,3],ultra:[30,200,6,10,8]}[plan]);
    assert.equal(read(id,'count(*) from daily_logs'),role==='history'?'60':'0');
    assert.equal(read(id,"calori_onboarding_v1()->>'status'"),role==='new'?'pending':'legacy');
    assert.throws(()=>read(id,'count(*) from commercial_private.int2_owners'),/42501/);
  }
  assert.equal(read(old,'steps from daily_logs'),'1234');
  const goal=id=>sql(`set role authenticated; set request.jwt.claim.sub='${id}';
    insert into coach_goals(id,user_id,type,target,start_date,end_date,activity)
    values(gen_random_uuid(),'${id}','workout_sessions',3,current_date,current_date+6,'gym')`);
  goal(old);
  assert.throws(()=>goal(accounts.free),/commercial_active_goal_limit/);
});

import {allowedUser,authorizeRuntime,staging,validIssuer} from '../scripts/int2/guard.mjs';
import {previewFetch} from '../scripts/int2/browser.mjs';
import {apiFetch} from '../scripts/int2/transport.mjs';

test('INT.2 · missing, foreign and inherited runtime bindings are rejected',()=>{
  const origin='https://calori-int2-review.vercel.app', project='prj_synthetic';
  const env={AI_TEXT_DAILY_LIMIT:'30',AI_IMAGE_DAILY_LIMIT:'6',AI_AUDIO_DAILY_LIMIT:'10',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:project,INT2_SCHEMA:'ready',INT2_SERVICE_KEY:'sb_secret_'+'x'.repeat(24)};
  authorizeRuntime(env,origin+'/api/ai/chat',origin,project);
  for(const change of [{VERCEL_ENV:'production'},{VERCEL_PROJECT_ID:'other'},{INT2_SCHEMA:undefined},
    {INT2_SERVICE_KEY:''},{GEMINI_API_KEY:'invalid'},{CALORI_PADDLE_API_KEY:'invalid'},{SUPABASE_AI_SECRET_KEY:'invalid'}]){
    assert.throws(()=>authorizeRuntime({...env,...change},origin,origin,project));
  }
  assert.throws(()=>authorizeRuntime(env,'https://other.invalid',origin,project));
  assert.equal(allowedUser({email:'int2-new@example.test',user_metadata:{int2:'new'},email_confirmed_at:'x'}),false);
});

test('INT.2 · offline routes, no outbound provider or foreign bearer',async t=>{
  const bearer=iss=>'Bearer aa.'+Buffer.from(JSON.stringify({iss})).toString('base64url')+'.aa';
  assert.equal(validIssuer(bearer(staging+'/auth/v1')),true);
  const headers={authorization:bearer('https://other.invalid/auth/v1')};
  const network=t.mock.method(globalThis,'fetch',()=>assert.fail('Unexpected network request'));
  await assert.rejects(apiFetch('https://other.invalid/rest/v1/profiles',{}));
  assert.equal((await apiFetch(staging+'/auth/v1/user',{headers})).status,401);
  for(const url of [staging+'/auth/v1/signup',staging+'/rest/v1/meals','https://other.invalid/auth/v1/user']){
    assert.equal((await previewFetch(url,{headers})).status,403);
  }
  const result=await apiFetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',{});
  assert.match(await result.text(),/simulada/);
  assert.equal(network.mock.callCount(),0);
});
