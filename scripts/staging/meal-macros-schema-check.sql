\set ON_ERROR_STOP on
-- psql -X -v macro_stage=before|after -f scripts/staging/meal-macros-schema-check.sql
-- Catalog and the V9.2 configuration singleton only. No application rows or write probes.
begin read only;
set local search_path = pg_catalog;
set local lock_timeout = '2s';
set local statement_timeout = '8s';
select set_config('calori.meal_macros_audit_stage', :'macro_stage', true);

do $check$
declare
  stage text := current_setting('calori.meal_macros_audit_stage');
  record_table regclass;
  expected record;
  signature regprocedure;
  nutrient text;
  macros text[] := array['protein_g','carbs_g','fat_g'];
begin
  if stage not in ('before','after') then
    raise exception 'macro_stage must be before or after';
  end if;
  if (select mode from calori_records_private.protocol_config where singleton) is distinct from 'atomic'
    or not exists(select from pg_attribute where attrelid='public.daily_logs'::regclass and attname='version'
      and atttypid='bigint'::regtype and attnotnull and not attisdropped) then
    raise exception 'V9.2 atomic protocol prerequisite does not match';
  end if;
  if not exists(select from pg_roles where rolname='calori_record_writer'
      and not (rolcanlogin or rolsuper or rolbypassrls))
    or pg_has_role('authenticated','calori_record_writer','MEMBER')
    or not pg_has_role('calori_record_writer','authenticated','USAGE')
    or has_schema_privilege('authenticated','calori_records_private','USAGE')
    or has_schema_privilege('anon','calori_records_private','USAGE') then
    raise exception 'V9.2 writer role or private ACL does not match';
  end if;

  foreach record_table in array array['public.daily_logs'::regclass,'public.meals'::regclass,'public.workouts'::regclass] loop
    if not has_table_privilege('authenticated',record_table,'SELECT')
      or has_table_privilege('authenticated',record_table,'INSERT,UPDATE,DELETE,TRUNCATE')
      or has_any_column_privilege('authenticated',record_table,'INSERT,UPDATE')
      or has_table_privilege('anon',record_table,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
      or has_any_column_privilege('anon',record_table,'SELECT,INSERT,UPDATE')
      or not (select relrowsecurity from pg_class where oid=record_table)
      or not exists(select from pg_policy where polrelid=record_table and polname='security_owner_gate'
                        and not polpermissive and polcmd='*' and polqual is not null and polwithcheck is not null) then
      raise exception 'Unexpected record-table privilege or RLS for %',record_table;
    end if;
  end loop;
  if not pg_has_role(current_user,'calori_record_writer','USAGE')
    or not has_schema_privilege(current_user,'public','CREATE')
    or not has_schema_privilege(current_user,'calori_records_private','CREATE')
    or not pg_has_role(current_user,(select pg_get_userbyid(relowner) from pg_class where oid='public.meals'::regclass),'USAGE') then
    raise exception 'Connected operator cannot replace the writer functions and alter meals';
  end if;
  if has_schema_privilege('calori_record_writer','public','CREATE')
    or has_schema_privilege('calori_record_writer','calori_records_private','CREATE') then
    raise exception 'The writer retains an unexpected schema CREATE grant';
  end if;
  if exists(select from unnest(array['SELECT','INSERT','UPDATE','DELETE']) as access(privilege)
        where not has_table_privilege('calori_record_writer','public.meals',access.privilege)) then
    raise exception 'The writer lost a required table privilege';
  end if;
  if (select count(*) from pg_constraint where contype='f' and confdeltype='c' and convalidated and conrelid in
      ('public.profiles'::regclass,'public.daily_logs'::regclass,'public.meals'::regclass,'public.workouts'::regclass)) <> 8
    or not exists(select from pg_constraint where conrelid='public.meals'::regclass
      and contype='f' and confrelid='public.daily_logs'::regclass and confdeltype='c' and convalidated
      and pg_get_constraintdef(oid)='FOREIGN KEY (daily_log_id, user_id) REFERENCES public.daily_logs(id, user_id) ON DELETE CASCADE') then
    raise exception 'V9.1 CASCADE or composite meal ownership prerequisite does not match';
  end if;

  -- Canonical prosrc fingerprints ignore dump/DDL formatting outside the function body.
  for expected in select * from (values
    ('calori_records_private.lock_owner()', false, '481690849b8f8f3075eba70f48f84edc', '481690849b8f8f3075eba70f48f84edc'),
    ('calori_records_private.assert_write_mode()', false, '77be1f19018da105502a38cef840881b', '77be1f19018da105502a38cef840881b'),
    ('calori_records_private.validate_day(jsonb)', false, '001bd797d71ff9e6a4b771329f3d8308', '62338475f29682cd3d741f4a7d9c323a'),
    ('public.calori_record_snapshot_v1()', true, 'f0b2e172bc48dbc2a6bc00bd4f002b99', '6e0daf0de5457e8972611a2d660a2aeb'),
    ('public.calori_save_daily_record_v1(uuid,date,bigint,uuid,jsonb)', true, '6109be1bda8aef48151a060c3ea3fcac', '3a5eb7bf638a7c97a7be4bcb1f471484'),
    ('public.calori_reset_daily_records_v1(uuid,uuid)', true, '7b0621b4a09619dba8960f774c950af1', '7b0621b4a09619dba8960f774c950af1')
  ) as functions(name, is_definer, before_md5, after_md5) loop
    signature := to_regprocedure(expected.name);
    if signature is null or not exists(select from pg_proc
      where oid=signature and pg_get_userbyid(proowner)='calori_record_writer'
      and prosecdef=expected.is_definer and proconfig @> array['search_path=""']
      and md5(prosrc)=(case when stage='before' then expected.before_md5 else expected.after_md5 end)
      and has_function_privilege('authenticated',oid,'EXECUTE')=expected.is_definer
      and not has_function_privilege('anon',oid,'EXECUTE')) then
      raise exception 'Unexpected function body, owner or grants for % at stage %',expected.name,stage;
    end if;
  end loop;

  if stage='before' and exists(select from pg_attribute where attrelid='public.meals'::regclass
      and attname=any(macros) and attnum>0 and not attisdropped) then
    raise exception 'Macro columns already exist or rollout is partial';
  end if;
  if stage='after' then
    foreach nutrient in array macros loop
      if not exists(select from pg_attribute where attrelid='public.meals'::regclass and attname=nutrient
        and attnum>0 and not attisdropped and atttypid='numeric'::regtype and atttypmod=-1
        and not (attnotnull or atthasdef) and attgenerated='') then
        raise exception 'Wrong macro column type, nullability or default for %',nutrient;
      end if;
      -- Accept only the three associations of the same AND predicates.
      -- PostgreSQL can flatten the original BETWEEN during dump and restore.
      if not exists(select from pg_constraint where conrelid='public.meals'::regclass and contype='c'
        and conname='meals_'||nutrient||'_range' and convalidated
        and pg_get_expr(conbin,conrelid) in (
          format('(((%1$I >= (0)::numeric) AND (%1$I <= (100000)::numeric)) AND (%1$I = round(%1$I, 1)))',nutrient),
          format('((%1$I >= (0)::numeric) AND ((%1$I <= (100000)::numeric) AND (%1$I = round(%1$I, 1))))',nutrient),
          format('((%1$I >= (0)::numeric) AND (%1$I <= (100000)::numeric) AND (%1$I = round(%1$I, 1)))',nutrient))) then
        raise exception 'Macro range and precision constraint missing or different for %',nutrient;
      end if;
    end loop;
  end if;
end
$check$;

select current_setting('transaction_read_only') as read_only,
       current_setting('calori.meal_macros_audit_stage') as verified_stage,
       mode as protocol
from calori_records_private.protocol_config where singleton;
rollback;
