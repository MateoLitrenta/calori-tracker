-- Sandbox-only writes. Apply after the 7A/7B commercial proposals in the isolated laboratory.
begin;

create table commercial_private.paddle_prices (
  environment text not null check (environment in ('sandbox', 'production')),
  internal_price_id text not null references commercial_private.prices (id),
  product_id text not null check (product_id ~ '^pro_[a-z0-9]{26}$'),
  price_id text not null check (price_id ~ '^pri_[a-z0-9]{26}$'),
  primary key (environment, internal_price_id),
  unique (environment, price_id)
);

-- The mapping belongs to a price version. A future catalog version gets a new mapping.
create trigger paddle_immutable_price
  before update or delete on commercial_private.paddle_prices
  for each row execute function commercial_private.reject_price_edits();

create table commercial_private.paddle_accounts (
  environment text not null check (environment in ('sandbox', 'production')),
  user_id uuid not null references auth.users (id) on delete cascade,
  app_user_id uuid not null default gen_random_uuid() unique,
  customer_id text check (customer_id ~ '^ctm_[a-z0-9]{26}$'),
  primary key (environment, user_id),
  unique (environment, customer_id),
  unique (environment, user_id, customer_id)
);

create table commercial_private.paddle_checkouts (
  id uuid primary key default gen_random_uuid(),
  environment text not null,
  user_id uuid not null,
  internal_price_id text not null,
  customer_id text,
  transaction_id text check (transaction_id ~ '^txn_[a-z0-9]{26}$'),
  state text not null default 'reserved' check (state in ('reserved', 'open', 'paid', 'cancelled', 'void')),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (environment, user_id) references commercial_private.paddle_accounts (environment, user_id) on delete cascade,
  foreign key (environment, user_id, customer_id)
    references commercial_private.paddle_accounts (environment, user_id, customer_id),
  foreign key (environment, internal_price_id) references commercial_private.paddle_prices (environment, internal_price_id),
  unique (environment, transaction_id),
  check ((state in ('reserved', 'void')) = (transaction_id is null)),
  check ((transaction_id is null) = (customer_id is null))
);

create unique index paddle_single_open_checkout on commercial_private.paddle_checkouts (environment, user_id)
  where state in ('reserved', 'open');

-- The provider agreement and the entitlement billing periods have distinct lifetimes.
create table commercial_private.paddle_subscriptions (
  environment text not null,
  subscription_id text not null check (subscription_id ~ '^sub_[a-z0-9]{26}$'),
  user_id uuid not null,
  customer_id text not null,
  internal_price_id text not null,
  provider_status text not null check (provider_status in ('active', 'past_due', 'paused', 'trialing', 'canceled')),
  provider_updated_at timestamptz not null check (isfinite(provider_updated_at)),
  primary key (environment, subscription_id),
  foreign key (environment, user_id) references commercial_private.paddle_accounts (environment, user_id) on delete cascade,
  foreign key (environment, user_id, customer_id)
    references commercial_private.paddle_accounts (environment, user_id, customer_id),
  foreign key (environment, internal_price_id) references commercial_private.paddle_prices (environment, internal_price_id),
  unique (environment, subscription_id, user_id, customer_id, internal_price_id)
);
create index paddle_subscriptions_by_owner on commercial_private.paddle_subscriptions
  (environment, user_id, provider_updated_at desc);

alter table commercial_private.paddle_prices enable row level security;
alter table commercial_private.paddle_accounts enable row level security;
alter table commercial_private.paddle_checkouts enable row level security;
alter table commercial_private.paddle_subscriptions enable row level security;
revoke all on commercial_private.paddle_prices, commercial_private.paddle_accounts,
  commercial_private.paddle_checkouts, commercial_private.paddle_subscriptions from public, anon, authenticated, service_role;

create function commercial_private.reserve_paddle_checkout(p_user_id uuid, p_plan text, p_interval text, p_market text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  account commercial_private.paddle_accounts%rowtype;
  checkout commercial_private.paddle_checkouts%rowtype;
  catalog_price commercial_private.prices%rowtype;
  mapping commercial_private.paddle_prices%rowtype;
  result_status text;
  checked_at timestamptz;
begin
  if p_user_id is null or p_plan is null or p_plan not in ('pro', 'ultra')
    or p_interval is null or p_interval not in ('month', 'year')
    or p_market is null or p_market !~ '^(GLOBAL|[A-Z]{2})$'
    or not commercial_private.is_enabled() then
    return jsonb_build_object('status', 'unavailable');
  end if;

  perform commercial_private.lock_owner(p_user_id);
  checked_at := clock_timestamp();
  if not commercial_private.is_enabled() or not exists (select from auth.users
    where id = p_user_id and email ~ '^calori-staging-[a-z0-9]{1,16}@example[.]test$') then
    return jsonb_build_object('status', 'unavailable');
  end if;
  if exists (select from commercial_private.subscriptions
      where user_id = p_user_id and status in ('active', 'past_due') and period_ends_at > checked_at)
    or exists (select from commercial_private.paddle_subscriptions
      where environment = 'sandbox' and user_id = p_user_id and provider_status <> 'canceled') then
    return jsonb_build_object('status', 'subscription_exists');
  end if;

  select * into checkout from commercial_private.paddle_checkouts
    where environment = 'sandbox' and user_id = p_user_id and state in ('reserved', 'open');
  if found then
    if checkout.state = 'reserved' then
      return jsonb_build_object('status', 'busy');
    end if;
    select * into strict catalog_price from commercial_private.prices where id = checkout.internal_price_id;
    if (catalog_price.plan_id, catalog_price.billing_period) is distinct from (p_plan, p_interval)
      or catalog_price.market not in (p_market, 'GLOBAL') then
      return jsonb_build_object('status', 'busy');
    end if;
    result_status := 'resume';
  else
    select * into catalog_price from commercial_private.prices
      where plan_id = p_plan and billing_period = p_interval and currency = 'USD'
        and market in (p_market, 'GLOBAL') and effective_from <= checked_at
      order by (market = p_market) desc, effective_from desc
      limit 1;
    if not found or not exists (select from commercial_private.paddle_prices
      where environment = 'sandbox' and internal_price_id = catalog_price.id) then
      return jsonb_build_object('status', 'unavailable');
    end if;
    insert into commercial_private.paddle_accounts (environment, user_id) values ('sandbox', p_user_id)
      on conflict (environment, user_id) do nothing;
    insert into commercial_private.paddle_checkouts (environment, user_id, internal_price_id)
      values ('sandbox', p_user_id, catalog_price.id) returning * into checkout;
    result_status := 'reserved';
  end if;

  select * into strict account from commercial_private.paddle_accounts
    where environment = checkout.environment and user_id = p_user_id;
  select * into strict mapping from commercial_private.paddle_prices
    where environment = checkout.environment and internal_price_id = catalog_price.id;
  return jsonb_build_object(
    'status', result_status, 'checkoutId', checkout.id, 'appUserId', account.app_user_id,
    'productId', mapping.product_id, 'priceId', mapping.price_id, 'internalPriceId', catalog_price.id,
    'currency', catalog_price.currency, 'market', catalog_price.market, 'version', catalog_price.version,
    'amountCents', catalog_price.amount_cents, 'interval', catalog_price.billing_period,
    'customerId', account.customer_id, 'transactionId', checkout.transaction_id
  );
end;
$$;

create function commercial_private.bind_paddle_customer(p_checkout_id uuid, p_customer_id text)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  owner_id uuid;
begin
  if p_customer_id is null or p_customer_id !~ '^ctm_[a-z0-9]{26}$' then return false; end if;
  select user_id into owner_id from commercial_private.paddle_checkouts where id = p_checkout_id and environment = 'sandbox';
  if not found then return false; end if;
  perform commercial_private.lock_owner(owner_id);
  if not exists (select from commercial_private.paddle_checkouts where id = p_checkout_id and state in ('reserved', 'open')) then
    return false;
  end if;
  update commercial_private.paddle_accounts set customer_id = p_customer_id
    where environment = 'sandbox' and user_id = owner_id and (customer_id is null or customer_id = p_customer_id);
  return found;
end;
$$;

create function commercial_private.attach_paddle_checkout(p_checkout_id uuid, p_customer_id text, p_transaction_id text)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  owner_id uuid;
begin
  if p_customer_id is null or p_customer_id !~ '^ctm_[a-z0-9]{26}$'
    or p_transaction_id is null or p_transaction_id !~ '^txn_[a-z0-9]{26}$' then return false; end if;
  select user_id into owner_id from commercial_private.paddle_checkouts where id = p_checkout_id and environment = 'sandbox';
  if not found then return false; end if;
  perform commercial_private.lock_owner(owner_id);
  update commercial_private.paddle_checkouts
    set customer_id = p_customer_id, transaction_id = p_transaction_id, state = 'open'
    where id = p_checkout_id and state = 'reserved' and exists (
      select from commercial_private.paddle_accounts
      where environment = 'sandbox' and user_id = owner_id and customer_id = p_customer_id);
  return found or exists (select from commercial_private.paddle_checkouts
    where id = p_checkout_id and state in ('open', 'paid') and customer_id = p_customer_id and transaction_id = p_transaction_id);
end;
$$;

-- Only use when a server-side failure proves no Paddle transaction was created.
create function commercial_private.release_paddle_checkout(p_checkout_id uuid)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  owner_id uuid;
begin
  select user_id into owner_id from commercial_private.paddle_checkouts where id = p_checkout_id and environment = 'sandbox';
  if not found then return false; end if;
  perform commercial_private.lock_owner(owner_id);
  update commercial_private.paddle_checkouts set state = 'void' where id = p_checkout_id and state = 'reserved';
  return found;
end;
$$;

create function commercial_private.get_paddle_customer(p_user_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('customerId', subscription.customer_id, 'subscriptionId', subscription.subscription_id)
  from commercial_private.paddle_subscriptions subscription
  where subscription.environment = 'sandbox' and subscription.user_id = p_user_id
    and commercial_private.is_enabled()
  order by (subscription.provider_status <> 'canceled') desc, subscription.provider_updated_at desc
  limit 1
$$;

create function public.reserve_paddle_checkout(p_user_id uuid, p_plan text, p_interval text, p_market text default 'GLOBAL')
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select commercial_private.reserve_paddle_checkout(p_user_id, p_plan, p_interval, p_market)
$$;
create function public.bind_paddle_customer(p_checkout_id uuid, p_customer_id text)
returns boolean language sql volatile security invoker set search_path = '' as $$
  select commercial_private.bind_paddle_customer(p_checkout_id, p_customer_id)
$$;
create function public.attach_paddle_checkout(p_checkout_id uuid, p_customer_id text, p_transaction_id text)
returns boolean language sql volatile security invoker set search_path = '' as $$
  select commercial_private.attach_paddle_checkout(p_checkout_id, p_customer_id, p_transaction_id)
$$;
create function public.release_paddle_checkout(p_checkout_id uuid)
returns boolean language sql volatile security invoker set search_path = '' as $$
  select commercial_private.release_paddle_checkout(p_checkout_id)
$$;
create function public.get_paddle_customer(p_user_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select commercial_private.get_paddle_customer(p_user_id)
$$;

revoke execute on function
  commercial_private.reserve_paddle_checkout(uuid,text,text,text), public.reserve_paddle_checkout(uuid,text,text,text),
  commercial_private.bind_paddle_customer(uuid,text), public.bind_paddle_customer(uuid,text),
  commercial_private.attach_paddle_checkout(uuid,text,text), public.attach_paddle_checkout(uuid,text,text),
  commercial_private.release_paddle_checkout(uuid), public.release_paddle_checkout(uuid),
  commercial_private.get_paddle_customer(uuid), public.get_paddle_customer(uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  commercial_private.reserve_paddle_checkout(uuid,text,text,text), public.reserve_paddle_checkout(uuid,text,text,text),
  commercial_private.bind_paddle_customer(uuid,text), public.bind_paddle_customer(uuid,text),
  commercial_private.attach_paddle_checkout(uuid,text,text), public.attach_paddle_checkout(uuid,text,text),
  commercial_private.release_paddle_checkout(uuid), public.release_paddle_checkout(uuid),
  commercial_private.get_paddle_customer(uuid), public.get_paddle_customer(uuid)
  to service_role;

notify pgrst, 'reload schema';
commit;
