-- PROPOSAL ONLY: Do not apply in Production without separate approval.
-- Consumer rights intake cases for the public web form. All direct client access is denied.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
create table if not exists public.consumer_requests (
  request_id uuid primary key,
  case_ref text not null unique,
  category text not null check(category in ('withdrawal','cancellation','account_deletion')),
  contact_email text not null check(length(contact_email) between 5 and 254),
  purchase_reference text check(purchase_reference is null or length(purchase_reference) between 1 and 100),
  created_at timestamptz not null default now(),
  ack_sent_at timestamptz,
  status text not null default 'received' check(status in ('received','verifying','processing','resolved','rejected')),
  resolved_at timestamptz
);
create index if not exists consumer_requests_received_idx on public.consumer_requests(created_at)
 where status <> 'resolved';
alter table public.consumer_requests enable row level security;
revoke all on public.consumer_requests from public, anon, authenticated;
grant select, insert, update on public.consumer_requests to service_role;
comment on table public.consumer_requests is
'Restricted support intake for consumer withdrawal, cancellation and account deletion requests. Not a billing operation.';
notify pgrst, 'reload schema';
commit;
