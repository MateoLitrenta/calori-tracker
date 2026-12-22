-- UX.4B.1 / local proposal only. Apply once, after ONB.1. No backfill.
begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regprocedure('onb1_private.selection(jsonb,text[],integer)') is null then
    raise exception 'ONB.1 selection validator is required';
  end if;
end $$;

create schema ux4b_private;
revoke all on schema ux4b_private from public, anon, authenticated, service_role;

-- A commit touches exactly one category. Clears keep their revision too.
-- The last revisions are distinct, cover exactly the overrides and include
-- the current global revision. The empty state has no stored row.
create function ux4b_private.valid_revisions(versions jsonb, prefs jsonb, rev bigint)
returns boolean language sql immutable strict set search_path = '' as $$
  select case when jsonb_typeof(versions) <> 'object' then false else (
    select count(*) > 0 and count(distinct value) = count(*)
      and prefs - array_agg(key) = '{}'::jsonb
      and bool_and(prefs ? key and jsonb_typeof(value) = 'number'
                   and value::text ~ '^[1-9][0-9]{0,15}$' and value <= to_jsonb(rev))
      and bool_or(value = to_jsonb(rev))
    from jsonb_each(versions)
  ) end
$$;

-- An absent key inherits the initial category. An explicit {} clears it.
create table ux4b_private.preferences (
  owner uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null check (revision between 1 and 9007199254740991),
  overrides jsonb not null check (
    jsonb_typeof(overrides) = 'object'
    and overrides - array['food','training','pace','coach','reminders'] = '{}'::jsonb
  ),
  category_revisions jsonb not null,
  check (ux4b_private.valid_revisions(category_revisions, overrides, revision)),
  -- Kept outside the active category so v1 readers still see only the pause.
  paused_sports jsonb check (
    paused_sports is null or (
      (overrides->'training' = '{"frequency":"none"}'::jsonb) is true
      and jsonb_typeof(paused_sports) = 'array' and paused_sports <> '[]'::jsonb
    )
  )
);
alter table ux4b_private.preferences enable row level security;
revoke all on ux4b_private.preferences from public, anon, authenticated, service_role;

-- Never accept arbitrary text, a second category or profile fields.
create function ux4b_private.valid_category(k text, v jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(v) is distinct from 'object' then false
    when k = 'food' then
      v - array['diet','extras'] = '{}'::jsonb
      and (not v ? 'diet' or v->>'diet' in ('omnivore','vegetarian','vegan','mediterranean','other','any'))
      and (not v ? 'extras' or onb1_private.selection(v->'extras',array['plant','quick','homemade','budget'],1))
    when k = 'training' then
      v - array['frequency','sports'] = '{}'::jsonb
      and (not v ? 'frequency' or v->>'frequency' in ('none','few','regular','often'))
      and (not v ? 'sports' or (
        v->>'frequency' is distinct from 'none'
        and onb1_private.selection(v->'sports',array['gym','running','football','walking','cycling','swimming','tennis','padel','other'],1)
      ))
    when k = 'pace' then
      v - array['pace','barriers'] = '{}'::jsonb
      and (not v ? 'pace' or v->>'pace' in ('gentle','steady','structured'))
      and (not v ? 'barriers' or onb1_private.selection(v->'barriers',array['consistency','food','portion','time','goals','progress'],1))
    when k = 'coach' then
      v - 'coach' = '{}'::jsonb
      and (not v ? 'coach' or onb1_private.selection(v->'coach',array['motivate','food','progress','training','goals'],1))
    when k = 'reminders' then
      v - 'reminders' = '{}'::jsonb
      and (not v ? 'reminders' or jsonb_typeof(v->'reminders') = 'boolean')
    else false
  end
$$;

-- The public invoker delegates to one non-exposed, owner-checked entry point.
-- No direct table privileges or RLS policies for clients.
create function ux4b_private.exchange(p_owner uuid, p_command jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  k text := p_command->>'category';
  v jsonb := p_command->'value';
  expected bigint;
  rev bigint;
  prefs jsonb;
  versions jsonb;
  initial jsonb;
  paused jsonb;
  previous_training jsonb;
  conflict boolean := false;
begin
  -- p_owner is a stale-session guard, never the source of authority.
  if u is null or p_owner is distinct from u
     or nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'is_anonymous' = 'true'
  then raise insufficient_privilege; end if;

  if jsonb_typeof(p_command) is distinct from 'object' or length(p_command::text) > 2048
  then raise invalid_parameter_value; end if;
  if p_command <> '{"op":"read"}'::jsonb then
    if p_command->>'op' is distinct from 'save'
       or p_command - array['op','category','value','revision'] <> '{}'::jsonb
       or jsonb_typeof(p_command->'revision') is distinct from 'number'
       or p_command->>'revision' !~ '^(0|[1-9][0-9]{0,15})$'
       or ux4b_private.valid_category(k, v) is not true
    then raise invalid_parameter_value; end if;
    expected := (p_command->>'revision')::bigint;
    if expected > 9007199254740991 then raise invalid_parameter_value; end if;
  end if;

  -- Respect the deletion fence when present (8C lab), and reject old JWTs
  -- after the Auth identity was removed even on installations without 8C.
  if to_regprocedure('account_deletion_private.check_write(uuid)') is not null then
    perform account_deletion_private.check_write(u);
  elsif not exists(select from auth.users where id = u) then
    raise insufficient_privilege;
  end if;

  if expected is not null then
    -- Serialize even two simultaneous first saves. Observe a fresh snapshot
    -- after the lock, independently of whether 8C is installed.
    if current_setting('transaction_isolation') <> 'read committed' then
      raise serialization_failure;
    end if;
    perform pg_advisory_xact_lock(hashtextextended('ux4b:' || u::text, 0));
  end if;
  -- Read the two sources in one snapshot, even for a legacy account.
  -- Only confirmed answers can supply initial preferences.
  select coalesce(p.revision, 0), coalesce(p.overrides, '{}'::jsonb),
         coalesce(p.category_revisions, '{}'::jsonb), p.paused_sports,
         jsonb_strip_nulls(jsonb_build_object(
           'diet',r.preferences->'diet', 'extras',r.preferences->'extras',
           'frequency',r.preferences->'frequency', 'sports',r.preferences->'sports',
           'pace',r.preferences->'pace', 'barriers',r.preferences->'barriers',
           'coach',r.preferences->'coach', 'reminders',r.preferences->'reminders'
         ))
  into rev, prefs, versions, paused, initial
  from (values (u)) as actor(id)
  left join ux4b_private.preferences p on p.owner = actor.id
  left join onb1_private.registrations r on r.owner = actor.id and r.accepted_at is not null;

  if expected is not null then
    if expected <> rev then
      -- A retry may acknowledge only this exact category commit, even when
      -- other categories advanced. A later A -> B -> A is not a replay.
      conflict := versions->k is distinct from to_jsonb(expected + 1)
                  or prefs->k is distinct from v;
    elsif prefs->k is distinct from v then
      if k = 'training' then
        -- Only a real transition can save a pause. A clear or resumption
        -- removes the reserve. An explicit {} never inherits ONB.1 sports.
        paused := null;
        if v->>'frequency' = 'none' then
          previous_training := coalesce(prefs->'training', jsonb_strip_nulls(jsonb_build_object(
            'frequency', initial->'frequency', 'sports', initial->'sports')));
          if ux4b_private.valid_category('training', previous_training) then
            paused := previous_training->'sports';
          end if;
        end if;
      end if;
      rev := rev + 1;
      prefs := prefs || jsonb_build_object(k, v);
      versions := versions || jsonb_build_object(k, rev);
      insert into ux4b_private.preferences(owner, revision, overrides, category_revisions, paused_sports)
      values (u, rev, prefs, versions, paused)
      on conflict (owner) do update set revision = excluded.revision, overrides = excluded.overrides,
        category_revisions = excluded.category_revisions, paused_sports = excluded.paused_sports;
    end if;
  end if;
  return jsonb_build_object('owner',u,'revision',rev,'categoryRevisions',versions,
                            'initial',initial,'overrides',prefs,'conflict',conflict)
    || case when paused is null then '{}'::jsonb else jsonb_build_object('pausedSports', paused) end;
end $$;

revoke all on all functions in schema ux4b_private from public, anon, authenticated, service_role;
grant usage on schema ux4b_private to authenticated;
grant execute on function ux4b_private.exchange(uuid,jsonb) to authenticated;

create function public.calori_preferences_v1(p_owner uuid, p_command jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select ux4b_private.exchange(p_owner, p_command)
$$;
revoke all on function public.calori_preferences_v1(uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.calori_preferences_v1(uuid,jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
