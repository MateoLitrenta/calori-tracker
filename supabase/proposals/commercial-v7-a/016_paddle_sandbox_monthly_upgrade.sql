-- Optional ledger for the first real monthly Sandbox attempt. Apply after 015.
begin;

create table commercial_private.paddle_sandbox_monthly_upgrade_intents (
  intent_id uuid primary key,
  environment text not null default 'sandbox' check (environment = 'sandbox'),
  user_id uuid not null,
  app_user_id uuid not null,
  subscription_id text not null,
  customer_id text not null,
  original_membership_id uuid not null references commercial_private.subscriptions (id),
  original_price_id text not null check (original_price_id = 'pro-month-usd-v1'),
  target_price_id text not null check (target_price_id = 'ultra-month-usd-v2'),
  quote_fingerprint text not null check (quote_fingerprint ~ '^([A-Za-z0-9_-]{43}|[a-f0-9]{64})$'),
  accepted_terms jsonb not null,
  state text not null default 'dispatching' check (state in ('dispatching', 'acknowledged', 'rejected', 'ambiguous', 'not_sent')),
  claimed_at timestamptz not null,
  recorded_at timestamptz,
  unique (environment, subscription_id),
  unique (user_id, quote_fingerprint),
  foreign key (environment, subscription_id, user_id, customer_id)
    references commercial_private.paddle_subscriptions (environment, subscription_id, user_id, customer_id),
  foreign key (environment, user_id, customer_id, app_user_id)
    references commercial_private.paddle_accounts (environment, user_id, customer_id, app_user_id),
  foreign key (environment, original_price_id) references commercial_private.paddle_prices (environment, internal_price_id),
  foreign key (environment, target_price_id) references commercial_private.paddle_prices (environment, internal_price_id),
  check ((recorded_at is null) = (state = 'dispatching')),
  check (recorded_at is null or recorded_at >= claimed_at)
);

alter table commercial_private.paddle_sandbox_monthly_upgrade_intents enable row level security;
revoke all on commercial_private.paddle_sandbox_monthly_upgrade_intents from public, anon, authenticated, service_role;

create function commercial_private.block_simulated_paddle_upgrade_after_sandbox_claim()
returns trigger language plpgsql volatile security definer set search_path = '' as $$
begin
  perform commercial_private.lock_owner(new.user_id);
  if exists (
    select from commercial_private.paddle_sandbox_monthly_upgrade_intents attempt
    where (attempt.environment, attempt.subscription_id) = (new.environment, new.subscription_id)
      or (attempt.user_id = new.user_id and attempt.state in ('dispatching', 'ambiguous', 'acknowledged'))
  ) then return null; end if;
  return new;
end;
$$;

revoke all on function commercial_private.block_simulated_paddle_upgrade_after_sandbox_claim()
  from public, anon, authenticated, service_role;

-- The existing 014 reservation treats an insert with no RETURNING row as conflict.
create trigger paddle_upgrade_simulation_excludes_real_claim
  before insert on commercial_private.paddle_upgrade_intents
  for each row execute function commercial_private.block_simulated_paddle_upgrade_after_sandbox_claim();

create function commercial_private.sandbox_monthly_upgrade_terms_valid(p_terms jsonb, p_now timestamptz)
returns boolean language plpgsql immutable security invoker set search_path = '' as $$
declare
  dates constant text[] := array['periodStartsAt', 'periodEndsAt', 'providerUpdatedAt', 'quoteExpiresAt', 'acceptedAt'];
  amounts constant text[] := array['remainingTimeCreditCents', 'newProratedChargeCents', 'taxCents',
    'existingCreditCents', 'dueTodayCents', 'nextChargeCents'];
  accepted_at timestamptz;
  expires_at timestamptz;
  amount_name text;
  date_name text;
  charge bigint;
  time_credit bigint;
  due bigint;
begin
  if jsonb_typeof(p_terms) is distinct from 'object' then return false; end if;
  if (select count(*) from jsonb_object_keys(p_terms)) <> 17 or not (p_terms ?& (dates || array[
      'source', 'currency', 'subscriptionId', 'customerId', 'membershipId', 'sourcePriceId', 'targetPriceId',
      'sourceProductId', 'targetProductId', 'sourceInternalPriceId', 'targetInternalPriceId', 'money']))
    or jsonb_typeof(p_terms->'money') is distinct from 'object' then return false; end if;
  if (select count(*) from jsonb_object_keys(p_terms->'money')) <> 6 then return false; end if;

  foreach date_name in array dates loop
    if jsonb_typeof(p_terms->date_name) is distinct from 'string' or
      (p_terms->>date_name) !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?(Z|[+-][0-9]{2}:[0-9]{2})$'
      then return false; end if;
  end loop;
  foreach amount_name in array amounts loop
    if jsonb_typeof(p_terms->'money'->amount_name) is distinct from 'number' or
      (p_terms->'money'->>amount_name) !~ '^[0-9]{1,12}$' then return false; end if;
  end loop;

  accepted_at := (p_terms->>'acceptedAt')::timestamptz;
  expires_at := (p_terms->>'quoteExpiresAt')::timestamptz;
  charge := (p_terms->'money'->>'newProratedChargeCents')::bigint;
  time_credit := (p_terms->'money'->>'remainingTimeCreditCents')::bigint;
  due := (p_terms->'money'->>'dueTodayCents')::bigint;
  return coalesce(
    p_terms->>'source' = 'paddle_preview' and p_terms->>'currency' = 'USD'
    and p_terms->>'subscriptionId' ~ '^sub_[a-z0-9]{26}$' and p_terms->>'customerId' ~ '^ctm_[a-z0-9]{26}$'
    and p_terms->>'membershipId' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    and p_terms->>'sourcePriceId' ~ '^pri_[a-z0-9]{26}$' and p_terms->>'targetPriceId' ~ '^pri_[a-z0-9]{26}$'
    and p_terms->>'sourcePriceId' <> p_terms->>'targetPriceId'
    and p_terms->>'sourceProductId' ~ '^pro_[a-z0-9]{26}$' and p_terms->>'targetProductId' ~ '^pro_[a-z0-9]{26}$'
    and p_terms->>'sourceProductId' <> p_terms->>'targetProductId'
    and p_terms->>'sourceInternalPriceId' = 'pro-month-usd-v1'
    and p_terms->>'targetInternalPriceId' = 'ultra-month-usd-v2'
    and (p_terms->>'periodStartsAt')::timestamptz < p_now
    and (p_terms->>'periodEndsAt')::timestamptz > p_now + interval '30 minutes'
    and (p_terms->>'providerUpdatedAt')::timestamptz <= p_now + interval '5 seconds'
    and accepted_at between p_now - interval '2 minutes' and p_now + interval '5 seconds'
    and expires_at > greatest(accepted_at, p_now) and expires_at <= accepted_at + interval '2 minutes'
    and charge > time_credit and due = charge - time_credit - (p_terms->'money'->>'existingCreditCents')::bigint
    and (p_terms->'money'->>'taxCents')::bigint <= due
    and (p_terms->'money'->>'nextChargeCents')::bigint > 0, false);
exception
  when data_exception then return false;
end;
$$;

revoke all on function commercial_private.sandbox_monthly_upgrade_terms_valid(jsonb, timestamptz)
  from public, anon, authenticated, service_role;

create function public.claim_paddle_sandbox_monthly_upgrade(
  p_user_id uuid, p_intent_id uuid, p_quote_fingerprint text, p_terms jsonb
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  checked_at timestamptz;
  context jsonb;
  account_id uuid;
  saved_intent_id uuid;
begin
  if p_user_id is null or p_intent_id is null or p_quote_fingerprint is null or
    p_quote_fingerprint !~ '^([A-Za-z0-9_-]{43}|[a-f0-9]{64})$' then return '{"status":"ineligible"}'::jsonb; end if;

  perform commercial_private.lock_owner(p_user_id);
  checked_at := clock_timestamp();
  if not commercial_private.sandbox_monthly_upgrade_terms_valid(p_terms, checked_at) or not exists (
    select from auth.users where id = p_user_id and email = 'calori-staging-g@example.test'
  ) then return '{"status":"ineligible"}'::jsonb; end if;

  context := commercial_private.read_paddle_quote_context(p_user_id, 'ultra', 'month');
  if not coalesce(context->>'status' = 'eligible' and context->>'environment' = 'sandbox'
    and context->>'ownerId' = p_user_id::text
    and context->>'subscriptionId' = p_terms->>'subscriptionId'
    and context->>'customerId' = p_terms->>'customerId'
    and context->>'membershipId' = p_terms->>'membershipId'
    and (context->>'periodStartsAt')::timestamptz = (p_terms->>'periodStartsAt')::timestamptz
    and (context->>'periodEndsAt')::timestamptz = (p_terms->>'periodEndsAt')::timestamptz
    and (context->>'billingPeriodStartsAt')::timestamptz = (p_terms->>'periodStartsAt')::timestamptz
    and (context->>'billingPeriodEndsAt')::timestamptz = (p_terms->>'periodEndsAt')::timestamptz
    and (context->>'providerUpdatedAt')::timestamptz <= (p_terms->>'providerUpdatedAt')::timestamptz
    and context->'source'->>'internalPriceId' = p_terms->>'sourceInternalPriceId'
    and context->'target'->>'internalPriceId' = p_terms->>'targetInternalPriceId'
    and context->'source'->>'priceId' = p_terms->>'sourcePriceId'
    and context->'target'->>'priceId' = p_terms->>'targetPriceId'
    and context->'source'->>'productId' = p_terms->>'sourceProductId'
    and context->'target'->>'productId' = p_terms->>'targetProductId', false)
  then return '{"status":"ineligible"}'::jsonb; end if;

  if exists (select from commercial_private.paddle_upgrade_intents simulation
    where simulation.state in ('requested', 'processing', 'pending', 'review_required')
      and (simulation.user_id = p_user_id or (simulation.environment, simulation.subscription_id) = ('sandbox', p_terms->>'subscriptionId')))
  or exists (select from commercial_private.paddle_sandbox_monthly_upgrade_intents attempt
    where attempt.user_id = p_user_id and attempt.state in ('dispatching', 'ambiguous', 'acknowledged'))
  then return '{"status":"conflict"}'::jsonb; end if;

  select app_user_id into account_id from commercial_private.paddle_accounts
  where environment = 'sandbox' and user_id = p_user_id and customer_id = p_terms->>'customerId';
  if not found then return '{"status":"ineligible"}'::jsonb; end if;

  insert into commercial_private.paddle_sandbox_monthly_upgrade_intents (
    intent_id, user_id, app_user_id, subscription_id, customer_id, original_membership_id,
    original_price_id, target_price_id, quote_fingerprint, accepted_terms, claimed_at
  ) values (
    p_intent_id, p_user_id, account_id, p_terms->>'subscriptionId', p_terms->>'customerId', (p_terms->>'membershipId')::uuid,
    p_terms->>'sourceInternalPriceId', p_terms->>'targetInternalPriceId', p_quote_fingerprint, p_terms, checked_at
  ) on conflict do nothing returning intent_id into saved_intent_id;
  if not found then return '{"status":"conflict"}'::jsonb; end if;
  return jsonb_build_object('status', 'claimed', 'intentId', saved_intent_id,
    'subscriptionId', p_terms->>'subscriptionId', 'targetPriceId', p_terms->>'targetPriceId');
end;
$$;

create function public.read_paddle_sandbox_monthly_upgrade(p_user_id uuid, p_intent_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object('status', state, 'intentId', intent_id, 'quoteFingerprint', quote_fingerprint,
      'dispatchedAt', claimed_at, 'recordedAt', recorded_at, 'terms', accepted_terms)
    from commercial_private.paddle_sandbox_monthly_upgrade_intents
    where user_id = p_user_id and intent_id = p_intent_id
  ), '{"status":"unavailable"}'::jsonb)
$$;

create function public.record_paddle_sandbox_monthly_upgrade(p_user_id uuid, p_intent_id uuid, p_outcome text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  current_state text;
begin
  if p_user_id is null or p_intent_id is null or p_outcome is null or
    p_outcome not in ('acknowledged', 'rejected', 'ambiguous', 'not_sent') then return '{"status":"unavailable"}'::jsonb; end if;
  perform commercial_private.lock_owner(p_user_id);
  select state into current_state from commercial_private.paddle_sandbox_monthly_upgrade_intents
  where user_id = p_user_id and intent_id = p_intent_id for update;
  if not found then return '{"status":"unavailable"}'::jsonb; end if;
  if current_state <> 'dispatching' and current_state <> p_outcome then return '{"status":"conflict"}'::jsonb; end if;
  if current_state = 'dispatching' then
    update commercial_private.paddle_sandbox_monthly_upgrade_intents set state = p_outcome, recorded_at = clock_timestamp()
    where user_id = p_user_id and intent_id = p_intent_id;
  end if;
  return jsonb_build_object('status', p_outcome);
end;
$$;

revoke all on function public.claim_paddle_sandbox_monthly_upgrade(uuid, uuid, text, jsonb),
  public.read_paddle_sandbox_monthly_upgrade(uuid, uuid), public.record_paddle_sandbox_monthly_upgrade(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.claim_paddle_sandbox_monthly_upgrade(uuid, uuid, text, jsonb),
  public.read_paddle_sandbox_monthly_upgrade(uuid, uuid), public.record_paddle_sandbox_monthly_upgrade(uuid, uuid, text)
  to service_role;

notify pgrst, 'reload schema';
commit;
