-- IA.2C. Local disposable rehearsal only. Requires IA.2B, macros and closed goals.
begin;
create function public.calori_history_v1(op text, lo date, hi date, term text default '')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  result jsonb;
begin
  if u is null or op is null or op not in
    ('recent','weight','sessions','lastWorkout','lastMeal','venue','foods','meals',
     'goals','targets','energy','steps','water','protein','carbs','fat','summary')
    or lo is null or hi is null or hi<lo or lo<date '1900-01-01' or hi>current_date+1
    or (op='recent' and hi-lo>=60) or term is null or length(term)>60
    or (op in ('venue','lastMeal','lastWorkout') and length(trim(term))<2)
    then raise exception 'Invalid history request'; end if;

  with logs as materialized (
    select id,date,steps,water_ml,weight from public.daily_logs
    where user_id=u and date between lo and hi and op<>'goals'
    order by date desc limit 3661
  ), food as materialized (
    select l.date,m.calories,m.protein_g,m.carbs_g,m.fat_g,
      left(m.description,120) label,m.time_str,m.meal_type
    from logs l join public.meals m on m.daily_log_id=l.id and m.user_id=u
    where op in ('recent','lastMeal','venue','foods','meals','targets','energy','protein','carbs','fat','summary')
    order by l.date desc,m.id limit 20001
  ), training as materialized (
    select l.date,left(w.activity_name,120) label,w.duration_min,w.calories_burned
    from logs l join public.workouts w on w.daily_log_id=l.id and w.user_id=u
    where op in ('recent','sessions','lastWorkout','summary')
    order by l.date desc,w.id limit 10001
  ), nutrition as (
    select date,count(*) n,sum(calories) kcal,
      case when count(protein_g)=count(*) then sum(protein_g) end protein,
      case when count(carbs_g)=count(*) then sum(carbs_g) end carbs,
      case when count(fat_g)=count(*) then sum(fat_g) end fat,
      case when op in ('recent','meals') then jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'name',label,'type',meal_type,'time',time_str,'calories',calories,
        'proteinG',protein_g,'carbsG',carbs_g,'fatG',fat_g))) end meals
    from food group by date
  ), exercise as (
    select date,count(*) n,
      case when op='recent' then jsonb_agg(jsonb_build_object('activity',label,
        'duration',duration_min,'calories',calories_burned)) end workouts
    from training group by date
  ), days as (
    select l.date,case when op in ('recent','weight','summary') then l.weight end weight,
      case when op in ('recent','steps','summary') then l.steps end steps,
      case when op in ('recent','water','summary') then l.water_ml end water,
      m.n "mealCount",m.kcal calories,m.meals,w.n "workoutCount",w.workouts,
      case when op='protein' then m.protein end protein,
      case when op='carbs' then m.carbs end carbs,
      case when op='fat' then m.fat end fat
    from logs l left join nutrition m using(date) left join exercise w using(date)
    where op not in ('lastMeal','lastWorkout','venue','foods')
  ), revisions as (
    select revision version,effective_day as "day",settings "values",prior_goal "priorGoal"
    from ia2b_private.target_history where owner=u and effective_day<=hi
      and op in ('recent','targets') order by revision desc limit 501
  ), awards as (
    select type,target,end_date as "day",final_registered registered from public.coach_goals
    where user_id=u and op='goals' and status='closed' and outcome='fulfilled'
      and end_date between lo and hi order by end_date desc limit 51
  )
  select jsonb_build_object('owner',u,'lo',lo,'hi',hi,'op',op,
    'counts',array[(select count(*) from logs),(select count(*) from food),(select count(*) from training)],
    'days',coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(d)) order by date) from days d),'[]'),
    'awards',coalesce((select jsonb_agg(a) from awards a),'[]'),
    'targets',coalesce((select jsonb_agg(r order by version desc) from revisions r),'[]'),
    'profile',(select jsonb_build_object('age',age,'sex',gender,'height',height_cm,'weight',weight_kg,'goal',goal)
      from public.profiles where user_id=u and op='recent'),
    'baseline',(select jsonb_build_object('date',date,'weight',weight) from public.daily_logs
      where user_id=u and date<lo and weight>0 and op='recent' order by date desc limit 1),
    'first',(select min(date) from logs),
    'last',case
      when op='lastWorkout' then (select max(date) from training where
        position(' '||lower(term)||' ' in ' '||regexp_replace(lower(label),'[^[:alnum:]]+',' ','g')||' ')>0)
      when op='lastMeal' then (select max(date) from food where
        position(' '||lower(term)||' ' in ' '||regexp_replace(lower(label),'[^[:alnum:]]+',' ','g')||' ')>0)
      when op='venue' then (select max(date) from food where
        right(lower(trim(label)),length(term)+4) in (' en '||lower(term),' at '||lower(term))) end,
    'top',coalesce((select jsonb_agg(f) from (
      select lower(trim(label)) label,count(*) n from food where op='foods' and trim(label)<>''
      and (term='' or (term='breakfast' and lower(meal_type) in ('desayuno','breakfast')))
      group by 1 order by 2 desc,1 limit 5) f),'[]')
  ) into result;
  if pg_column_size(result)>1000000 then raise exception 'History too large'; end if;
  return result;
end $$;
revoke all on function public.calori_history_v1(text,date,date,text) from public,anon,authenticated;
grant execute on function public.calori_history_v1(text,date,date,text) to authenticated;
commit;
