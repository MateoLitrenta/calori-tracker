-- Sandbox credit-covered renewals. Apply only to the isolated commercial laboratory after 009.
begin;

-- Preserve the original cash history. NULL financial details on a cash row are
-- legacy evidence not projected here; a credited row records explicit zero cash.
alter table commercial_private.paddle_payments
  add column settlement_kind text not null default 'cash',
  add column settled_subtotal_cents bigint,
  add column settled_tax_cents bigint,
  add column credit_amount_cents bigint,
  add column captured_amount_cents bigint,
  add constraint paddle_settlement_terms check (
    (settlement_kind = 'cash' and settled_subtotal_cents is null and settled_tax_cents is null
      and credit_amount_cents is null and captured_amount_cents is null)
    or (settlement_kind = 'credit' and environment = 'sandbox'
      and settled_subtotal_cents is not null and settled_subtotal_cents between 0 and 999999999999
      and settled_tax_cents is not null and settled_tax_cents between 0 and 999999999999
      and credit_amount_cents is not null and credit_amount_cents between 1 and 999999999999
      and captured_amount_cents is not null and captured_amount_cents = 0
      and credit_amount_cents = settled_subtotal_cents + settled_tax_cents)
  );

alter table commercial_private.paddle_event_recoveries
  add column original_outcome text not null default 'ignored' check (original_outcome in ('pending', 'ignored')),
  drop constraint paddle_event_recoveries_payment_state_check,
  add constraint paddle_event_recovery_state check (
    payment_state in ('paid', 'revoked', 'credited') and (original_outcome <> 'pending' or payment_state = 'credited')
  );

create or replace function commercial_private.record_paddle_event(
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
  if event.outcome is not null or exists (
    select from commercial_private.paddle_event_recoveries recovery
    where recovery.environment = event.environment and recovery.event_id = event.event_id and recovery.outcome = 'applied'
  ) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  return jsonb_build_object('status', 'pending');
end;
$$;

create or replace function commercial_private.apply_paddle_event_internal(
  p_event_id text, p_snapshot jsonb, p_recover_ignored boolean
)
returns jsonb
language plpgsql volatile security invoker set search_path = ''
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
  provider_starts_at timestamptz := (p_snapshot->>'subscriptionPeriodStartsAt')::timestamptz;
  provider_ends_at timestamptz := (p_snapshot->>'subscriptionPeriodEndsAt')::timestamptz;
  historical boolean := false;
  predecessor_membership uuid;
  predecessor_transaction text;
  successor_start timestamptz;
  successor_transaction text;
  revoked boolean := coalesce((p_snapshot->>'paymentRevoked')::boolean, false);
  credited boolean := payment_state = 'credited';
  canceled_credit_history boolean := credited and provider_state = 'canceled';
  credit_terms jsonb := p_snapshot->'creditSettlement';
  subtotal_cents bigint;
  tax_cents bigint;
  credited_cents bigint;
  canceled_at timestamptz;
  checked_at timestamptz;
  period_status text;
  expected_duration interval;
begin
  select * into event from commercial_private.paddle_events
    where environment = 'sandbox' and event_id = p_event_id for update;
  if not found then return jsonb_build_object('status', 'retry'); end if;
  if (event.outcome is not null and not (p_recover_ignored is true and event.outcome = 'ignored'))
    or exists (select from commercial_private.paddle_event_recoveries recovery
      where recovery.environment = event.environment and recovery.event_id = event.event_id and recovery.outcome = 'applied') then
    return jsonb_build_object('status', 'duplicate');
  end if;

  -- Select the stored binding by provider identity. Client-editable metadata never resolves an owner.
  if event_source is null or event_source <> split_part(event.event_type, '.', 1)
    or (case event_source when 'transaction' then transaction_ref when 'subscription' then subscription_ref
      when 'adjustment' then p_snapshot->>'adjustmentId' end) is distinct from event.entity_id
    or payment_state is null or payment_state not in ('noop', 'pending', 'failed', 'canceled', 'paid', 'credited', 'revoked') then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;
  if payment_state = 'noop' or (not credited and p_snapshot ? 'creditSettlement')
    or (credited and event_source <> 'transaction') then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;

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

  if event_source = 'adjustment' or payment_state = 'revoked' then
    if payment_state <> 'revoked' or not coalesce(isfinite(updated_at), false)
      or (event_source <> 'adjustment' and event.event_type <> 'transaction.completed') then
      return commercial_private.finish_paddle_event(p_event_id, 'ignored');
    end if;
    select * into payment from commercial_private.paddle_payments
      where environment = 'sandbox' and transaction_id = transaction_ref;
    if not found then return commercial_private.finish_paddle_event(p_event_id, 'retry'); end if;
    if payment.settlement_kind <> 'cash'
      or (payment.user_id, payment.customer_id, payment.subscription_id) is distinct from (subject, customer_ref, subscription_ref) then
      return commercial_private.finish_paddle_event(p_event_id, 'ignored');
    end if;
    if event_source = 'transaction' and not exists (
      select from commercial_private.paddle_prices mapped
      join commercial_private.prices price on price.id = mapped.internal_price_id
      where (mapped.environment, mapped.internal_price_id) = ('sandbox', payment.internal_price_id)
        and (mapped.product_id, mapped.price_id, price.currency, price.billing_period, price.amount_cents::text)
          = (p_snapshot->>'productId', p_snapshot->>'priceId', p_snapshot->>'currency',
            p_snapshot->>'interval', p_snapshot->>'unitAmountCents')
    ) then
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
    or (scheduled_cancel is not null and not isfinite(scheduled_cancel))
    or ((provider_starts_at is null) <> (provider_ends_at is null))
    or (provider_starts_at is not null and not (isfinite(provider_starts_at)
      and isfinite(provider_ends_at) and provider_starts_at < provider_ends_at)) then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;

  if event_source = 'subscription' then
    if agreement.subscription_id is null then return commercial_private.finish_paddle_event(p_event_id, 'retry'); end if;
    if not coalesce(isfinite(updated_at), false) then return commercial_private.finish_paddle_event(p_event_id, 'ignored'); end if;
    if updated_at <= agreement.provider_updated_at then return commercial_private.finish_paddle_event(p_event_id, 'ignored'); end if;

    update commercial_private.paddle_subscriptions set provider_status = provider_state,
      provider_updated_at = updated_at, cancel_at = scheduled_cancel,
      provider_period_starts_at = provider_starts_at, provider_period_ends_at = provider_ends_at
      where environment = 'sandbox' and subscription_id = subscription_ref;
    -- The live schedule can move independently of the original paid interval.
    -- Keep already paid access until its recorded end, an effective cancellation or a verified replacement capture.
    update commercial_private.subscriptions set
      status = case
        when period_ends_at <= checked_at then 'expired'
        when provider_state = 'canceled' then 'cancelled'
        else status end,
      auto_renew = provider_state = 'active' and scheduled_cancel is null and period_ends_at > checked_at,
      cancel_at_period_end = coalesce(provider_state = 'active' and scheduled_cancel = coalesce(provider_ends_at, period_ends_at)
        and period_ends_at > checked_at, false)
      where source = 'web' and external_subscription_ref = 'paddle:sandbox:' || subscription_ref
        and user_id = subject and status in ('active', 'past_due');
    return commercial_private.finish_paddle_event(p_event_id, 'applied');
  end if;

  if event_source <> 'transaction' or payment_state not in ('paid', 'credited') or event.event_type <> 'transaction.completed'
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

  if credited then
    -- Credits can continue an existing verified recurring agreement, never open one.
    if p_snapshot->>'transactionOrigin' is distinct from 'subscription_recurring' or checkout.id is not null or revoked
      or not coalesce(
        jsonb_typeof(credit_terms->'subtotalCents') = 'number' and credit_terms->>'subtotalCents' ~ '^[0-9]{1,12}$'
        and jsonb_typeof(credit_terms->'taxCents') = 'number' and credit_terms->>'taxCents' ~ '^[0-9]{1,12}$'
        and jsonb_typeof(credit_terms->'creditCents') = 'number' and credit_terms->>'creditCents' ~ '^[0-9]{1,12}$'
        and jsonb_typeof(credit_terms->'capturedCents') = 'number' and credit_terms->>'capturedCents' = '0', false) then
      return commercial_private.finish_paddle_event(p_event_id, 'ignored');
    end if;
    if agreement.subscription_id is null then return commercial_private.finish_paddle_event(p_event_id, 'retry'); end if;
    subtotal_cents := (credit_terms->>'subtotalCents')::bigint;
    tax_cents := (credit_terms->>'taxCents')::bigint;
    credited_cents := (credit_terms->>'creditCents')::bigint;
    if credited_cents <= 0 or credited_cents <> subtotal_cents + tax_cents
      or catalog_price.amount_cents not in (subtotal_cents, credited_cents) then
      return commercial_private.finish_paddle_event(p_event_id, 'ignored');
    end if;
    if canceled_credit_history then
      canceled_at := (p_snapshot->>'subscriptionCanceledAt')::timestamptz;
      if not coalesce(isfinite(canceled_at), false) or canceled_at <= starts_at
        or event.occurred_at < starts_at or event.occurred_at > canceled_at or canceled_at > subscription_updated_at then
        return commercial_private.finish_paddle_event(p_event_id, 'ignored');
      end if;
      -- Let the authoritative subscription event establish cancellation before recording the
      -- credited period as history. It must not extend access or alter the earlier cash record.
      if agreement.provider_status <> 'canceled' or agreement.provider_updated_at < canceled_at then
        return commercial_private.finish_paddle_event(p_event_id, 'retry');
      end if;
      historical := true;
    elsif agreement.provider_status = 'canceled' or provider_state not in ('active', 'past_due') then
      return commercial_private.finish_paddle_event(p_event_id, 'retry');
    end if;
  end if;

  select * into payment from commercial_private.paddle_payments
    where environment = 'sandbox' and transaction_id = transaction_ref;
  if found then
    if (payment.user_id, payment.customer_id, payment.subscription_id, payment.internal_price_id, payment.settlement_kind)
      is distinct from (subject, customer_ref, subscription_ref, catalog_price.id, case when credited then 'credit' else 'cash' end)
      or (credited and (payment.settled_subtotal_cents, payment.settled_tax_cents, payment.credit_amount_cents)
        is distinct from (subtotal_cents, tax_cents, credited_cents)) then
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

  if not canceled_credit_history then
    -- The provider's cycle start identifies the current capture. A later edit to the next billing
    -- date can move its calendar end without changing the validated interval on the paid transaction.
    -- If a newer subscription update arrived first, use the schedule it already recorded.
    if agreement.provider_updated_at > subscription_updated_at and agreement.provider_period_starts_at is not null then
      provider_starts_at := agreement.provider_period_starts_at;
      provider_ends_at := agreement.provider_period_ends_at;
    end if;
    if provider_starts_at is null or starts_at > provider_starts_at then
      return commercial_private.finish_paddle_event(p_event_id, 'retry');
    end if;
    if starts_at < provider_starts_at then
      -- Paddle can advance its live calendar before collecting the next charge. Only another
      -- captured payment can supersede coverage that is still valid on the present payment.
      select coverage.period_starts_at, later.transaction_id into successor_start, successor_transaction
        from commercial_private.paddle_payments later
        join commercial_private.subscriptions coverage on coverage.id = later.membership_id
        where (later.environment, later.subscription_id, later.user_id, later.customer_id, later.internal_price_id)
          = ('sandbox', subscription_ref, subject, customer_ref, catalog_price.id)
          and coverage.period_starts_at > starts_at
        order by coverage.period_starts_at limit 1;
      historical := successor_start is not null or ends_at <= checked_at;
      if successor_start >= ends_at then
        successor_start := null;
        successor_transaction := null;
      end if;
    end if;

    -- A verified capture may replace overlapping coverage of this agreement or correct a historical
    -- cutoff when it arrives late. The predecessor keeps its original captured transaction and dates.
    if agreement.subscription_id is not null then
      select prior.membership_id, prior.transaction_id into predecessor_membership, predecessor_transaction
        from commercial_private.paddle_payments prior
        join commercial_private.subscriptions coverage on coverage.id = prior.membership_id
        where (prior.environment, prior.subscription_id, prior.user_id, prior.customer_id, prior.internal_price_id)
          = ('sandbox', subscription_ref, subject, customer_ref, catalog_price.id)
          and coverage.period_starts_at < starts_at and coverage.period_ends_at > starts_at
          and ((not historical and prior.superseded_at is null and coverage.status in ('active', 'past_due', 'expired'))
            or (historical and coalesce(prior.superseded_at, coverage.period_ends_at) > starts_at
              and coverage.status in ('expired', 'refunded', 'cancelled')))
        order by (coverage.status in ('active', 'past_due')) desc, coverage.period_starts_at desc limit 1;
    end if;
  end if;

  if exists (select from commercial_private.subscriptions
    where source = 'web' and external_subscription_ref = 'paddle:sandbox:' || subscription_ref and period_starts_at = starts_at)
    or (not historical and exists (select from commercial_private.subscriptions
      where user_id = subject and status in ('active', 'past_due') and period_ends_at > checked_at
        and id is distinct from predecessor_membership and period_starts_at < ends_at and period_ends_at > starts_at)) then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;

  if not canceled_credit_history then
    insert into commercial_private.paddle_subscriptions as existing
      (environment, subscription_id, user_id, customer_id, internal_price_id, provider_status, provider_updated_at, cancel_at,
        provider_period_starts_at, provider_period_ends_at)
      values ('sandbox', subscription_ref, subject, customer_ref, catalog_price.id, provider_state, subscription_updated_at,
        scheduled_cancel, provider_starts_at, provider_ends_at)
      on conflict (environment, subscription_id) do update set
        provider_status = excluded.provider_status, provider_updated_at = excluded.provider_updated_at, cancel_at = excluded.cancel_at,
        provider_period_starts_at = excluded.provider_period_starts_at, provider_period_ends_at = excluded.provider_period_ends_at
        where existing.provider_updated_at < excluded.provider_updated_at;
    select * into strict agreement from commercial_private.paddle_subscriptions
      where environment = 'sandbox' and subscription_id = subscription_ref;
    -- The unique binding also protects an unexpected simultaneous event for another owner.
  end if;
  if (agreement.user_id, agreement.customer_id, agreement.internal_price_id) is distinct from (subject, customer_ref, catalog_price.id) then
    raise exception 'Conflicting Paddle subscription identity' using errcode = '23514';
  end if;

  period_status := case
    when revoked then 'refunded'
    when canceled_credit_history and ends_at > canceled_at then 'cancelled'
    when historical or ends_at <= checked_at then 'expired'
    when agreement.provider_status = 'canceled' then 'cancelled'
    else 'active' end;
  if predecessor_membership is not null and not historical then
    update commercial_private.subscriptions set status = 'expired', auto_renew = false, cancel_at_period_end = false
      where id = predecessor_membership and status in ('active', 'past_due');
  end if;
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
      coalesce(period_status = 'active' and agreement.provider_status = 'active'
        and agreement.cancel_at = coalesce(agreement.provider_period_ends_at, ends_at), false))
    returning id into membership;
  insert into commercial_private.paddle_payments
    (environment, transaction_id, subscription_id, user_id, customer_id, internal_price_id, membership_id,
      superseded_at, superseded_by_transaction_id, settlement_kind, settled_subtotal_cents, settled_tax_cents,
      credit_amount_cents, captured_amount_cents)
    values ('sandbox', transaction_ref, subscription_ref, subject, customer_ref, catalog_price.id, membership,
      successor_start, successor_transaction, case when credited then 'credit' else 'cash' end, subtotal_cents, tax_cents,
      credited_cents, case when credited then 0 else null end);
  if predecessor_transaction is not null then
    update commercial_private.paddle_payments set superseded_at = starts_at, superseded_by_transaction_id = transaction_ref
      where environment = 'sandbox' and transaction_id = predecessor_transaction;
  end if;
  update commercial_private.paddle_checkouts set state = 'paid',
    payment_status = case when revoked then 'reversed' else 'paid' end, payment_updated_at = updated_at
    where id = checkout.id and state = 'open';

  return commercial_private.finish_paddle_event(p_event_id, 'applied');
end;
$$;

create or replace function commercial_private.get_paddle_recovery_event(p_event_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when exists (
        select from commercial_private.paddle_event_recoveries r
        where r.environment = e.environment and r.event_id = e.event_id and r.outcome = 'applied'
      ) then jsonb_build_object('status', 'duplicate')
      else jsonb_build_object('status', 'eligible', 'eventType', e.event_type,
        'entityId', e.entity_id, 'occurredAt', e.occurred_at, 'outcome', coalesce(e.outcome, 'pending'))
    end
    from commercial_private.paddle_events e
    where e.environment = 'sandbox' and e.event_id = p_event_id
      and ((e.outcome = 'ignored' and e.event_type in ('transaction.completed', 'adjustment.created', 'adjustment.updated'))
        or (e.outcome is null and e.event_type = 'transaction.completed'))
  ), jsonb_build_object('status', 'ineligible'))
$$;

create or replace function commercial_private.recover_paddle_event(p_event_id text, p_snapshot jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  event commercial_private.paddle_events%rowtype;
  state text := p_snapshot->>'paymentState';
  transaction_ref text := p_snapshot->>'transactionId';
  version_at timestamptz := (p_snapshot->>'providerUpdatedAt')::timestamptz;
  result text;
begin
  select * into event from commercial_private.paddle_events
  where environment = 'sandbox' and event_id = p_event_id for update;
  if not found or not coalesce(
    (event.outcome = 'ignored' and event.event_type in ('transaction.completed', 'adjustment.created', 'adjustment.updated'))
    or (event.outcome is null and event.event_type = 'transaction.completed'), false
  ) then
    return jsonb_build_object('status', 'ineligible');
  end if;
  if exists (
    select from commercial_private.paddle_event_recoveries
    where environment = 'sandbox' and event_id = p_event_id and outcome = 'applied'
  ) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  if not coalesce(transaction_ref ~ '^txn_[a-z0-9]{26}$' and isfinite(version_at), false)
    or not coalesce(
      case when event.event_type = 'transaction.completed' then
        (state = 'credited' or (state = 'paid' and event.outcome = 'ignored')) and p_snapshot->>'source' = 'transaction'
        and p_snapshot->>'transactionOrigin' = 'subscription_recurring' and transaction_ref = event.entity_id
      else
        state = 'revoked' and p_snapshot->>'source' = 'adjustment' and p_snapshot->>'adjustmentId' = event.entity_id
      end, false
    ) then
    return jsonb_build_object('status', 'ineligible');
  end if;

  result := commercial_private.apply_paddle_event_internal(p_event_id, p_snapshot, true)->>'status';
  -- Recovery is separate evidence. Keep the first signed inbox outcome as it was.
  if event.outcome is null then
    update commercial_private.paddle_events set outcome = null, processed_at = null
    where environment = 'sandbox' and event_id = p_event_id;
  end if;
  insert into commercial_private.paddle_event_recoveries
    (environment, event_id, transaction_id, payment_state, provider_updated_at, outcome, original_outcome)
  values ('sandbox', p_event_id, transaction_ref, state, version_at, result, coalesce(event.outcome, 'pending'));
  return jsonb_build_object('status', result);
end;
$$;

notify pgrst, 'reload schema';
commit;
