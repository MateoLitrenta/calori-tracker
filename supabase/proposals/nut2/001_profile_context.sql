-- NUT.2 · local disposable rehearsal only, after IA.2B, IA.2C and ONB.1.
-- No backfill. Only changes from installation onward can be dated.
begin;
alter table ia2b_private.target_history add column prior_profile jsonb;

-- Keep access for older accounts. Check age when an account is first
-- marked complete, including the legacy short-form update path.
create function ia2b_private.check_initial_age() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.onboarding_completed and (tg_op='INSERT' or old.onboarding_completed is not true)
    and (new.age between 18 and 120) is not true then raise invalid_parameter_value; end if;
  return new;
end $$;
revoke all on function ia2b_private.check_initial_age() from public,anon,authenticated;
create trigger nut2_initial_age before insert or update of onboarding_completed on public.profiles
  for each row execute function ia2b_private.check_initial_age();

create or replace function ia2b_private.track_mode() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  previous ia2b_private.target_history;
  zone_name text;
begin
  if old.user_id is distinct from new.user_id then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended('targets:' || old.user_id,0));
  select * into previous from ia2b_private.target_history where owner=old.user_id order by revision desc limit 1;
  -- The ONB seed is not a historical body measurement.
  if old.onboarding_completed is false and new.onboarding_completed and previous.owner is null
     and not exists(select 1 from public.daily_logs where user_id=old.user_id) then return new; end if;
  zone_name := coalesce(nullif(current_setting('calori.profile_zone',true),''),previous.zone,'America/Argentina/Buenos_Aires');
  if previous.effective_day > (clock_timestamp() at time zone zone_name)::date then
    raise exception 'Target calendar conflict' using errcode='PT409';
  end if;
  insert into ia2b_private.target_history(owner,revision,effective_day,settings,zone,prior_goal,prior_profile)
    values(old.user_id,coalesce(previous.revision,0)+1,
      greatest(previous.effective_day,(clock_timestamp() at time zone zone_name)::date),
      coalesce(previous.settings,'{}'::jsonb),zone_name,
      case when old.goal is distinct from new.goal then old.goal end,
      jsonb_build_object('age',old.age,'sex',old.gender,'height',old.height_cm,'weight',old.weight_kg,'goal',old.goal));
  return new;
end $$;
create or replace trigger ia2b_profile_mode after update of goal,age,gender,height_cm,weight_kg on public.profiles
  for each row when ((old.goal,old.age,old.gender,old.height_cm,old.weight_kg)
   is distinct from (new.goal,new.age,new.gender,new.height_cm,new.weight_kg))
  execute function ia2b_private.track_mode();

create or replace function public.calori_targets_v1(p_expected integer default null,
  p_values jsonb default null, p_zone text default null, p_day date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  last_row ia2b_private.target_history;
  k text; v jsonb; upper_bound numeric;
  metrics public.profiles;
  kg numeric; desired numeric; proposed numeric; resting numeric;
  new_kcal boolean; new_weight boolean; initial_preference boolean := false;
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
    -- Preserve older values on unrelated edits. An initial ONB weight-only
    -- preference does not authorize a calorie recommendation.
    new_kcal := p_values ? 'calories' and p_values->'calories' is distinct from last_row.settings->'calories';
    new_weight := p_values ? 'weight' and p_values->'weight' is distinct from last_row.settings->'weight';
    if p_expected=0 and new_weight and p_values-'weight'='{}'::jsonb
        and to_regclass('onb1_private.registrations') is not null then
      select exists(select 1 from onb1_private.registrations where owner=actor and accepted_at is null)
        into initial_preference;
    end if;
    if (new_kcal or new_weight) and not initial_preference then
      select * into strict metrics from public.profiles where user_id=actor;
      select coalesce((select weight from public.daily_logs
        where user_id=actor and date<=p_day and weight>0 order by date desc limit 1),metrics.weight_kg) into kg;
      desired := (p_values->>'weight')::numeric;
      if (metrics.age between 19 and 78 and metrics.gender in ('Masculino','Femenino')
          and metrics.height_cm between 90 and 240 and kg between 25 and 300
          and kg*10000 >= 18.5*metrics.height_cm^2 and kg*10000 < 40*metrics.height_cm^2
          and (desired is null or (desired between 25 and 300 and desired*10000 >= 18.5*metrics.height_cm^2
            and desired*10000 < 40*metrics.height_cm^2))) is not true then
        raise invalid_parameter_value;
      end if;
      if new_kcal then
        proposed := (p_values->>'calories')::numeric;
        resting := round(10*kg + 6.25*metrics.height_cm - 5*metrics.age
          + case when metrics.gender='Masculino' then 5 else -161 end);
        if proposed<=1200 or proposed>=2.5*resting then raise invalid_parameter_value; end if;
      end if;
    end if;
    insert into ia2b_private.target_history(owner,revision,effective_day,settings,zone)
      values(actor,p_expected+1,p_day,p_values,p_zone);
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('version',revision,'day',effective_day,
    'values',settings,'priorGoal',prior_goal,'priorProfile',prior_profile) ||
    case when revision=(select max(revision) from ia2b_private.target_history where owner=actor) then
      jsonb_build_object('currentProfile',(select jsonb_build_object('age',age,'sex',gender,
        'height',height_cm,'weight',weight_kg,'goal',goal) from public.profiles where user_id=actor))
    else '{}'::jsonb end order by revision desc),'[]'::jsonb)
    from ia2b_private.target_history where owner=actor);
end $$;
revoke all on function public.calori_targets_v1(integer,jsonb,text,date) from public, anon;
grant execute on function public.calori_targets_v1(integer,jsonb,text,date) to authenticated;

-- Same RLS gate as the existing profile editor. Lock the row before
-- comparing the old context. Date and publish the edit atomically.
create function public.calori_update_profile_v1(p_expected jsonb,p_profile jsonb,p_zone text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := auth.uid();
  p public.profiles;
begin
  if actor is null then raise insufficient_privilege; end if;
  if not exists(select 1 from pg_timezone_names where name=p_zone)
    or (p_profile ?& array['name','age','sex','height','weight','goal','activity']
      and length(trim(p_profile->>'name'))>0 and (p_profile->>'age')::integer between 18 and 120
      and p_profile->>'sex' in ('Masculino','Femenino') and (p_profile->>'height')::numeric between 50 and 250
      and (p_profile->>'weight')::numeric between 20 and 300
      and p_profile->>'goal' in ('Déficit','Mantenimiento','Superávit')
      and p_profile->>'activity' in ('Sedentario','Moderado','Activo')) is not true then
    raise invalid_parameter_value;
  end if;
  select * into strict p from public.profiles where id=actor and user_id=actor for update;
  if p_expected is distinct from jsonb_build_object('age',p.age,'sex',p.gender,'height',p.height_cm,
      'weight',p.weight_kg,'goal',p.goal) then raise exception 'Refresh profile' using errcode='PT409'; end if;
  perform set_config('calori.profile_zone',p_zone,true);
  update public.profiles set name=p_profile->>'name',age=(p_profile->>'age')::integer,gender=p_profile->>'sex',
    height_cm=(p_profile->>'height')::numeric,weight_kg=(p_profile->>'weight')::numeric,
    goal=p_profile->>'goal',activity_level=p_profile->>'activity' where id=actor and user_id=actor;
  if not found then raise insufficient_privilege; end if;
  return public.calori_targets_v1();
end $$;
revoke all on function public.calori_update_profile_v1(jsonb,jsonb,text) from public, anon, service_role;
grant execute on function public.calori_update_profile_v1(jsonb,jsonb,text) to authenticated;
commit;
