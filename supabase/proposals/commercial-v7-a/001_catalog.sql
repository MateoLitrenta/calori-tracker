begin;

create schema commercial_private;
revoke all on schema commercial_private from public, anon, authenticated, service_role;

create table commercial_private.settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into commercial_private.settings (enabled) values (false);

create table commercial_private.plans (
  id text primary key check (id in ('free', 'pro', 'ultra')),
  daily_limit integer not null check (daily_limit >= 0),
  monthly_limit integer not null check (monthly_limit >= daily_limit),
  photo_daily_limit integer not null check (photo_daily_limit between 0 and daily_limit),
  audio_daily_limit integer not null check (audio_daily_limit between 0 and daily_limit),
  active_goal_limit integer not null check (active_goal_limit >= 0),
  can_coach boolean not null,
  can_estimate_meals boolean not null,
  can_estimate_workouts boolean not null,
  analysis_days smallint[] not null check (analysis_days <@ array[7, 14, 30]::smallint[]),
  planning text not null check (planning in ('none', 'basic', 'advanced')),
  check (can_coach or (cardinality(analysis_days) = 0 and planning = 'none'))
);

insert into commercial_private.plans (id, daily_limit, monthly_limit, photo_daily_limit, audio_daily_limit,
  active_goal_limit, can_coach, can_estimate_meals, can_estimate_workouts, analysis_days, planning) values
  ('free', 2, 30, 1, 0, 0, false, true, false, '{}', 'none'),
  ('pro', 10, 100, 2, 3, 3, true, true, true, '{7}', 'basic'),
  ('ultra', 30, 200, 6, 10, 8, true, true, true, '{7,14,30}', 'advanced');

create table commercial_private.prices (
  id text primary key,
  plan_id text not null references commercial_private.plans (id),
  billing_period text not null check (billing_period in ('month', 'year')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  market text not null check (market = 'GLOBAL' or market ~ '^[A-Z]{2}$'),
  amount_cents integer not null check (amount_cents >= 0),
  version integer not null check (version > 0),
  effective_from timestamptz not null default now() check (isfinite(effective_from)),
  unique (id, plan_id, billing_period),
  unique (plan_id, billing_period, currency, market, version),
  unique (plan_id, billing_period, currency, market, effective_from),
  check ((plan_id = 'free') = (amount_cents = 0))
);

insert into commercial_private.prices (id, plan_id, billing_period, currency, market, amount_cents, version) values
  ('free-month-usd-v1', 'free', 'month', 'USD', 'GLOBAL', 0, 1),
  ('free-year-usd-v1', 'free', 'year', 'USD', 'GLOBAL', 0, 1),
  ('pro-month-usd-v1', 'pro', 'month', 'USD', 'GLOBAL', 399, 1),
  ('pro-year-usd-v1', 'pro', 'year', 'USD', 'GLOBAL', 1699, 1),
  ('ultra-month-usd-v1', 'ultra', 'month', 'USD', 'GLOBAL', 599, 1),
  ('ultra-year-usd-v1', 'ultra', 'year', 'USD', 'GLOBAL', 2299, 1);

-- Each row captures a billing period and its purchased price version. A renewal or plan change can create a new row.
create table commercial_private.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_id text not null check (plan_id in ('pro', 'ultra')),
  price_id text not null,
  billing_period text not null,
  status text not null check (status in ('pending', 'active', 'past_due', 'cancelled', 'expired', 'refunded')),
  source text not null check (source in ('manual', 'web', 'apple', 'google')),
  external_subscription_ref text,
  period_starts_at timestamptz not null check (isfinite(period_starts_at)),
  period_ends_at timestamptz not null check (isfinite(period_ends_at)),
  auto_renew boolean not null default false,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (price_id, plan_id, billing_period) references commercial_private.prices (id, plan_id, billing_period),
  unique (source, external_subscription_ref, period_starts_at),
  check (period_starts_at < period_ends_at),
  check (not (auto_renew and cancel_at_period_end)),
  check (external_subscription_ref is null or (source <> 'manual' and length(external_subscription_ref) between 1 and 255))
);

create unique index commercial_one_open_subscription_per_user on commercial_private.subscriptions (user_id)
  where status in ('active', 'past_due');
create index commercial_subscriptions_by_owner on commercial_private.subscriptions (user_id, period_starts_at desc);

create table commercial_private.subscription_events (
  id bigint generated always as identity primary key,
  subscription_id uuid not null references commercial_private.subscriptions (id) on delete cascade,
  recorded_at timestamptz not null default clock_timestamp(),
  status text not null,
  auto_renew boolean not null,
  cancel_at_period_end boolean not null
);
create index commercial_subscription_history on commercial_private.subscription_events (subscription_id, id);

alter table commercial_private.settings enable row level security;
alter table commercial_private.plans enable row level security;
alter table commercial_private.prices enable row level security;
alter table commercial_private.subscriptions enable row level security;
alter table commercial_private.subscription_events enable row level security;
revoke all on all tables in schema commercial_private from public, anon, authenticated, service_role;
revoke all on all sequences in schema commercial_private from public, anon, authenticated, service_role;

create function commercial_private.is_enabled()
returns boolean
language plpgsql stable security invoker set search_path = ''
as $$
declare
  enabled boolean;
begin
  select settings.enabled into strict enabled from commercial_private.settings where singleton;
  return enabled;
end;
$$;

-- Quota reservations, goal admission and subscription writes take this transaction-scoped lock before resolving entitlements.
create function commercial_private.lock_owner(p_user_id uuid)
returns void
language plpgsql volatile strict security invoker set search_path = ''
as $$
begin
  if current_setting('transaction_isolation') not in ('read committed', 'read uncommitted') then
    raise exception 'Commercial owner lock requires read committed isolation' using errcode = '25000';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('calori-commercial-owner:' || p_user_id::text, 0));
end;
$$;

create function commercial_private.reject_price_edits()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  raise exception 'Append a commercial price version instead of changing a historical price' using errcode = '23514';
end;
$$;

create trigger commercial_immutable_price
  before update or delete on commercial_private.prices
  for each row execute function commercial_private.reject_price_edits();

create function commercial_private.guard_subscription_period()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform commercial_private.lock_owner(old.user_id);
    return old;
  end if;
  if tg_op = 'UPDATE' and
    (new.id, new.user_id, new.plan_id, new.price_id, new.billing_period, new.source, new.external_subscription_ref,
      new.period_starts_at, new.period_ends_at, new.created_at)
    is distinct from
    (old.id, old.user_id, old.plan_id, old.price_id, old.billing_period, old.source, old.external_subscription_ref,
      old.period_starts_at, old.period_ends_at, old.created_at)
  then
    raise exception 'Commercial billing period and purchase details cannot change' using errcode = '23514';
  end if;
  perform commercial_private.lock_owner(new.user_id);
  return new;
end;
$$;

create trigger commercial_lock_subscription_owner
  before insert or update or delete on commercial_private.subscriptions
  for each row execute function commercial_private.guard_subscription_period();

create function commercial_private.record_subscription_state()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or (new.status, new.auto_renew, new.cancel_at_period_end)
    is distinct from (old.status, old.auto_renew, old.cancel_at_period_end)
  then
    insert into commercial_private.subscription_events (subscription_id, status, auto_renew, cancel_at_period_end)
      values (new.id, new.status, new.auto_renew, new.cancel_at_period_end);
  end if;
  return new;
end;
$$;

create trigger commercial_record_subscription_state
  after insert or update on commercial_private.subscriptions
  for each row execute function commercial_private.record_subscription_state();

-- Callers acquire lock_owner before this read. Read committed callers see the state after waiting for the lock.
create function commercial_private.resolve_entitlements(p_user_id uuid)
returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  checked_at timestamptz := clock_timestamp();
  membership commercial_private.subscriptions%rowtype;
  effective_plan commercial_private.plans%rowtype;
  subscription jsonb;
  offers jsonb;
begin
  if p_user_id is null then
    raise exception 'Commercial entitlements require a verified owner' using errcode = '22004';
  end if;

  select * into membership from commercial_private.subscriptions
    where user_id = p_user_id and period_starts_at <= checked_at
    order by (status = 'active' and period_ends_at > checked_at) desc, period_starts_at desc, created_at desc, id desc
    limit 1;

  if found then
    subscription := jsonb_build_object(
      'id', membership.id, 'plan', membership.plan_id, 'priceId', membership.price_id,
      'billingPeriod', membership.billing_period, 'source', membership.source,
      'status', case when membership.status in ('active', 'past_due') and membership.period_ends_at <= checked_at
        then 'expired' else membership.status end,
      'periodStartsAt', membership.period_starts_at, 'periodEndsAt', membership.period_ends_at,
      'autoRenew', membership.auto_renew, 'cancelAtPeriodEnd', membership.cancel_at_period_end
    );
  end if;

  select * into strict effective_plan from commercial_private.plans where id =
    case when membership.status = 'active' and membership.period_ends_at > checked_at then membership.plan_id else 'free' end;

  -- The initial commercial offer is USD GLOBAL. Later regional selection can prefer a local market and fall back to GLOBAL.
  select jsonb_agg(jsonb_build_object(
    'id', price.id, 'plan', price.plan_id, 'billingPeriod', price.billing_period,
    'currency', price.currency, 'market', price.market, 'amountCents', price.amount_cents,
    'version', price.version, 'effectiveFrom', price.effective_from
  ) order by price.plan_id, price.billing_period) into offers
  from (
    select distinct on (plan_id, billing_period) * from commercial_private.prices
      where currency = 'USD' and market = 'GLOBAL' and effective_from <= checked_at
      order by plan_id, billing_period, effective_from desc
  ) as price;
  if offers is null then
    raise exception 'Commercial price catalog is unavailable' using errcode = '55000';
  end if;

  return jsonb_build_object('enabled', commercial_private.is_enabled(), 'plan', effective_plan.id,
    'subscription', subscription, 'prices', offers,
    'limits', jsonb_build_object('daily', effective_plan.daily_limit, 'monthly', effective_plan.monthly_limit,
      'photoDaily', effective_plan.photo_daily_limit, 'audioDaily', effective_plan.audio_daily_limit,
      'activeGoals', effective_plan.active_goal_limit),
    'capabilities', jsonb_build_object('coach', effective_plan.can_coach, 'mealEstimate', effective_plan.can_estimate_meals,
      'workoutEstimate', effective_plan.can_estimate_workouts, 'dictation', effective_plan.audio_daily_limit > 0,
      'analysisDays', effective_plan.analysis_days, 'planning', effective_plan.planning, 'goals', effective_plan.active_goal_limit > 0)
  );
end;
$$;

create function public.get_commercial_entitlements(p_user_id uuid)
returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
begin
  perform commercial_private.lock_owner(p_user_id);
  return commercial_private.resolve_entitlements(p_user_id);
end;
$$;

revoke execute on all functions in schema commercial_private from public, anon, authenticated, service_role;
revoke execute on function public.get_commercial_entitlements(uuid) from public, anon, authenticated, service_role;
grant usage on schema commercial_private to service_role;
grant select on commercial_private.settings, commercial_private.plans, commercial_private.prices,
  commercial_private.subscriptions to service_role;
grant execute on function commercial_private.is_enabled(), commercial_private.lock_owner(uuid),
  commercial_private.resolve_entitlements(uuid), public.get_commercial_entitlements(uuid) to service_role;

notify pgrst, 'reload schema';
commit;
