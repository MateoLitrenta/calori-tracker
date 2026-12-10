\set ON_ERROR_STOP on
-- Read-only 8D.1 minimum schema postflight. Use the current operator in
-- approved staging or the disposable rehearsal. Does not load any user rows.
begin read only;
set local search_path = pg_catalog;
set local statement_timeout = '8s';

do $$
declare
  owned_table regclass;
  expected record;
begin
  if to_regnamespace('commercial_private') is not null
    or to_regnamespace('account_deletion_private') is not null
    or to_regprocedure('public.get_commercial_status(uuid)') is not null then
    raise exception 'Unexpected commercial or account deletion schema in mobile staging';
  end if;

  foreach owned_table in array array[
    'public.profiles'::regclass, 'public.daily_logs'::regclass, 'public.meals'::regclass,
    'public.workouts'::regclass, 'public.coach_goals'::regclass, 'storage.objects'::regclass,
    'ai_private.daily_usage'::regclass
  ] loop
    if not (select relrowsecurity from pg_class where oid = owned_table) then
      raise exception 'RLS disabled for %', owned_table;
    end if;
  end loop;

  if not has_function_privilege('service_role', 'public.reserve_ai_quota(uuid,text,integer)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.reserve_ai_quota(uuid,text,integer)', 'EXECUTE')
    or has_function_privilege('anon', 'public.reserve_ai_quota(uuid,text,integer)', 'EXECUTE')
    or has_schema_privilege('authenticated', 'ai_private', 'USAGE')
    or has_schema_privilege('anon', 'ai_private', 'USAGE') then
    raise exception 'Unexpected technical quota privileges';
  end if;

  for expected in select * from (values
    ('avatars', 524288, array['image/jpeg', 'image/webp']::text[]),
    ('meal-photos', 1048576, array['image/jpeg']::text[])
  ) as buckets(id, bytes, mime) loop
    if not exists (
      select from storage.buckets
      where id = expected.id and name = expected.id and public is false and file_size_limit = expected.bytes
        and allowed_mime_types @> expected.mime and allowed_mime_types <@ expected.mime
    ) then
      raise exception 'Unexpected private bucket contract for %', expected.id;
    end if;
  end loop;

  if (select array_agg(polname::text order by polname::text) from pg_policy
      where polrelid = 'storage.objects'::regclass)
    is distinct from array[
      'avatars_delete_own', 'avatars_insert_own', 'avatars_select_own', 'avatars_update_own',
      'meal_photos_delete_own', 'meal_photos_insert_own', 'meal_photos_select_own', 'meal_photos_update_own'
    ]::text[]
    or exists (
      select from pg_policy where polrelid = 'storage.objects'::regclass
        and polroles <> array['authenticated'::regrole::oid]
    ) then
    raise exception 'Unexpected policies on the dedicated staging Storage object catalog';
  end if;
end
$$;

select 'mobile-beta-schema-ok' as result;
rollback;
