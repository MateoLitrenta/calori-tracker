\set ON_ERROR_STOP on
-- NUT.2. LOCAL PROPOSAL ONLY, after 005. No backfill or inference from meal names.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_advisory_xact_lock(18072026,92001);

do $$ begin
 if not exists(select 1 from pg_catalog.pg_proc
  where oid=to_regprocedure('calori_records_private.validate_day(jsonb)')
    and strpos(prosrc,'calori_meal_macros_v1_validator')>0) then
   raise exception 'Requires 005_meal_macronutrients';
 end if;
end $$;
alter table public.meals add column estimated_macros text[]
 check (estimated_macros <@ array['proteinG','carbsG','fatG']
  and cardinality(estimated_macros)<=3
  and array_position(estimated_macros,null) is null
  and (not 'proteinG'=any(estimated_macros) or protein_g is not null)
  and (not 'carbsG'=any(estimated_macros) or carbs_g is not null)
  and (not 'fatG'=any(estimated_macros) or fat_g is not null));

-- Preserve 005's allowlist, consistency checks and grants. Only the validation
-- copy is projected. The receipt still hashes the entire original request.
alter function calori_records_private.validate_day(jsonb) rename to validate_day_005;
create function calori_records_private.validate_day(p_day jsonb) returns void
language plpgsql set search_path='' as $$
declare item jsonb; flags jsonb; plain jsonb;
begin
 -- calori_meal_macros_v1_validator calori_estimates_v1_validator
 if jsonb_typeof(p_day->'meals') is distinct from 'array' then
   raise exception 'INVALID_RECORD_PAYLOAD' using errcode='22023';
 end if;
 select coalesce(jsonb_agg(value-'estimated_macros'),'[]'::jsonb) into plain
 from jsonb_array_elements(p_day->'meals');
 perform calori_records_private.validate_day_005(jsonb_set(p_day,'{meals}',plain));
 for item in select value from jsonb_array_elements(p_day->'meals') where value ? 'estimated_macros' loop
  if not exists(select 1 from pg_catalog.pg_proc
    where oid=to_regprocedure('public.calori_save_daily_record_v1(uuid,date,bigint,uuid,jsonb)')
     and strpos(prosrc,'calori_estimates_v1_writer')>0) then
   raise exception 'MEAL_MACRO_WRITE_UNAVAILABLE' using errcode='PT503';
  end if;
  flags:=item->'estimated_macros';
  if jsonb_typeof(flags)<>'array' or jsonb_array_length(flags)>3
    or (select count(*)<>count(distinct value) from jsonb_array_elements(flags))
    or exists(select 1 from jsonb_array_elements_text(flags) k
      where jsonb_typeof(item->(case k when 'proteinG' then 'protein_g' when 'carbsG' then 'carbs_g'
        when 'fatG' then 'fat_g' end)) is distinct from 'number') then
    raise exception 'INVALID_RECORD_PAYLOAD' using errcode='22023';
  end if;
 end loop;
exception when data_exception then raise exception 'INVALID_RECORD_PAYLOAD' using errcode='22023';
end;
$$;
grant create on schema calori_records_private to calori_record_writer;
alter function calori_records_private.validate_day(jsonb) owner to calori_record_writer;
revoke create on schema calori_records_private from calori_record_writer;
revoke all on function calori_records_private.validate_day(jsonb) from public,anon,authenticated;

-- 005 writer and snapshot with additive changes only. Keep full-payload
-- idempotence, the original owner lock, and a single update per meal.
create or replace function public.calori_save_daily_record_v1(p_operation_id uuid,p_date date,p_expected_version bigint,p_generation uuid,p_day jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner_id uuid;g uuid;next_g uuid;h bytea;prior calori_records_private.record_operations;
 d public.daily_logs;item jsonb;meal public.meals;workout public.workouts;existing_day uuid;existing_date date;r jsonb;
begin
 -- calori_meal_macros_v1_writer calori_estimates_v1_writer
 if p_operation_id is null or p_generation is null or p_date is null or not isfinite(p_date) or p_expected_version<=0 then
  raise exception 'INVALID_RECORD_REQUEST' using errcode='22023';
 end if;
 owner_id:=calori_records_private.lock_owner();
 h:=sha256(convert_to(jsonb_build_object('kind','save','generation',p_generation,'date',p_date,'expected_version',p_expected_version,'day',p_day)::text,'UTF8'));
 select * into prior from calori_records_private.record_operations where user_id=owner_id and operation_id=p_operation_id;
 if found then
  if prior.request_hash<>h then raise exception 'OPERATION_ID_REUSED' using errcode='22023'; end if;
  return prior.result;
 end if;
 perform calori_records_private.assert_write_mode();
 select generation into strict g from calori_records_private.owner_state where user_id=owner_id;
 if g<>p_generation then raise exception 'RECORD_CONFLICT' using errcode='PT409'; end if;
 select * into d from public.daily_logs where user_id=owner_id and date=p_date for update;
 if (found and d.version is distinct from p_expected_version) or (not found and p_expected_version is not null) then
  raise exception 'RECORD_CONFLICT' using errcode='PT409';
 end if;
 perform calori_records_private.validate_day(p_day);
 if not exists(select 1 from public.profiles where id=owner_id and user_id=owner_id) then raise exception 'PROFILE_REQUIRED' using errcode='22023'; end if;
 if d.id is null then
  insert into public.daily_logs(id,user_id,profile_id,date,steps,water_ml,weight,version)
  values(gen_random_uuid(),owner_id,owner_id,p_date,(p_day->>'steps')::integer,(p_day->>'water_ml')::integer,(p_day->>'weight')::numeric,nextval('calori_records_private.record_versions')) returning * into d;
 else
  update public.daily_logs set steps=(p_day->>'steps')::integer,water_ml=(p_day->>'water_ml')::integer,
   weight=(p_day->>'weight')::numeric,version=nextval('calori_records_private.record_versions')
   where id=d.id and user_id=owner_id returning * into d;
  if not found then raise exception 'RECORD_CONFLICT' using errcode='PT409'; end if;
 end if;
 for item in select value from jsonb_array_elements(p_day->'meals') loop
  begin meal:=jsonb_populate_record(null::public.meals,item);exception when data_exception then raise exception 'INVALID_MEAL_VALUE' using errcode='22023';end;
  if meal.id is null then raise exception 'INVALID_MEAL_ID' using errcode='22023'; end if;
  if meal.photo_path is not null and (left(meal.photo_path,length(owner_id::text)+1)<>owner_id::text||'/'
   or meal.photo_path~'(^|/)\.\.?(/|$)' or meal.photo_path~'//|\\'
   or not exists(select 1 from storage.objects where bucket_id='meal-photos' and name=meal.photo_path)) then
   raise exception 'INVALID_MEAL_PHOTO' using errcode='22023';
  end if;
  select daily_log_id,date into existing_day,existing_date from public.meals where id=meal.id and user_id=owner_id for update;
  if found then
   if existing_day<>d.id then raise exception 'RECORD_CONFLICT' using errcode='PT409'; end if;
   -- An older client may update this meal without knowing about these columns.
   update public.meals as stored set description=meal.description,meal_type=meal.meal_type,calories=meal.calories,
    time_str=meal.time_str,meal_details=meal.meal_details,photo_path=meal.photo_path,
    protein_g=case when item ? 'protein_g' then meal.protein_g else stored.protein_g end,
    carbs_g=case when item ? 'carbs_g' then meal.carbs_g else stored.carbs_g end,
    fat_g=case when item ? 'fat_g' then meal.fat_g else stored.fat_g end,
    estimated_macros=case when item ? 'estimated_macros' then meal.estimated_macros
     when stored.estimated_macros is null then null
     -- Older clients do not send provenance. A change in one amount invalidates
     -- only its own flag. Editing water or another meal retains all flags.
     else array(select k from unnest(stored.estimated_macros) k
       where case k
        when 'proteinG' then not (item ? 'protein_g') or meal.protein_g is not distinct from stored.protein_g
        when 'carbsG' then not (item ? 'carbs_g') or meal.carbs_g is not distinct from stored.carbs_g
        when 'fatG' then not (item ? 'fat_g') or meal.fat_g is not distinct from stored.fat_g
       end) end
    where stored.id=meal.id and stored.user_id=owner_id;
  else
   begin
    insert into public.meals(id,user_id,daily_log_id,date,description,meal_type,calories,time_str,meal_details,photo_path,
     protein_g,carbs_g,fat_g,estimated_macros)
    values(meal.id,owner_id,d.id,p_date,meal.description,meal.meal_type,meal.calories,meal.time_str,meal.meal_details,meal.photo_path,
     meal.protein_g,meal.carbs_g,meal.fat_g,meal.estimated_macros);
   exception when unique_violation then raise exception 'RECORD_CONFLICT' using errcode='PT409'; end;
  end if;
 end loop;
 delete from public.meals where daily_log_id=d.id and user_id=owner_id and id not in(select (value->>'id')::uuid from jsonb_array_elements(p_day->'meals'));
 for item in select value from jsonb_array_elements(p_day->'workouts') loop
  begin workout:=jsonb_populate_record(null::public.workouts,item);exception when data_exception then raise exception 'INVALID_WORKOUT_VALUE' using errcode='22023';end;
  if workout.id is null then raise exception 'INVALID_WORKOUT_ID' using errcode='22023'; end if;
  select daily_log_id,date into existing_day,existing_date from public.workouts where id=workout.id and user_id=owner_id for update;
  if found then
   if existing_day<>d.id then raise exception 'RECORD_CONFLICT' using errcode='PT409'; end if;
   update public.workouts set activity_name=workout.activity_name,duration_min=workout.duration_min,calories_burned=workout.calories_burned,
    workout_details=workout.workout_details,time_str=workout.time_str,distance_km=workout.distance_km,pace_str=workout.pace_str where id=workout.id and user_id=owner_id;
  else
   begin
    insert into public.workouts(id,user_id,daily_log_id,date,activity_name,duration_min,calories_burned,workout_details,time_str,distance_km,pace_str)
    values(workout.id,owner_id,d.id,p_date,workout.activity_name,workout.duration_min,workout.calories_burned,workout.workout_details,workout.time_str,workout.distance_km,workout.pace_str);
   exception when unique_violation then raise exception 'RECORD_CONFLICT' using errcode='PT409'; end;
  end if;
 end loop;
 delete from public.workouts where daily_log_id=d.id and user_id=owner_id and id not in(select (value->>'id')::uuid from jsonb_array_elements(p_day->'workouts'));
 next_g:=gen_random_uuid();
 update calori_records_private.owner_state set generation=next_g where user_id=owner_id;
 r:=jsonb_build_object('operation_id',p_operation_id,'day_id',d.id,'version',d.version::text,'generation',next_g);
 insert into calori_records_private.record_operations(user_id,operation_id,request_hash,result) values(owner_id,p_operation_id,h,r);
 return r;
end;
$$;

-- Keep the existing read shape and advertise the write contract only when the
-- columns, validator and writer agree. In particular, a partial rollback can
-- retain and expose stored grams without allowing new writes of grams.
create or replace function public.calori_record_snapshot_v1() returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner_id uuid;g uuid;m text;records jsonb;macro_contract boolean;
begin
 owner_id:=calori_records_private.lock_owner();
 select generation into strict g from calori_records_private.owner_state where user_id=owner_id;
 select mode into strict m from calori_records_private.protocol_config where singleton;
 select coalesce(jsonb_agg(to_jsonb(d)||jsonb_build_object('version',d.version::text,
  'meals',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) from public.meals x where x.daily_log_id=d.id and x.user_id=owner_id),
  'workouts',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) from public.workouts x where x.daily_log_id=d.id and x.user_id=owner_id)) order by d.date,d.id),'[]'::jsonb)
 into records from public.daily_logs d where d.user_id=owner_id;
 select m='atomic'
  and (select count(*)=3 from pg_catalog.pg_attribute where attrelid='public.meals'::regclass
    and attname in ('protein_g','carbs_g','fat_g') and atttypid='pg_catalog.numeric'::regtype and not attisdropped)
  and exists(select 1 from pg_catalog.pg_proc where oid=to_regprocedure('calori_records_private.validate_day(jsonb)')
    and strpos(prosrc,'calori_meal_macros_v1_validator')>0)
  and exists(select 1 from pg_catalog.pg_proc where oid=to_regprocedure('public.calori_save_daily_record_v1(uuid,date,bigint,uuid,jsonb)')
    and strpos(prosrc,'calori_meal_macros_v1_writer')>0)
 into macro_contract;
 return jsonb_build_object('protocol',m,'generation',g,'records',records,'mealMacrosWritable',macro_contract,
  'estimatedMacrosWritable',macro_contract
   and exists(select 1 from pg_catalog.pg_attribute where attrelid='public.meals'::regclass
    and attname='estimated_macros' and atttypid='pg_catalog.text[]'::regtype and not attisdropped)
   and exists(select 1 from pg_catalog.pg_proc where oid=to_regprocedure('calori_records_private.validate_day(jsonb)')
    and strpos(prosrc,'calori_estimates_v1_validator')>0)
   and exists(select 1 from pg_catalog.pg_proc where oid=to_regprocedure('public.calori_save_daily_record_v1(uuid,date,bigint,uuid,jsonb)')
    and strpos(prosrc,'calori_estimates_v1_writer')>0));
end;
$$;

notify pgrst,'reload schema';
commit;
