import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {test} from 'node:test';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {disposablePostgres,postgresUnavailable} from './helpers/security-postgres.mjs';

const read=p=>readFileSync(resolve(p),'utf8');
const expand=p=>read(p).replace(/^\\set[^\n]*$/gm,'').replace(/^\\ir\s+(\S+)\s*$/gm,(_,child)=>expand(resolve(dirname(p),child)));
const proposal='supabase/proposals/transactional-records-v9-2/';
const owner='00000000-0000-0000-0000-000000000001';

// A real disposable PostgreSQL permission test. Auth/Storage here are SQL shims;
// the separate official Supabase stack gate certifies their HTTP services.
test('candidate runs as hosted-like postgres without superuser or auth grant option',
 {skip:postgresUnavailable,timeout:120000},async t=>{
 const {sql,port,executable}=await disposablePostgres(t);
 sql('create role anon;create role authenticated;create role service_role bypassrls;');
 sql(read('tests/fixtures/staging-platform-contract.sql'));
 sql("set calori.staging_bootstrap='empty-synthetic-only';"+read('supabase/proposals/staging-v9-1/000_initial_schema.sql'));
 for(const name of readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort())sql(read('supabase/migrations/'+name));
 sql(expand('supabase/proposals/security-rls-v9-1/020_upgrade.sql'));
 sql(`create role postgres login createdb createrole bypassrls nosuperuser;
  create role supabase_admin nologin superuser;
  create role supabase_auth_admin nologin;
  create role supabase_storage_admin nologin;
  grant authenticated to postgres with admin true,inherit true,set true;
  alter database postgres owner to postgres;
  alter schema auth owner to supabase_admin;
  grant usage,create on schema auth to supabase_auth_admin;
  alter table auth.users owner to supabase_auth_admin;
  alter function auth.uid() owner to supabase_auth_admin;
  grant usage on schema auth to postgres;
  grant references on auth.users to postgres;
  alter schema storage owner to supabase_admin;
  grant usage,create on schema storage to supabase_storage_admin;
  alter table storage.objects owner to supabase_storage_admin;
  grant usage on schema storage to postgres with grant option;
  grant select on storage.objects to postgres with grant option;
  alter table public.profiles owner to postgres;
  alter table public.daily_logs owner to postgres;
  alter table public.meals owner to postgres;
  alter table public.workouts owner to postgres;
  alter function public.delete_my_daily_records() owner to postgres;
  insert into auth.users values('${owner}');
  set role authenticated;set "request.jwt.claim.sub"='${owner}';
  insert into public.profiles(id,user_id,name)values('${owner}','${owner}','Synthetic');`);
 assert.equal(sql("select has_schema_privilege('postgres','auth','USAGE WITH GRANT OPTION')"),'f');
 assert.equal(sql("select rolsuper from pg_roles where rolname='postgres'"),'f');
 const operator=query=>'set session authorization postgres;'+query;
 const catalog=JSON.parse(sql(operator(expand(proposal+'000_operator_readonly.sql'))));
 for(const key of ['create_role','database_create','public_create_grant_option','authenticated_admin','authenticated_usage','auth_usage','authenticated_auth_usage','authenticated_uid_execute','auth_users_references','storage_usage_grant_option','storage_objects_select_grant_option','candidate_name_unused'])assert.equal(catalog[key],true,key);
 assert.equal(catalog.superuser,false);
 assert.equal(catalog.auth_usage_grant_option,false);
 sql(operator(expand(proposal+'001_prepare.sql')));
 assert.equal(sql("select pg_has_role('postgres','calori_record_writer','SET')"),'t');
 assert.equal(sql("select pg_get_userbyid(proowner) from pg_proc where oid='public.calori_record_snapshot_v1()'::regprocedure"),'calori_record_writer');
 assert.equal(sql("select has_schema_privilege('calori_record_writer','auth','USAGE')"),'t');
 assert.equal(sql("select has_schema_privilege('calori_record_writer','public','CREATE') or has_schema_privilege('calori_record_writer','calori_records_private','CREATE')"),'f');
 sql(operator(expand(proposal+'002_activate.sql')));
 const session=`set session authorization authenticated;set "request.jwt.claim.sub"='${owner}';`;
 const snapshot=JSON.parse(sql(session+'select public.calori_record_snapshot_v1()'));
 assert.equal(snapshot.protocol,'atomic');
 const macroCheck=stage=>expand('scripts/staging/meal-macros-schema-check.sql').replace(":'macro_stage'", "'"+stage+"'");
 assert.match(sql(operator(macroCheck('before'))),/on\|before\|atomic/);
 sql(operator(expand(proposal+'005_meal_macronutrients.sql')));
 assert.match(sql(operator(macroCheck('after'))),/on\|after\|atomic/);
 const restoredDb = 'restored_macros';
 const connection = ['-h', '127.0.0.1', '-p', String(port), '-U', 'integrity_admin'];
 const archive = execFileSync(executable('pg_dump'), [...connection, '--format=custom', 'postgres']);
 sql(`create database ${restoredDb} owner postgres template template0`);
 execFileSync(executable('pg_restore'), [
   ...connection, '--dbname', restoredDb, '--exit-on-error', '--single-transaction',
 ], {input: archive});
 assert.match(sql(operator(macroCheck('after')), restoredDb), /on\|after\|atomic/);

 const checkRestored = () => sql(operator(macroCheck('after')), restoredDb);
 const replaceProteinCheck = (expression, validation = '') => sql(`
   alter table public.meals drop constraint meals_protein_g_range,
   add constraint meals_protein_g_range check (${expression}) ${validation}
 `, restoredDb);
 for (const [description, expression, validation] of [
   ['lower bound', 'protein_g between -1 and 100000 and protein_g=round(protein_g,1)'],
   ['upper bound', 'protein_g between 0 and 100001 and protein_g=round(protein_g,1)'],
   ['precision', 'protein_g between 0 and 100000 and protein_g=round(protein_g,2)'],
   ['OR', 'protein_g between 0 and 100000 or protein_g=round(protein_g,1)'],
   ['unvalidated', 'protein_g between 0 and 100000 and protein_g=round(protein_g,1)', 'not valid'],
 ]) {
   replaceProteinCheck(expression, validation);
   assert.throws(checkRestored, /Macro range and precision constraint missing or different for protein_g/, description);
 }
 replaceProteinCheck('protein_g >= 0 and (protein_g <= 100000 and protein_g = round(protein_g, 1))');
 assert.equal(sql(`select pg_get_expr(conbin,conrelid) from pg_constraint
   where conrelid='public.meals'::regclass and conname='meals_protein_g_range'`, restoredDb),
   '((protein_g >= (0)::numeric) AND ((protein_g <= (100000)::numeric) AND (protein_g = round(protein_g, 1))))');
 assert.match(checkRestored(), /on\|after\|atomic/);

 sql('grant update (protein_g) on public.meals to authenticated', restoredDb);
 assert.throws(checkRestored, /Unexpected record-table privilege or RLS for public\.meals/);
 sql('revoke update (protein_g) on public.meals from authenticated', restoredDb);
 sql('grant execute on function public.calori_record_snapshot_v1() to anon', restoredDb);
 assert.throws(checkRestored, /Unexpected function body, owner or grants for public\.calori_record_snapshot_v1/);
 sql('revoke execute on function public.calori_record_snapshot_v1() from anon', restoredDb);
 assert.match(checkRestored(), /on\|after\|atomic/);

 sql(`create or replace function public.calori_record_snapshot_v1() returns jsonb
   language sql security definer set search_path='' as $$select '{}'::jsonb$$`, restoredDb);
 assert.throws(checkRestored, /Unexpected function body, owner or grants for public\.calori_record_snapshot_v1/);
 const writable=JSON.parse(sql(session+'select public.calori_record_snapshot_v1()'));
 assert.equal(writable.mealMacrosWritable,true);
 assert.equal(writable.generation,snapshot.generation);
 assert.deepEqual(writable.records,[]);
 const meal={id:'00000000-0000-4000-8000-000000000003',calories:375,protein_g:0,carbs_g:12.3,fat_g:null};
 const body={steps:null,water_ml:null,weight:null,meals:[meal],workouts:[]};
 const request=session+"select public.calori_save_daily_record_v1('00000000-0000-4000-8000-000000000004','2026-11-11',null,'"+writable.generation+"','"+JSON.stringify(body)+"'::jsonb)";
 const receipt=JSON.parse(sql(request));
 sql(operator(expand(proposal+'003_readonly_recovery.sql')));
 const paused=JSON.parse(sql(session+'select public.calori_record_snapshot_v1()'));
 assert.equal(paused.protocol,'read_only');
 assert.equal(paused.mealMacrosWritable,false);
 assert.equal(paused.records[0].meals[0].protein_g,0);
 assert.equal(paused.records[0].meals[0].carbs_g,12.3);
 assert.deepEqual(JSON.parse(sql(request)),receipt);
 assert.equal(sql("select has_table_privilege('authenticated','public.daily_logs','INSERT,UPDATE,DELETE') or has_any_column_privilege('authenticated','public.daily_logs','INSERT,UPDATE')"),'f');
});
