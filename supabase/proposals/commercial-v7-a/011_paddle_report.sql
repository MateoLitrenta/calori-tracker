-- Read-only Sandbox reconciliation snapshot for a single synthetic account.
begin;

create function commercial_private.read_paddle_report_snapshot(
  p_user_id uuid, p_from timestamptz, p_to timestamptz, p_entity_ids text[]
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  snapshot jsonb;
  row_limit constant integer := 600;
begin
  if p_user_id is null or p_from is null or p_to is null
    or not isfinite(p_from) or not isfinite(p_to)
    or p_to <= p_from or p_to - p_from > interval '168 hours' then
    raise exception 'invalid Paddle report account or time range' using errcode = '22023';
  end if;

  -- The caller supplies entity IDs only after verifying their owner via Paddle.
  if p_entity_ids is null or cardinality(p_entity_ids) > 600
    or coalesce(array_ndims(p_entity_ids), 1) <> 1
    or exists (
      select from unnest(p_entity_ids) as supplied(id)
      where supplied.id is null or supplied.id !~ '^(txn|sub|adj)_[a-z0-9]{26}$'
    ) then
    raise exception 'invalid Paddle report entity IDs' using errcode = '22023';
  end if;

  with report_account as (
    select a.user_id, a.customer_id, a.app_user_id
    from commercial_private.paddle_accounts a
    join auth.users u on u.id = a.user_id
    where a.environment = 'sandbox' and a.user_id = p_user_id and a.customer_id is not null
      and u.email ~ '^calori-staging-[a-z0-9]{1,16}@example[.]test$'
  ), report_prices as (
    select mapping.internal_price_id, mapping.price_id, mapping.product_id,
      price.amount_cents, price.currency, price.billing_period
    from commercial_private.paddle_prices mapping
    join commercial_private.prices price on price.id = mapping.internal_price_id
    where mapping.environment = 'sandbox'
    order by mapping.internal_price_id limit (row_limit + 1)
  ), report_checkouts as (
    select checkout.transaction_id, checkout.internal_price_id
    from commercial_private.paddle_checkouts checkout
    join report_account account on checkout.user_id = account.user_id and checkout.customer_id = account.customer_id
    where checkout.environment = 'sandbox' and checkout.transaction_id is not null
    order by checkout.transaction_id limit (row_limit + 1)
  ), report_subscriptions as (
    select agreement.subscription_id, agreement.customer_id, agreement.internal_price_id,
      agreement.provider_status, agreement.provider_period_starts_at, agreement.provider_period_ends_at
    from commercial_private.paddle_subscriptions agreement
    join report_account account on agreement.user_id = account.user_id and agreement.customer_id = account.customer_id
    where agreement.environment = 'sandbox'
    order by agreement.subscription_id limit (row_limit + 1)
  ), report_payments as (
    select payment.transaction_id, payment.subscription_id, payment.customer_id, payment.internal_price_id,
      payment.membership_id, payment.settlement_kind, payment.settled_subtotal_cents, payment.settled_tax_cents,
      payment.credit_amount_cents, payment.captured_amount_cents, payment.superseded_at
    from commercial_private.paddle_payments payment
    join report_account account on payment.user_id = account.user_id and payment.customer_id = account.customer_id
    where payment.environment = 'sandbox'
    order by payment.transaction_id limit (row_limit + 1)
  ), report_coverages as (
    select coverage.id, split_part(coverage.external_subscription_ref, ':', 3) as subscription_id,
      coverage.price_id, coverage.status, coverage.period_starts_at, coverage.period_ends_at
    from commercial_private.subscriptions coverage
    join report_account account on coverage.user_id = account.user_id
    where coverage.source = 'web' and coverage.external_subscription_ref ~ '^paddle:sandbox:sub_[a-z0-9]{26}$'
    order by coverage.id limit (row_limit + 1)
  ), report_entity_candidates as (
    select transaction_id as id, true as locally_owned from report_checkouts
    union select transaction_id, true from report_payments
    union select subscription_id, true from report_subscriptions
    union select subscription_id, true from report_coverages
    union select unnest(p_entity_ids), false
  ), report_entities as (
    -- Provider attestation extends the scope to unbound IDs. Existing bindings decide local ownership.
    select distinct candidate.id
    from report_entity_candidates candidate
    where not exists (
      select from commercial_private.paddle_checkouts checkout
      where checkout.transaction_id = candidate.id
        and (not candidate.locally_owned or (checkout.environment = 'sandbox' and checkout.user_id <> p_user_id))
    ) and not exists (
      select from commercial_private.paddle_payments payment
      where payment.transaction_id = candidate.id
        and (not candidate.locally_owned or (payment.environment = 'sandbox' and payment.user_id <> p_user_id))
    ) and not exists (
      select from commercial_private.paddle_subscriptions agreement
      where agreement.subscription_id = candidate.id
        and (not candidate.locally_owned or (agreement.environment = 'sandbox' and agreement.user_id <> p_user_id))
    ) and not exists (
      select from commercial_private.subscriptions coverage
      where coverage.source = 'web'
        and ((coverage.external_subscription_ref = 'paddle:sandbox:' || candidate.id and coverage.user_id <> p_user_id)
          or (not candidate.locally_owned and coverage.external_subscription_ref = 'paddle:production:' || candidate.id))
    )
  ), report_events as (
    select event.environment, event.event_id, event.entity_id, event.event_type, event.occurred_at, event.outcome
    from commercial_private.paddle_events event
    join report_entities entity on entity.id = event.entity_id
    where event.environment = 'sandbox' and event.occurred_at >= p_from and event.occurred_at < p_to
      and exists (select from report_account)
    order by event.occurred_at, event.event_id limit (row_limit + 1)
  ), report_revenuecat as (
    select sync.subscription_id, sync.app_user_id, sync.internal_price_id, sync.synced_at, sync.last_error
    from commercial_private.revenuecat_paddle_sync sync
    join report_account account on sync.user_id = account.user_id and sync.customer_id = account.customer_id
      and sync.app_user_id = account.app_user_id
    where sync.provider = 'paddle' and sync.environment = 'sandbox'
    order by sync.subscription_id limit (row_limit + 1)
  )
  select jsonb_build_object(
    'account', jsonb_build_object('userId', account.user_id, 'customerId', account.customer_id,
      'appUserId', account.app_user_id),
    'prices', coalesce((
      select jsonb_agg(jsonb_build_object('internalPriceId', p.internal_price_id, 'priceId', p.price_id,
        'productId', p.product_id, 'amountCents', p.amount_cents, 'currency', p.currency, 'interval', p.billing_period)
        order by p.internal_price_id) from report_prices p
    ), '[]'::jsonb),
    'checkouts', coalesce((
      select jsonb_agg(jsonb_build_object('transactionId', c.transaction_id, 'internalPriceId', c.internal_price_id)
        order by c.transaction_id) from report_checkouts c
    ), '[]'::jsonb),
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('subscriptionId', s.subscription_id, 'customerId', s.customer_id,
        'internalPriceId', s.internal_price_id, 'status', s.provider_status,
        'periodStartsAt', s.provider_period_starts_at, 'periodEndsAt', s.provider_period_ends_at)
        order by s.subscription_id) from report_subscriptions s
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object('transactionId', p.transaction_id, 'subscriptionId', p.subscription_id,
        'customerId', p.customer_id, 'internalPriceId', p.internal_price_id, 'membershipId', p.membership_id,
        'kind', p.settlement_kind, 'subtotalCents', p.settled_subtotal_cents, 'taxCents', p.settled_tax_cents,
        'creditCents', p.credit_amount_cents, 'capturedCents', p.captured_amount_cents, 'supersededAt', p.superseded_at)
        order by p.transaction_id) from report_payments p
    ), '[]'::jsonb),
    'coverages', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'subscriptionId', c.subscription_id,
        'internalPriceId', c.price_id, 'status', c.status, 'periodStartsAt', c.period_starts_at,
        'periodEndsAt', c.period_ends_at) order by c.id) from report_coverages c
    ), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('eventId', e.event_id, 'entityId', e.entity_id, 'eventType', e.event_type,
        'occurredAt', e.occurred_at, 'outcome', e.outcome, 'recoveryOutcome', recovery.outcome)
        order by e.occurred_at, e.event_id)
      from report_events e
      left join lateral (
        select r.outcome
        from commercial_private.paddle_event_recoveries r
        where r.environment = e.environment and r.event_id = e.event_id
        order by (r.outcome = 'applied') desc, r.attempted_at desc, r.id desc limit 1
      ) recovery on true
    ), '[]'::jsonb),
    'revenueCat', coalesce((
      select jsonb_agg(jsonb_build_object('subscriptionId', r.subscription_id, 'appUserId', r.app_user_id,
        'internalPriceId', r.internal_price_id, 'syncedAt', r.synced_at, 'lastError', r.last_error)
        order by r.subscription_id) from report_revenuecat r
    ), '[]'::jsonb)
  ) into snapshot
  from report_account account;

  if exists (select from jsonb_each(snapshot - 'account') as collection where jsonb_array_length(collection.value) > row_limit) then
    raise exception 'Paddle report exceeds snapshot row limit' using errcode = '22023';
  end if;
  return coalesce(snapshot, 'null'::jsonb);
end;
$$;

create function public.read_paddle_report_snapshot(
  p_user_id uuid, p_from timestamptz, p_to timestamptz, p_entity_ids text[] default '{}'
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select commercial_private.read_paddle_report_snapshot(p_user_id, p_from, p_to, p_entity_ids)
$$;

revoke all on function public.read_paddle_report_snapshot(uuid, timestamptz, timestamptz, text[]),
  commercial_private.read_paddle_report_snapshot(uuid, timestamptz, timestamptz, text[])
  from public, anon, authenticated, service_role;
grant execute on function public.read_paddle_report_snapshot(uuid, timestamptz, timestamptz, text[]),
  commercial_private.read_paddle_report_snapshot(uuid, timestamptz, timestamptz, text[])
  to service_role;

notify pgrst, 'reload schema';

commit;
