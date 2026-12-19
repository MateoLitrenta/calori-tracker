-- 7D.1. Private laboratory proposal. Install after 016 with writers stopped.
begin;
lock table commercial_private.paddle_accounts in access exclusive mode;
lock table commercial_private.revenuecat_paddle_sync, commercial_private.paddle_upgrade_intents in share mode;

-- Do not silently repair, merge or rotate any identifier, including a restored
-- copy with missing or unvalidated legacy constraints.
do $$
begin
  if exists (
    select from commercial_private.paddle_accounts a
    where a.app_user_id = '00000000-0000-0000-0000-000000000000'
       or exists (select from auth.users u where u.id = a.app_user_id)
  ) or exists (
    select from (
      select environment, user_id, customer_id, app_user_id from commercial_private.revenuecat_paddle_sync
      union all
      select environment, user_id, customer_id, app_user_id from commercial_private.paddle_upgrade_intents
    ) history
    left join commercial_private.paddle_accounts a using (environment, user_id, customer_id, app_user_id)
    where a.user_id is null
  ) then
    raise exception 'Commercial identity conflict; review the original bindings' using errcode = '23514';
  end if;
end;
$$;

create table commercial_private.commercial_identities (
  environment text not null check (environment in ('sandbox','production')),
  user_id uuid not null references auth.users(id) on delete cascade,
  app_user_id uuid not null default gen_random_uuid(),
  primary key (environment, user_id),
  unique (app_user_id),
  unique (environment, user_id, app_user_id),
  check (app_user_id <> user_id and app_user_id <> '00000000-0000-0000-0000-000000000000')
);
alter table commercial_private.commercial_identities enable row level security;
revoke all on commercial_private.commercial_identities from public, anon, authenticated, service_role;

insert into commercial_private.commercial_identities (environment, user_id, app_user_id)
  select environment, user_id, app_user_id from commercial_private.paddle_accounts;

-- Keep the historical column and all foreign keys from 008 and 014.
alter table commercial_private.paddle_accounts
  alter column app_user_id drop default,
  add constraint paddle_account_commercial_identity foreign key (environment, user_id, app_user_id)
    references commercial_private.commercial_identities (environment, user_id, app_user_id);

create function commercial_private.ensure_commercial_identity(p_user_id uuid, p_environment text)
returns uuid language plpgsql volatile security invoker set search_path = '' as $$
declare
  identity_id uuid;
begin
  perform commercial_private.lock_owner(p_user_id);
  -- 8C can be installed before or after 017. Also fence lookups of existing
  -- identities throughout a deletion, even before Auth removes the owner.
  if to_regnamespace('account_deletion_private') is not null then
    perform account_deletion_private.check_write(p_user_id);
  end if;
  perform from auth.users where id = p_user_id for key share;
  if not found then raise exception 'Commercial owner unavailable' using errcode = '42501'; end if;
  select app_user_id into identity_id from commercial_private.commercial_identities
    where environment = p_environment and user_id = p_user_id;
  if not found then
    insert into commercial_private.commercial_identities(environment, user_id)
      values (p_environment, p_user_id) returning app_user_id into identity_id;
  end if;
  return identity_id;
end;
$$;

create function commercial_private.guard_commercial_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.app_user_id is not null then
      raise exception 'Commercial identity must be server assigned' using errcode = '23514';
    end if;
    new.app_user_id := commercial_private.ensure_commercial_identity(new.user_id, new.environment);
  elsif (new.environment, new.user_id, new.app_user_id) is distinct from
        (old.environment, old.user_id, old.app_user_id) then
    raise exception 'Commercial identity cannot be reassigned' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger immutable_commercial_identity before update on commercial_private.commercial_identities
  for each row execute function commercial_private.guard_commercial_identity();
create trigger bind_commercial_identity before insert or update on commercial_private.paddle_accounts
  for each row execute function commercial_private.guard_commercial_identity();

-- Only the server may invoke this Sandbox operation. No provider, plan,
-- customer, commercial UUID or environment is accepted from the client.
create function commercial_private.resolve_commercial_identity(p_user_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if not commercial_private.is_enabled() or not exists (
    select from auth.users where id = p_user_id and lower(email) ~ '^[^@[:space:]]+@example[.]test$'
  ) then raise exception 'Commercial identity unavailable' using errcode = '42501'; end if;
  return jsonb_build_object('appUserId', commercial_private.ensure_commercial_identity(p_user_id, 'sandbox'));
end;
$$;

create function public.resolve_commercial_identity(p_user_id uuid)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select commercial_private.resolve_commercial_identity(p_user_id)
$$;

revoke all on function commercial_private.ensure_commercial_identity(uuid,text),
  commercial_private.guard_commercial_identity(), commercial_private.resolve_commercial_identity(uuid),
  public.resolve_commercial_identity(uuid) from public, anon, authenticated, service_role;
grant execute on function commercial_private.resolve_commercial_identity(uuid),
  public.resolve_commercial_identity(uuid) to service_role;
notify pgrst, 'reload schema';
commit;
