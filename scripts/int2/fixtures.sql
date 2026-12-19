-- Operator only, once. Five separately provisioned Auth identities. No change to existing memberships.
begin;
set local lock_timeout='5s';
do $$ begin
 if current_setting('calori.int2_target',true) is distinct from 'lydxhwudfbfpcgftvrkp'
 or exists(select from commercial_private.int2_owners)
 or exists(select from commercial_private.settings where enabled)
 then raise exception 'INT.2 not ready'; end if;
end $$;
insert into commercial_private.int2_owners(owner,persona)
 select id,raw_app_meta_data->>'int2' from auth.users
 where raw_app_meta_data ? 'int2' and email='int2-'||(raw_app_meta_data->>'int2')||'@example.test';
do $$ begin
 if (select count(*) from commercial_private.int2_owners)<>5
 or exists(select from commercial_private.int2_owners i join public.profiles p on i.owner=p.user_id)
 or exists(select from commercial_private.int2_owners i join commercial_private.subscriptions s on i.owner=s.user_id)
 or not exists(select from commercial_private.int2_owners i join onb1_private.registrations r using(owner)
 where persona='new' and accepted_at is null)
 then raise exception 'Expected five fresh authorized identities'; end if;
end $$;
insert into public.profiles(id,user_id,name,age,gender,height_cm,weight_kg,goal,onboarding_completed)
 select owner,owner,'INT2 '||persona,32,'Masculino',176,73,'Mantenimiento',true
 from commercial_private.int2_owners where persona<>'new';
insert into commercial_private.subscriptions(user_id,plan_id,price_id,billing_period,status,source,period_starts_at,period_ends_at)
 select owner,tier,tier||'-month-usd-v2','month','active','manual',now(),now()+interval '1 month'
 from (select owner,case when persona='pro' then 'pro' else 'ultra' end tier
 from commercial_private.int2_owners where persona in ('pro','ultra','history')) x;
insert into public.daily_logs(user_id,profile_id,date,steps,water_ml,weight)
 select owner,owner,current_date-n,4200+(n*537)%8200,1200+250*(n%6),73+round(n*.025,1)
 from commercial_private.int2_owners cross join generate_series(0,59) n where persona='history';
insert into public.meals(user_id,daily_log_id,date,description,meal_type,time_str,calories,protein_g,carbs_g,fat_g)
 select user_id,id,date,'Arroz con pollo','Almuerzo','13:00',610,40,72,18
 from public.daily_logs join commercial_private.int2_owners on owner=user_id where persona='history';
insert into public.workouts(user_id,daily_log_id,date,activity_name,duration_min,calories_burned,time_str)
 select user_id,id,date,'Gimnasio',45,310,'07:00'
 from public.daily_logs join commercial_private.int2_owners on owner=user_id where persona='history' and extract(isodow from date) in (1,3,5);
update commercial_private.settings set enabled=true where singleton;
commit;
