-- Additive proposal. Apply only after separate environment approval.
begin;
set local lock_timeout = '5s';
create schema if not exists ux2c_private;
revoke all on schema ux2c_private from public, anon, authenticated, service_role;

create table if not exists ux2c_private.revisions (
  owner uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0)
);
create table if not exists ux2c_private.favorites (
  owner uuid not null references ux2c_private.revisions(owner) on delete cascade,
  id uuid not null default gen_random_uuid(),
  template jsonb not null,
  changed_at timestamptz not null default clock_timestamp(),
  primary key(owner,id)
);
alter table ux2c_private.revisions enable row level security;
alter table ux2c_private.favorites enable row level security;
revoke all on ux2c_private.revisions, ux2c_private.favorites from public, anon, authenticated, service_role;

-- No direct client grants. Only this owner-scoped operation can read/write.
create or replace function public.calori_workout_favorites_v1(
  p_expected bigint default null, p_id uuid default null, p_template jsonb default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  rev bigint;
  k text;
  v jsonb;
  meta jsonb;
  n numeric;
begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode='28000'; end if;
  if p_id is not null or p_template is not null then
    if p_expected is null then raise exception 'REVISION_REQUIRED' using errcode='22023'; end if;
    insert into ux2c_private.revisions(owner) values(uid) on conflict do nothing;
    select revision into rev from ux2c_private.revisions where owner=uid for update;
    if p_expected <> rev then raise exception 'STALE_FAVORITES' using errcode='40001'; end if;
    if p_template is not null then
      meta := p_template->'meta';
      if jsonb_typeof(p_template) <> 'object'
        or not p_template ?& array['activity','duration','calories','distance','pace','meta']
        or p_template - array['activity','duration','calories','distance','pace','meta'] <> '{}'::jsonb
        or jsonb_typeof(p_template->'activity') <> 'string' or btrim(p_template->>'activity') = ''
        or length(p_template->>'activity') > 10000
        or jsonb_typeof(p_template->'pace') not in ('string','null') or length(p_template->>'pace')>1000
        or not (jsonb_typeof(meta)='object' and meta ?& array['intensity','source','category']
    and meta-array['intensity','source','category']='{}'::jsonb
    and (meta->>'intensity' is null or meta->>'intensity' in ('low','moderate','high'))
    and (meta->>'source' is null or (meta->>'source' in ('external','estimated','manual') and p_template->>'calories' is not null))
    and (meta->>'category' is null or meta->>'category' in ('Gimnasio','Fútbol','Correr','Natación','Caminata')))
      then raise exception 'INVALID_TEMPLATE' using errcode='22023'; end if;
      foreach k in array array['calories','duration','distance'] loop
        v := p_template->k;
        if v='null'::jsonb then continue; end if;
        if jsonb_typeof(v)<>'number' then raise exception 'INVALID_NUMBER' using errcode='22023'; end if;
        n := v::text::numeric;
        if n<0 or n>2147483647 or (k<>'distance' and n<>trunc(n))
        then raise exception 'INVALID_QUANTITY' using errcode='22023'; end if;
      end loop;
      if exists(select from ux2c_private.favorites where owner=uid and template=p_template and id is distinct from p_id)
      then raise exception 'ALREADY_FAVORITE' using errcode='23505'; end if;
    end if;
    if p_id is null then
      insert into ux2c_private.favorites(owner,template) values(uid,p_template);
    elsif p_template is null then
      delete from ux2c_private.favorites where owner=uid and id=p_id;
    else
      update ux2c_private.favorites set template=p_template, changed_at=clock_timestamp() where owner=uid and id=p_id;
    end if;
    if not found then raise exception 'STALE_FAVORITES' using errcode='40001'; end if;
    update ux2c_private.revisions set revision=revision+1 where owner=uid;
  elsif p_expected is not null then
    raise exception 'INVALID_OPERATION' using errcode='22023';
  end if;
  -- One statement snapshot: list and revision can never come from different commits.
  return jsonb_build_object('revision',coalesce((select revision from ux2c_private.revisions where owner=uid),0),
    'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'template',template) order by changed_at desc,id)
      from ux2c_private.favorites where owner=uid),'[]'::jsonb));
end;
$$;
revoke all on function public.calori_workout_favorites_v1(bigint,uuid,jsonb) from public,anon,service_role;
grant execute on function public.calori_workout_favorites_v1(bigint,uuid,jsonb) to authenticated;
-- NULL preserves unclassified historical entries. No reconstruction from notes.
alter table public.workouts add column if not exists workout_meta jsonb;
alter table public.workouts drop constraint if exists valid_workout_meta;
alter table public.workouts add constraint valid_workout_meta check (
  workout_meta is null or (jsonb_typeof(workout_meta)='object' and workout_meta ?& array['intensity','source','category']
    and workout_meta-array['intensity','source','category']='{}'::jsonb
    and (workout_meta->>'intensity' is null or workout_meta->>'intensity' in ('low','moderate','high'))
    and (workout_meta->>'source' is null or (workout_meta->>'source' in ('external','estimated','manual') and calories_burned is not null))
    and (workout_meta->>'category' is null or workout_meta->>'category' in ('Gimnasio','Fútbol','Correr','Natación','Caminata')))
);

-- Extend only the NUT.2 allowlist and the two writes. Preserve the installed
-- version guards, full payload hash, idempotency, grants and function owners.
do $patch$
declare
  validator text := pg_get_functiondef('calori_records_private.validate_day_005(jsonb)'::regprocedure);
  writer text := pg_get_functiondef('public.calori_save_daily_record_v1(uuid,date,bigint,uuid,jsonb)'::regprocedure);
begin
  if strpos(writer,'calori_estimates_v1_writer')=0 then raise exception 'NUT2_REQUIRED'; end if;
  if strpos(writer,'ux2c_meta_writer')>0 and strpos(validator,'''workout_meta''')>0 then return; end if;
  if strpos(validator,$a$'distance_km','pace_str']$a$)=0
    or strpos(writer,'pace_str=workout.pace_str where id=workout.id')=0
    or strpos(writer,'distance_km,pace_str)')=0
    or strpos(writer,'workout.distance_km,workout.pace_str);')=0
    or strpos(writer,'workout_meta')>0 or strpos(validator,'workout_meta')>0
  then raise exception 'UNEXPECTED_RECORD_WRITER'; end if;
  execute replace(validator,$a$'distance_km','pace_str']$a$,$a$'distance_km','pace_str','workout_meta']$a$);
  writer := replace(writer,'pace_str=workout.pace_str where id=workout.id',$a$pace_str=workout.pace_str,
    -- ux2c_meta_writer. Legacy clients cannot silently transfer stale estimates.
    workout_meta=case when item ? 'workout_meta' then workout.workout_meta
      when (workouts.activity_name,workouts.duration_min,workouts.calories_burned,workouts.distance_km,workouts.pace_str,workouts.workout_details)
        is distinct from (workout.activity_name,workout.duration_min,workout.calories_burned,workout.distance_km,workout.pace_str,workout.workout_details)
        then null else workouts.workout_meta end where id=workout.id$a$);
  writer := replace(writer,'distance_km,pace_str)','distance_km,pace_str,workout_meta)');
  execute replace(writer,'workout.distance_km,workout.pace_str);','workout.distance_km,workout.pace_str,workout.workout_meta);');
end;
$patch$;
notify pgrst, 'reload schema';
commit;
