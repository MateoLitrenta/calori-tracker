-- Apply only after the synthetic rehearsal and the target's explicit approval.
-- Existing goals keep their state until their owner requests regularization.
begin;
set local lock_timeout = '5s';

alter table public.coach_goals
  add column activity text,
  add column outcome text,
  add column closed_at timestamptz,
  add column final_registered bigint,
  add column final_observed_days integer,
  add column final_unresolved_entries bigint,
  add column final_percent bigint,
  add column archive_date date generated always as (
    case when status = 'cancelled' then (updated_at at time zone 'America/Argentina/Buenos_Aires')::date else end_date end
  ) stored,
  drop constraint coach_goals_status_check,
  add constraint coach_goals_status_check check (status in ('active', 'cancelled', 'closed')),
  add constraint coach_goals_activity_check check (
    activity is null or (type = 'workout_sessions' and activity in ('gym', 'running', 'football', 'swimming', 'walking'))
  ),
  add constraint coach_goals_snapshot_check check (
    (status in ('active', 'cancelled') and outcome is null and closed_at is null and final_registered is null
      and final_observed_days is null and final_unresolved_entries is null and final_percent is null)
    or
    (status = 'closed' and outcome is not null and closed_at is not null and final_registered is not null
      and final_registered >= 0 and final_observed_days is not null
      and final_observed_days between 0 and (end_date - start_date + 1)
      and final_unresolved_entries is not null and final_unresolved_entries >= 0
      and final_percent is not null and final_percent = round(final_registered * 100.0 / target)
      and ((outcome = 'fulfilled' and final_registered >= target)
        or (outcome = 'not_reached' and final_registered < target and final_unresolved_entries = 0)
        or (outcome = 'insufficient_evidence' and final_registered < target and final_unresolved_entries > 0)))
  );

drop index public.coach_goals_no_duplicate_active;
create unique index coach_goals_no_duplicate_active on public.coach_goals
  (user_id, type, coalesce(activity, ''), start_date, end_date, target, coalesce(step_threshold, 0)) where status = 'active';
create index coach_goals_owner_history on public.coach_goals (user_id, archive_date desc, created_at desc, id desc)
  where status in ('closed', 'cancelled');
create index if not exists workouts_goal_owner_day_idx on public.workouts (user_id, daily_log_id);
grant insert (activity) on public.coach_goals to authenticated;

create schema coach_private;
revoke all on schema coach_private from public, anon, authenticated;
grant usage on schema coach_private to authenticated;

-- The goal calendar uses the application's Argentina day, independent of a
-- caller's session time zone and of the Vercel or PostgreSQL host clock zone.
create function coach_private.today() returns date
language sql stable security invoker set search_path = ''
as $$
  select (pg_catalog.statement_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date;
$$;

-- Match complete normalized labels from the existing Calori activity chips and
-- their aliases. A mixed or unrecognized label is deliberately unclassified.
create function coach_private.workout_goal_activity(label text) returns text
language sql immutable strict security invoker set search_path = ''
as $$
  select case
    when value in ('gimnasio', 'gym', 'pesas', 'musculacion', 'weight training') then 'gym'
    when value in ('correr', 'running', 'run', 'trote', 'trotar') then 'running'
    when value in ('futbol', 'soccer') then 'football'
    when value in ('natacion', 'nadar', 'swimming') then 'swimming'
    when value in ('caminata', 'caminar', 'walking') then 'walking'
  end
  from (
    select pg_catalog.lower(pg_catalog.btrim(pg_catalog.regexp_replace(
      pg_catalog.regexp_replace(normalize(label, NFD), U&'[\0300-\036F]', '', 'g'),
      U&'[\0009-\000D\0020\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]+', ' ', 'g'
    )) collate pg_catalog."C") as value
  ) normalized;
$$;
revoke all on function coach_private.today(), coach_private.workout_goal_activity(text) from public, anon, authenticated;
grant execute on function coach_private.today(), coach_private.workout_goal_activity(text) to authenticated;

create or replace function public.validate_coach_goal_change() returns trigger
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  today date := coach_private.today();
  owner_id uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    -- The count after the lock needs a fresh snapshot across concurrent devices.
    if current_setting('transaction_isolation') not in ('read committed', 'read uncommitted') then
      raise exception 'Goal inserts require read committed isolation' using errcode = '25000';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));
    -- INSERT ... ON CONFLICT DO NOTHING can replay a prior confirmation even
    -- after the period closes. The caller still validates the returned row.
    if exists (select 1 from public.coach_goals where id = new.id and user_id = new.user_id) then
      return new;
    end if;
    if new.start_date < least(pg_catalog.date_trunc('month', today::timestamp)::date, today - 6)
      or new.start_date > today + 31 or new.end_date < today then
      raise exception 'Goal start date outside acceptance window' using errcode = '23514';
    end if;
    if (select count(*) from public.coach_goals where user_id = new.user_id
        and status = 'active' and end_date >= today) >= 8 then
      raise exception 'Too many active goals' using errcode = '23514';
    end if;
    return new;
  end if;

  if old.status <> 'active' or new.id is distinct from old.id or new.user_id is distinct from old.user_id
    or new.type is distinct from old.type or new.activity is distinct from old.activity
    or new.start_date is distinct from old.start_date or new.end_date is distinct from old.end_date
    or new.created_at is distinct from old.created_at then
    raise exception 'Immutable goal fields' using errcode = '23514';
  end if;

  if new.status = 'closed' then
    if owner_id is distinct from old.user_id or old.end_date >= today
      or new.target is distinct from old.target or new.step_threshold is distinct from old.step_threshold then
      raise exception 'Goal cannot be closed with these values' using errcode = '23514';
    end if;
    if old.type = 'step_days' then
      select count(*) filter (where d.steps >= old.step_threshold),
        count(*) filter (where d.steps > 0), count(*) filter (where d.steps < 0)
      into new.final_registered, new.final_observed_days, new.final_unresolved_entries
      from public.daily_logs d
      where d.user_id = owner_id and d.date between old.start_date and old.end_date;
    else
      -- Read every potentially relevant entry owned by the caller. RLS and
      -- the ownership join keep another account's records out of the result.
      with period_workouts as (
        select d.date as log_date,
          d.id is not null and (w.date is null or w.date = d.date) as consistent,
          case when old.activity is not null then coach_private.workout_goal_activity(w.activity_name) end as category
        from public.workouts w
        left join public.daily_logs d on d.id = w.daily_log_id and d.user_id = w.user_id
        where w.user_id = owner_id and (d.date between old.start_date and old.end_date
          or w.date between old.start_date and old.end_date
          or (d.id is null and w.date is null))
      )
      select coalesce(sum(day.matching), 0), count(*) filter (where day.classified),
        coalesce(sum(day.unresolved), 0)
      into new.final_registered, new.final_observed_days, new.final_unresolved_entries
      from (
        select count(*) filter (where consistent and (old.activity is null or category = old.activity)) as matching,
          bool_or(consistent) and (old.activity is null or bool_and(not consistent or category is not null)) as classified,
          count(*) filter (where (old.activity is null or category is null or category = old.activity)
            and (not consistent or (old.activity is not null and category is null))) as unresolved
        from period_workouts
        group by log_date
      ) day;
    end if;
    -- Empty dates affect coverage, not the count of recorded activity.
    -- A verified minimum can establish fulfillment despite unresolved rows.
    -- Query failures propagate so the caller can retry the entire closure.
    new.outcome := case when new.final_registered >= old.target then 'fulfilled'
      when new.final_unresolved_entries > 0 then 'insufficient_evidence' else 'not_reached' end;
    new.final_percent := round(new.final_registered * 100.0 / old.target);
    new.closed_at := pg_catalog.statement_timestamp();
  elsif old.end_date < today then
    raise exception 'An ended goal cannot be modified' using errcode = '23514';
  end if;

  new.version := old.version + 1;
  new.updated_at := pg_catalog.statement_timestamp();
  return new;
end;
$$;
revoke all on function public.validate_coach_goal_change() from public, anon, authenticated;

-- The authenticated role may request finalization but may only write the
-- status. The trigger computes the snapshot with the same role and its RLS.
create function public.regularize_coach_goals() returns integer
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  affected integer;
begin
  if owner_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text, 0));
  update public.coach_goals set status = 'closed'
    where user_id = owner_id and status = 'active' and end_date < coach_private.today();
  get diagnostics affected = row_count;
  return affected;
end;
$$;
revoke all on function public.regularize_coach_goals() from public, anon, authenticated;
grant execute on function public.regularize_coach_goals() to authenticated;

commit;
