-- Proposed for the isolated 8C laboratory. Apply after the current Calori schema, including Storage and commercial proposals.
begin;

do $$
declare
  edge record;
begin
  if current_setting('calori.account_deletion_setup', true) is distinct from 'empty-synthetic-only'
    or exists (select from auth.users where email is null or lower(email) !~ '^[^@[:space:]]+@example[.]test$') then
    raise exception 'Account deletion proposal requires an isolated synthetic-only project';
  end if;
  for edge in select * from (values
    ('public.daily_logs'::regclass, 'profile_id', 'public.profiles'::regclass),
    ('public.meals'::regclass, 'daily_log_id', 'public.daily_logs'::regclass),
    ('public.workouts'::regclass, 'daily_log_id', 'public.daily_logs'::regclass)
  ) as required(child, parent_column, parent) loop
    if not exists (select from pg_constraint c
      where c.contype = 'f' and c.convalidated and c.conrelid = edge.child and c.confrelid = edge.parent
      and c.conkey = array[
        (select attnum from pg_attribute where attrelid = edge.child and attname = edge.parent_column),
        (select attnum from pg_attribute where attrelid = edge.child and attname = 'user_id')
      ]
      and c.confkey = array[
        (select attnum from pg_attribute where attrelid = edge.parent and attname = 'id'),
        (select attnum from pg_attribute where attrelid = edge.parent and attname = 'user_id')
      ]
    ) then
      raise exception 'Account deletion requires validated composite ownership foreign keys';
    end if;
  end loop;
end
$$;

create schema account_deletion_private;
revoke all on schema account_deletion_private from public, anon, authenticated, service_role;

-- user_id is cleared after Auth has been deleted. A completed receipt is only useful to its original bearer.
create table account_deletion_private.operations (
  operation_id uuid primary key,
  user_id uuid unique,
  proof_hash text not null check (proof_hash ~ '^[a-f0-9]{64}$'),
  prepared boolean not null default false,
  completed_at timestamptz,
  check ((user_id is null) = (completed_at is not null)),
  check (completed_at is null or prepared)
);
alter table account_deletion_private.operations enable row level security;
revoke all on account_deletion_private.operations from public, anon, authenticated, service_role;

-- A fresh READ COMMITTED snapshot after taking the lock is essential to see the fence once a writer unblocks.
create function account_deletion_private.lock_owner(p_owner uuid)
returns void language plpgsql volatile set search_path = '' as $$
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Account deletion fencing requires read committed' using errcode = '40001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 87123657));
end
$$;

create function account_deletion_private.owner_is_open(p_owner uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select from auth.users where id = p_owner)
     and not exists (select from account_deletion_private.operations where user_id = p_owner)
$$;

create function account_deletion_private.check_write(p_owner uuid)
returns void language plpgsql volatile set search_path = '' as $$
begin
  if p_owner is null then return; end if;
  perform account_deletion_private.lock_owner(p_owner);
  if not account_deletion_private.owner_is_open(p_owner) then
    raise exception 'Account unavailable for writes' using errcode = '42501';
  end if;
end
$$;

create function account_deletion_private.guard_owned_write()
returns trigger language plpgsql volatile security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.user_id is distinct from new.user_id then
    perform account_deletion_private.check_write(old.user_id);
  end if;
  perform account_deletion_private.check_write(new.user_id);
  return new;
end
$$;

create function account_deletion_private.storage_path_owner(p_bucket text, p_path text)
returns uuid language sql immutable set search_path = '' as $$
  select case when p_bucket in ('avatars', 'meal-photos')
      and split_part(p_path, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(p_path, '/', 1)::uuid end
$$;

create function account_deletion_private.storage_declared_owner(p_owner text)
returns uuid language sql immutable set search_path = '' as $$
  select case when p_owner ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then p_owner::uuid end
$$;

create function account_deletion_private.guard_multipart_write()
returns trigger language plpgsql volatile security definer set search_path = '' as $$
declare
  owner uuid;
  owners uuid[] := array[
    account_deletion_private.storage_path_owner(new.bucket_id, new.key),
    account_deletion_private.storage_declared_owner(new.owner_id)
  ];
begin
  if tg_op = 'UPDATE' then
    owners := owners || array[
      account_deletion_private.storage_path_owner(old.bucket_id, old.key),
      account_deletion_private.storage_declared_owner(old.owner_id)
    ];
  end if;
  for owner in select distinct id from unnest(owners) as entries(id) where id is not null order by id loop
    perform account_deletion_private.check_write(owner);
  end loop;
  return new;
end
$$;

create function account_deletion_private.guard_storage_write()
returns trigger language plpgsql volatile security definer set search_path = '' as $$
declare
  owner uuid;
  owners uuid[] := array[
    account_deletion_private.storage_path_owner(new.bucket_id, new.name),
    account_deletion_private.storage_declared_owner(new.owner_id), new.owner
  ];
begin
  if tg_op = 'UPDATE' then
    owners := owners || array[
      account_deletion_private.storage_path_owner(old.bucket_id, old.name),
      account_deletion_private.storage_declared_owner(old.owner_id), old.owner
    ];
  end if;
  for owner in select distinct id from unnest(owners) as entries(id) where id is not null order by id loop
    perform account_deletion_private.check_write(owner);
  end loop;
  return new;
end
$$;

-- This helper takes no identity from its caller. It only evaluates the JWT owner used by RLS.
create function account_deletion_private.session_owner_is_open()
returns boolean language sql stable security definer set search_path = '' as $$
  select account_deletion_private.owner_is_open(auth.uid())
$$;

do $$
declare
  owned_table regclass;
begin
  foreach owned_table in array array[
    'public.profiles', 'public.daily_logs', 'public.meals', 'public.workouts',
    'public.coach_goals', 'calori_records_private.owner_state', 'calori_records_private.record_operations',
    'ai_private.daily_usage', 'commercial_private.ai_operations',
    'commercial_private.subscriptions', 'commercial_private.paddle_accounts',
    'commercial_private.paddle_checkouts', 'commercial_private.paddle_subscriptions',
    'commercial_private.paddle_payments', 'commercial_private.revenuecat_paddle_sync'
  ]::regclass[] loop
    execute format('create trigger account_deletion_write_fence before insert or update on %s for each row execute function account_deletion_private.guard_owned_write()', owned_table);
  end loop;
  foreach owned_table in array array[
    'public.profiles', 'public.daily_logs', 'public.meals', 'public.workouts', 'public.coach_goals'
  ]::regclass[] loop
    execute format('create policy account_deletion_session_fence on %s as restrictive for all to authenticated using ((select account_deletion_private.session_owner_is_open())) with check ((select account_deletion_private.session_owner_is_open()))', owned_table);
  end loop;
end
$$;

create trigger account_deletion_storage_fence before insert or update on storage.objects
for each row execute function account_deletion_private.guard_storage_write();

create trigger account_deletion_multipart_fence before insert or update on storage.s3_multipart_uploads
for each row execute function account_deletion_private.guard_multipart_write();
create trigger account_deletion_multipart_parts_fence before insert or update on storage.s3_multipart_uploads_parts
for each row execute function account_deletion_private.guard_multipart_write();

create policy account_deletion_storage_session_fence on storage.objects as restrictive for all to authenticated
using (bucket_id not in ('avatars', 'meal-photos') or (select account_deletion_private.session_owner_is_open()))
with check (bucket_id not in ('avatars', 'meal-photos') or (select account_deletion_private.session_owner_is_open()));

create function account_deletion_private.has_billing_reference(p_owner uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select from commercial_private.subscriptions where user_id = p_owner)
      or exists (select from commercial_private.paddle_accounts where user_id = p_owner)
      or exists (select from commercial_private.paddle_checkouts where user_id = p_owner)
      or exists (select from commercial_private.paddle_subscriptions where user_id = p_owner)
      or exists (select from commercial_private.paddle_payments where user_id = p_owner)
      or exists (select from commercial_private.revenuecat_paddle_sync where user_id = p_owner)
$$;

-- Ambiguous legacy objects must go through an operator, since an incorrect path could delete another user's bytes.
create function account_deletion_private.has_ambiguous_objects(p_owner uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select from storage.buckets where owner = p_owner or owner_id = p_owner::text)
      or exists (select from storage.buckets where id in ('avatars', 'meal-photos') and versioning_status is distinct from 'DISABLED')
      or exists (select from storage.s3_multipart_uploads
                 where owner_id = p_owner::text or account_deletion_private.storage_path_owner(bucket_id, key) = p_owner)
      or exists (select from storage.s3_multipart_uploads_parts
                 where owner_id = p_owner::text or account_deletion_private.storage_path_owner(bucket_id, key) = p_owner)
      or exists (
    select from storage.objects
    where (
      (owner = p_owner or owner_id = p_owner::text)
      and (bucket_id not in ('avatars', 'meal-photos') or name not like p_owner::text || '/_%')
    ) or (
      account_deletion_private.storage_path_owner(bucket_id, name) = p_owner
      and (archived_at is not null or is_versioned or is_delete_marker
           or name not like p_owner::text || '/_%' or (owner is not null and owner <> p_owner)
           or (owner_id is not null and owner_id <> p_owner::text))
    )
  )
$$;

-- Limit discovery to canonical bucket/path ownership. No Storage metadata is mutated by this proposal.
create function account_deletion_private.objects_for(p_owner uuid)
returns table (bucket text, path text) language sql stable set search_path = '' as $$
  select bucket_id, name
    from storage.objects
    where bucket_id in ('avatars', 'meal-photos') and name like p_owner::text || '/_%'
    order by bucket_id, name
    limit 100
$$;

-- Prevent unexpected destructive cascades if an older schema contains a mismatched owner.
create function account_deletion_private.has_cross_owner_data(p_owner uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select from public.profiles where (id = p_owner or user_id = p_owner) and id <> user_id)
      or exists (select from public.daily_logs d join public.profiles p on d.profile_id = p.id
                 where (p.user_id = p_owner or d.user_id = p_owner) and p.user_id <> d.user_id)
      or exists (select from public.meals m join public.daily_logs d on m.daily_log_id = d.id
                 where (m.user_id = p_owner or d.user_id = p_owner) and m.user_id <> d.user_id)
      or exists (select from public.workouts w join public.daily_logs d on w.daily_log_id = d.id
                 where (w.user_id = p_owner or d.user_id = p_owner) and w.user_id <> d.user_id)
$$;

create function public.calori_begin_account_deletion(p_user_id uuid, p_operation_id uuid, p_proof_hash text, p_session_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_user_id is null or p_operation_id is null or p_proof_hash is null or p_proof_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('status', 'conflict');
  end if;
  perform account_deletion_private.lock_owner(p_user_id);
  if not exists (select from auth.sessions where id = p_session_id and user_id = p_user_id and (not_after is null or not_after > clock_timestamp()) for key share) then
    return jsonb_build_object('status', 'unauthorized');
  end if;
  if exists (select from account_deletion_private.operations
      where operation_id = p_operation_id and user_id = p_user_id and proof_hash = p_proof_hash) then
    return jsonb_build_object('status', 'pending');
  end if;
  if not exists (select from auth.users where id = p_user_id and lower(email) ~ '^[^@[:space:]]+@example[.]test$')
    or account_deletion_private.has_ambiguous_objects(p_user_id)
    or account_deletion_private.has_cross_owner_data(p_user_id) then
    return jsonb_build_object('status', 'manual_review');
  end if;
  if account_deletion_private.has_billing_reference(p_user_id) then
    return jsonb_build_object('status', 'blocked');
  end if;
  insert into account_deletion_private.operations (operation_id, user_id, proof_hash)
    values (p_operation_id, p_user_id, p_proof_hash) on conflict do nothing;
  return jsonb_build_object('status', case when found then 'pending' else 'conflict' end);
end
$$;

create function public.calori_read_account_deletion(p_operation_id uuid, p_proof_hash text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when completed_at is null
      then jsonb_build_object('status', 'pending', 'userId', user_id)
      else jsonb_build_object('status', 'completed') end
    from account_deletion_private.operations
    where operation_id = p_operation_id and proof_hash = p_proof_hash
      and (completed_at is null or completed_at > statement_timestamp() - interval '24 hours')
  ), jsonb_build_object('status', 'missing'))
$$;

create function public.calori_list_account_deletion_objects(p_operation_id uuid, p_proof_hash text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  receipt jsonb := public.calori_read_account_deletion(p_operation_id, p_proof_hash);
begin
  if receipt->>'status' <> 'pending' then return receipt; end if;
  return jsonb_build_object('status', 'pending', 'objects', coalesce((
    select jsonb_agg(jsonb_build_object('bucket', bucket, 'path', path))
      from account_deletion_private.objects_for((receipt->>'userId')::uuid)
  ), '[]'::jsonb));
end
$$;

create function public.calori_prepare_account_deletion(p_operation_id uuid, p_proof_hash text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  receipt jsonb := public.calori_read_account_deletion(p_operation_id, p_proof_hash);
  owner uuid := (receipt->>'userId')::uuid;
begin
  if receipt->>'status' <> 'pending' then return receipt; end if;
  perform account_deletion_private.lock_owner(owner);
  receipt := public.calori_read_account_deletion(p_operation_id, p_proof_hash);
  if receipt->>'status' <> 'pending' then return receipt; end if;
  if exists (select from account_deletion_private.objects_for(owner))
    or account_deletion_private.has_ambiguous_objects(owner)
    or account_deletion_private.has_cross_owner_data(owner)
    or account_deletion_private.has_billing_reference(owner) then
    return jsonb_build_object('status', 'pending');
  end if;

  delete from public.meals where user_id = owner;
  delete from public.workouts where user_id = owner;
  delete from public.daily_logs where user_id = owner;
  delete from public.coach_goals where user_id = owner;
  delete from public.profiles where user_id = owner;
  delete from ai_private.daily_usage where user_id = owner;
  delete from commercial_private.ai_operations where user_id = owner;
  delete from calori_records_private.record_operations where user_id = owner;
  delete from calori_records_private.owner_state where user_id = owner;
  update account_deletion_private.operations set prepared = true where operation_id = p_operation_id;
  return jsonb_build_object('status', 'ready');
end
$$;

create function public.calori_finish_account_deletion(p_operation_id uuid, p_proof_hash text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  receipt jsonb := public.calori_read_account_deletion(p_operation_id, p_proof_hash);
  owner uuid := (receipt->>'userId')::uuid;
begin
  if receipt->>'status' <> 'pending' then return receipt; end if;
  perform account_deletion_private.lock_owner(owner);
  receipt := public.calori_read_account_deletion(p_operation_id, p_proof_hash);
  if receipt->>'status' <> 'pending' then return receipt; end if;
  if exists (select from auth.users where id = owner)
    or exists (select from auth.sessions where user_id = owner)
    or exists (select from auth.identities where user_id = owner)
    or exists (select from auth.refresh_tokens where user_id = owner::text)
    or exists (select from account_deletion_private.objects_for(owner))
    or account_deletion_private.has_ambiguous_objects(owner)
    or account_deletion_private.has_billing_reference(owner) then
    return jsonb_build_object('status', 'pending');
  end if;
  if exists (select from public.meals where user_id = owner)
    or exists (select from public.workouts where user_id = owner)
    or exists (select from public.daily_logs where user_id = owner)
    or exists (select from public.coach_goals where user_id = owner)
    or exists (select from public.profiles where user_id = owner or id = owner)
    or exists (select from ai_private.daily_usage where user_id = owner)
    or exists (select from commercial_private.ai_operations where user_id = owner)
    or exists (select from calori_records_private.record_operations where user_id = owner)
    or exists (select from calori_records_private.owner_state where user_id = owner) then
    return jsonb_build_object('status', 'pending');
  end if;
  update account_deletion_private.operations set user_id = null, completed_at = clock_timestamp()
    where operation_id = p_operation_id and prepared;
  return jsonb_build_object('status', case when found then 'completed' else 'pending' end);
end
$$;

revoke execute on all functions in schema account_deletion_private from public, anon, authenticated, service_role;
grant execute on function account_deletion_private.session_owner_is_open() to authenticated;
revoke all on function public.calori_begin_account_deletion(uuid, uuid, text, uuid),
  public.calori_read_account_deletion(uuid, text), public.calori_list_account_deletion_objects(uuid, text),
  public.calori_prepare_account_deletion(uuid, text), public.calori_finish_account_deletion(uuid, text)
  from public, anon, authenticated;
grant execute on function public.calori_begin_account_deletion(uuid, uuid, text, uuid),
  public.calori_read_account_deletion(uuid, text), public.calori_list_account_deletion_objects(uuid, text),
  public.calori_prepare_account_deletion(uuid, text), public.calori_finish_account_deletion(uuid, text)
  to service_role;

-- Commercial proposal 018 can also be installed before this laboratory.
do $$
begin
  if to_regprocedure('commercial_private.install_native_deletion_fence()') is not null then
    perform commercial_private.install_native_deletion_fence();
  end if;
end
$$;
commit;
