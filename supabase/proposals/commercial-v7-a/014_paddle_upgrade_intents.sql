-- 7C.3D.2. Apply only to the synthetic commercial laboratory, after 013.
begin;

-- The current agreement can change price. Keep its owner/customer binding and
-- retain each historical price version through a separate immutable mapping.
alter table commercial_private.paddle_subscriptions
  add constraint paddle_subscription_owner_customer unique (environment, subscription_id, user_id, customer_id);

do $$
declare
  source regclass;
  binding_name text;
begin
  foreach source in array array[
    'commercial_private.paddle_payments'::regclass,
    'commercial_private.revenuecat_paddle_sync'::regclass
  ] loop
    select conname into strict binding_name
    from pg_catalog.pg_constraint
    where conrelid = source and contype = 'f'
      and confrelid = 'commercial_private.paddle_subscriptions'::regclass;
    execute pg_catalog.format('alter table %s drop constraint %I', source, binding_name);
  end loop;
end;
$$;

alter table commercial_private.paddle_payments
  add constraint paddle_payment_subscription_owner_customer
    foreign key (environment, subscription_id, user_id, customer_id)
    references commercial_private.paddle_subscriptions (environment, subscription_id, user_id, customer_id),
  add constraint paddle_payment_historical_price
    foreign key (environment, internal_price_id)
    references commercial_private.paddle_prices (environment, internal_price_id),
  drop constraint paddle_settlement_terms,
  add constraint paddle_settlement_terms check (
    (settlement_kind = 'cash' and settled_subtotal_cents is null and settled_tax_cents is null
      and credit_amount_cents is null and captured_amount_cents is null)
    or (settlement_kind = 'credit' and environment = 'sandbox'
      and settled_subtotal_cents is not null and settled_subtotal_cents between 0 and 999999999999
      and settled_tax_cents is not null and settled_tax_cents between 0 and 999999999999
      and credit_amount_cents is not null and credit_amount_cents between 1 and 999999999999
      and captured_amount_cents is not null and captured_amount_cents = 0
      and credit_amount_cents = settled_subtotal_cents + settled_tax_cents)
    or (settlement_kind = 'upgrade' and environment = 'sandbox'
      and settled_subtotal_cents is not null and settled_subtotal_cents between 0 and 999999999999
      and settled_tax_cents is not null and settled_tax_cents between 0 and 999999999999
      and credit_amount_cents is not null and credit_amount_cents between 0 and 999999999999
      and captured_amount_cents is not null and captured_amount_cents between 0 and 999999999999
      and captured_amount_cents + credit_amount_cents > 0
      and captured_amount_cents = settled_subtotal_cents + settled_tax_cents)
  );

-- Carry forward the existing association and its historical result. The
-- existing RevenueCat claim only selects a row if its price is still current.
alter table commercial_private.revenuecat_paddle_sync
  add constraint revenuecat_paddle_subscription_owner_customer
    foreign key (environment, subscription_id, user_id, customer_id)
    references commercial_private.paddle_subscriptions (environment, subscription_id, user_id, customer_id) on delete cascade,
  add constraint revenuecat_paddle_historical_price
    foreign key (environment, internal_price_id)
    references commercial_private.paddle_prices (environment, internal_price_id);

create table commercial_private.paddle_upgrade_intents (
  intent_id uuid primary key,
  environment text not null default 'sandbox' check (environment = 'sandbox'),
  source text not null default 'paddle_simulated' check (source = 'paddle_simulated'),
  user_id uuid not null,
  app_user_id uuid not null,
  subscription_id text not null,
  customer_id text not null,
  original_membership_id uuid not null references commercial_private.subscriptions (id),
  interval text not null check (interval in ('month', 'year')),
  original_price_id text not null,
  target_price_id text not null,
  quote_fingerprint text not null check (quote_fingerprint ~ '^([A-Za-z0-9_-]{43}|[a-f0-9]{64})$'),
  accepted_terms jsonb not null,
  quote_expires_at timestamptz not null check (isfinite(quote_expires_at)),
  transaction_id text not null unique check (transaction_id ~ '^txn_[a-z0-9]{26}$'),
  event_id text not null unique check (event_id ~ '^evt_[a-z0-9]{26}$'),
  pending_event_id text not null unique check (pending_event_id ~ '^evt_[a-z0-9]{26}$'),
  state text not null default 'requested' check (state in ('requested', 'processing', 'pending', 'settled', 'failed', 'review_required')),
  requested_at timestamptz not null default clock_timestamp(),
  processing_at timestamptz,
  receipt_at timestamptz,
  receipt text check (receipt in ('settled', 'failed', 'pending', 'review')),
  settled_at timestamptz,
  unique (user_id, quote_fingerprint),
  foreign key (environment, subscription_id, user_id, customer_id)
    references commercial_private.paddle_subscriptions (environment, subscription_id, user_id, customer_id),
  foreign key (environment, user_id, customer_id, app_user_id)
    references commercial_private.paddle_accounts (environment, user_id, customer_id, app_user_id),
  foreign key (environment, original_price_id) references commercial_private.paddle_prices (environment, internal_price_id),
  foreign key (environment, target_price_id) references commercial_private.paddle_prices (environment, internal_price_id),
  check (original_price_id <> target_price_id and event_id <> pending_event_id),
  check ((receipt is null) = (receipt_at is null)),
  check (receipt_at is null or (processing_at is not null and receipt_at >= processing_at)),
  check ((settled_at is not null) = (state = 'settled')),
  check (settled_at is null or (receipt = 'settled' and settled_at >= receipt_at)),
  check (state <> 'pending' or (receipt is not null and receipt in ('settled', 'failed', 'pending'))),
  check (state <> 'requested' or processing_at is null)
);

create unique index paddle_one_open_upgrade_by_owner on commercial_private.paddle_upgrade_intents (user_id)
  where state in ('requested', 'processing', 'pending', 'review_required');

alter table commercial_private.paddle_upgrade_intents enable row level security;
revoke all on commercial_private.paddle_upgrade_intents from public, anon, authenticated, service_role;

-- A synthetic entitlement must not feed an external RevenueCat sync, even
-- if there is no old queue entry. Preserve its UUID and all prior sync history.
alter function commercial_private.revenuecat_paddle_candidates(text, timestamptz)
  rename to revenuecat_paddle_candidates_7c2;
create function commercial_private.revenuecat_paddle_candidates(p_subscription_id text, p_checked_at timestamptz)
returns table (
  environment text, subscription_id text, user_id uuid, customer_id text,
  internal_price_id text, app_user_id uuid, price_id text
)
language sql stable security invoker set search_path = '' as $$
  select candidate.* from commercial_private.revenuecat_paddle_candidates_7c2(p_subscription_id, p_checked_at) candidate
  where not exists (
    select from commercial_private.paddle_upgrade_intents intent
    where intent.environment = candidate.environment and intent.subscription_id = candidate.subscription_id
      and intent.state = 'settled'
  )
$$;
revoke all on function commercial_private.revenuecat_paddle_candidates(text, timestamptz),
  commercial_private.revenuecat_paddle_candidates_7c2(text, timestamptz)
  from public, anon, authenticated, service_role;

create function commercial_private.paddle_upgrade_view(p_intent commercial_private.paddle_upgrade_intents)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select case when p_intent.intent_id is null then '{"status":"unavailable"}'::jsonb
    else pg_catalog.jsonb_build_object(
      'status', p_intent.state, 'intentId', p_intent.intent_id, 'interval', p_intent.interval,
      'quoteFingerprint', p_intent.quote_fingerprint,
      'transactionId', p_intent.transaction_id, 'eventId', p_intent.event_id, 'pendingEventId', p_intent.pending_event_id,
      'requestedAt', p_intent.requested_at, 'processingAt', p_intent.processing_at,
      'receiptAt', p_intent.receipt_at, 'receipt', p_intent.receipt, 'terms', p_intent.accepted_terms
    )
  end
$$;

create function commercial_private.paddle_upgrade_terms_valid(p_terms jsonb, p_checked_at timestamptz)
returns boolean language plpgsql immutable security invoker set search_path = '' as $$
declare
  amounts constant text[] := array[
    'remainingTimeCreditCents','newProratedChargeCents','taxCents','existingCreditCents','dueTodayCents',
    'nextChargeCents','sourceUnitAmountCents','targetUnitAmountCents',
    'newSubtotalCents','newTaxCents','oldSubtotalCents','oldTaxCents'
  ];
  dates constant text[] := array['periodStartsAt','periodEndsAt','providerUpdatedAt','quoteExpiresAt','effectiveAt'];
  strings constant text[] := array[
    'source','currency','sourcePriceId','targetPriceId','subscriptionId','customerId','membershipId',
    'sourcePaddlePriceId','targetPaddlePriceId','sourceProductId','targetProductId'
  ];
  term_name text;
  effective_at timestamptz;
  ends_at timestamptz;
  expires_at timestamptz;
  new_charge bigint;
  old_credit bigint;
  capture bigint;
  existing_credit bigint;
begin
  if pg_catalog.jsonb_typeof(p_terms) is distinct from 'object'
    or (select count(*) from pg_catalog.jsonb_object_keys(p_terms)) <> 28
    or not (p_terms ?& (amounts || dates || strings)) then return false; end if;
  foreach term_name in array amounts loop
    if pg_catalog.jsonb_typeof(p_terms->term_name) is distinct from 'number'
      or (p_terms->>term_name) !~ '^[0-9]{1,12}$' then return false; end if;
  end loop;
  foreach term_name in array dates loop
    if not coalesce(pg_catalog.jsonb_typeof(p_terms->term_name) = 'string'
      and (p_terms->>term_name) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?(Z|[+-][0-9]{2}:[0-9]{2})$',
      false) then return false; end if;
  end loop;
  foreach term_name in array strings loop
    if pg_catalog.jsonb_typeof(p_terms->term_name) is distinct from 'string'
      or length(p_terms->>term_name) not between 1 and 96 then return false; end if;
  end loop;

  effective_at := (p_terms->>'effectiveAt')::timestamptz;
  ends_at := (p_terms->>'periodEndsAt')::timestamptz;
  expires_at := (p_terms->>'quoteExpiresAt')::timestamptz;
  new_charge := (p_terms->>'newProratedChargeCents')::bigint;
  old_credit := (p_terms->>'remainingTimeCreditCents')::bigint;
  capture := (p_terms->>'dueTodayCents')::bigint;
  existing_credit := (p_terms->>'existingCreditCents')::bigint;

  return p_terms->>'source' = 'paddle_simulated' and p_terms->>'currency' = 'USD'
    and effective_at between p_checked_at - interval '2 minutes' and p_checked_at + interval '5 seconds'
    and effective_at > (p_terms->>'periodStartsAt')::timestamptz and effective_at < ends_at
    and expires_at > p_checked_at and expires_at <= least(ends_at, effective_at + interval '2 minutes')
    and new_charge > old_credit and capture + existing_credit = new_charge - old_credit
    and (p_terms->>'taxCents')::bigint <= capture
    and (p_terms->>'taxCents')::bigint <= (p_terms->>'newTaxCents')::bigint - (p_terms->>'oldTaxCents')::bigint
    and (existing_credit > 0 or (p_terms->>'taxCents')::bigint =
      (p_terms->>'newTaxCents')::bigint - (p_terms->>'oldTaxCents')::bigint)
    and (p_terms->>'newSubtotalCents')::bigint + (p_terms->>'newTaxCents')::bigint = new_charge
    and (p_terms->>'oldSubtotalCents')::bigint + (p_terms->>'oldTaxCents')::bigint = old_credit
    and (p_terms->>'nextChargeCents')::bigint > 0;
exception
  when data_exception then return false;
end;
$$;

create function commercial_private.paddle_upgrade_context_matches(p_context jsonb, p_terms jsonb, p_interval text)
returns boolean language sql immutable security invoker set search_path = '' as $$
  select coalesce(
    p_context->>'status' = 'eligible' and p_context->>'environment' = 'sandbox'
    and p_context->'source'->>'plan' = 'pro' and p_context->'target'->>'plan' = 'ultra'
    and p_context->'source'->>'interval' = p_interval and p_context->'target'->>'interval' = p_interval
    and p_context->>'subscriptionId' = p_terms->>'subscriptionId'
    and p_context->>'customerId' = p_terms->>'customerId'
    and p_context->>'membershipId' = p_terms->>'membershipId'
    and (p_context->>'periodStartsAt')::timestamptz = (p_terms->>'periodStartsAt')::timestamptz
    and (p_context->>'periodEndsAt')::timestamptz = (p_terms->>'periodEndsAt')::timestamptz
    and (p_context->>'providerUpdatedAt')::timestamptz = (p_terms->>'providerUpdatedAt')::timestamptz
    and p_context->'source'->>'internalPriceId' = p_terms->>'sourcePriceId'
    and p_context->'target'->>'internalPriceId' = p_terms->>'targetPriceId'
    and p_context->'source'->>'priceId' = p_terms->>'sourcePaddlePriceId'
    and p_context->'target'->>'priceId' = p_terms->>'targetPaddlePriceId'
    and p_context->'source'->>'productId' = p_terms->>'sourceProductId'
    and p_context->'target'->>'productId' = p_terms->>'targetProductId'
    and p_context->'source'->>'amountCents' = p_terms->>'sourceUnitAmountCents'
    and p_context->'target'->>'amountCents' = p_terms->>'targetUnitAmountCents', false)
$$;

create function commercial_private.reserve_paddle_upgrade(
  p_user_id uuid, p_intent_id uuid, p_quote_fingerprint text, p_interval text, p_terms jsonb
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  intent commercial_private.paddle_upgrade_intents%rowtype;
  quote_context jsonb;
  account_id uuid;
begin
  if p_user_id is null or p_intent_id is null or p_interval is null or p_interval not in ('month', 'year')
    or p_quote_fingerprint is null or p_quote_fingerprint !~ '^([A-Za-z0-9_-]{43}|[a-f0-9]{64})$'
    then return '{"status":"ineligible"}'::jsonb; end if;

  perform commercial_private.lock_owner(p_user_id);
  -- Requested proves the atomic simulator dispatch never committed. An expired
  -- unsent request cannot block a new quote after a browser or server restart.
  update commercial_private.paddle_upgrade_intents set state = 'failed'
    where user_id = p_user_id and state = 'requested' and receipt is null
      and processing_at is null and quote_expires_at <= clock_timestamp();
  select * into intent from commercial_private.paddle_upgrade_intents where intent_id = p_intent_id;
  if found then
    if intent.user_id is distinct from p_user_id or intent.quote_fingerprint is distinct from p_quote_fingerprint
      or intent.interval is distinct from p_interval then return '{"status":"conflict"}'::jsonb; end if;
    return commercial_private.paddle_upgrade_view(intent);
  end if;
  select * into intent from commercial_private.paddle_upgrade_intents
    where user_id = p_user_id and quote_fingerprint = p_quote_fingerprint;
  if found then return commercial_private.paddle_upgrade_view(intent); end if;

  if exists (select from commercial_private.paddle_upgrade_intents
      where user_id = p_user_id and state in ('requested', 'processing', 'pending', 'review_required'))
    then return '{"status":"conflict"}'::jsonb; end if;
  if not commercial_private.paddle_upgrade_terms_valid(p_terms, clock_timestamp())
    then return '{"status":"ineligible"}'::jsonb; end if;

  quote_context := commercial_private.read_paddle_quote_context(p_user_id, 'ultra', p_interval);
  if not commercial_private.paddle_upgrade_context_matches(quote_context, p_terms, p_interval)
    then return '{"status":"ineligible"}'::jsonb; end if;
  select app_user_id into account_id from commercial_private.paddle_accounts
    where environment = 'sandbox' and user_id = p_user_id and customer_id = p_terms->>'customerId';
  if not found then return '{"status":"ineligible"}'::jsonb; end if;

  insert into commercial_private.paddle_upgrade_intents (
    intent_id, user_id, app_user_id, subscription_id, customer_id, original_membership_id, interval,
    original_price_id, target_price_id, quote_fingerprint, accepted_terms, quote_expires_at,
    transaction_id, event_id, pending_event_id
  ) values (
    p_intent_id, p_user_id, account_id, p_terms->>'subscriptionId', p_terms->>'customerId', (p_terms->>'membershipId')::uuid, p_interval,
    p_terms->>'sourcePriceId', p_terms->>'targetPriceId', p_quote_fingerprint, p_terms, (p_terms->>'quoteExpiresAt')::timestamptz,
    'txn_' || substr(md5('calori-lab-upgrade:transaction:' || p_intent_id::text), 1, 26),
    'evt_' || substr(md5('calori-lab-upgrade:final:' || p_intent_id::text), 1, 26),
    'evt_' || substr(md5('calori-lab-upgrade:pending:' || p_intent_id::text), 1, 26)
  )
  on conflict (intent_id) do nothing
  returning * into intent;
  if not found then return '{"status":"conflict"}'::jsonb; end if;
  return commercial_private.paddle_upgrade_view(intent);
end;
$$;

create function commercial_private.read_paddle_upgrade(p_user_id uuid, p_intent_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select commercial_private.paddle_upgrade_view(intent)
    from commercial_private.paddle_upgrade_intents intent
    where intent.user_id = p_user_id and intent.intent_id = p_intent_id
  ), '{"status":"unavailable"}'::jsonb)
$$;

create function commercial_private.claim_paddle_upgrade(p_user_id uuid, p_intent_id uuid, p_outcome text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  intent commercial_private.paddle_upgrade_intents%rowtype;
  checked_at timestamptz;
begin
  if p_user_id is null or p_intent_id is null or p_outcome is null or p_outcome not in ('settled','failed','pending','review')
    then return '{"status":"unavailable"}'::jsonb; end if;
  perform commercial_private.lock_owner(p_user_id);
  select * into intent from commercial_private.paddle_upgrade_intents
    where intent_id = p_intent_id and user_id = p_user_id for update;
  if not found then return '{"status":"unavailable"}'::jsonb; end if;
  if intent.state <> 'requested' then return commercial_private.paddle_upgrade_view(intent); end if;
  checked_at := clock_timestamp();
  if intent.quote_expires_at <= checked_at or not commercial_private.paddle_upgrade_context_matches(
    commercial_private.read_paddle_quote_context(p_user_id, 'ultra', intent.interval), intent.accepted_terms, intent.interval
  ) then
    update commercial_private.paddle_upgrade_intents set state = 'failed'
    where intent_id = p_intent_id returning * into intent;
    return commercial_private.paddle_upgrade_view(intent);
  end if;

  -- The simulated provider has no external call. Dispatch and the durable
  -- receipt commit together. Replay observes the committed receipt and cannot redispatch.
  update commercial_private.paddle_upgrade_intents set state = 'processing', processing_at = checked_at
    where intent_id = p_intent_id and state = 'requested';
  update commercial_private.paddle_upgrade_intents
    set state = case when p_outcome = 'review' then 'review_required' else 'pending' end,
      receipt = p_outcome, receipt_at = clock_timestamp()
    where intent_id = p_intent_id and state = 'processing'
    returning * into intent;
  return commercial_private.paddle_upgrade_view(intent);
end;
$$;

create function commercial_private.apply_paddle_upgrade_event(p_event_id text, p_snapshot jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  event commercial_private.paddle_events%rowtype;
  intent commercial_private.paddle_upgrade_intents%rowtype;
  original_payment commercial_private.paddle_payments%rowtype;
  settlement jsonb := p_snapshot->'upgradeSettlement';
  accepted jsonb;
  coverage_id uuid;
  captured bigint;
  tax bigint;
  effective_at timestamptz;
  ends_at timestamptz;
  decision_at timestamptz;
begin
  select * into event from commercial_private.paddle_events
    where environment = 'sandbox' and event_id = p_event_id for update;
  if not found then return '{"status":"retry"}'::jsonb; end if;
  if event.outcome is not null then return '{"status":"duplicate"}'::jsonb; end if;

  -- Resolve from the assigned event ID. An event body or editable metadata alone
  -- cannot select a different intent, user, transaction, or commercial account.
  select * into intent from commercial_private.paddle_upgrade_intents
    where event_id = p_event_id or pending_event_id = p_event_id;
  if not found then return commercial_private.finish_paddle_event(p_event_id, 'ignored'); end if;
  perform commercial_private.lock_owner(intent.user_id);
  select * into strict intent from commercial_private.paddle_upgrade_intents
    where intent_id = intent.intent_id for update;
  accepted := intent.accepted_terms;
  if event.entity_id is distinct from intent.transaction_id
    or p_snapshot->>'source' is distinct from 'transaction'
    or p_snapshot->>'transactionOrigin' is distinct from 'subscription_update'
    or p_snapshot->>'upgradeIntentId' is distinct from intent.intent_id::text
    or p_snapshot->>'transactionId' is distinct from intent.transaction_id
    or p_snapshot->>'subscriptionId' is distinct from intent.subscription_id
    or p_snapshot->>'customerId' is distinct from intent.customer_id
    or p_snapshot->>'currency' is distinct from accepted->>'currency'
    or p_snapshot->>'interval' is distinct from intent.interval
    then return commercial_private.finish_paddle_event(p_event_id, 'ignored'); end if;
  if intent.state in ('settled','failed','review_required') then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;
  if intent.receipt_at is null then return '{"status":"retry"}'::jsonb; end if;
  if event.occurred_at is distinct from intent.receipt_at
    then return commercial_private.finish_paddle_event(p_event_id, 'ignored'); end if;

  if p_event_id = intent.pending_event_id and event.event_type = 'transaction.paid'
    and p_snapshot->>'paymentState' = 'pending' then
    return commercial_private.finish_paddle_event(p_event_id, 'applied');
  end if;
  if p_event_id = intent.event_id and event.event_type = 'transaction.payment_failed'
    and p_snapshot->>'paymentState' = 'failed' and intent.receipt = 'failed' then
    update commercial_private.paddle_upgrade_intents set state = 'failed' where intent_id = intent.intent_id;
    return commercial_private.finish_paddle_event(p_event_id, 'applied');
  end if;
  if p_event_id <> intent.event_id or event.event_type <> 'transaction.completed' or intent.receipt <> 'settled'
    or p_snapshot->>'paymentState' is distinct from 'paid'
    then return commercial_private.finish_paddle_event(p_event_id, 'ignored'); end if;

  ends_at := (accepted->>'periodEndsAt')::timestamptz;
  effective_at := (accepted->>'effectiveAt')::timestamptz;
  decision_at := clock_timestamp();
  if not coalesce(
    p_snapshot->>'priceId' = accepted->>'targetPaddlePriceId'
    and p_snapshot->>'productId' = accepted->>'targetProductId'
    and (p_snapshot->>'periodStartsAt')::timestamptz = effective_at
    and (p_snapshot->>'periodEndsAt')::timestamptz = ends_at
    and (p_snapshot->>'subscriptionPeriodStartsAt')::timestamptz = (accepted->>'periodStartsAt')::timestamptz
    and (p_snapshot->>'subscriptionPeriodEndsAt')::timestamptz = ends_at
    and (p_snapshot->>'providerUpdatedAt')::timestamptz = intent.receipt_at
    and (p_snapshot->>'subscriptionUpdatedAt')::timestamptz = intent.receipt_at
    and (settlement->>'sourcePriceId') = accepted->>'sourcePaddlePriceId'
    and (settlement->'remainingTimeCreditCents') = (accepted->'remainingTimeCreditCents')
    and (settlement->'newProratedChargeCents') = (accepted->'newProratedChargeCents')
    and (settlement->'subtotalCents') = pg_catalog.to_jsonb(
      (accepted->>'newSubtotalCents')::bigint - (accepted->>'oldSubtotalCents')::bigint)
    and (settlement->'grossTaxCents') = pg_catalog.to_jsonb(
      (accepted->>'newTaxCents')::bigint - (accepted->>'oldTaxCents')::bigint)
    and (settlement->'taxCents') = (accepted->'taxCents')
    and (settlement->'existingCreditCents') = (accepted->'existingCreditCents')
    and (settlement->'capturedCents') = (accepted->'dueTodayCents')
    and intent.receipt_at < ends_at and decision_at < ends_at and effective_at <= decision_at, false
  ) or not commercial_private.paddle_upgrade_context_matches(
    commercial_private.read_paddle_quote_context(intent.user_id, 'ultra', intent.interval), accepted, intent.interval
  ) then
    update commercial_private.paddle_upgrade_intents set state = 'review_required' where intent_id = intent.intent_id;
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;

  select * into strict original_payment from commercial_private.paddle_payments
    where membership_id = intent.original_membership_id;
  captured := (accepted->>'dueTodayCents')::bigint;
  tax := (accepted->>'taxCents')::bigint;
  update commercial_private.subscriptions set status = 'expired', auto_renew = false, cancel_at_period_end = false
    where id = intent.original_membership_id;
  insert into commercial_private.subscriptions (
    user_id, plan_id, price_id, billing_period, status, source, external_subscription_ref,
    period_starts_at, period_ends_at, auto_renew, cancel_at_period_end
  ) values (
    intent.user_id, 'ultra', intent.target_price_id, intent.interval, 'active', 'web', 'paddle:sandbox:' || intent.subscription_id,
    greatest(effective_at, intent.receipt_at), ends_at, true, false
  ) returning id into coverage_id;

  update commercial_private.paddle_subscriptions
    set internal_price_id = intent.target_price_id, provider_updated_at = intent.receipt_at
    where environment = 'sandbox' and subscription_id = intent.subscription_id and user_id = intent.user_id;
  insert into commercial_private.paddle_payments (
    environment, transaction_id, subscription_id, user_id, customer_id, internal_price_id, membership_id,
    settlement_kind, settled_subtotal_cents, settled_tax_cents, credit_amount_cents, captured_amount_cents
  ) values (
    'sandbox', intent.transaction_id, intent.subscription_id, intent.user_id, intent.customer_id, intent.target_price_id, coverage_id,
    'upgrade', captured - tax, tax, (accepted->>'existingCreditCents')::bigint, captured
  );
  update commercial_private.paddle_payments
    set superseded_at = greatest(effective_at, intent.receipt_at), superseded_by_transaction_id = intent.transaction_id
    where environment = original_payment.environment and transaction_id = original_payment.transaction_id;
  update commercial_private.paddle_upgrade_intents set state = 'settled', settled_at = decision_at
    where intent_id = intent.intent_id;
  return commercial_private.finish_paddle_event(p_event_id, 'applied');
end;
$$;

create function public.reserve_paddle_upgrade(p_user_id uuid, p_intent_id uuid, p_quote_fingerprint text, p_interval text, p_terms jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select commercial_private.reserve_paddle_upgrade(p_user_id, p_intent_id, p_quote_fingerprint, p_interval, p_terms)
$$;
create function public.read_paddle_upgrade(p_user_id uuid, p_intent_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select commercial_private.read_paddle_upgrade(p_user_id, p_intent_id)
$$;
create function public.claim_paddle_upgrade(p_user_id uuid, p_intent_id uuid, p_outcome text)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select commercial_private.claim_paddle_upgrade(p_user_id, p_intent_id, p_outcome)
$$;
create function public.apply_paddle_upgrade_event(p_event_id text, p_snapshot jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select commercial_private.apply_paddle_upgrade_event(p_event_id, p_snapshot)
$$;

revoke all on function commercial_private.paddle_upgrade_view(commercial_private.paddle_upgrade_intents),
  commercial_private.paddle_upgrade_terms_valid(jsonb, timestamptz),
  commercial_private.paddle_upgrade_context_matches(jsonb, jsonb, text)
  from public, anon, authenticated, service_role;
revoke all on function commercial_private.reserve_paddle_upgrade(uuid, uuid, text, text, jsonb),
  commercial_private.read_paddle_upgrade(uuid, uuid),
  commercial_private.claim_paddle_upgrade(uuid, uuid, text),
  commercial_private.apply_paddle_upgrade_event(text, jsonb),
  public.reserve_paddle_upgrade(uuid, uuid, text, text, jsonb),
  public.read_paddle_upgrade(uuid, uuid),
  public.claim_paddle_upgrade(uuid, uuid, text),
  public.apply_paddle_upgrade_event(text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function commercial_private.reserve_paddle_upgrade(uuid, uuid, text, text, jsonb),
  commercial_private.read_paddle_upgrade(uuid, uuid),
  commercial_private.claim_paddle_upgrade(uuid, uuid, text),
  commercial_private.apply_paddle_upgrade_event(text, jsonb),
  public.reserve_paddle_upgrade(uuid, uuid, text, text, jsonb),
  public.read_paddle_upgrade(uuid, uuid),
  public.claim_paddle_upgrade(uuid, uuid, text),
  public.apply_paddle_upgrade_event(text, jsonb)
  to service_role;

notify pgrst, 'reload schema';
commit;
