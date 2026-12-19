// Render only. No network or database client. All DDL is in one transaction.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const source = name => readFileSync(new URL('../../supabase/proposals/'+name+'.sql', import.meta.url),'utf8');
function block(name) {
  const sql=source(name).replace(/^\\set ON_ERROR_STOP on\s*/, '');
  assert.equal(sql.match(/^begin;$/gm)?.length,1);
  assert.equal(sql.match(/^commit;$/gm)?.length,1);
  return '-- '+name+'\n'+sql.replace(/^begin;$/m,'').replace(/^commit;$/m,'');
}
const prices=source('commercial-v7-a/009_approved_prices').match(/insert into commercial_private\.prices [^;]+;/)?.[0];
assert.equal(prices?.match(/-usd-v2/g)?.length,4);

// No change in commercial enforcement for the existing native testers.
const guard='  enforcement := commercial_private.is_enabled();';
const quota=block('commercial-v7-a/002_ai_quota');
assert.equal(quota.split(guard).length,2);
export const delta=[
`begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $$ begin
 if current_setting('calori.int2_target',true) is distinct from 'lydxhwudfbfpcgftvrkp'
 or (select mode from calori_records_private.protocol_config where singleton) is distinct from 'atomic'
 or to_regnamespace('commercial_private') is not null
 or exists(select from pg_class where relnamespace='public'::regnamespace and relname in
 ('profiles','daily_logs','meals','workouts','coach_goals') and not relrowsecurity)
 then raise exception 'INT.2 preflight failed'; end if;
end $$;`,
block('transactional-records-v9-2/006_estimated_macros'),
block('commercial-v7-a/001_catalog'),
`create table commercial_private.int2_owners(
 owner uuid primary key references auth.users(id) on delete cascade,
 persona text unique not null check(persona in ('new','free','pro','ultra','history')));
alter table commercial_private.int2_owners enable row level security;
revoke all on commercial_private.int2_owners from public,anon,authenticated,service_role;`,
quota.replace(guard,`  if not exists(select from commercial_private.int2_owners where owner=new.user_id) then return new; end if;
`+guard),
block('commercial-v7-a/003_catalog_read'),
// Both versions would share now() inside this atomic transaction.
'alter table commercial_private.prices alter column effective_from set default clock_timestamp();',
prices,
'alter table commercial_private.prices alter column effective_from set default now();',
...['ai-reliability/dictation','ia2b/001_personal_targets','ia2c_history','ia2d_memory',
'onb1_registration','nut2/001_profile_context','nut2/002_history'].map(block),
"notify pgrst,'reload schema';\ncommit;"
].join('\n');
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) console.log(delta);
