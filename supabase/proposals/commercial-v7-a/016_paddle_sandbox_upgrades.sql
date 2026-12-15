-- Private synthetic laboratory only. Apply after 015.
begin;
alter table commercial_private.paddle_upgrade_intents
  drop constraint paddle_upgrade_intents_source_check,
  alter column transaction_id drop not null,
  alter column event_id drop not null,
  alter column pending_event_id drop not null,
  add column evidence_conflict boolean not null default false,
  add column response_kind text check (response_kind in ('unknown','unsent','acknowledged','rejected')),
  add column response_at timestamptz,
  add constraint paddle_dispatch_origin check (
    (source = 'paddle_simulated' and transaction_id is not null and event_id is not null
      and pending_event_id is not null and response_kind is null and response_at is null)
    or (source = 'paddle_preview' and accepted_terms->>'source' = source and processing_at is not null
      and state <> 'requested' and (response_kind is null) = (response_at is null)
      and (state <> 'settled' or (transaction_id is not null and event_id is not null)))
  );

-- Reuse 014's strict field, time and arithmetic checks on a transient projection.
-- The only accepted real source and the stored terms remain paddle_preview.
create function commercial_private.claim_paddle_sandbox_upgrade(
  p_user_id uuid, p_intent_id uuid, p_quote_fingerprint text, p_interval text, p_terms jsonb
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  intent commercial_private.paddle_upgrade_intents%rowtype;
  account_id uuid;
  checked_at timestamptz;
begin
  if p_user_id is null or p_intent_id is null or p_quote_fingerprint is null or p_quote_fingerprint !~ '^[a-f0-9]{64}$'
    or p_interval is null or p_interval not in ('month','year') or p_terms->>'source' is distinct from 'paddle_preview'
    then return '{"status":"ineligible"}'; end if;
  perform commercial_private.lock_owner(p_user_id);
  checked_at := clock_timestamp();
  if not commercial_private.paddle_upgrade_terms_valid(p_terms || '{"source":"paddle_simulated"}'::jsonb, checked_at)
    or not commercial_private.paddle_upgrade_context_matches(
      commercial_private.read_paddle_quote_context(p_user_id, 'ultra', p_interval), p_terms, p_interval)
    then return '{"status":"ineligible"}'; end if;
  if (p_terms->>'periodEndsAt')::timestamptz <= checked_at + interval '30 minutes'
    then return '{"status":"ineligible"}'; end if;
  select app_user_id into strict account_id from commercial_private.paddle_accounts
    where environment = 'sandbox' and user_id = p_user_id and customer_id = p_terms->>'customerId';
  insert into commercial_private.paddle_upgrade_intents (
    intent_id, source, user_id, app_user_id, subscription_id, customer_id, original_membership_id, interval,
    original_price_id, target_price_id, quote_fingerprint, accepted_terms, quote_expires_at, state, processing_at
  ) values (
    p_intent_id,'paddle_preview',p_user_id,account_id,p_terms->>'subscriptionId',p_terms->>'customerId',
    (p_terms->>'membershipId')::uuid,p_interval,p_terms->>'sourcePriceId',p_terms->>'targetPriceId',
    p_quote_fingerprint,p_terms,(p_terms->>'quoteExpiresAt')::timestamptz,'processing',checked_at
  ) on conflict do nothing returning * into intent;
  if not found then return '{"status":"conflict"}'; end if;
  return commercial_private.paddle_upgrade_view(intent) || '{"dispatch":true}'::jsonb;
end;
$$;

create function commercial_private.record_paddle_sandbox_response(p_user_id uuid, p_intent_id uuid, p_outcome text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  perform commercial_private.lock_owner(p_user_id);
  update commercial_private.paddle_upgrade_intents
    set response_kind = p_outcome, response_at = clock_timestamp(),
      state = case when state <> 'processing' then state
        when p_outcome = 'unsent' then 'failed' when p_outcome in ('unknown','rejected') then 'review_required' else state end
    where intent_id = p_intent_id and user_id = p_user_id and source = 'paddle_preview' and response_kind is null;
  return commercial_private.read_paddle_upgrade(p_user_id,p_intent_id);
end;
$$;

-- An authenticated notification may win the race with the PATCH response.
-- Keep provider occurrence, canonical updates and local observation distinct.
create function commercial_private.apply_paddle_sandbox_upgrade(p_event_id text, p_snapshot jsonb)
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
  if not found then return '{"status":"retry"}'; end if;
  if event.outcome is not null then return '{"status":"duplicate"}'; end if;
  select * into intent from commercial_private.paddle_upgrade_intents
    where intent_id = (p_snapshot->>'upgradeIntentId')::uuid and source = 'paddle_preview';
  if not found then return '{"status":"retry"}'; end if;
  perform commercial_private.lock_owner(intent.user_id);
  select * into strict intent from commercial_private.paddle_upgrade_intents where intent_id = intent.intent_id for update;
  accepted := intent.accepted_terms;
  decision_at := clock_timestamp();
  ends_at := (accepted->>'periodEndsAt')::timestamptz;
  effective_at := (p_snapshot->>'periodStartsAt')::timestamptz;
  if intent.state in ('settled','failed') then return commercial_private.finish_paddle_event(p_event_id,'ignored'); end if;
  if intent.evidence_conflict then return '{"status":"retry"}'; end if;
  if not coalesce(
    event.entity_id = p_snapshot->>'transactionId' and event.entity_id ~ '^txn_[a-z0-9]{26}$'
    and p_snapshot->>'source' = 'transaction' and p_snapshot->>'transactionOrigin' = 'subscription_update'
    and p_snapshot->>'subscriptionId' = intent.subscription_id and p_snapshot->>'customerId' = intent.customer_id
    and p_snapshot->>'currency' = 'USD' and p_snapshot->>'interval' = intent.interval
    and p_snapshot->>'priceId' = accepted->>'targetPaddlePriceId'
    and p_snapshot->>'productId' = accepted->>'targetProductId'
    and p_snapshot->'unitAmountCents' = accepted->'targetUnitAmountCents'
    and event.occurred_at between intent.processing_at and decision_at
    and (p_snapshot->>'periodEndsAt')::timestamptz = ends_at
    and (p_snapshot->>'subscriptionPeriodStartsAt')::timestamptz = (accepted->>'periodStartsAt')::timestamptz
    and (p_snapshot->>'subscriptionPeriodEndsAt')::timestamptz = ends_at
    and effective_at between (accepted->>'effectiveAt')::timestamptz - interval '5 seconds'
      and least(intent.processing_at + interval '2 minutes',event.occurred_at)
    and (p_snapshot->>'providerUpdatedAt')::timestamptz between effective_at and decision_at
    and decision_at < ends_at, false) then
    return commercial_private.finish_paddle_event(p_event_id,'ignored');
  end if;
  if (intent.transaction_id is not null and intent.transaction_id <> event.entity_id)
    or exists (select from commercial_private.paddle_payments where environment='sandbox' and transaction_id=event.entity_id)
    or exists (select from commercial_private.paddle_upgrade_intents where transaction_id=event.entity_id and intent_id<>intent.intent_id)
    then
      update commercial_private.paddle_upgrade_intents set state='review_required', evidence_conflict=true where intent_id=intent.intent_id;
      return '{"status":"retry"}';
  end if;

  if event.event_type in ('transaction.paid','transaction.payment_failed') then
    update commercial_private.paddle_upgrade_intents set transaction_id=event.entity_id,
      pending_event_id=event.event_id, state=case when event.event_type='transaction.payment_failed'
        or state='review_required' then 'review_required' else 'pending' end,
      receipt='pending',receipt_at=event.occurred_at where intent_id=intent.intent_id;
    return commercial_private.finish_paddle_event(p_event_id,'applied');
  end if;
  if event.event_type <> 'transaction.completed' or p_snapshot->>'paymentState' is distinct from 'paid'
    then return '{"status":"retry"}'; end if;
  if not coalesce(
    (p_snapshot->>'subscriptionUpdatedAt')::timestamptz between effective_at and decision_at
    and p_snapshot->>'subscriptionStatus'='active'
    and settlement->>'sourcePriceId' = accepted->>'sourcePaddlePriceId'
    -- Expanded updates must also prove the credited product, unit price and window.
    and (not (settlement ?| array['sourceProductId','sourceUnitAmountCents','creditStartsAt']) or (
      settlement->>'sourceProductId' = accepted->>'sourceProductId'
      and settlement->'sourceUnitAmountCents' = accepted->'sourceUnitAmountCents'
      and (settlement->>'creditStartsAt')::timestamptz between (accepted->>'effectiveAt')::timestamptz - interval '5 seconds'
        and least(intent.processing_at + interval '2 minutes',event.occurred_at)
    ))
    and settlement->'newTaxCents' = accepted->'newTaxCents'
    and settlement->'newSubtotalCents' = accepted->'newSubtotalCents'
    and settlement->'remainingTimeCreditCents' = accepted->'remainingTimeCreditCents'
    and settlement->'newProratedChargeCents' = accepted->'newProratedChargeCents'
    and settlement->'subtotalCents' = to_jsonb((accepted->>'newSubtotalCents')::bigint - (accepted->>'oldSubtotalCents')::bigint)
    and settlement->'grossTaxCents' = to_jsonb((accepted->>'newTaxCents')::bigint - (accepted->>'oldTaxCents')::bigint)
    and settlement->'taxCents' = accepted->'taxCents'
    and settlement->'existingCreditCents' = accepted->'existingCreditCents'
    and settlement->'capturedCents' = accepted->'dueTodayCents', false)
    or not commercial_private.paddle_upgrade_context_matches(
      commercial_private.read_paddle_quote_context(intent.user_id,'ultra',intent.interval),accepted,intent.interval)
    then
      update commercial_private.paddle_upgrade_intents set state='review_required', evidence_conflict=true, transaction_id=event.entity_id
        where intent_id=intent.intent_id;
      return '{"status":"retry"}';
  end if;
  update commercial_private.paddle_upgrade_intents set receipt='settled',receipt_at=event.occurred_at,
    transaction_id=event.entity_id,event_id=event.event_id
    where intent_id=intent.intent_id returning * into intent;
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
    set internal_price_id = intent.target_price_id, provider_updated_at = greatest(intent.receipt_at, (p_snapshot->>'subscriptionUpdatedAt')::timestamptz)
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

create function public.claim_paddle_sandbox_upgrade(p_user_id uuid, p_intent_id uuid, p_quote_fingerprint text, p_interval text, p_terms jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select commercial_private.claim_paddle_sandbox_upgrade(p_user_id, p_intent_id, p_quote_fingerprint, p_interval, p_terms)
$$;
create function public.record_paddle_sandbox_response(p_user_id uuid, p_intent_id uuid, p_outcome text)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select commercial_private.record_paddle_sandbox_response(p_user_id, p_intent_id, p_outcome)
$$;
create function public.apply_paddle_sandbox_upgrade(p_event_id text, p_snapshot jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select commercial_private.apply_paddle_sandbox_upgrade(p_event_id, p_snapshot)
$$;
revoke all on function public.claim_paddle_sandbox_upgrade(uuid, uuid, text, text, jsonb),
  commercial_private.claim_paddle_sandbox_upgrade(uuid, uuid, text, text, jsonb),
  public.record_paddle_sandbox_response(uuid, uuid, text),
  commercial_private.record_paddle_sandbox_response(uuid, uuid, text),
  public.apply_paddle_sandbox_upgrade(text, jsonb),
  commercial_private.apply_paddle_sandbox_upgrade(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.claim_paddle_sandbox_upgrade(uuid, uuid, text, text, jsonb),
  commercial_private.claim_paddle_sandbox_upgrade(uuid, uuid, text, text, jsonb),
  public.record_paddle_sandbox_response(uuid, uuid, text),
  commercial_private.record_paddle_sandbox_response(uuid, uuid, text),
  public.apply_paddle_sandbox_upgrade(text, jsonb),
  commercial_private.apply_paddle_sandbox_upgrade(text, jsonb) to service_role;
commit;
