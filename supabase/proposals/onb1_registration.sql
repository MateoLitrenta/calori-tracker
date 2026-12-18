-- ONB.1 · Disposable rehearsal only. Requires the profile, Coach and IA.2B schemas.
-- Install BEFORE rehearsing signup. No backfill from editable Auth metadata.
begin;
create schema onb1_private;
revoke all on schema onb1_private from public, anon, authenticated, service_role;

create table onb1_private.registrations (
  owner uuid primary key references auth.users(id) on delete cascade,
  nonce uuid not null unique,
  preferences jsonb,
  accepted_at timestamptz,
  dismissed_at timestamptz,
  check ((accepted_at is null) = (preferences is null)),
  check (dismissed_at is null or accepted_at is not null)
);
alter table onb1_private.registrations enable row level security;
revoke all on onb1_private.registrations from public, anon, authenticated, service_role;

-- A nonce alone never authorizes a write. Bind it once at the creation of
-- the Auth account so existing accounts cannot opt into a stale draft by
-- editing user_metadata. Credentials and the draft stay out of this ticket.
create function onb1_private.bind_signup() returns trigger
language plpgsql security definer set search_path='' as $$
declare n text := new.raw_user_meta_data->>'onb1';
begin
  if n ~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    insert into onb1_private.registrations(owner,nonce) values(new.id,n::uuid)
      on conflict do nothing;
  end if;
  return new;
end $$;
create trigger calori_onb1_signup after insert on auth.users
  for each row execute function onb1_private.bind_signup();

create function onb1_private.selection(v jsonb, options text[], minimum integer)
returns boolean language sql immutable set search_path='' as $$
  select case when jsonb_typeof(v)='array' then
    jsonb_array_length(v) between minimum and cardinality(options)
    and v <@ to_jsonb(options)
    and not exists(select 1 from jsonb_array_elements(v) where jsonb_typeof(value)<>'string')
    and jsonb_array_length(v)=(select count(distinct value) from jsonb_array_elements_text(v))
    else false end
$$;
revoke all on all functions in schema onb1_private from public, anon, authenticated, service_role;

create function public.calori_onboarding_v1(
  p_action text default 'read', p_nonce uuid default null,
  p_answers jsonb default null, p_zone text default 'UTC'
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid := auth.uid();
  r onb1_private.registrations;
  p public.profiles;
  a jsonb := p_answers;
  legacy jsonb := jsonb_build_object('owner',u,'status','legacy','preferences',null);
  username text;
  today date;
  years integer;
  kg numeric;
  desired numeric;
  mode text;
  activity text;
  initial boolean;
begin
  if u is null then raise insufficient_privilege; end if;
  if p_action is null or p_action not in ('read','complete','dismiss') then raise invalid_parameter_value; end if;
  if to_regprocedure('account_deletion_private.check_write(uuid)') is not null then
    perform account_deletion_private.check_write(u);
  end if;

  select * into r from onb1_private.registrations where owner=u for update;
  if not found then return legacy; end if;
  if p_action in ('complete','dismiss') and p_nonce is distinct from r.nonce then raise insufficient_privilege; end if;
  if r.accepted_at is null then
    select coalesce(split_part(nullif(email,''),'@',1),'Usuario') into username from auth.users where id=u;
    select * into p from public.profiles where id=u and user_id=u for update;
    -- Only accept a missing profile or the unchanged seed from fetchUserData.
    initial := p.id is null or (p.onboarding_completed is false and p.name=username
      and p.age=25 and p.gender='Masculino' and p.height_cm=170 and p.weight_kg=70
      and p.goal='Mantenimiento' and p.activity_level='Sedentario' and p.avatar_path is null);
    perform pg_advisory_xact_lock(hashtextextended('targets:' || u,0));
    if initial is not true
      or exists(select 1 from public.daily_logs where user_id=u)
      or exists(select 1 from public.coach_goals where user_id=u)
      or exists(select 1 from ia2b_private.target_history where owner=u) then
      return legacy;
    end if;
    if p_action<>'complete' then
      return jsonb_build_object('owner',u,'status','pending','nonce',r.nonce,'preferences',null);
    end if;

    if jsonb_typeof(a) is distinct from 'object' or length(a::text)>4096
      or not a ?& array['goal','name','sex','birth','height','weight','activity','frequency',
                        'sports','diet','extras','barriers','pace','coach','reminders','consent']
      or a - array['goal','name','sex','birth','height','weight','target','activity','frequency',
                   'sports','diet','extras','barriers','pace','coach','reminders','consent'] <> '{}'::jsonb
      or a->'consent' is distinct from 'true'::jsonb
      or jsonb_typeof(a->'reminders')<>'boolean'
      or jsonb_typeof(a->'name')<>'string' or length(a->>'name') not between 1 and 48
      or a->>'name' ~ '[<>[:cntrl:]]' or a->>'name' !~ '[^[:space:]]'
      or coalesce(a->>'sex','') not in ('Masculino','Femenino')
      or coalesce(a->>'goal','') not in ('lose','gain','maintain','habits')
      or coalesce(a->>'activity','') not in ('low','light','moderate','high')
      or coalesce(a->>'frequency','') not in ('none','few','regular','often')
      or coalesce(a->>'diet','') not in ('omnivore','vegetarian','vegan','mediterranean','other','any')
      or coalesce(a->>'pace','') not in ('gentle','steady','structured')
      or not onb1_private.selection(a->'sports',array['gym','football','running','walking','cycling','swimming','tennis','padel','other','none'],1)
      or (a->>'frequency'='none') is distinct from (a->'sports'='["none"]'::jsonb)
      or (a->>'frequency'<>'none' and a->'sports' ? 'none')
      or not onb1_private.selection(a->'extras',array['plant','quick','homemade','budget'],0)
      or not onb1_private.selection(a->'barriers',array['consistency','food','portion','time','goals','progress'],1)
      or not onb1_private.selection(a->'coach',array['motivate','food','progress','training','goals'],1)
      or jsonb_typeof(a->'height')<>'number' or jsonb_typeof(a->'weight')<>'number'
      or coalesce(a->>'birth','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or not exists(select 1 from pg_timezone_names where name=p_zone) then
      raise invalid_parameter_value;
    end if;
    today := (clock_timestamp() at time zone p_zone)::date;
    begin
      years := extract(year from age(today,(a->>'birth')::date));
    exception when datetime_field_overflow or invalid_datetime_format then
      raise invalid_parameter_value;
    end;
    kg := (a->>'weight')::numeric;
    if years not between 18 and 120 or (a->>'height')::numeric not between 90 and 240
      or (a->>'height')::numeric<>trunc((a->>'height')::numeric)
      or kg not between 25 and 300 or kg<>round(kg,1) then raise invalid_parameter_value; end if;
    if a->>'goal' in ('lose','gain') then
      if jsonb_typeof(a->'target') is distinct from 'number' then raise invalid_parameter_value; end if;
      desired := (a->>'target')::numeric;
      if desired not between 25 and 300 or desired<>round(desired,1)
        or (a->>'goal'='lose' and desired>=kg) or (a->>'goal'='gain' and desired<=kg)
      then raise invalid_parameter_value; end if;
    elsif a ? 'target' then raise invalid_parameter_value;
    end if;

    mode := case a->>'goal' when 'lose' then 'Déficit' when 'gain' then 'Superávit' else 'Mantenimiento' end;
    activity := case a->>'activity' when 'low' then 'Sedentario' when 'light' then 'Moderado' else 'Activo' end;
    if p.id is null then
      insert into public.profiles(id,user_id,name,age,gender,height_cm,weight_kg,goal,activity_level,onboarding_completed)
        values(u,u,trim(a->>'name'),years,a->>'sex',(a->>'height')::numeric,kg,mode,activity,true)
        on conflict do nothing;
      if not found then raise exception 'Refresh profile' using errcode='PT409'; end if;
    else
      update public.profiles set name=trim(a->>'name'),age=years,gender=a->>'sex',
        height_cm=(a->>'height')::numeric,weight_kg=kg,goal=mode,activity_level=activity,
        onboarding_completed=true where id=u and user_id=u;
    end if;
    if desired is not null then
      -- A change of the seed's mode creates an IA.2B revision within this
      -- transaction. It is the initial revision, not a historical user edit.
      update ia2b_private.target_history set settings=jsonb_build_object('weight',desired),
        effective_day=today,zone=p_zone,prior_goal=null where owner=u and revision=1;
      if not found then
        perform public.calori_targets_v1(0,jsonb_build_object('weight',desired),p_zone,today);
      end if;
    end if;
    update onb1_private.registrations set accepted_at=clock_timestamp(),
      preferences=a - array['name','sex','birth','height','weight','consent']
      where owner=u returning * into r;
  elsif p_action='dismiss' and r.dismissed_at is null then
    update onb1_private.registrations set dismissed_at=clock_timestamp()
      where owner=u returning * into r;
  end if;
  return jsonb_build_object('owner',u,'status',case when r.dismissed_at is null then 'paywall' else 'done' end,
                            'preferences',r.preferences) ||
    case when r.dismissed_at is null then jsonb_build_object('nonce',r.nonce) else '{}'::jsonb end;
end $$;
revoke all on function public.calori_onboarding_v1(text,uuid,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.calori_onboarding_v1(text,uuid,jsonb,text) to authenticated;
commit;
