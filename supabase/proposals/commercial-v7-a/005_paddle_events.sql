-- Apply after the Sandbox checkout proposal. Keep the inbox and provider bindings private.
begin;

alter table commercial_private.paddle_subscriptions add column cancel_at timestamptz check (isfinite(cancel_at));
alter table commercial_private.paddle_checkouts add column payment_status text
  check (payment_status in ('pending', 'failed', 'paid', 'reversed', 'canceled'));
alter table commercial_private.paddle_checkouts add column payment_updated_at timestamptz check (isfinite(payment_updated_at));

create table commercial_private.paddle_events (
  environment text not null check (environment in ('sandbox', 'production')),
  event_id text not null check (event_id ~ '^evt_[a-z0-9]{26}$'),
  event_type text not null check (event_type ~ '^(transaction|subscription|adjustment)\.[a-z_]{1,40}$'),
  occurred_at timestamptz not null check (isfinite(occurred_at)),
  entity_id text not null check (entity_id ~ '^(txn|sub|adj)_[a-z0-9]{26}$'),
  received_at timestamptz not null default clock_timestamp(),
  processed_at timestamptz,
  outcome text check (outcome in ('applied', 'ignored')),
  primary key (environment, event_id),
  check ((processed_at is null) = (outcome is null))
);
create index paddle_pending_events on commercial_private.paddle_events (environment, received_at)
  where outcome is null;

-- Each confirmed transaction covers one immutable period of an owned agreement.
create table commercial_private.paddle_payments (
  environment text not null,
  transaction_id text not null check (transaction_id ~ '^txn_[a-z0-9]{26}$'),
  subscription_id text not null,
  user_id uuid not null,
  customer_id text not null,
  internal_price_id text not null,
  membership_id uuid not null unique references commercial_private.subscriptions (id) on delete cascade,
  primary key (environment, transaction_id),
  foreign key (environment, subscription_id, user_id, customer_id, internal_price_id)
    references commercial_private.paddle_subscriptions (environment, subscription_id, user_id, customer_id, internal_price_id)
);

alter table commercial_private.paddle_events enable row level security;
alter table commercial_private.paddle_payments enable row level security;
revoke all on commercial_private.paddle_events, commercial_private.paddle_payments from public, anon, authenticated, service_role;

create function commercial_private.record_paddle_event(
  p_event_id text, p_event_type text, p_occurred_at timestamptz, p_entity_id text
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  event commercial_private.paddle_events%rowtype;
begin
  insert into commercial_private.paddle_events (environment, event_id, event_type, occurred_at, entity_id)
    values ('sandbox', p_event_id, p_event_type, p_occurred_at, p_entity_id)
    on conflict (environment, event_id) do nothing;
  select * into strict event from commercial_private.paddle_events
    where environment = 'sandbox' and event_id = p_event_id;
  if (event.event_type, event.occurred_at, event.entity_id) is distinct from (p_event_type, p_occurred_at, p_entity_id) then
    raise exception 'Inconsistent Paddle event identity' using errcode = '23514';
  end if;
  return jsonb_build_object('status', case when event.outcome is null then 'pending' else 'duplicate' end);
end;
$$;

create function commercial_private.finish_paddle_event(p_event_id text, p_outcome text)
returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
begin
  if p_outcome in ('applied', 'ignored') then
    update commercial_private.paddle_events set outcome = p_outcome, processed_at = clock_timestamp()
      where environment = 'sandbox' and event_id = p_event_id and outcome is null;
  end if;
  return jsonb_build_object('status', p_outcome);
end;
$$;

create function commercial_private.apply_paddle_event(p_event_id text, p_snapshot jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  event commercial_private.paddle_events%rowtype;
  checkout commercial_private.paddle_checkouts%rowtype;
  agreement commercial_private.paddle_subscriptions%rowtype;
  payment commercial_private.paddle_payments%rowtype;
  catalog_price commercial_private.prices%rowtype;
  mapping commercial_private.paddle_prices%rowtype;
  subject uuid;
  membership uuid;
  event_source text := p_snapshot->>'source';
  payment_state text := p_snapshot->>'paymentState';
  transaction_ref text := p_snapshot->>'transactionId';
  subscription_ref text := p_snapshot->>'subscriptionId';
  customer_ref text := p_snapshot->>'customerId';
  provider_state text := p_snapshot->>'subscriptionStatus';
  updated_at timestamptz := (p_snapshot->>'providerUpdatedAt')::timestamptz;
  subscription_updated_at timestamptz := (p_snapshot->>'subscriptionUpdatedAt')::timestamptz;
  scheduled_cancel timestamptz := (p_snapshot->>'scheduledCancelAt')::timestamptz;
  starts_at timestamptz := (p_snapshot->>'periodStartsAt')::timestamptz;
  ends_at timestamptz := (p_snapshot->>'periodEndsAt')::timestamptz;
  revoked boolean := coalesce((p_snapshot->>'paymentRevoked')::boolean, false);
  checked_at timestamptz;
  period_status text;
  expected_duration interval;
begin
  select * into event from commercial_private.paddle_events
    where environment = 'sandbox' and event_id = p_event_id for update;
  if not found then return jsonb_build_object('status', 'retry'); end if;
  if event.outcome is not null then return jsonb_build_object('status', 'duplicate'); end if;

  -- Select the stored binding by provider identity. Client-editable metadata never resolves an owner.
  if event_source is null or event_source <> split_part(event.event_type, '.', 1)
    or (case event_source when 'transaction' then transaction_ref when 'subscription' then subscription_ref
      when 'adjustment' then p_snapshot->>'adjustmentId' end) is distinct from event.entity_id
    or payment_state is null or payment_state not in ('noop', 'pending', 'failed', 'canceled', 'paid', 'revoked') then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;
  if payment_state = 'noop' then return commercial_private.finish_paddle_event(p_event_id, 'ignored'); end if;

  select * into checkout from commercial_private.paddle_checkouts
    where environment = 'sandbox' and transaction_id = transaction_ref;
  select * into agreement from commercial_private.paddle_subscriptions
    where environment = 'sandbox' and subscription_id = subscription_ref;
  subject := coalesce(checkout.user_id, agreement.user_id);
  if subject is null then
    -- A notification may arrive between reserving the purchase and persisting the provider response,
    -- or before the first completed transaction has established the agreement.
    if exists (select from commercial_private.paddle_checkouts pending
      join commercial_private.paddle_accounts account using (environment, user_id)
      where pending.environment = 'sandbox' and pending.state in ('reserved', 'open') and account.customer_id = customer_ref) then
      return commercial_private.finish_paddle_event(p_event_id, 'retry');
    end if;
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;

  perform commercial_private.lock_owner(subject);
  checked_at := clock_timestamp();
  select * into checkout from commercial_private.paddle_checkouts
    where environment = 'sandbox' and transaction_id = transaction_ref;
  select * into agreement from commercial_private.paddle_subscriptions
    where environment = 'sandbox' and subscription_id = subscription_ref;
  if customer_ref is null
    or (checkout.id is not null and (checkout.user_id, checkout.customer_id) is distinct from (subject, customer_ref))
    or (agreement.subscription_id is not null and (agreement.user_id, agreement.customer_id) is distinct from (subject, customer_ref)) then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;

  if event_source = 'adjustment' then
    if payment_state <> 'revoked' then return commercial_private.finish_paddle_event(p_event_id, 'ignored'); end if;
    select * into payment from commercial_private.paddle_payments
      where environment = 'sandbox' and transaction_id = transaction_ref;
    if not found then return commercial_private.finish_paddle_event(p_event_id, 'retry'); end if;
    if (payment.user_id, payment.customer_id, payment.subscription_id) is distinct from (subject, customer_ref, subscription_ref) then
      return commercial_private.finish_paddle_event(p_event_id, 'ignored');
    end if;
    update commercial_private.subscriptions set status = 'refunded', auto_renew = false, cancel_at_period_end = false
      where id = payment.membership_id and status <> 'refunded';
    update commercial_private.paddle_checkouts set payment_status = 'reversed', payment_updated_at = updated_at
      where id = checkout.id and state = 'paid' and payment_status is distinct from 'reversed';
    return commercial_private.finish_paddle_event(p_event_id, 'applied');
  end if;

  if event_source = 'transaction' and payment_state in ('pending', 'failed', 'canceled') then
    if checkout.id is null or not coalesce(isfinite(updated_at), false) then
      return commercial_private.finish_paddle_event(p_event_id, 'ignored');
    end if;
    -- Abandonment alone leaves the same transaction resumable. Only provider cancellation closes it.
    update commercial_private.paddle_checkouts
      set state = case when payment_state = 'canceled' then 'cancelled' else state end,
        payment_status = payment_state, payment_updated_at = updated_at
      where id = checkout.id and state = 'open' and (payment_updated_at is null or payment_updated_at < updated_at);
    return commercial_private.finish_paddle_event(p_event_id, 'applied');
  end if;

  select * into catalog_price from commercial_private.prices
    where id = coalesce(agreement.internal_price_id, checkout.internal_price_id);
  select * into mapping from commercial_private.paddle_prices
    where environment = 'sandbox' and internal_price_id = catalog_price.id;
  if mapping.price_id is null
    or (mapping.product_id, mapping.price_id, catalog_price.currency, catalog_price.billing_period, '1'::text)
      is distinct from (p_snapshot->>'productId', p_snapshot->>'priceId', p_snapshot->>'currency', p_snapshot->>'interval', p_snapshot->>'frequency')
    or provider_state is null or provider_state not in ('active', 'canceled', 'past_due', 'paused', 'trialing')
    or (scheduled_cancel is not null and not isfinite(scheduled_cancel)) then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;

  if event_source = 'subscription' then
    if agreement.subscription_id is null then return commercial_private.finish_paddle_event(p_event_id, 'retry'); end if;
    if not coalesce(isfinite(updated_at), false) then return commercial_private.finish_paddle_event(p_event_id, 'ignored'); end if;
    if updated_at <= agreement.provider_updated_at then return commercial_private.finish_paddle_event(p_event_id, 'ignored'); end if;

    update commercial_private.paddle_subscriptions set provider_status = provider_state,
      provider_updated_at = updated_at, cancel_at = scheduled_cancel
      where environment = 'sandbox' and subscription_id = subscription_ref;
    -- A failed renewal never creates paid coverage. Scheduled cancellation changes renewal only.
    update commercial_private.subscriptions set
      status = case
        when period_ends_at <= checked_at then 'expired'
        when provider_state = 'canceled' then 'cancelled'
        else status end,
      auto_renew = provider_state = 'active' and scheduled_cancel is null and period_ends_at > checked_at,
      cancel_at_period_end = coalesce(provider_state = 'active' and scheduled_cancel = period_ends_at
        and period_ends_at > checked_at, false)
      where source = 'web' and external_subscription_ref = 'paddle:sandbox:' || subscription_ref
        and user_id = subject and status in ('active', 'past_due');
    return commercial_private.finish_paddle_event(p_event_id, 'applied');
  end if;

  if event_source <> 'transaction' or payment_state <> 'paid' or event.event_type <> 'transaction.completed'
    or subscription_ref is null or subscription_ref !~ '^sub_[a-z0-9]{26}$'
    or provider_state not in ('active', 'canceled', 'past_due', 'paused')
    or not coalesce(isfinite(subscription_updated_at), false) or not coalesce(isfinite(updated_at), false)
    or not coalesce(isfinite(starts_at) and isfinite(ends_at) and starts_at < ends_at, false)
    or p_snapshot->>'quantity' is distinct from '1'
    or p_snapshot->>'unitAmountCents' is distinct from catalog_price.amount_cents::text then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;
  expected_duration := case catalog_price.billing_period when 'month' then interval '1 month' else interval '1 year' end;
  if ends_at not between starts_at + expected_duration - interval '3 days' and starts_at + expected_duration + interval '3 days' then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;
  if starts_at > checked_at then return commercial_private.finish_paddle_event(p_event_id, 'retry'); end if;

  select * into payment from commercial_private.paddle_payments
    where environment = 'sandbox' and transaction_id = transaction_ref;
  if found then
    if (payment.user_id, payment.customer_id, payment.subscription_id, payment.internal_price_id)
      is distinct from (subject, customer_ref, subscription_ref, catalog_price.id) then
      return commercial_private.finish_paddle_event(p_event_id, 'ignored');
    end if;
    if revoked then
      update commercial_private.subscriptions set status = 'refunded', auto_renew = false, cancel_at_period_end = false
        where id = payment.membership_id and status <> 'refunded';
      update commercial_private.paddle_checkouts set payment_status = 'reversed', payment_updated_at = updated_at
        where id = checkout.id and state = 'paid' and payment_status is distinct from 'reversed';
    end if;
    return commercial_private.finish_paddle_event(p_event_id, 'applied');
  end if;

  if agreement.subscription_id is null then
    if checkout.state is distinct from 'open' or p_snapshot->>'transactionOrigin' is distinct from 'api'
      or exists (select from commercial_private.paddle_subscriptions
        where environment = 'sandbox' and user_id = subject and provider_status <> 'canceled') then
      return commercial_private.finish_paddle_event(p_event_id, 'ignored');
    end if;
  elsif p_snapshot->>'transactionOrigin' is distinct from 'subscription_recurring' or checkout.id is not null then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;

  if exists (select from commercial_private.subscriptions
    where user_id = subject and status in ('active', 'past_due') and period_ends_at > checked_at
      and (source, external_subscription_ref, period_starts_at) is distinct from ('web', 'paddle:sandbox:' || subscription_ref, starts_at)
      and period_starts_at < ends_at and period_ends_at > starts_at)
    or exists (select from commercial_private.subscriptions
      where source = 'web' and external_subscription_ref = 'paddle:sandbox:' || subscription_ref and period_starts_at = starts_at) then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;

  insert into commercial_private.paddle_subscriptions as existing
    (environment, subscription_id, user_id, customer_id, internal_price_id, provider_status, provider_updated_at, cancel_at)
    values ('sandbox', subscription_ref, subject, customer_ref, catalog_price.id, provider_state, subscription_updated_at, scheduled_cancel)
    on conflict (environment, subscription_id) do update set
      provider_status = excluded.provider_status, provider_updated_at = excluded.provider_updated_at, cancel_at = excluded.cancel_at
      where existing.provider_updated_at < excluded.provider_updated_at;
  select * into strict agreement from commercial_private.paddle_subscriptions
    where environment = 'sandbox' and subscription_id = subscription_ref;
  -- The unique binding also protects an unexpected simultaneous event for another owner.
  if (agreement.user_id, agreement.customer_id, agreement.internal_price_id) is distinct from (subject, customer_ref, catalog_price.id) then
    raise exception 'Conflicting Paddle subscription identity' using errcode = '23514';
  end if;

  period_status := case
    when revoked then 'refunded'
    when ends_at <= checked_at then 'expired'
    when agreement.provider_status = 'canceled' then 'cancelled'
    else 'active' end;
  if period_status = 'active' then
    update commercial_private.subscriptions set status = 'expired', auto_renew = false, cancel_at_period_end = false
      where user_id = subject and status in ('active', 'past_due') and period_ends_at <= checked_at;
  end if;
  insert into commercial_private.subscriptions
    (user_id, plan_id, price_id, billing_period, status, source, external_subscription_ref,
     period_starts_at, period_ends_at, auto_renew, cancel_at_period_end)
    values (subject, catalog_price.plan_id, catalog_price.id, catalog_price.billing_period, period_status, 'web',
      'paddle:sandbox:' || subscription_ref, starts_at, ends_at,
      period_status = 'active' and agreement.provider_status = 'active' and agreement.cancel_at is null,
      coalesce(period_status = 'active' and agreement.provider_status = 'active' and agreement.cancel_at = ends_at, false))
    returning id into membership;
  insert into commercial_private.paddle_payments
    (environment, transaction_id, subscription_id, user_id, customer_id, internal_price_id, membership_id)
    values ('sandbox', transaction_ref, subscription_ref, subject, customer_ref, catalog_price.id, membership);
  update commercial_private.paddle_checkouts set state = 'paid',
    payment_status = case when revoked then 'reversed' else 'paid' end, payment_updated_at = updated_at
    where id = checkout.id and state = 'open';

  return commercial_private.finish_paddle_event(p_event_id, 'applied');
end;
$$;

create function public.record_paddle_event(p_event_id text, p_event_type text, p_occurred_at timestamptz, p_entity_id text)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select commercial_private.record_paddle_event(p_event_id, p_event_type, p_occurred_at, p_entity_id)
$$;
create function public.apply_paddle_event(p_event_id text, p_snapshot jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select commercial_private.apply_paddle_event(p_event_id, p_snapshot)
$$;

revoke execute on function commercial_private.finish_paddle_event(text, text),
  commercial_private.record_paddle_event(text, text, timestamptz, text), commercial_private.apply_paddle_event(text, jsonb),
  public.record_paddle_event(text, text, timestamptz, text), public.apply_paddle_event(text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function commercial_private.record_paddle_event(text, text, timestamptz, text),
  commercial_private.apply_paddle_event(text, jsonb), public.record_paddle_event(text, text, timestamptz, text),
  public.apply_paddle_event(text, jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
