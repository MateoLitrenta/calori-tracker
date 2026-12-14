-- Sandbox adjustment evidence and cash coverage reversals. Apply after 011 only in the isolated laboratory.
begin;

-- A provider adjustment ID can never migrate to another owner's transaction.
create table commercial_private.paddle_adjustment_identities (
  environment text not null check (environment = 'sandbox'),
  adjustment_id text not null check (adjustment_id ~ '^adj_[a-z0-9]{26}$'),
  transaction_id text not null,
  primary key (environment, adjustment_id),
  foreign key (environment, transaction_id) references commercial_private.paddle_payments on delete cascade
);
create index paddle_adjustment_identity_by_transaction on commercial_private.paddle_adjustment_identities
  (environment, transaction_id);

create table commercial_private.paddle_adjustment_history (
  environment text not null check (environment = 'sandbox'),
  adjustment_id text not null check (adjustment_id ~ '^adj_[a-z0-9]{26}$'),
  provider_updated_at timestamptz not null check (isfinite(provider_updated_at)),
  provider_created_at timestamptz check (isfinite(provider_created_at) and provider_created_at <= provider_updated_at),
  transaction_id text not null,
  event_id text not null,
  action text not null check (action in ('refund', 'credit', 'credit_reverse', 'tax', 'chargeback', 'chargeback_reverse',
    'chargeback_warning', 'chargeback_warning_reverse')),
  status text not null check (status in ('pending_approval', 'approved', 'rejected', 'reversed')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  line_id text check (line_id ~ '^txnitm_[a-z0-9]{26}$'),
  subtotal_cents bigint,
  tax_cents bigint,
  total_cents bigint,
  observed_at timestamptz not null default clock_timestamp(),
  primary key (environment, adjustment_id, provider_updated_at),
  foreign key (environment, adjustment_id) references commercial_private.paddle_adjustment_identities on delete cascade,
  foreign key (environment, transaction_id) references commercial_private.paddle_payments on delete cascade,
  foreign key (environment, event_id) references commercial_private.paddle_events,
  check ((line_id is null and subtotal_cents is null and tax_cents is null and total_cents is null)
    or (line_id is not null and subtotal_cents is not null and tax_cents is not null and total_cents is not null
      and subtotal_cents >= 0 and tax_cents >= 0 and total_cents between 1 and 999999999999
      and subtotal_cents + tax_cents = total_cents))
);
create index paddle_adjustment_history_by_transaction on commercial_private.paddle_adjustment_history
  (environment, transaction_id, adjustment_id, provider_updated_at desc);

-- A cause is assigned only when an observed event removes an existing paid entitlement.
create table commercial_private.paddle_coverage_disputes (
  environment text not null check (environment = 'sandbox'),
  event_id text not null,
  transaction_id text not null,
  cause text not null check (cause in ('chargeback', 'refund', 'ambiguous')),
  chargeback_id text,
  chargeback_version timestamptz,
  revoked_at timestamptz not null default clock_timestamp(),
  reversal_id text,
  reversal_version timestamptz,
  restored_at timestamptz,
  primary key (environment, event_id),
  foreign key (environment, transaction_id) references commercial_private.paddle_payments on delete cascade,
  foreign key (environment, event_id) references commercial_private.paddle_events,
  foreign key (environment, chargeback_id, chargeback_version) references commercial_private.paddle_adjustment_history,
  foreign key (environment, reversal_id, reversal_version) references commercial_private.paddle_adjustment_history,
  check ((chargeback_id is null) = (chargeback_version is null)),
  check ((cause = 'chargeback') = (chargeback_id is not null and chargeback_version is not null)),
  check ((reversal_id is null) = (reversal_version is null)),
  check (reversal_id is null or cause = 'chargeback'),
  check (restored_at is null or (restored_at >= revoked_at and reversal_id is not null))
);
create index paddle_coverage_disputes_by_transaction on commercial_private.paddle_coverage_disputes
  (environment, transaction_id, revoked_at desc);
create unique index paddle_coverage_reversal_once on commercial_private.paddle_coverage_disputes (environment, reversal_id)
  where reversal_id is not null;

alter table commercial_private.paddle_adjustment_identities enable row level security;
alter table commercial_private.paddle_adjustment_history enable row level security;
alter table commercial_private.paddle_coverage_disputes enable row level security;
revoke all on commercial_private.paddle_adjustment_identities, commercial_private.paddle_adjustment_history,
  commercial_private.paddle_coverage_disputes
  from public, anon, authenticated, service_role;

alter function commercial_private.apply_paddle_event_internal(text, jsonb, boolean)
  rename to apply_paddle_event_legacy;

create function commercial_private.apply_paddle_event_internal(
  p_event_id text, p_snapshot jsonb, p_recover_ignored boolean
)
returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  event commercial_private.paddle_events%rowtype;
  payment commercial_private.paddle_payments%rowtype;
  agreement commercial_private.paddle_subscriptions%rowtype;
  coverage commercial_private.subscriptions%rowtype;
  observation commercial_private.paddle_adjustment_history%rowtype;
  previous commercial_private.paddle_adjustment_history%rowtype;
  original commercial_private.paddle_adjustment_history%rowtype;
  reversed commercial_private.paddle_adjustment_history%rowtype;
  chargeback commercial_private.paddle_adjustment_history%rowtype;
  reversal commercial_private.paddle_adjustment_history%rowtype;
  revocation commercial_private.paddle_coverage_disputes%rowtype;
  evidence jsonb := p_snapshot->'disputeEvidence';
  terms jsonb := evidence->'payment';
  claim jsonb;
  adjustment_refs text[] := '{}';
  transaction_ref text := p_snapshot->>'transactionId';
  event_adjustment text := p_snapshot->>'adjustmentId';
  event_source text := p_snapshot->>'source';
  currency_code text := p_snapshot->>'currency';
  result jsonb;
  complete boolean := coalesce(evidence->'complete' = 'true'::jsonb, false);
  restore_time timestamptz;
  cancel_at timestamptz;
  provider_end timestamptz;
  causal_count integer;
begin
  if evidence is null then
    return commercial_private.apply_paddle_event_legacy(p_event_id, p_snapshot, p_recover_ignored);
  end if;

  select * into event from commercial_private.paddle_events
    where environment = 'sandbox' and event_id = p_event_id for update;
  if not found then return jsonb_build_object('status', 'retry'); end if;
  if (event.outcome is not null and not (p_recover_ignored is true and event.outcome = 'ignored'))
    or exists (select from commercial_private.paddle_event_recoveries recovery
      where recovery.environment = event.environment and recovery.event_id = event.event_id and recovery.outcome = 'applied') then
    return jsonb_build_object('status', 'duplicate');
  end if;
  if not coalesce(
    (event.event_type = 'transaction.completed' and event_source = 'transaction' and transaction_ref = event.entity_id)
    or (event.event_type in ('adjustment.created', 'adjustment.updated') and event_source = 'adjustment'
      and event_adjustment = event.entity_id), false) then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;
  if not coalesce(jsonb_typeof(evidence->'adjustments') = 'array', false) then
    return commercial_private.finish_paddle_event(p_event_id, 'retry');
  end if;
  if jsonb_array_length(evidence->'adjustments') > 100 then
    return commercial_private.finish_paddle_event(p_event_id, 'retry');
  end if;

  select * into payment from commercial_private.paddle_payments
    where environment = 'sandbox' and transaction_id = transaction_ref;
  if not found then
    -- Use the existing purchase path for first captures. A coverage created already
    -- revoked has never been observed to lose access and is reviewed manually.
    return commercial_private.apply_paddle_event_legacy(p_event_id, p_snapshot, p_recover_ignored);
  end if;
  perform commercial_private.lock_owner(payment.user_id);
  select * into payment from commercial_private.paddle_payments
    where environment = 'sandbox' and transaction_id = transaction_ref;
  if not found then return commercial_private.finish_paddle_event(p_event_id, 'retry'); end if;
  select * into agreement from commercial_private.paddle_subscriptions
    where environment = 'sandbox' and subscription_id = payment.subscription_id;
  select * into coverage from commercial_private.subscriptions where id = payment.membership_id;
  if (payment.customer_id, payment.subscription_id) is distinct from (p_snapshot->>'customerId', p_snapshot->>'subscriptionId')
    or (coverage.user_id, coverage.source, coverage.external_subscription_ref, coverage.price_id)
      is distinct from (payment.user_id, 'web', 'paddle:sandbox:' || payment.subscription_id, payment.internal_price_id)
    or not exists (
      select from commercial_private.paddle_prices mapped
      join commercial_private.prices price on price.id = mapped.internal_price_id
      where (mapped.environment, mapped.internal_price_id) = ('sandbox', payment.internal_price_id)
        and (mapped.product_id, mapped.price_id, price.currency, price.billing_period, price.amount_cents::text, '1'::text, '1'::text)
          = (p_snapshot->>'productId', p_snapshot->>'priceId', currency_code, p_snapshot->>'interval',
            p_snapshot->>'unitAmountCents', p_snapshot->>'quantity', p_snapshot->>'frequency')
    ) then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;

  for claim in select value from jsonb_array_elements(evidence->'adjustments') order by value->>'id' loop
    observation.adjustment_id := claim->>'id';
    observation.action := claim->>'action';
    observation.status := claim->>'status';
    if not coalesce(
      observation.adjustment_id ~ '^adj_[a-z0-9]{26}$' and not (observation.adjustment_id = any(adjustment_refs))
      and observation.action in ('refund', 'credit', 'credit_reverse', 'tax', 'chargeback', 'chargeback_reverse',
        'chargeback_warning', 'chargeback_warning_reverse')
      and observation.status in ('pending_approval', 'approved', 'rejected', 'reversed')
      and claim->>'updatedAt' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$'
      and (claim->>'createdAt' is null or claim->>'createdAt' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$'), false) then
      complete := false;
      continue;
    end if;
    adjustment_refs := array_append(adjustment_refs, observation.adjustment_id);
    observation.provider_updated_at := (claim->>'updatedAt')::timestamptz;
    observation.provider_created_at := (claim->>'createdAt')::timestamptz;
    if observation.provider_created_at > observation.provider_updated_at then
      return commercial_private.finish_paddle_event(p_event_id, 'retry');
    end if;
    observation.line_id := null;
    observation.subtotal_cents := null;
    observation.tax_cents := null;
    observation.total_cents := null;
    if claim->>'lineId' ~ '^txnitm_[a-z0-9]{26}$' and claim->>'subtotalCents' ~ '^[0-9]{1,12}$'
      and claim->>'taxCents' ~ '^[0-9]{1,12}$' and claim->>'totalCents' ~ '^[1-9][0-9]{0,11}$' then
      observation.line_id := claim->>'lineId';
      observation.subtotal_cents := (claim->>'subtotalCents')::bigint;
      observation.tax_cents := (claim->>'taxCents')::bigint;
      observation.total_cents := (claim->>'totalCents')::bigint;
      if observation.subtotal_cents + observation.tax_cents <> observation.total_cents then
        return commercial_private.finish_paddle_event(p_event_id, 'retry');
      end if;
    elsif observation.action in ('chargeback', 'chargeback_reverse') then
      complete := false;
    end if;
    insert into commercial_private.paddle_adjustment_identities (environment, adjustment_id, transaction_id)
      values ('sandbox', observation.adjustment_id, transaction_ref)
      on conflict (environment, adjustment_id) do nothing;
    if not exists (select from commercial_private.paddle_adjustment_identities
      where (environment, adjustment_id, transaction_id) = ('sandbox', observation.adjustment_id, transaction_ref)) then
      return commercial_private.finish_paddle_event(p_event_id, 'ignored');
    end if;
    select * into previous from commercial_private.paddle_adjustment_history
      where environment = 'sandbox' and adjustment_id = observation.adjustment_id
      order by provider_updated_at desc limit 1;
    if found and (
      (previous.transaction_id, previous.action, previous.currency) is distinct from (transaction_ref, observation.action, currency_code)
      or previous.provider_updated_at > observation.provider_updated_at
      or (previous.provider_updated_at = observation.provider_updated_at
        and (previous.status, previous.provider_created_at, previous.line_id, previous.subtotal_cents, previous.tax_cents, previous.total_cents)
          is distinct from (observation.status, observation.provider_created_at, observation.line_id, observation.subtotal_cents,
            observation.tax_cents, observation.total_cents))
      or (previous.status in ('rejected', 'reversed') and previous.status <> observation.status)) then
      return commercial_private.finish_paddle_event(p_event_id, 'retry');
    end if;
    insert into commercial_private.paddle_adjustment_history (
      environment, adjustment_id, provider_updated_at, provider_created_at, transaction_id, event_id,
      action, status, currency, line_id, subtotal_cents, tax_cents, total_cents
    ) values (
      'sandbox', observation.adjustment_id, observation.provider_updated_at, observation.provider_created_at, transaction_ref, p_event_id,
      observation.action, observation.status, currency_code, observation.line_id, observation.subtotal_cents,
      observation.tax_cents, observation.total_cents
    ) on conflict (environment, adjustment_id, provider_updated_at) do nothing;
  end loop;
  complete := complete and (event_source <> 'adjustment' or event_adjustment = any(adjustment_refs));

  if p_snapshot->>'paymentState' is distinct from 'noop' or event_source <> 'adjustment' then
    result := commercial_private.apply_paddle_event_legacy(p_event_id, p_snapshot, p_recover_ignored);
    if result->>'status' = 'applied' and coverage.status in ('active', 'past_due') and exists (
      select from commercial_private.subscriptions where id = payment.membership_id and status = 'refunded'
    ) then
      select count(*) into causal_count from commercial_private.paddle_adjustment_history
        where environment = 'sandbox' and transaction_id = transaction_ref and adjustment_id = any(adjustment_refs)
          and action = 'chargeback' and status = 'approved'
          and (adjustment_id, provider_updated_at) in (
            select adjustment->>'id', (adjustment->>'updatedAt')::timestamptz
            from jsonb_array_elements(evidence->'adjustments') adjustment);
      if causal_count = 1 and complete and coverage.status = 'active'
        and p_snapshot->'refundRevokes' is distinct from 'true'::jsonb then
        select history.* into chargeback from commercial_private.paddle_adjustment_history history
          join jsonb_array_elements(evidence->'adjustments') adjustment
            on (history.adjustment_id, history.provider_updated_at) = (adjustment->>'id', (adjustment->>'updatedAt')::timestamptz)
          where history.environment = 'sandbox' and history.transaction_id = transaction_ref
            and history.action = 'chargeback' and history.status = 'approved';
      end if;
      insert into commercial_private.paddle_coverage_disputes (
        environment, event_id, transaction_id, cause, chargeback_id, chargeback_version
      ) values ('sandbox', p_event_id, transaction_ref,
        case when chargeback.adjustment_id is not null then 'chargeback'
          when p_snapshot->'refundRevokes' = 'true'::jsonb and causal_count = 0 then 'refund' else 'ambiguous' end,
        chargeback.adjustment_id, chargeback.provider_updated_at);
    end if;
    return result;
  end if;

  -- This guarded path uses only the currently canonical read and the record of
  -- a prior financial revocation. An old inbox event or legacy refunded row
  -- does not confer authority to recreate an entitlement.
  if not complete or p_recover_ignored then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;
  select * into revocation from commercial_private.paddle_coverage_disputes
    where environment = 'sandbox' and transaction_id = transaction_ref
    order by revoked_at desc, event_id desc limit 1;
  if not found or revocation.cause <> 'chargeback' or revocation.restored_at is not null then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;
  select * into strict original from commercial_private.paddle_adjustment_history
    where (environment, adjustment_id, provider_updated_at) = ('sandbox', revocation.chargeback_id, revocation.chargeback_version);
  select * into reversed from commercial_private.paddle_adjustment_history
    where environment = 'sandbox' and adjustment_id = original.adjustment_id
    order by provider_updated_at desc limit 1;
  if reversed.status <> 'reversed' or reversed.provider_updated_at <= original.provider_updated_at
    or original.provider_created_at is null or original.provider_created_at is distinct from reversed.provider_created_at
    or original.line_id is null or (original.line_id, original.subtotal_cents, original.tax_cents, original.total_cents)
      is distinct from (reversed.line_id, reversed.subtotal_cents, reversed.tax_cents, reversed.total_cents)
    or not coalesce(terms->>'lineId' = original.line_id and terms->>'subtotalCents' = original.subtotal_cents::text
      and terms->>'taxCents' = original.tax_cents::text and terms->>'totalCents' = original.total_cents::text
      and p_snapshot->>'unitAmountCents' in (original.subtotal_cents::text, original.total_cents::text), false) then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;

  -- Every previously seen adjustment must still appear in the full read.
  if exists (
    select from commercial_private.paddle_adjustment_identities known
    where (known.environment, known.transaction_id) = ('sandbox', transaction_ref)
      and not (known.adjustment_id = any(adjustment_refs))
  ) then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;
  if exists (
    select from jsonb_array_elements(evidence->'adjustments') adjustment
    where adjustment->>'action' in ('chargeback', 'chargeback_reverse') and adjustment->>'status' <> 'rejected'
    group by adjustment->>'action' having count(*) > 1
  ) then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;
  select history.* into reversal from commercial_private.paddle_adjustment_history history
    join jsonb_array_elements(evidence->'adjustments') adjustment
      on (history.adjustment_id, history.provider_updated_at) = (adjustment->>'id', (adjustment->>'updatedAt')::timestamptz)
    where history.environment = 'sandbox' and history.transaction_id = transaction_ref
      and history.action = 'chargeback_reverse' and history.status = 'approved';
  if not found or (reversal.line_id, reversal.subtotal_cents, reversal.tax_cents, reversal.total_cents)
      is distinct from (original.line_id, original.subtotal_cents, original.tax_cents, original.total_cents)
    or not coalesce(reversal.provider_created_at >= original.provider_created_at, false)
    or event_adjustment not in (reversal.adjustment_id, original.adjustment_id)
    or (revocation.reversal_id is not null and revocation.reversal_id <> reversal.adjustment_id) then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;
  -- The financial link survives even when coverage is no longer eligible.
  if revocation.reversal_id is null then
    update commercial_private.paddle_coverage_disputes
      set reversal_id = reversal.adjustment_id, reversal_version = reversal.provider_updated_at
      where (environment, event_id) = (revocation.environment, revocation.event_id);
  end if;

  if coverage.status <> 'refunded' or payment.settlement_kind <> 'cash' or exists (
    select from jsonb_array_elements(evidence->'adjustments') adjustment
    where adjustment->>'id' not in (original.adjustment_id, reversal.adjustment_id)
      and adjustment->>'status' <> 'rejected'
      and not (adjustment->>'action' = 'chargeback_warning' and adjustment->>'status' = 'pending_approval')
  ) then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;
  restore_time := clock_timestamp();
  cancel_at := (p_snapshot->>'scheduledCancelAt')::timestamptz;
  provider_end := (p_snapshot->>'subscriptionPeriodEndsAt')::timestamptz;
  if not coalesce(
      agreement.provider_status = 'active' and p_snapshot->>'subscriptionStatus' = 'active'
      and isfinite((p_snapshot->>'subscriptionUpdatedAt')::timestamptz)
      and (p_snapshot->>'subscriptionUpdatedAt')::timestamptz >= agreement.provider_updated_at
      and (p_snapshot->>'periodStartsAt')::timestamptz = coverage.period_starts_at
      and (p_snapshot->>'periodEndsAt')::timestamptz = coverage.period_ends_at
      and (p_snapshot->>'subscriptionPeriodStartsAt')::timestamptz = coverage.period_starts_at
      and isfinite(provider_end) and provider_end > restore_time
      and coverage.period_starts_at <= restore_time and coverage.period_ends_at > restore_time
      and (agreement.cancel_at is null or agreement.cancel_at >= coverage.period_ends_at)
      and (cancel_at is null or (isfinite(cancel_at) and cancel_at >= coverage.period_ends_at))
      and payment.superseded_at is null and payment.superseded_by_transaction_id is null, false)
    or exists (
      select from commercial_private.subscriptions other
      where other.user_id = payment.user_id and other.id <> coverage.id
        and (other.status in ('active', 'past_due')
          or (other.period_starts_at > coverage.period_starts_at and other.status <> 'pending'
            and (other.period_starts_at < coverage.period_ends_at
              or (other.source = 'web' and other.external_subscription_ref = coverage.external_subscription_ref))))
    ) then
    return commercial_private.finish_paddle_event(p_event_id, 'ignored');
  end if;

  update commercial_private.subscriptions
    set status = 'active', auto_renew = cancel_at is null and agreement.cancel_at is null,
      cancel_at_period_end = coalesce(least(cancel_at, agreement.cancel_at) = coverage.period_ends_at, false)
    where id = coverage.id;
  update commercial_private.paddle_checkouts set payment_status = 'paid', payment_updated_at = reversal.provider_updated_at
    where (environment, transaction_id, user_id, customer_id) = ('sandbox', transaction_ref, payment.user_id, payment.customer_id)
      and state = 'paid' and payment_status = 'reversed' and payment_updated_at <= reversal.provider_updated_at;
  update commercial_private.paddle_coverage_disputes
    set restored_at = restore_time
    where (environment, event_id) = (revocation.environment, revocation.event_id);
  return commercial_private.finish_paddle_event(p_event_id, 'applied');
end;
$$;

-- Rebind the existing public route through the same private security-definer boundary.
create or replace function commercial_private.apply_paddle_event(p_event_id text, p_snapshot jsonb)
returns jsonb language sql volatile security definer set search_path = '' as $$
  select commercial_private.apply_paddle_event_internal(p_event_id, p_snapshot, false)
$$;

revoke execute on function commercial_private.apply_paddle_event_internal(text, jsonb, boolean),
  commercial_private.apply_paddle_event_legacy(text, jsonb, boolean)
  from public, anon, authenticated, service_role;

-- Extend the service-only read snapshot without widening the scope defined in 011.
alter function commercial_private.read_paddle_report_snapshot(uuid, timestamptz, timestamptz, text[])
  rename to read_paddle_report_snapshot_7c3a;
revoke all on function commercial_private.read_paddle_report_snapshot_7c3a(uuid, timestamptz, timestamptz, text[])
  from public, anon, authenticated, service_role;

create function commercial_private.read_paddle_report_snapshot(
  p_user_id uuid, p_from timestamptz, p_to timestamptz, p_entity_ids text[]
)
returns jsonb language sql stable security definer set search_path = '' as $$
  with base as materialized (
    select commercial_private.read_paddle_report_snapshot_7c3a(p_user_id, p_from, p_to, p_entity_ids) as snapshot
  )
  select case when jsonb_typeof(base.snapshot) <> 'object' then base.snapshot
    else base.snapshot || jsonb_build_object('disputes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'transactionId', payment.transaction_id, 'cause', dispute.cause,
        'chargebackId', dispute.chargeback_id, 'reversalId', dispute.reversal_id,
        'restoredAt', dispute.restored_at, 'cancelAt', agreement.cancel_at,
        'agreementUpdatedAt', agreement.provider_updated_at,
        'competingCoverage', payment.superseded_at is not null or payment.superseded_by_transaction_id is not null or exists (
          select from commercial_private.subscriptions competing
          where competing.user_id = payment.user_id and competing.id <> payment.membership_id
            and (competing.status in ('active', 'past_due')
              or (competing.period_starts_at > coverage.period_starts_at and competing.status <> 'pending'
                and (competing.period_starts_at < coverage.period_ends_at
                  or (competing.source = 'web' and competing.external_subscription_ref = coverage.external_subscription_ref))))
        )
      ) order by payment.transaction_id)
      from jsonb_array_elements(base.snapshot -> 'payments') as scoped(value)
      join commercial_private.paddle_payments payment
        on payment.environment = 'sandbox' and payment.user_id = p_user_id
        and payment.customer_id = base.snapshot -> 'account' ->> 'customerId'
        and payment.transaction_id = scoped.value ->> 'transactionId'
      join commercial_private.paddle_subscriptions agreement
        on agreement.environment = payment.environment and agreement.subscription_id = payment.subscription_id
        and agreement.user_id = payment.user_id and agreement.customer_id = payment.customer_id
      join commercial_private.subscriptions coverage
        on coverage.id = payment.membership_id and coverage.user_id = payment.user_id
      join lateral (
        select history.cause, history.chargeback_id, history.reversal_id, history.restored_at
        from commercial_private.paddle_coverage_disputes history
        where history.environment = payment.environment and history.transaction_id = payment.transaction_id
        order by history.revoked_at desc, history.event_id desc limit 1
      ) dispute on true
    ), '[]'::jsonb)) end
  from base
$$;

create or replace function public.read_paddle_report_snapshot(
  p_user_id uuid, p_from timestamptz, p_to timestamptz, p_entity_ids text[] default '{}'
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select commercial_private.read_paddle_report_snapshot(p_user_id, p_from, p_to, p_entity_ids)
$$;

revoke all on function commercial_private.read_paddle_report_snapshot(uuid, timestamptz, timestamptz, text[])
  from public, anon, authenticated, service_role;
grant execute on function commercial_private.read_paddle_report_snapshot(uuid, timestamptz, timestamptz, text[])
  to service_role;

notify pgrst, 'reload schema';
commit;
