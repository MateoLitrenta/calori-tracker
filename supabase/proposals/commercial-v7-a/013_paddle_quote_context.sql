-- Server-side quote input for the isolated Paddle Sandbox laboratory. Apply after 012.
begin;

create function commercial_private.read_paddle_quote_context(p_user_id uuid, p_plan text, p_interval text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  checked_at constant timestamptz := pg_catalog.statement_timestamp();
  unavailable constant jsonb := '{"status":"unavailable"}'::jsonb;
  membership commercial_private.subscriptions%rowtype;
  agreement commercial_private.paddle_subscriptions%rowtype;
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

    select provider.* into agreement
    from commercial_private.paddle_payments payment
    join commercial_private.paddle_subscriptions provider on
      (provider.environment, provider.subscription_id, provider.user_id, provider.customer_id, provider.internal_price_id) =
      (payment.environment, payment.subscription_id, payment.user_id, payment.customer_id, payment.internal_price_id)
    where payment.membership_id = membership.id and payment.user_id = p_user_id
      and payment.environment = 'sandbox' and payment.internal_price_id = membership.price_id
      and payment.superseded_at is null and payment.superseded_by_transaction_id is null
      and membership.external_subscription_ref = 'paddle:sandbox:' || provider.subscription_id
      and provider.provider_status = 'active' and provider.cancel_at is null
      and (provider.provider_period_starts_at, provider.provider_period_ends_at) =
        (membership.period_starts_at, membership.period_ends_at);
    if not found then return unavailable; end if;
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

  -- Source terms come from the immutable paid membership. Only the target
  -- uses the current catalogue version and its approved Sandbox mapping.
  select pg_catalog.jsonb_object_agg(requested.side, pg_catalog.jsonb_build_object(
    'internalPriceId', price.id, 'plan', price.plan_id, 'interval', price.billing_period,
    'amountCents', price.amount_cents, 'market', price.market, 'currency', price.currency,
    'version', price.version, 'effectiveFrom', price.effective_from,
    'priceId', mapping.price_id, 'productId', mapping.product_id
  )) into offers
  from (values ('source', membership.price_id), ('target', target_price_id)) requested(side, id)
  join commercial_private.prices price on price.id = requested.id
  join commercial_private.paddle_prices mapping on mapping.environment = 'sandbox' and mapping.internal_price_id = price.id
  where price.currency = 'USD' and price.market = 'GLOBAL' and price.effective_from <= checked_at;

  if (membership.id is not null and offers->'source' is null)
    or (target_price_id is not null and offers->'target' is null) then
    return unavailable;
  end if;

  return pg_catalog.jsonb_build_object(
    'status', 'eligible', 'ownerId', p_user_id, 'environment', 'sandbox',
    'subscriptionId', agreement.subscription_id, 'customerId', agreement.customer_id,
    'membershipId', membership.id, 'providerUpdatedAt', agreement.provider_updated_at,
    'periodStartsAt', membership.period_starts_at, 'periodEndsAt', membership.period_ends_at,
    'source', offers->'source', 'target', offers->'target'
  );
end;
$$;

create function public.read_paddle_quote_context(p_user_id uuid, p_plan text, p_interval text)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select commercial_private.read_paddle_quote_context(p_user_id, p_plan, p_interval) $$;

revoke all on function commercial_private.read_paddle_quote_context(uuid, text, text),
  public.read_paddle_quote_context(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function commercial_private.read_paddle_quote_context(uuid, text, text),
  public.read_paddle_quote_context(uuid, text, text) to service_role;

notify pgrst, 'reload schema';
commit;
