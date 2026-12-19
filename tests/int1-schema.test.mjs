import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {disposablePostgres,postgresUnavailable} from './helpers/security-postgres.mjs';
import {installInt1} from './helpers/int1-schema.mjs';

for (const upgrade of [false,true]) test('INT.1 · '+(upgrade?'upgrade with records':'empty install'), {skip:postgresUnavailable}, async t=>{
  const pg=await disposablePostgres(t), {sql}=pg;
  const old=randomUUID(), fresh=randomUUID(), nonce=randomUUID();
  const seed = `insert into auth.users(id,email) values ('${old}','old@example.test');
    insert into profiles(id,user_id,name,age,gender,height_cm,weight_kg,goal,onboarding_completed)
    values ('${old}','${old}','Lab',30,'Masculino',170,70,'Mantenimiento',true);
    insert into daily_logs(user_id,profile_id,date,steps) values ('${old}','${old}',current_date,4321);`;
  const tx=await installInt1(pg,()=>{if(upgrade)sql(seed)});
  if(!upgrade)sql(seed);
  sql(`insert into auth.users(id,email,raw_user_meta_data) values ('${fresh}','new@example.test','{"onb1":"${nonce}"}')`);
  const read=(id,q)=>sql(`set role authenticated; set request.jwt.claim.sub='${id}'; select ${q}`);
  assert.equal(read(old,"calori_onboarding_v1()->>'status'"),'legacy');
  assert.equal(read(fresh,"calori_onboarding_v1()->>'status'"),'pending');
  assert.equal(read(fresh,'count(*) from daily_logs'),'0');
  assert.throws(()=>read(fresh,'count(*) from commercial_private.subscriptions'),/42501/);
  assert.throws(()=>tx('002_activate'),/not prepared/);
  tx('003_readonly_recovery'); tx('003_readonly_recovery'); tx('004_resume');
  assert.equal(read(old,'steps from daily_logs'),'4321');
});
