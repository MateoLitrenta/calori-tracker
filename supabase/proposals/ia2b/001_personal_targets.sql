-- Standalone local rehearsal only.
begin;
create schema ia2b_private;
revoke all on schema ia2b_private from public, anon, authenticated;
create table ia2b_private.target_history (
  owner uuid not null references auth.users(id) on delete cascade,
  revision integer not null check (revision > 0),
  effective_day date not null,
  created_at timestamptz not null default clock_timestamp(),
  settings jsonb not null,
  zone text not null, prior_goal text,
  primary key(owner,revision)
);
alter table ia2b_private.target_history enable row level security;
revoke all on ia2b_private.target_history from public, anon, authenticated;

-- Carry forward the manual overlay on a change to the original profile mode.
-- Before the first local-zone preference, use the existing sports goal calendar.
create function ia2b_private.track_mode() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  previous ia2b_private.target_history;
  zone_name text;
begin
  if old.user_id is distinct from new.user_id then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended('targets:' || old.user_id,0));
  select * into previous from ia2b_private.target_history where owner=old.user_id order by revision desc limit 1;
  zone_name := coalesce(previous.zone,'America/Argentina/Buenos_Aires');
  insert into ia2b_private.target_history(owner,revision,effective_day,settings,zone,prior_goal)
    values(old.user_id,coalesce(previous.revision,0)+1,
      greatest(previous.effective_day,(clock_timestamp() at time zone zone_name)::date),
      coalesce(previous.settings,'{}'::jsonb),zone_name,old.goal);
  return new;
end $$;
revoke all on function ia2b_private.track_mode() from public, anon, authenticated;
create trigger ia2b_profile_mode after update of goal on public.profiles
  for each row when (old.goal is distinct from new.goal)
  execute function ia2b_private.track_mode();

create function public.calori_targets_v1(p_expected integer default null,
  p_values jsonb default null, p_zone text default null, p_day date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  last_row ia2b_private.target_history;
  k text; v jsonb; upper_bound numeric;
begin
  if actor is null then raise insufficient_privilege; end if;
  if p_expected is not null or p_values is not null then
    if p_expected is null or jsonb_typeof(p_values) is distinct from 'object'
       or pg_column_size(p_values) > 2048 or p_zone is null
       or not exists (select 1 from pg_timezone_names where name=p_zone) then
      raise invalid_parameter_value;
    end if;
    perform pg_advisory_xact_lock(hashtextextended('targets:' || actor,0));
    select * into last_row from ia2b_private.target_history where owner=actor order by revision desc limit 1;
    if p_expected <> coalesce(last_row.revision,0) or p_day < last_row.effective_day
       or p_day is distinct from (clock_timestamp() at time zone p_zone)::date then
      raise exception 'Refresh targets' using errcode='PT409';
    end if;
    for k,v in select * from jsonb_each(p_values) loop
      upper_bound := case k when 'calories' then 100000 when 'water' then 100000
        when 'weight' then 1000 when 'steps' then 1000000
        when 'proteinG' then 10000 when 'carbsG' then 10000 when 'fatG' then 10000 end;
      if upper_bound is null or jsonb_typeof(v) <> 'number' then raise invalid_parameter_value; end if;
      if v::numeric <= 0 or v::numeric > upper_bound or
         v::numeric <> round(v::numeric,case when k in ('calories','steps','water') then 0 else 1 end)
        then raise invalid_parameter_value; end if;
    end loop;
    insert into ia2b_private.target_history(owner,revision,effective_day,settings,zone)
      values(actor,p_expected+1,p_day,p_values,p_zone);
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('version',revision,'day',effective_day,
    'values',settings,'priorGoal',prior_goal) order by revision desc),'[]'::jsonb)
    from ia2b_private.target_history where owner=actor);
end $$;
revoke all on function public.calori_targets_v1(integer,jsonb,text,date) from public, anon;
grant execute on function public.calori_targets_v1(integer,jsonb,text,date) to authenticated;
commit;
