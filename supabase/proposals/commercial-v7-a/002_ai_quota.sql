-- Requires the commercial catalog and the existing Coach goal lifecycle.
-- This proposal preserves existing rows and leaves activation to the operator.
begin;

create table commercial_private.ai_operations (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  operation text not null check (operation in ('meal_estimate', 'workout_estimate', 'coach', 'transcribe')),
  modality text not null check (modality in ('text', 'image', 'audio')),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  analysis_days integer check (analysis_days in (7, 14, 30)),
  requires_goals boolean not null,
  state text not null check (state in ('reserved', 'consumed', 'released', 'expired')),
  reserved_at timestamptz not null,
  expires_at timestamptz not null check (expires_at > reserved_at),
  settled_at timestamptz check (settled_at >= reserved_at),
  primary key (user_id, operation_id),
  check ((state = 'reserved') = (settled_at is null))
);

create index commercial_ai_usage_window on commercial_private.ai_operations (user_id, reserved_at)
  include (modality, state, expires_at) where state in ('reserved', 'consumed');
create index commercial_ai_expired_reservations on commercial_private.ai_operations (expires_at, user_id, operation_id)
  where state = 'reserved';

alter table commercial_private.ai_operations enable row level security;
revoke all on commercial_private.ai_operations from public, anon, authenticated, service_role;

create function commercial_private.quota_now() returns timestamptz
language sql volatile security invoker set search_path = ''
as $$ select pg_catalog.clock_timestamp() $$;

-- The owner lock serializes callers. A subsequent query must see the previous
-- lock holder's committed rows rather than keep an earlier transaction snapshot.
create function commercial_private.require_fresh_snapshot() returns void
language plpgsql volatile security invoker set search_path = ''
as $$
begin
  if pg_catalog.current_setting('transaction_isolation') not in ('read committed', 'read uncommitted') then
    raise exception 'Commercial reservations require read committed isolation' using errcode = '25000';
  end if;
end;
$$;

create function commercial_private.ai_usage_at(p_user_id uuid, p_now timestamptz)
returns table (daily integer, monthly integer, photo_daily integer, audio_daily integer,
  next_daily_reset timestamptz, next_monthly_reset timestamptz)
language sql stable security invoker set search_path = ''
as $$
  with utc_calendar as (
    select pg_catalog.date_trunc('day', p_now at time zone 'UTC') as day_start,
      pg_catalog.date_trunc('month', p_now at time zone 'UTC') as month_start
  ), windows as (
    select day_start at time zone 'UTC' as day_start,
      (day_start + interval '1 day') at time zone 'UTC' as day_end,
      month_start at time zone 'UTC' as month_start,
      (month_start + interval '1 month') at time zone 'UTC' as month_end
    from utc_calendar
  )
  select counts.daily, counts.monthly, counts.photo_daily, counts.audio_daily, w.day_end, w.month_end
  from windows w cross join lateral (
    select count(*) filter (where op.reserved_at >= w.day_start and op.reserved_at < w.day_end)::integer as daily,
      count(*)::integer as monthly,
      count(*) filter (where op.reserved_at >= w.day_start and op.reserved_at < w.day_end and op.modality = 'image')::integer as photo_daily,
      count(*) filter (where op.reserved_at >= w.day_start and op.reserved_at < w.day_end and op.modality = 'audio')::integer as audio_daily
    from commercial_private.ai_operations op
    where op.user_id = p_user_id and op.reserved_at >= w.month_start and op.reserved_at < w.month_end
      and op.state in ('reserved', 'consumed') and (op.state = 'consumed' or op.expires_at > p_now)
  ) counts;
$$;

create function public.reserve_commercial_ai(
  p_user_id uuid, p_operation_id uuid, p_modality text, p_operation text, p_fingerprint text,
  p_analysis_days integer default null, p_requires_goals boolean default false
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  request_time timestamptz;
  resume_at timestamptz;
  denial text;
  previous commercial_private.ai_operations;
  plan jsonb;
  capability jsonb;
  limits jsonb;
  usage record;
begin
  if p_user_id is null or p_operation_id is null or p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$'
    or p_operation is null or p_modality is null
    or p_operation not in ('meal_estimate', 'workout_estimate', 'coach', 'transcribe')
    or p_modality not in ('text', 'image', 'audio')
    or p_operation = 'meal_estimate' and p_modality not in ('text', 'image')
    or p_operation = 'workout_estimate' and p_modality <> 'text'
    or p_operation = 'transcribe' and p_modality <> 'audio'
    or p_requires_goals is null or (p_analysis_days is not null and p_analysis_days not in (7, 14, 30))
    or p_operation <> 'coach' and (p_requires_goals or p_analysis_days is not null) then
    raise exception 'Invalid commercial quota reservation' using errcode = '22023';
  end if;

  perform commercial_private.require_fresh_snapshot();
  perform commercial_private.lock_owner(p_user_id);
  request_time := commercial_private.quota_now();

  -- An operation can acquire exactly one lease. A retry or replay receives its
  -- state, never permission to call the provider again, even after a refund.
  select * into previous from commercial_private.ai_operations
    where user_id = p_user_id and operation_id = p_operation_id;
  if found then
    if previous.fingerprint <> p_fingerprint or previous.operation <> p_operation or previous.modality <> p_modality
      or previous.analysis_days is distinct from p_analysis_days or previous.requires_goals <> p_requires_goals then
      return pg_catalog.jsonb_build_object('outcome', 'conflict');
    end if;
    return pg_catalog.jsonb_build_object('outcome', 'duplicate', 'operationStatus',
      case when previous.state = 'reserved' and previous.expires_at <= request_time then 'expired' else previous.state end);
  end if;

  if commercial_private.is_enabled() is distinct from true then
    return pg_catalog.jsonb_build_object('outcome', 'disabled');
  end if;
  plan := commercial_private.resolve_entitlements(p_user_id);
  limits := plan->'limits';
  capability := plan->'capabilities';
  if not coalesce((capability->>case p_operation when 'meal_estimate' then 'mealEstimate'
    when 'workout_estimate' then 'workoutEstimate' when 'coach' then 'coach' else 'dictation' end)::boolean, false)
    or p_modality = 'audio' and not coalesce((capability->>'dictation')::boolean, false)
    or p_requires_goals and not coalesce((capability->>'goals')::boolean, false)
    or p_analysis_days is not null and not coalesce((capability->'analysisDays') @> pg_catalog.jsonb_build_array(p_analysis_days), false) then
    return pg_catalog.jsonb_build_object('outcome', 'feature_unavailable');
  end if;
  if (limits->>'daily') is null or (limits->>'monthly') is null or (limits->>'photoDaily') is null or (limits->>'audioDaily') is null then
    raise exception 'Commercial limits unavailable' using errcode = '55000';
  end if;

  select * into usage from commercial_private.ai_usage_at(p_user_id, request_time);
  if usage.monthly >= (limits->>'monthly')::integer then
    denial := 'monthly_limit';
    resume_at := usage.next_monthly_reset;
  elsif usage.daily >= (limits->>'daily')::integer then
    denial := 'daily_limit';
    resume_at := usage.next_daily_reset;
  elsif p_modality = 'image' and usage.photo_daily >= (limits->>'photoDaily')::integer
    or p_modality = 'audio' and usage.audio_daily >= (limits->>'audioDaily')::integer then
    denial := 'modality_limit';
    resume_at := usage.next_daily_reset;
  end if;
  if denial is not null then
    return pg_catalog.jsonb_build_object('outcome', denial,
      'retryAfterSeconds', greatest(1, ceil(extract(epoch from resume_at - request_time))::integer));
  end if;

  insert into commercial_private.ai_operations (user_id, operation_id, operation, modality, fingerprint,
    analysis_days, requires_goals, state, reserved_at, expires_at)
  values (p_user_id, p_operation_id, p_operation, p_modality, p_fingerprint,
    p_analysis_days, p_requires_goals, 'reserved', request_time, request_time + interval '5 minutes');
  return pg_catalog.jsonb_build_object('outcome', 'reserved');
end;
$$;

create function public.settle_commercial_ai(p_user_id uuid, p_operation_id uuid, p_usable_result boolean)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  previous commercial_private.ai_operations;
  settlement_time timestamptz;
  desired text := case when p_usable_result then 'consumed' else 'released' end;
begin
  if p_user_id is null or p_operation_id is null or p_usable_result is null then
    raise exception 'Invalid commercial quota settlement' using errcode = '22023';
  end if;
  perform commercial_private.require_fresh_snapshot();
  perform commercial_private.lock_owner(p_user_id);
  select * into previous from commercial_private.ai_operations
    where user_id = p_user_id and operation_id = p_operation_id for update;
  if not found then
    return pg_catalog.jsonb_build_object('outcome', 'missing');
  end if;
  if previous.state <> 'reserved' then
    return pg_catalog.jsonb_build_object('outcome', case when previous.state in ('expired', desired) then previous.state else 'conflict' end);
  end if;
  settlement_time := commercial_private.quota_now();
  if previous.expires_at <= settlement_time then
    desired := 'expired';
  end if;
  update commercial_private.ai_operations set state = desired, settled_at = settlement_time
    where user_id = p_user_id and operation_id = p_operation_id;
  return pg_catalog.jsonb_build_object('outcome', desired);
end;
$$;

create function commercial_private.usage_bucket(p_limit integer, p_used integer) returns jsonb
language sql immutable security invoker set search_path = ''
as $$ select pg_catalog.jsonb_build_object('limit', p_limit, 'used', p_used, 'remaining', greatest(0, p_limit - p_used)) $$;

create function public.get_commercial_ai_usage(p_user_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  limits jsonb;
  usage record;
begin
  if p_user_id is null then
    raise exception 'Invalid commercial quota owner' using errcode = '22023';
  end if;
  perform commercial_private.require_fresh_snapshot();
  perform commercial_private.lock_owner(p_user_id);
  limits := commercial_private.resolve_entitlements(p_user_id)->'limits';
  select * into usage from commercial_private.ai_usage_at(p_user_id, commercial_private.quota_now());
  return pg_catalog.jsonb_build_object(
    'daily', commercial_private.usage_bucket((limits->>'daily')::integer, usage.daily),
    'monthly', commercial_private.usage_bucket((limits->>'monthly')::integer, usage.monthly),
    'photoDaily', commercial_private.usage_bucket((limits->>'photoDaily')::integer, usage.photo_daily),
    'audioDaily', commercial_private.usage_bucket((limits->>'audioDaily')::integer, usage.audio_daily),
    'nextDailyReset', usage.next_daily_reset, 'nextMonthlyReset', usage.next_monthly_reset);
end;
$$;

create function public.reconcile_commercial_ai(p_limit integer default 500) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  cutoff timestamptz := commercial_private.quota_now();
  expired integer;
begin
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'Invalid commercial reconciliation batch' using errcode = '22023';
  end if;
  perform commercial_private.require_fresh_snapshot();
  -- Only expired reserved rows qualify. A concurrent settlement owns the same
  -- row lock, so neither result can overwrite the other's terminal state.
  with batch as (
    select op.user_id, op.operation_id from commercial_private.ai_operations op
    where op.state = 'reserved' and op.expires_at <= cutoff
    order by op.expires_at, op.user_id, op.operation_id limit p_limit for update skip locked
  )
  update commercial_private.ai_operations op set state = 'expired', settled_at = cutoff
  from batch where op.user_id = batch.user_id and op.operation_id = batch.operation_id;
  get diagnostics expired = row_count;
  return expired;
end;
$$;

create function commercial_private.enforce_active_goal_limit() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  maximum integer;
  enforcement boolean;
begin
  if new.status is distinct from 'active' or (tg_op = 'UPDATE' and old.status = 'active') then
    return new;
  end if;
  enforcement := commercial_private.is_enabled();
  if enforcement is false then
    return new;
  elsif enforcement is null then
    raise exception 'Commercial configuration unavailable' using errcode = '55000';
  end if;
  if auth.uid() is distinct from new.user_id then
    raise exception 'Goal owner required' using errcode = '42501';
  end if;
  perform commercial_private.require_fresh_snapshot();
  perform commercial_private.lock_owner(new.user_id);

  -- Existing confirmations may be safely replayed after a plan downgrade.
  -- The preexisting lifecycle trigger and RLS still validate the write itself.
  if tg_op = 'INSERT' and exists (select 1 from public.coach_goals where id = new.id and user_id = new.user_id) then
    return new;
  end if;
  maximum := (commercial_private.resolve_entitlements(new.user_id)->'limits'->>'activeGoals')::integer;
  if maximum is null then
    raise exception 'Commercial limits unavailable' using errcode = '55000';
  end if;
  if (select count(*) from public.coach_goals where user_id = new.user_id
    and status = 'active' and end_date >= coach_private.today()) >= maximum then
    raise exception 'commercial_active_goal_limit' using errcode = 'PT403';
  end if;
  return new;
end;
$$;

create trigger coach_goal_commercial_limit before insert or update of status on public.coach_goals
  for each row execute function commercial_private.enforce_active_goal_limit();

revoke all on function commercial_private.quota_now(), commercial_private.require_fresh_snapshot(),
  commercial_private.ai_usage_at(uuid, timestamptz), commercial_private.usage_bucket(integer, integer),
  commercial_private.enforce_active_goal_limit() from public, anon, authenticated, service_role;
revoke all on function public.reserve_commercial_ai(uuid, uuid, text, text, text, integer, boolean),
  public.settle_commercial_ai(uuid, uuid, boolean), public.get_commercial_ai_usage(uuid),
  public.reconcile_commercial_ai(integer) from public, anon, authenticated, service_role;
grant execute on function public.reserve_commercial_ai(uuid, uuid, text, text, text, integer, boolean),
  public.settle_commercial_ai(uuid, uuid, boolean), public.get_commercial_ai_usage(uuid),
  public.reconcile_commercial_ai(integer) to service_role;

notify pgrst, 'reload schema';
commit;
