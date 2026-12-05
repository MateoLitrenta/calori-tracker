-- Sandbox association queue. Paddle payment processing and commercial permissions never write to it.
begin;

alter table commercial_private.paddle_accounts
  add constraint paddle_accounts_revenuecat_identity unique (environment, user_id, customer_id, app_user_id);

create table commercial_private.revenuecat_paddle_sync (
  provider text not null default 'paddle' check (provider = 'paddle'),
  environment text not null check (environment = 'sandbox'),
  subscription_id text not null,
  user_id uuid not null,
  customer_id text not null,
  internal_price_id text not null,
  app_user_id uuid not null,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  created_at timestamptz not null default clock_timestamp(),
  next_attempt_at timestamptz default clock_timestamp(),
  lease_token uuid,
  lease_expires_at timestamptz,
  synced_at timestamptz,
  last_error text check (last_error in ('temporary_error', 'provider_rejected', 'invalid_response')),
  primary key (environment, subscription_id, provider),
  foreign key (environment, subscription_id, user_id, customer_id, internal_price_id)
    references commercial_private.paddle_subscriptions (environment, subscription_id, user_id, customer_id, internal_price_id)
    on delete cascade,
  foreign key (environment, user_id, customer_id, app_user_id)
    references commercial_private.paddle_accounts (environment, user_id, customer_id, app_user_id) on delete cascade,
  check ((lease_token is null) = (lease_expires_at is null)),
  check ((synced_at is null) = (next_attempt_at is not null)),
  check (synced_at is null or (lease_token is null and last_error is null))
);

create index revenuecat_paddle_sync_pending on commercial_private.revenuecat_paddle_sync
  (next_attempt_at, created_at, subscription_id) where synced_at is null;
create index revenuecat_paddle_sync_by_account on commercial_private.revenuecat_paddle_sync
  (environment, user_id, customer_id, app_user_id);
alter table commercial_private.revenuecat_paddle_sync enable row level security;
revoke all on commercial_private.revenuecat_paddle_sync from public, anon, authenticated, service_role;

create function commercial_private.revenuecat_paddle_candidates(p_subscription_id text, p_checked_at timestamptz)
returns table (
  environment text, subscription_id text, user_id uuid, customer_id text,
  internal_price_id text, app_user_id uuid, price_id text
)
language sql stable security invoker set search_path = '' as $$
  select agreement.environment, agreement.subscription_id, agreement.user_id, agreement.customer_id,
    agreement.internal_price_id, account.app_user_id, mapping.price_id
  from commercial_private.paddle_subscriptions agreement
  join commercial_private.paddle_accounts account using (environment, user_id, customer_id)
  join commercial_private.paddle_prices mapping using (environment, internal_price_id)
  join commercial_private.prices price on price.id = mapping.internal_price_id
  join auth.users owner on owner.id = agreement.user_id
  where agreement.environment = 'sandbox' and agreement.provider_status = 'active'
    and (p_subscription_id is null or agreement.subscription_id = p_subscription_id)
    and owner.email ~ '^calori-staging-[a-z0-9]{1,16}@example[.]test$'
    and price.currency = 'USD' and price.amount_cents > 0 and price.effective_from <= p_checked_at
    and exists (
      select from commercial_private.paddle_payments payment
      join commercial_private.subscriptions coverage on coverage.id = payment.membership_id
      where (payment.environment, payment.subscription_id, payment.user_id, payment.customer_id, payment.internal_price_id)
        = (agreement.environment, agreement.subscription_id, agreement.user_id, agreement.customer_id, agreement.internal_price_id)
        and payment.superseded_at is null
        and coverage.user_id = agreement.user_id and coverage.price_id = price.id
        and coverage.source = 'web' and coverage.external_subscription_ref = 'paddle:sandbox:' || agreement.subscription_id
        and coverage.status = 'active' and coverage.period_starts_at <= p_checked_at and p_checked_at < coverage.period_ends_at
    )
$$;

create function commercial_private.enqueue_revenuecat_paddle_sync(p_subscription_id text, p_checked_at timestamptz)
returns void
language sql volatile security invoker set search_path = '' as $$
  insert into commercial_private.revenuecat_paddle_sync
    (environment, subscription_id, user_id, customer_id, internal_price_id, app_user_id)
  select candidate.environment, candidate.subscription_id, candidate.user_id, candidate.customer_id,
    candidate.internal_price_id, candidate.app_user_id
  from commercial_private.revenuecat_paddle_candidates(p_subscription_id, p_checked_at) candidate
  where not exists (
    select from commercial_private.revenuecat_paddle_sync queued
    where (queued.environment, queued.subscription_id, queued.provider) = (candidate.environment, candidate.subscription_id, 'paddle')
  )
  order by candidate.subscription_id
  on conflict (environment, subscription_id, provider) do nothing
$$;

create function commercial_private.claim_revenuecat_paddle_sync(p_subscription_id text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  checked_at timestamptz := clock_timestamp();
  claimed jsonb;
begin
  if p_subscription_id is not null and p_subscription_id !~ '^sub_[a-z0-9]{26}$' then
    return jsonb_build_object('status', 'empty');
  end if;

  perform commercial_private.enqueue_revenuecat_paddle_sync(p_subscription_id, checked_at);
  checked_at := clock_timestamp();

  with due as (
    select queued.subscription_id, candidate.price_id
    from commercial_private.revenuecat_paddle_sync queued
    join commercial_private.revenuecat_paddle_candidates(p_subscription_id, checked_at) candidate
      using (environment, subscription_id, user_id, customer_id, internal_price_id, app_user_id)
    where queued.provider = 'paddle' and queued.environment = 'sandbox'
      and queued.synced_at is null and queued.next_attempt_at <= checked_at
      and (queued.lease_expires_at is null or queued.lease_expires_at <= checked_at)
    order by queued.next_attempt_at, queued.created_at, queued.subscription_id
    for update of queued skip locked
    limit 1
  )
  update commercial_private.revenuecat_paddle_sync queued
  set lease_token = gen_random_uuid(), lease_expires_at = checked_at + interval '60 seconds',
    attempt_count = queued.attempt_count + 1
  from due
  where queued.environment = 'sandbox' and queued.provider = 'paddle' and queued.subscription_id = due.subscription_id
  returning jsonb_build_object('status', 'claimed', 'environment', queued.environment,
    'subscriptionId', queued.subscription_id, 'appUserId', queued.app_user_id, 'priceId', due.price_id,
    'leaseToken', queued.lease_token, 'attempt', queued.attempt_count)
  into claimed;

  return coalesce(claimed, jsonb_build_object('status', 'empty'));
end;
$$;

create function commercial_private.settle_revenuecat_paddle_sync(p_subscription_id text, p_lease_token uuid, p_outcome text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  succeeded boolean := p_outcome = 'synced';
begin
  if p_outcome is null or p_outcome not in ('synced', 'temporary_error', 'provider_rejected', 'invalid_response') then
    return jsonb_build_object('status', 'stale');
  end if;

  update commercial_private.revenuecat_paddle_sync queued
  set lease_token = null, lease_expires_at = null,
    synced_at = case when succeeded then clock_timestamp() end,
    last_error = case when not succeeded then p_outcome end,
    next_attempt_at = case when not succeeded then clock_timestamp()
      + least(3600, 60 * (1 << least(queued.attempt_count - 1, 6))) * interval '1 second' end
  where queued.environment = 'sandbox' and queued.provider = 'paddle'
    and queued.subscription_id = p_subscription_id and queued.lease_token = p_lease_token
    and queued.synced_at is null and queued.lease_expires_at > clock_timestamp();

  return jsonb_build_object('status', case when not found then 'stale' when succeeded then 'synced' else 'retry' end);
end;
$$;

create function public.claim_revenuecat_paddle_sync(p_subscription_id text default null)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select commercial_private.claim_revenuecat_paddle_sync(p_subscription_id)
$$;
create function public.settle_revenuecat_paddle_sync(p_subscription_id text, p_lease_token uuid, p_outcome text)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select commercial_private.settle_revenuecat_paddle_sync(p_subscription_id, p_lease_token, p_outcome)
$$;

revoke execute on function commercial_private.revenuecat_paddle_candidates(text, timestamptz),
  commercial_private.enqueue_revenuecat_paddle_sync(text, timestamptz),
  commercial_private.claim_revenuecat_paddle_sync(text), commercial_private.settle_revenuecat_paddle_sync(text, uuid, text),
  public.claim_revenuecat_paddle_sync(text), public.settle_revenuecat_paddle_sync(text, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function commercial_private.claim_revenuecat_paddle_sync(text),
  commercial_private.settle_revenuecat_paddle_sync(text, uuid, text),
  public.claim_revenuecat_paddle_sync(text), public.settle_revenuecat_paddle_sync(text, uuid, text) to service_role;

-- Also discover newly confirmed subscriptions on every claim, outside Paddle's payment path.
select commercial_private.enqueue_revenuecat_paddle_sync(null, clock_timestamp());

notify pgrst, 'reload schema';
commit;
