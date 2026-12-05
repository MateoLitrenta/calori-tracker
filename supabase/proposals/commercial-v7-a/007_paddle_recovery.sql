-- Deliberate, per-event Sandbox recovery. Keep the original inbox result intact.
begin;

create table commercial_private.paddle_event_recoveries (
  id bigint generated always as identity primary key,
  environment text not null check (environment = 'sandbox'),
  event_id text not null,
  transaction_id text not null check (transaction_id ~ '^txn_[a-z0-9]{26}$'),
  payment_state text not null check (payment_state in ('paid', 'revoked')),
  provider_updated_at timestamptz not null check (isfinite(provider_updated_at)),
  outcome text not null check (outcome in ('applied', 'ignored', 'retry')),
  attempted_at timestamptz not null default clock_timestamp(),
  foreign key (environment, event_id) references commercial_private.paddle_events (environment, event_id)
);

create unique index paddle_one_successful_event_recovery
  on commercial_private.paddle_event_recoveries (environment, event_id) where outcome = 'applied';
alter table commercial_private.paddle_event_recoveries enable row level security;
revoke all on commercial_private.paddle_event_recoveries from public, anon, authenticated, service_role;

create function commercial_private.get_paddle_recovery_event(p_event_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when exists (
        select from commercial_private.paddle_event_recoveries r
        where r.environment = e.environment and r.event_id = e.event_id and r.outcome = 'applied'
      ) then jsonb_build_object('status', 'duplicate')
      else jsonb_build_object('status', 'eligible', 'eventType', e.event_type,
        'entityId', e.entity_id, 'occurredAt', e.occurred_at)
    end
    from commercial_private.paddle_events e
    where e.environment = 'sandbox' and e.event_id = p_event_id and e.outcome = 'ignored'
      and e.event_type in ('transaction.completed', 'adjustment.created', 'adjustment.updated')
  ), jsonb_build_object('status', 'ineligible'))
$$;

create function commercial_private.recover_paddle_event(p_event_id text, p_snapshot jsonb)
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
  if not found or event.outcome is distinct from 'ignored'
    or event.event_type not in ('transaction.completed', 'adjustment.created', 'adjustment.updated') then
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
        state = 'paid' and p_snapshot->>'source' = 'transaction'
        and p_snapshot->>'transactionOrigin' = 'subscription_recurring' and transaction_ref = event.entity_id
      else
        state = 'revoked' and p_snapshot->>'source' = 'adjustment' and p_snapshot->>'adjustmentId' = event.entity_id
      end, false
    ) then
    return jsonb_build_object('status', 'ineligible');
  end if;

  result := commercial_private.apply_paddle_event_internal(p_event_id, p_snapshot, true)->>'status';
  insert into commercial_private.paddle_event_recoveries
    (environment, event_id, transaction_id, payment_state, provider_updated_at, outcome)
  values ('sandbox', p_event_id, transaction_ref, state, version_at, result);
  return jsonb_build_object('status', result);
end;
$$;

create function public.get_paddle_recovery_event(p_event_id text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select commercial_private.get_paddle_recovery_event(p_event_id)
$$;
create function public.recover_paddle_event(p_event_id text, p_snapshot jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select commercial_private.recover_paddle_event(p_event_id, p_snapshot)
$$;

revoke execute on function commercial_private.get_paddle_recovery_event(text),
  commercial_private.recover_paddle_event(text, jsonb), public.get_paddle_recovery_event(text),
  public.recover_paddle_event(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function commercial_private.get_paddle_recovery_event(text),
  commercial_private.recover_paddle_event(text, jsonb), public.get_paddle_recovery_event(text),
  public.recover_paddle_event(text, jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
