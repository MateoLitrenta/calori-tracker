-- CALORI V1.0 IA.1. Incremental proposal for isolated rehearsal.
-- Requires the atomic V9.2 writers including UX.2C. No replacement of either writer.
begin;
set local lock_timeout = '5s';
set local search_path = '';

do $$
declare
  save_sql text := pg_get_functiondef('public.calori_save_daily_record_v1(uuid,date,bigint,uuid,jsonb)'::regprocedure);
  reset_sql text := pg_get_functiondef('public.calori_reset_daily_records_v1(uuid,uuid)'::regprocedure);
  writer text;
begin
  if (select mode from calori_records_private.protocol_config where singleton) is distinct from 'atomic'
    or not pg_has_role(current_user, 'calori_record_writer', 'SET')
    or exists(select from pg_roles where rolname = 'calori_record_writer' and (rolsuper or rolbypassrls or rolcanlogin))
    or not (select bool_and(relrowsecurity) from pg_class where oid in
        ('calori_records_private.record_operations'::regclass, 'calori_records_private.owner_state'::regclass))
    or strpos(save_sql, 'ux2c_meta_writer') = 0
    or strpos(save_sql, $q$h:=sha256(convert_to(jsonb_build_object('kind','save','generation',p_generation,'date',p_date,'expected_version',p_expected_version,'day',p_day)::text,'UTF8'))$q$) = 0
    or strpos(reset_sql, $q$h:=sha256(convert_to(jsonb_build_object('kind','reset','generation',p_generation)::text,'UTF8'))$q$) = 0 then
    raise exception 'IA1_INCOMPATIBLE_RECORD_PROTOCOL';
  end if;
  -- A cancellation marker must always be rejected *before* returning a prior result.
  foreach writer in array array[save_sql, reset_sql] loop
    if strpos(writer, 'owner_id:=calori_records_private.lock_owner()') = 0
      or strpos(writer, 'if prior.request_hash<>h then raise exception ''OPERATION_ID_REUSED''') = 0
      or strpos(writer, 'return prior.result') < strpos(writer, 'if prior.request_hash<>h')
      or strpos(writer, 'if g<>p_generation then raise exception ''RECORD_CONFLICT''') = 0 then
      raise exception 'IA1_INCOMPATIBLE_RECORD_WRITER';
    end if;
  end loop;
end
$$;

create schema v1_ia1_private;
revoke all on schema v1_ia1_private from public, anon, authenticated, service_role;
grant usage, create on schema v1_ia1_private to calori_record_writer;

-- Bind the existing restrictive 8C predicate at install time where available.
-- INT.2 omits 8C. Both variants also require the existing Auth-linked owner_state.
do $$
begin
  if to_regnamespace('account_deletion_private') is not null then
    execute $fn$create function v1_ia1_private.session_open() returns boolean
      language sql stable set search_path = '' return account_deletion_private.session_owner_is_open()$fn$;
  else
    execute $fn$create function v1_ia1_private.session_open() returns boolean
      language sql stable set search_path = '' return auth.uid() is not null$fn$;
  end if;
end
$$;

-- Reuse the exact V9.2/006 aggregate and capability checks. Its normal entry
-- point takes a lock and attempts INSERT ... ON CONFLICT even for an existing
-- owner, so calling it directly would not be legal in a READ ONLY transaction.
-- Fail closed on drift at installation and on each terminal reconciliation.
create function v1_ia1_private.snapshot_source() returns text
language plpgsql stable set search_path = '' as $$
declare
  source text;
begin
  select replace(p.prosrc, E'\r\n', E'\n') into source
  from pg_catalog.pg_proc p
  where p.oid = to_regprocedure('public.calori_record_snapshot_v1()')
    and p.proowner = 'calori_record_writer'::regrole and p.prosecdef
    and p.prorettype = 'jsonb'::regtype and not p.proretset
    and p.prolang = (select oid from pg_catalog.pg_language where lanname = 'plpgsql')
    and p.proconfig = array['search_path=""'];
  if encode(sha256(convert_to(source, 'UTF8')), 'hex') is distinct from
      'd2d7d32af345220af87a7e203b9b27f0e1b490a9de4894a2b5e3e25454748345' then
    raise exception 'IA1_INCOMPATIBLE_RECORD_SNAPSHOT' using errcode = 'PT503';
  end if;
  return source;
end
$$;

do $$
begin
  execute format('create function v1_ia1_private.snapshot() returns jsonb
    language plpgsql stable security invoker set search_path = '''' as %L',
    replace(v1_ia1_private.snapshot_source(), 'owner_id:=calori_records_private.lock_owner();',
      'owner_id:=auth.uid();'));
end
$$;

-- Canonical full-request fingerprints of the unchanged writers. An absent date,
-- expected version AND day is exclusively a reset. Do not reinterpret a legacy
-- receipt using today's meal validation rules.
create function v1_ia1_private.fingerprint(
  p_generation uuid, p_date date, p_expected_version bigint, p_day jsonb
) returns bytea language plpgsql stable set search_path = '' as $$
begin
  if p_date is null and p_expected_version is null and p_day is null then
    return sha256(convert_to(jsonb_build_object('kind', 'reset', 'generation', p_generation)::text, 'UTF8'));
  end if;
  if p_date is null or not isfinite(p_date) or p_expected_version <= 0
    or jsonb_typeof(p_day) is distinct from 'object' then
    raise exception 'INVALID_RECORD_REQUEST' using errcode = '22023';
  end if;
  return sha256(convert_to(jsonb_build_object('kind', 'save', 'generation', p_generation,
    'date', p_date, 'expected_version', p_expected_version, 'day', p_day)::text, 'UTF8'));
end
$$;

create function v1_ia1_private.discard_hash(fingerprint bytea) returns bytea
language sql immutable strict set search_path = ''
return sha256(convert_to('calori:discard:v1:', 'UTF8') || fingerprint);

create function v1_ia1_private.receipt(
  p_operation_id uuid, p_generation uuid, p_date date, p_expected_version bigint, p_day jsonb
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  current_generation uuid;
  fingerprint bytea;
  stored_hash bytea;
  stored_result jsonb;
  status text;
  outcome jsonb;
  snapshot jsonb;
begin
  if u is null or nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'is_anonymous' = 'true'
    or v1_ia1_private.session_open() is not true then
    raise insufficient_privilege;
  end if;
  if p_operation_id is null or p_generation is null then
    raise exception 'INVALID_RECORD_REQUEST' using errcode = '22023';
  end if;
  fingerprint := v1_ia1_private.fingerprint(p_generation, p_date, p_expected_version, p_day);

  -- One MVCC snapshot of both facts. This never calls lock_owner (which can
  -- provision state), never waits for a writer and never repeats its operation.
  select s.generation, o.request_hash, o.result into current_generation, stored_hash, stored_result
  from calori_records_private.owner_state s
  left join calori_records_private.record_operations o
    on o.user_id = s.user_id and o.operation_id = p_operation_id
  where s.user_id = u;
  if not found then raise insufficient_privilege; end if;

  if stored_hash is null then
    status := case when current_generation = p_generation then 'unknown' else 'superseded' end;
  elsif stored_hash = v1_ia1_private.discard_hash(fingerprint) and stored_result = '{"discarded":true}'::jsonb then
    status := 'superseded';
    stored_result := null;
  elsif stored_hash <> fingerprint then
    raise exception 'OPERATION_ID_REUSED' using errcode = '22023';
  else
    if stored_result->>'operation_id' is distinct from p_operation_id::text
      or (stored_result->>'generation')::uuid is null
      or (stored_result->>'generation')::uuid = p_generation
      or (p_date is null and (
        jsonb_typeof(stored_result->'deleted_days') is distinct from 'number'
        or stored_result->>'deleted_days' !~ '^[0-9]+$'))
      or (p_date is not null and (
        (stored_result->>'day_id')::uuid is null
        or jsonb_typeof(stored_result->'version') is distinct from 'string'
        or stored_result->>'version' !~ '^[1-9][0-9]*$')) then
      raise exception 'INVALID_RECORD_RECEIPT' using errcode = '22023';
    end if;
    status := 'confirmed';
  end if;
  outcome := jsonb_build_object('operation_id', p_operation_id, 'generation', current_generation,
    'status', status, 'receipt', stored_result);
  if status = 'unknown' then return outcome; end if;
  perform v1_ia1_private.snapshot_source();
  snapshot := v1_ia1_private.snapshot();
  if snapshot->>'generation' is distinct from current_generation::text then
    raise exception 'IA1_INCONSISTENT_SNAPSHOT' using errcode = 'PT503';
  end if;
  return outcome || jsonb_build_object('snapshot', snapshot);
end
$$;

create function v1_ia1_private.discard(
  p_operation_id uuid, p_generation uuid, p_date date, p_expected_version bigint, p_day jsonb
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  outcome jsonb;
  u uuid;
begin
  outcome := v1_ia1_private.receipt(p_operation_id, p_generation, p_date, p_expected_version, p_day);
  if outcome->>'status' <> 'unknown' then return outcome; end if;

  -- Explicit discard only. Lock in the same order as save/reset. Recheck in a
  -- fresh READ COMMITTED snapshot after any in-flight writer has finished.
  u := calori_records_private.lock_owner();
  outcome := v1_ia1_private.receipt(p_operation_id, p_generation, p_date, p_expected_version, p_day);
  if outcome->>'status' <> 'unknown' then return outcome; end if;
  perform calori_records_private.assert_write_mode();

  -- Keep this UUID occupied for this owner. A late request, even from an old
  -- client, hits OPERATION_ID_REUSED, never a fabricated success. No change to
  -- generation, day version, daily data, other intents or quotas. A payload
  -- rejected under today's rules can still be fenced, never applied here.
  insert into calori_records_private.record_operations(user_id, operation_id, request_hash, result)
    values(u, p_operation_id, v1_ia1_private.discard_hash(
      v1_ia1_private.fingerprint(p_generation, p_date, p_expected_version, p_day)), '{"discarded":true}');
  return v1_ia1_private.receipt(p_operation_id, p_generation, p_date, p_expected_version, p_day);
end
$$;

alter function v1_ia1_private.session_open() owner to calori_record_writer;
alter function v1_ia1_private.snapshot_source() owner to calori_record_writer;
alter function v1_ia1_private.snapshot() owner to calori_record_writer;
alter function v1_ia1_private.fingerprint(uuid,date,bigint,jsonb) owner to calori_record_writer;
alter function v1_ia1_private.discard_hash(bytea) owner to calori_record_writer;
alter function v1_ia1_private.receipt(uuid,uuid,date,bigint,jsonb) owner to calori_record_writer;
alter function v1_ia1_private.discard(uuid,uuid,date,bigint,jsonb) owner to calori_record_writer;
revoke create on schema v1_ia1_private from calori_record_writer;
revoke all on all functions in schema v1_ia1_private from public, anon, authenticated, service_role;
grant usage on schema v1_ia1_private to authenticated;
grant execute on function v1_ia1_private.receipt(uuid,uuid,date,bigint,jsonb),
  v1_ia1_private.discard(uuid,uuid,date,bigint,jsonb) to authenticated;

create function public.calori_record_receipt_v1(
  p_operation_id uuid, p_generation uuid, p_date date, p_expected_version bigint, p_day jsonb
) returns jsonb language sql stable security invoker set search_path = ''
return v1_ia1_private.receipt(p_operation_id,p_generation,p_date,p_expected_version,p_day);

create function public.calori_record_discard_v1(
  p_operation_id uuid, p_generation uuid, p_date date, p_expected_version bigint, p_day jsonb
) returns jsonb language sql volatile security invoker set search_path = ''
return v1_ia1_private.discard(p_operation_id,p_generation,p_date,p_expected_version,p_day);

revoke all on function public.calori_record_receipt_v1(uuid,uuid,date,bigint,jsonb),
  public.calori_record_discard_v1(uuid,uuid,date,bigint,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.calori_record_receipt_v1(uuid,uuid,date,bigint,jsonb),
  public.calori_record_discard_v1(uuid,uuid,date,bigint,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
