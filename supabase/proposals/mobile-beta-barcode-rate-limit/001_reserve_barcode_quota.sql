-- Proposal for the verified Supabase Staging project only.
-- Apply the table and RPC grants together so the definer is never public.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create schema barcode_private;
revoke all on schema barcode_private from public, anon, authenticated, service_role;

create table barcode_private.reservations (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  reserved_at timestamptz not null
);
create index barcode_reservations_reserved_at on barcode_private.reservations (reserved_at);
alter table barcode_private.reservations enable row level security;
revoke all on table barcode_private.reservations from public, anon, authenticated, service_role;
revoke all on sequence barcode_private.reservations_id_seq from public, anon, authenticated, service_role;

create function public.reserve_beta_barcode_quota(p_user_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
set lock_timeout = '2s'
as $$
declare
  window_length constant interval := interval '60 seconds';
  user_limit constant integer := 5;
  aggregate_limit constant integer := 12;
  checked_at timestamptz;
  user_used bigint;
  aggregate_used bigint;
  user_oldest timestamptz;
  aggregate_oldest timestamptz;
  retry_at timestamptz;
begin
  if p_user_id is null then
    raise exception 'Barcode quota requires a user' using errcode = '22023';
  end if;
  if pg_catalog.current_setting('transaction_isolation') not in ('read committed', 'read uncommitted') then
    raise exception 'Barcode quota requires read committed isolation' using errcode = '25001';
  end if;

  -- One lock protects both limits. Take the time and query the table after
  -- waiting for other admission transactions, using a fresh statement snapshot.
  perform pg_catalog.pg_advisory_xact_lock(18072026, 83002);
  checked_at := pg_catalog.clock_timestamp();

  delete from barcode_private.reservations where reserved_at <= checked_at - window_length;

  select count(*) filter (where reservation.user_id = p_user_id), count(*),
         min(reservation.reserved_at) filter (where reservation.user_id = p_user_id),
         min(reservation.reserved_at)
    into user_used, aggregate_used, user_oldest, aggregate_oldest
    from barcode_private.reservations reservation;

  if user_used >= user_limit or aggregate_used >= aggregate_limit then
    retry_at := greatest(
      case when user_used >= user_limit then user_oldest + window_length end,
      case when aggregate_used >= aggregate_limit then aggregate_oldest + window_length end
    );
    return pg_catalog.jsonb_build_object(
      'allowed', false,
      'retry_after_seconds', least(60, greatest(1, ceil(extract(epoch from retry_at - checked_at))::integer))
    );
  end if;

  insert into barcode_private.reservations (user_id, reserved_at) values (p_user_id, checked_at);
  return pg_catalog.jsonb_build_object('allowed', true, 'retry_after_seconds', 0);
end;
$$;

revoke all on function public.reserve_beta_barcode_quota(uuid) from public, anon, authenticated;
grant execute on function public.reserve_beta_barcode_quota(uuid) to service_role;
notify pgrst, 'reload schema';
commit;
