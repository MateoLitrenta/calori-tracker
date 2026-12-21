-- Additive proposal. Apply only after separate environment approval.
begin;
set local lock_timeout = '5s';
create schema if not exists ux2b_private;
revoke all on schema ux2b_private from public, anon, authenticated, service_role;

create table if not exists ux2b_private.revisions (
  owner uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0)
);
create table if not exists ux2b_private.favorites (
  owner uuid not null references ux2b_private.revisions(owner) on delete cascade,
  id uuid not null default gen_random_uuid(),
  template jsonb not null,
  changed_at timestamptz not null default clock_timestamp(),
  primary key(owner,id)
);
alter table ux2b_private.revisions enable row level security;
alter table ux2b_private.favorites enable row level security;
revoke all on ux2b_private.revisions, ux2b_private.favorites from public, anon, authenticated, service_role;

-- No direct client grants. Only this owner-scoped operation can read/write.
create or replace function public.calori_meal_favorites_v1(
  p_expected bigint default null, p_id uuid default null, p_template jsonb default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  rev bigint;
  k text;
  v jsonb;
  sources jsonb;
  n numeric;
begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode='28000'; end if;
  if p_id is not null or p_template is not null then
    if p_expected is null then raise exception 'REVISION_REQUIRED' using errcode='22023'; end if;
    insert into ux2b_private.revisions(owner) values(uid) on conflict do nothing;
    select revision into rev from ux2b_private.revisions where owner=uid for update;
    if p_expected <> rev then raise exception 'STALE_FAVORITES' using errcode='40001'; end if;
    if p_template is not null then
      if jsonb_typeof(p_template) <> 'object'
        or not p_template ?& array['name','type','calories','proteinG','carbsG','fatG','estimatedMacros']
        or p_template - array['name','type','calories','proteinG','carbsG','fatG','estimatedMacros'] <> '{}'::jsonb
        or jsonb_typeof(p_template->'name') <> 'string' or btrim(p_template->>'name') = ''
        or length(p_template->>'name') > 10000
        or coalesce(p_template->>'type','') not in ('Desayuno','Almuerzo','Merienda','Cena','Snack')
      then raise exception 'INVALID_TEMPLATE' using errcode='22023'; end if;
      foreach k in array array['calories','proteinG','carbsG','fatG'] loop
        v := p_template->k;
        if v='null'::jsonb then continue; end if;
        if jsonb_typeof(v)<>'number' then raise exception 'INVALID_NUMBER' using errcode='22023'; end if;
        n := v::text::numeric;
        if n<0 or (k='calories' and (n>2147483647 or n<>trunc(n))) or
          (k<>'calories' and (n>100000 or n<>round(n,1)))
        then raise exception 'INVALID_QUANTITY' using errcode='22023'; end if;
      end loop;
      sources := p_template->'estimatedMacros';
      if jsonb_typeof(sources)<>'array' or jsonb_array_length(sources)>3 or
        sources <> (select coalesce(jsonb_agg(key order by ord),'[]'::jsonb)
          from unnest(array['proteinG','carbsG','fatG']) with ordinality as m(key,ord)
          where sources ? key and p_template->key <> 'null'::jsonb)
      then raise exception 'INVALID_SOURCES' using errcode='22023'; end if;
      if exists(select from ux2b_private.favorites where owner=uid and template=p_template and id is distinct from p_id)
      then raise exception 'ALREADY_FAVORITE' using errcode='23505'; end if;
    end if;
    if p_id is null then
      insert into ux2b_private.favorites(owner,template) values(uid,p_template);
    elsif p_template is null then
      delete from ux2b_private.favorites where owner=uid and id=p_id;
    else
      update ux2b_private.favorites set template=p_template, changed_at=clock_timestamp() where owner=uid and id=p_id;
    end if;
    if not found then raise exception 'STALE_FAVORITES' using errcode='40001'; end if;
    update ux2b_private.revisions set revision=revision+1 where owner=uid;
  elsif p_expected is not null then
    raise exception 'INVALID_OPERATION' using errcode='22023';
  end if;
  -- One statement snapshot: list and revision can never come from different commits.
  return jsonb_build_object('revision',coalesce((select revision from ux2b_private.revisions where owner=uid),0),
    'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'template',template) order by changed_at desc,id)
      from ux2b_private.favorites where owner=uid),'[]'::jsonb));
end;
$$;
revoke all on function public.calori_meal_favorites_v1(bigint,uuid,jsonb) from public,anon,service_role;
grant execute on function public.calori_meal_favorites_v1(bigint,uuid,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
