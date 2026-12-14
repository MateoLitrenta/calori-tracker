-- Expose the verified billing cycle separately from paid access. Apply after 014.
begin;

create or replace function commercial_private.read_paddle_quote_context(p_user_id uuid, p_plan text, p_interval text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  checked_at constant timestamptz := pg_catalog.statement_timestamp();
  unavailable constant jsonb := '{"status":"unavailable"}'::jsonb;
  membership commercial_private.subscriptions%rowtype;
  agreement commercial_private.paddle_subscriptions%rowtype;
  effective_payment commercial_private.paddle_payments%rowtype;
  historical_price_id text;
  target_price_id text;
  offers jsonb;
begin
  if p_user_id is null or not coalesce(
      (p_plan = 'free' and p_interval is null)
      or (p_plan in ('pro', 'ultra') and p_interval in ('month', 'year')), false)
    or not commercial_private.is_enabled()
    or not exists (
      select from auth.users
      where id = p_user_id and email ~ '^calori-staging-[a-z0-9]{1,16}@example[.]test$'
    ) then
    return unavailable;
  end if;

  -- Resolve the open membership from the verified owner only. An ineligible
  -- agreement must not be mistaken for a Free account with no commitment.
  select * into membership from commercial_private.subscriptions
  where user_id = p_user_id and status in ('active', 'past_due');

  if found then
    if membership.source <> 'web' or membership.status <> 'active'
      or membership.period_starts_at > checked_at or membership.period_ends_at <= checked_at
      or not membership.auto_renew or membership.cancel_at_period_end
      or (membership.plan_id, membership.billing_period) is not distinct from (p_plan, p_interval) then
      return unavailable;
    end if;

    select payment.* into effective_payment
    from commercial_private.paddle_payments payment
    where payment.membership_id = membership.id and payment.user_id = p_user_id
      and payment.environment = 'sandbox' and payment.internal_price_id = membership.price_id
      and payment.superseded_at is null and payment.superseded_by_transaction_id is null;
    if not found then return unavailable; end if;

    select provider.* into agreement
    from commercial_private.paddle_subscriptions provider
    where (provider.environment, provider.subscription_id, provider.user_id, provider.customer_id, provider.internal_price_id) =
      (effective_payment.environment, effective_payment.subscription_id, effective_payment.user_id,
        effective_payment.customer_id, effective_payment.internal_price_id)
      and membership.external_subscription_ref = 'paddle:sandbox:' || provider.subscription_id
      and provider.provider_status = 'active' and provider.cancel_at is null
      and pg_catalog.isfinite(provider.provider_period_starts_at)
      and provider.provider_period_starts_at <= membership.period_starts_at
      and provider.provider_period_ends_at = membership.period_ends_at;
    if not found then return unavailable; end if;

    historical_price_id := membership.price_id;
    if effective_payment.settlement_kind = 'upgrade' then
      -- 014 starts the replacement coverage at acceptance/receipt without
      -- restarting the provider cycle. Require the chain recorded when it settled.
      select intent.original_price_id into historical_price_id
      from commercial_private.paddle_upgrade_intents intent
      join commercial_private.subscriptions original_coverage on original_coverage.id = intent.original_membership_id
      join commercial_private.paddle_payments original_payment on original_payment.membership_id = original_coverage.id
      join commercial_private.paddle_events event
        on (event.environment, event.event_id, event.entity_id) = (intent.environment, intent.event_id, intent.transaction_id)
      where (intent.environment, intent.transaction_id, intent.subscription_id, intent.user_id, intent.customer_id) =
        (effective_payment.environment, effective_payment.transaction_id, effective_payment.subscription_id,
          effective_payment.user_id, effective_payment.customer_id)
        and intent.state = 'settled' and intent.receipt = 'settled'
        and event.event_type = 'transaction.completed' and event.outcome = 'applied'
        and event.occurred_at = intent.receipt_at and agreement.provider_updated_at >= intent.receipt_at
        and intent.target_price_id = membership.price_id and intent.interval = membership.billing_period
        and membership.plan_id = 'ultra'
        and original_coverage.user_id = membership.user_id and original_coverage.source = 'web'
        and original_coverage.plan_id = 'pro' and original_coverage.price_id = intent.original_price_id
        and original_coverage.status = 'expired' and original_coverage.billing_period = membership.billing_period
        and original_coverage.external_subscription_ref = membership.external_subscription_ref
        and (original_coverage.period_starts_at, original_coverage.period_ends_at) =
          (agreement.provider_period_starts_at, agreement.provider_period_ends_at)
        and (original_payment.environment, original_payment.subscription_id, original_payment.user_id,
          original_payment.customer_id, original_payment.internal_price_id) =
          (intent.environment, intent.subscription_id, intent.user_id, intent.customer_id, intent.original_price_id)
        and original_payment.superseded_by_transaction_id = effective_payment.transaction_id
        and original_payment.superseded_at = membership.period_starts_at
        and intent.accepted_terms->>'membershipId' = original_coverage.id::text
        and intent.accepted_terms->>'sourcePriceId' = intent.original_price_id
        and intent.accepted_terms->>'targetPriceId' = intent.target_price_id
        and (intent.accepted_terms->>'periodStartsAt')::timestamptz = agreement.provider_period_starts_at
        and (intent.accepted_terms->>'periodEndsAt')::timestamptz = agreement.provider_period_ends_at
        and pg_catalog.isfinite((intent.accepted_terms->>'effectiveAt')::timestamptz)
        and greatest((intent.accepted_terms->>'effectiveAt')::timestamptz, intent.receipt_at) = membership.period_starts_at
        and membership.period_starts_at > agreement.provider_period_starts_at;
      if not found then return unavailable; end if;
    elsif agreement.provider_period_starts_at <> membership.period_starts_at then
      return unavailable;
    end if;
  elsif p_plan = 'free' or exists (
    select from commercial_private.subscriptions
    where user_id = p_user_id and status = 'pending' and period_ends_at > checked_at
  ) then
    return unavailable;
  end if;

  if exists (
    select from commercial_private.paddle_subscriptions other
    where other.environment = 'sandbox' and other.user_id = p_user_id
      and other.provider_status <> 'canceled' and other.subscription_id is distinct from agreement.subscription_id
  ) then
    return unavailable;
  end if;

  if p_plan <> 'free' then
    if not commercial_private.paddle_sandbox_catalog_ready() then return unavailable; end if;
    select price.id into target_price_id from commercial_private.prices price
    where price.plan_id = p_plan and price.billing_period = p_interval
      and price.currency = 'USD' and price.market = 'GLOBAL' and price.effective_from <= checked_at
    order by price.effective_from desc limit 1;
    if not found then return unavailable; end if;
  end if;

  -- Effective and historical terms come from persisted payments. Only the
  -- destination uses the current catalogue version and its Sandbox mapping.
  select pg_catalog.jsonb_object_agg(requested.side, pg_catalog.jsonb_build_object(
    'internalPriceId', price.id, 'plan', price.plan_id, 'interval', price.billing_period,
    'amountCents', price.amount_cents, 'market', price.market, 'currency', price.currency,
    'version', price.version, 'effectiveFrom', price.effective_from,
    'priceId', mapping.price_id, 'productId', mapping.product_id
  )) into offers
  from (values ('source', membership.price_id), ('historical', historical_price_id), ('target', target_price_id)) requested(side, id)
  join commercial_private.prices price on price.id = requested.id
  join commercial_private.paddle_prices mapping on mapping.environment = 'sandbox' and mapping.internal_price_id = price.id
  where price.currency = 'USD' and price.market = 'GLOBAL' and price.effective_from <= checked_at;

  if (membership.id is not null and (offers->'source' is null or offers->'historical' is null))
    or (target_price_id is not null and offers->'target' is null) then
    return unavailable;
  end if;

  return pg_catalog.jsonb_build_object(
    'status', 'eligible', 'ownerId', p_user_id, 'environment', 'sandbox',
    'subscriptionId', agreement.subscription_id, 'customerId', agreement.customer_id,
    'membershipId', membership.id, 'providerUpdatedAt', agreement.provider_updated_at,
    'periodStartsAt', membership.period_starts_at, 'periodEndsAt', membership.period_ends_at,
    'billingPeriodStartsAt', agreement.provider_period_starts_at, 'billingPeriodEndsAt', agreement.provider_period_ends_at,
    'source', offers->'source', 'historical', offers->'historical', 'target', offers->'target'
  );
exception
  when data_exception then return unavailable;
end;
$$;

notify pgrst, 'reload schema';
commit;
