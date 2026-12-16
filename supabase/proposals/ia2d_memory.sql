-- Disposable rehearsal only. Requires commercial 001 and the existing records.
begin;
create schema ia2d;
revoke all on schema ia2d from public,anon,authenticated;
create table ia2d.settings (
  owner uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false, learn boolean not null default false,
  revision bigint not null default 0, since_at timestamptz not null default clock_timestamp()
);
create table ia2d.items (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references ia2d.settings on delete cascade,
  category text not null check(category in ('food','sport','style','meal','workout')),
  slot text, value text check(length(value) between 1 and 120 and value !~ '[[:cntrl:]<>]'),
  source text not null check(source in ('manual','declared','record')),
  meal uuid references public.meals on delete cascade,
  workout uuid references public.workouts on delete cascade,
  created timestamptz default clock_timestamp(), updated timestamptz default clock_timestamp(),
  confirmed timestamptz default clock_timestamp(),
  unique(owner,slot),unique(meal),unique(workout)
);
alter table ia2d.settings enable row level security;
alter table ia2d.items enable row level security;
revoke all on all tables in schema ia2d from public,anon,authenticated;

create function ia2d.ultra(u uuid) returns boolean language sql volatile set search_path='' as $$
  select coalesce(public.get_commercial_entitlements(u) @>
    '{"enabled":true,"plan":"ultra","capabilities":{"coach":true}}'::jsonb,false)
$$;

-- Capture only new confirmed rows. No backfill, photos, descriptions or copied totals.
create function ia2d.capture() returns trigger language plpgsql security definer set search_path='' as $$
declare
  s ia2d.settings;
  is_meal boolean := tg_table_name='meals';
  description text;
begin
  if not exists(select 1 from ia2d.settings where owner=new.user_id and enabled and learn) then return new; end if;
  if not ia2d.ultra(new.user_id) then return new; end if;
  select * into s from ia2d.settings where owner=new.user_id for update;
  if not (s.enabled and s.learn) or new.created_at<s.since_at or
     not exists(select 1 from public.daily_logs where user_id=new.user_id and id=new.daily_log_id) then return new; end if;
  if is_meal then description:=new.description; else description:=new.activity_name; end if;
  if description is null or length(description) not between 2 and 100 or
     description !~ '^[[:alnum:] áéíóúüñÁÉÍÓÚÜÑ,.-]+$' or
     lower(description) ~ '(alerg|allerg|diagn|diabet|lesi[oó]n|injur|medic|insulin|asma|asthma|cancer|cáncer|ignore|ignor[aá]|system|prompt)' then return new; end if;
  -- Never promote arbitrary note text. Unknown vocabulary needs manual review.
  if is_meal then
    if lower(regexp_replace(description,' (en|at) [[:alnum:]-]{2,30}$','','i')) !~
      '^([0-9]+ |[[:space:],.-]|milanesa|chicken|pollo|carne|pescado|fish|salmon|salmón|meat|beef|mash|mashed|potatoes|puré|pure|ensalada|salad|rice|arroz|papas|fries|pasta|huevo|huevos|eggs|avena|oats|leche|milk|café|coffee|banana|fruta|fruit|yogur|yogurt|tostada|pan|bread|queso|cheese|verduras|vegetables|pizza|sopa|soup|con|with|y|and|de|g|ml)+$' then return new; end if;
  elsif lower(description) !~ '^(yoga|fútbol|futbol|football|soccer|tenis|tennis|fuerza|strength|gimnasio|gym|piernas|legs|correr|running|caminata|walking|natación|swimming|ciclismo|cycling|cardio|pesas|weights)$' then return new;
  end if;
  if (select count(*) from ia2d.items where owner=s.owner and source='record')>=200 then return new; end if;
  insert into ia2d.items(owner,category,source,meal,workout)
    values(s.owner,case when is_meal then 'meal' else 'workout' end,'record',
      case when is_meal then new.id end,case when not is_meal then new.id end)
    on conflict do nothing;
  if found then update ia2d.settings set revision=revision+1 where owner=s.owner; end if;
  return new;
end $$;
create trigger ia2d_meal after insert on public.meals for each row execute function ia2d.capture();
create trigger ia2d_workout after insert on public.workouts for each row execute function ia2d.capture();

-- Lose a derived reference on correction. The original log remains authoritative.
create function ia2d.invalidate() returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from ia2d.items where owner=old.user_id and
    ((tg_table_name='meals' and meal=old.id) or (tg_table_name='workouts' and workout=old.id));
  if found then update ia2d.settings set revision=revision+1 where owner=old.user_id; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
create trigger ia2d_meal_edit before update or delete on public.meals for each row execute function ia2d.invalidate();
create trigger ia2d_workout_edit before update or delete on public.workouts for each row execute function ia2d.invalidate();
revoke all on all functions in schema ia2d from public,anon,authenticated;

create function public.calori_memory_v1(cmd jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid();
  op text:=cmd->>'op';
  s ia2d.settings;
  premium boolean;
  result jsonb;
  v text:=trim(cmd->>'value');
  k text:=cmd->>'slot';
begin
  if u is null or op is null or op not in ('list','use','settings','save','edit','remove','clear')
    or length(cmd::text)>12000 then raise exception 'Invalid request'; end if;
  premium:=ia2d.ultra(u);
  if op not in ('list','use') then
    insert into ia2d.settings(owner) values(u) on conflict do nothing;
    select * into s from ia2d.settings where owner=u for update;
    if s.revision is distinct from (cmd->>'revision')::bigint then raise exception 'Refresh memory'; end if;
    case op
      when 'settings' then
        if (cmd->>'enabled')::boolean and not premium then raise exception 'Unavailable'; end if;
        update ia2d.settings set enabled=(cmd->>'enabled')::boolean,
          learn=(cmd->>'enabled')::boolean and (cmd->>'learn')::boolean,since_at=clock_timestamp() where owner=u;
      when 'save' then
        if not premium or not s.enabled or (not s.learn and cmd->>'source' is distinct from 'manual')
          or k is null or k !~ '^[a-z0-9_-]{1,60}$' or v is null or cmd->>'category' not in ('food','sport','style')
          or (select count(*) from ia2d.items where owner=u and slot is not null)>=60
          then raise exception 'Unavailable'; end if;
        insert into ia2d.items(owner,category,slot,value,source)
          values(u,cmd->>'category',k,v,case when cmd->>'source'='manual' then 'manual' else 'declared' end);
      when 'edit' then
        if v is null then raise exception 'Missing value'; end if;
        update ia2d.items set value=v,updated=clock_timestamp(),confirmed=clock_timestamp(),source='manual'
          where owner=u and id=(cmd->>'id')::uuid;
        if not found then raise exception 'Refresh memory'; end if;
      when 'remove' then
        delete from ia2d.items where owner=u and id in (select jsonb_array_elements_text(cmd->'ids')::uuid);
        if not found then raise exception 'Refresh memory'; end if;
      when 'clear' then
        delete from ia2d.items where owner=u;
        update ia2d.settings set enabled=false,learn=false,since_at=clock_timestamp() where owner=u;
    end case;
    update ia2d.settings set revision=revision+1 where owner=u;
  end if;
  select * into s from ia2d.settings where owner=u for share;
  if op='use' and not (premium and coalesce(s.enabled,false)) then
    return jsonb_build_object('owner',u,'enabled',false,'items','[]'::jsonb);
  end if;
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',i.id,'category',i.category,'slot',i.slot,'source',i.source,
    'value',coalesce(i.value,m.description,w.activity_name),'day',d.date,
    'kcal',case when i.value is null then m.calories end,'type',m.meal_type,'minutes',w.duration_min,
    'created',i.created,'updated',i.updated,'confirmed',i.confirmed,
    'stale',i.confirmed<now()-interval '180 days')) order by i.updated desc,i.id)
    into result from ia2d.items i
    left join public.meals m on i.meal=m.id and m.user_id=u
    left join public.workouts w on i.workout=w.id and w.user_id=u
    left join public.daily_logs d on d.id=coalesce(m.daily_log_id,w.daily_log_id) and d.user_id=u
    where i.owner=u and (i.slot is not null or d.id is not null)
      and (op<>'use' or cmd->>'topic'='all' or i.category='style'
        or (cmd->>'topic'='food' and i.category in ('food','meal'))
        or (cmd->>'topic'='sport' and i.category in ('sport','workout')));
  return jsonb_build_object('owner',u,'premium',premium,'enabled',coalesce(s.enabled,false),
    'learn',coalesce(s.learn,false),'revision',coalesce(s.revision,0),'items',coalesce(result,'[]'::jsonb));
end $$;
revoke all on function public.calori_memory_v1(jsonb) from public,anon,authenticated;
grant execute on function public.calori_memory_v1(jsonb) to authenticated;
commit;
