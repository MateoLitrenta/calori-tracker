-- 7D.2. Disposable synthetic laboratory after 017. No public RPC or store configuration.
begin;
create table commercial_private.native_products (
  id uuid primary key default gen_random_uuid(),
  environment text not null check (environment in ('sandbox','production')),
  store text not null check (store in ('apple','google')),
  application text not null check (length(application) between 1 and 180),
  product text not null check (length(product) between 1 and 180),
  base_plan text not null default '',
  offer text not null default '',
  valid_from timestamptz not null check (isfinite(valid_from)),
  price_id text not null references commercial_private.prices(id),
  check ((store='google') = (base_plan <> '')),
  unique(environment,store,application,product,base_plan,offer,valid_from)
);
create trigger native_product_version before update or delete on commercial_private.native_products
  for each row execute function commercial_private.reject_price_edits();

-- One stable original Apple transaction or first Google token digest per chain.
create table commercial_private.native_chains (
  id uuid primary key default gen_random_uuid(),
  environment text not null check (environment in ('sandbox','production')),
  store text not null check (store in ('apple','google')),
  application text not null,
  chain_ref text not null,
  user_id uuid not null,
  app_user_id uuid not null,
  last_version timestamptz not null,
  state text not null check (state in ('purchase','renew','change','recover','cancel','expire','grace','billing_issue','refund','revoke')),
  current_transaction text not null,
  membership_id uuid references commercial_private.subscriptions(id),
  foreign key (environment,user_id,app_user_id)
    references commercial_private.commercial_identities(environment,user_id,app_user_id),
  unique(environment,store,application,chain_ref),
  unique(environment,store,application,id)
);

-- The order/transaction and the paid period are immutable, even after a refund.
create table commercial_private.native_payments (
  environment text not null,
  store text not null,
  application text not null,
  transaction_ref text not null,
  chain_id uuid not null,
  mapping_id uuid not null references commercial_private.native_products(id),
  token_hash text,
  linked_hash text,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  amount_micros bigint not null check (amount_micros >= 0),
  primary key(environment,store,application,transaction_ref),
  foreign key(environment,store,application,chain_id)
    references commercial_private.native_chains(environment,store,application,id),
  check ((store='google') = (token_hash is not null))
);
create index native_google_token on commercial_private.native_payments(environment,application,token_hash);
create trigger native_payment_history before update or delete on commercial_private.native_payments
  for each row execute function commercial_private.reject_price_edits();

-- Only normalized facts. Contradictory deliveries retain both observations.
create table commercial_private.native_events (
  id bigint generated always as identity primary key,
  environment text not null,
  store text not null,
  application text not null,
  event_ref text not null,
  user_id uuid not null,
  app_user_id uuid not null,
  evidence jsonb not null,
  received_at timestamptz not null default clock_timestamp(),
  outcome text not null check (outcome in ('applied','restored','history_only','stale','duplicate','review')),
  reason text,
  foreign key (environment,user_id,app_user_id)
    references commercial_private.commercial_identities(environment,user_id,app_user_id)
);
create index native_delivery on commercial_private.native_events(environment,store,application,event_ref);
create index native_history on commercial_private.native_events(user_id);
alter table commercial_private.native_products enable row level security;
alter table commercial_private.native_chains enable row level security;
alter table commercial_private.native_payments enable row level security;
alter table commercial_private.native_events enable row level security;
revoke all on commercial_private.native_products, commercial_private.native_chains,
  commercial_private.native_payments, commercial_private.native_events from public,anon,authenticated,service_role;
revoke all on sequence commercial_private.native_events_id_seq from public,anon,authenticated,service_role;

-- Advisory before starting checkout. Recheck at settlement under the same owner lock.
create function commercial_private.native_purchase_allowed(p_owner uuid)
returns boolean language plpgsql volatile security invoker set search_path='' as $$
begin
  perform commercial_private.lock_owner(p_owner);
  if to_regnamespace('account_deletion_private') is not null then
    perform account_deletion_private.check_write(p_owner);
  end if;
  return commercial_private.is_enabled()
    and exists (select from commercial_private.commercial_identities where environment='sandbox' and user_id=p_owner)
    and not exists (select from commercial_private.subscriptions where user_id=p_owner
      and status in ('active','past_due') and period_ends_at > clock_timestamp())
    and not exists (select from commercial_private.paddle_checkouts where environment='sandbox' and user_id=p_owner and state in ('reserved','open'))
    and not exists (select from commercial_private.paddle_subscriptions where environment='sandbox' and user_id=p_owner and provider_status <> 'canceled')
    and not exists (select from commercial_private.native_events where user_id=p_owner and outcome='review');
end;
$$;

-- Internal test boundary only. p_owner comes from verified Auth. p_fact is the
-- normalized result of independent canonical verification, never a client body.
create function commercial_private.apply_native_fixture(p_owner uuid, p_fact jsonb)
returns text language plpgsql volatile security invoker set search_path='' as $$
declare
  shop text := p_fact->>'store';
  app text := p_fact->>'application';
  ref text := p_fact->>'chainRef';
  txn text := p_fact->>'transactionRef';
  token text := p_fact->>'tokenHash';
  linked text := p_fact->>'linkedHash';
  event_key text := p_fact->>'eventId';
  kind text := p_fact->>'kind';
  version_at timestamptz := (p_fact->>'versionAt')::timestamptz;
  starts timestamptz := (p_fact->>'startsAt')::timestamptz;
  ends timestamptz := (p_fact->>'endsAt')::timestamptz;
  grace_end timestamptz := (p_fact->>'graceUntil')::timestamptz;
  identity_id uuid := (p_fact->>'appUserId')::uuid;
  checked_at timestamptz;
  mapping commercial_private.native_products%rowtype;
  price commercial_private.prices%rowtype;
  chain commercial_private.native_chains%rowtype;
  payment commercial_private.native_payments%rowtype;
  current_payment commercial_private.native_payments%rowtype;
  membership uuid;
  is_charge boolean := kind in ('purchase','renew','change','recover');
  reason text;
  result text := 'applied';
  coverage_start timestamptz;
  coverage_end timestamptz;
begin
  if not coalesce(commercial_private.is_enabled() and p_fact->>'environment'='sandbox'
    and jsonb_typeof(p_fact)='object' and octet_length(p_fact::text)<=4096
    and not exists (select from jsonb_each(p_fact) f where jsonb_typeof(f.value) in ('object','array'))
    and jsonb_typeof(p_fact->'amountMicros')='number'
    and p_fact - array['store','application','environment','eventId','kind','chainRef','transactionRef','tokenHash','linkedHash',
      'versionAt','startsAt','endsAt','graceUntil','appUserId','currency','amountMicros','product','basePlan','offer'] = '{}'::jsonb
    and length(event_key) between 1 and 160 and length(app) between 1 and 180
    and kind in ('purchase','renew','change','recover','restore','cancel','expire','grace','billing_issue','refund','revoke')
    and isfinite(version_at) and isfinite(starts) and isfinite(ends) and starts < ends
    and (p_fact->>'amountMicros') ~ '^[0-9]{1,16}$' and (p_fact->>'currency') ~ '^[A-Z]{3}$'
    and ((shop='apple' and ref ~ '^[0-9]{1,64}$' and txn ~ '^[0-9]{1,64}$' and token is null and linked is null)
      or (shop='google' and ref ~ '^[a-f0-9]{64}$' and token ~ '^[a-f0-9]{64}$'
        and (linked is null or linked ~ '^[a-f0-9]{64}$') and length(txn) between 1 and 160))
    and exists (select from commercial_private.commercial_identities i join auth.users u on u.id=i.user_id
      where i.environment='sandbox' and i.user_id=p_owner and i.app_user_id=identity_id
        and lower(u.email) ~ '^[^@[:space:]]+@example[.]test$'),false)
    then return 'rejected'; end if;

  perform commercial_private.lock_owner(p_owner);
  if to_regnamespace('account_deletion_private') is not null then
    perform account_deletion_private.check_write(p_owner);
  end if;
  -- Serialize claims to the same external namespace even across Calori owners.
  perform pg_advisory_xact_lock(hashtextextended('native:sandbox:' || shop || ':' || app,0));
  checked_at := clock_timestamp();
  if exists (select from commercial_private.native_events e where e.environment='sandbox' and e.store=shop
    and e.application=app and e.event_ref=event_key and e.evidence=p_fact and e.user_id=p_owner)
    then return 'duplicate'; end if;

  select * into mapping from commercial_private.native_products where environment='sandbox' and store=shop
    and application=app and product=p_fact->>'product' and base_plan=p_fact->>'basePlan' and offer=p_fact->>'offer'
    and valid_from <= starts order by valid_from desc limit 1;
  select * into price from commercial_private.prices where id=mapping.price_id and plan_id in ('pro','ultra');
  select * into chain from commercial_private.native_chains where environment='sandbox' and store=shop
    and application=app and chain_ref=ref;
  select * into payment from commercial_private.native_payments where environment='sandbox' and store=shop
    and application=app and transaction_ref=txn;
  select * into current_payment from commercial_private.native_payments
    where chain_id=chain.id and transaction_ref=chain.current_transaction;

  if exists (select from commercial_private.native_events e where e.environment='sandbox' and e.store=shop
    and e.application=app and e.event_ref=event_key) then reason := 'event_collision';
  elsif chain.id is not null and chain.user_id <> p_owner then reason := 'other_owner';
  elsif price.id is null then reason := 'unknown_product';
  elsif version_at > checked_at or starts > version_at then reason := 'invalid_time';
  elsif payment.chain_id is not null and
    (payment.chain_id,payment.mapping_id,payment.token_hash,payment.linked_hash,payment.starts_at,payment.ends_at,
     payment.currency,payment.amount_micros) is distinct from
    (chain.id,mapping.id,token,linked,starts,ends,p_fact->>'currency',(p_fact->>'amountMicros')::bigint)
    then reason := 'payment_collision';
  elsif exists (select from commercial_private.native_events e where e.environment='sandbox' and e.store=shop
      and e.application=app and e.outcome='review' and e.evidence->>'transactionRef'=txn
      and e.evidence->>'kind' in ('purchase','renew','recover','change') and e.reason<>'other_owner') then reason := 'unresolved_charge';
  elsif kind='restore' then
    if payment.chain_id is null then reason := 'unknown_restore';
    elsif chain.current_transaction<>txn or not exists (select from commercial_private.subscriptions
        where id=chain.membership_id and status='active' and period_starts_at<=checked_at and period_ends_at>checked_at)
      then result := 'history_only';
    else result := 'restored'; end if;
  elsif is_charge and payment.chain_id is not null then result := 'duplicate';
  elsif chain.id is not null and version_at < chain.last_version then result := 'stale';
  elsif chain.id is not null and version_at = chain.last_version then reason := 'version_collision';
  elsif kind='purchase' and (chain.id is not null or (shop='apple' and txn<>ref)
    or (shop='google' and (token<>ref or linked is not null))) then reason := 'invalid_origin';
  elsif kind<>'purchase' and chain.id is null then reason := 'missing_origin';
  elsif not is_charge and (payment.chain_id is null or chain.current_transaction<>txn) then reason := 'not_current';
  elsif not is_charge and chain.state in ('refund','revoke','expire') then reason := 'closed_period';
  elsif kind='grace' and (ends>checked_at or grace_end is null or not isfinite(grace_end) or grace_end<=checked_at
    or exists (select from commercial_private.subscriptions where id=chain.membership_id and period_starts_at=ends))
    then reason := 'invalid_grace';
  elsif kind='expire' and exists (select from commercial_private.subscriptions where id=chain.membership_id
      and period_ends_at>checked_at) then reason := 'early_expiry';
  elsif is_charge and shop='google' and (
    exists (select from commercial_private.native_payments where environment='sandbox' and store=shop
      and application=app and token_hash=token and chain_id is distinct from chain.id)
    or (chain.id is not null and token<>current_payment.token_hash and
      (linked is distinct from current_payment.token_hash or exists (select from commercial_private.native_payments
        where chain_id=chain.id and token_hash=token)))
    or (token=current_payment.token_hash and linked is not null and linked is distinct from current_payment.linked_hash))
    then reason := 'token_mismatch';
  elsif is_charge and chain.id is not null and (starts<=current_payment.starts_at
    or (kind<>'change' and starts<current_payment.ends_at)
    or (kind<>'change' and current_payment.mapping_id<>mapping.id and exists (
      select from commercial_private.native_products m where m.id=current_payment.mapping_id and
      (m.product,m.base_plan,m.offer) is distinct from (mapping.product,mapping.base_plan,mapping.offer))))
    then reason := 'period_or_product';
  elsif kind='purchase' and exists (select from commercial_private.native_events e
    where e.environment='sandbox' and e.store=shop and e.application=app and e.outcome='review'
      and e.evidence->>'chainRef'=ref and e.evidence->>'kind'='purchase') then reason := 'unresolved_origin';
  elsif kind='purchase' and not commercial_private.native_purchase_allowed(p_owner) then reason := 'other_subscription';
  elsif (is_charge or kind='grace') and exists (select from commercial_private.subscriptions s where s.user_id=p_owner
    and s.status in ('active','past_due') and s.period_ends_at>checked_at and s.id is distinct from chain.membership_id)
    then reason := 'other_subscription';
  end if;

  if reason is not null then
    result := 'review';
  elsif result='applied' then
    if is_charge or kind='grace' then
      coverage_start := case when is_charge then starts else ends end;
      coverage_end := case when is_charge then ends else grace_end end;
      if chain.id is null then
        insert into commercial_private.native_chains(environment,store,application,chain_ref,user_id,app_user_id,
          last_version,state,current_transaction) values ('sandbox',shop,app,ref,p_owner,identity_id,version_at,kind,txn)
          returning * into chain;
      end if;
      if is_charge then
        insert into commercial_private.native_payments(environment,store,application,transaction_ref,chain_id,
          mapping_id,token_hash,linked_hash,starts_at,ends_at,currency,amount_micros)
          values ('sandbox',shop,app,txn,chain.id,mapping.id,token,linked,starts,ends,p_fact->>'currency',
            (p_fact->>'amountMicros')::bigint);
      end if;
      update commercial_private.subscriptions set status='expired',auto_renew=false,cancel_at_period_end=false
        where user_id=p_owner and status in ('active','past_due') and (id=chain.membership_id or period_ends_at<=checked_at);
      insert into commercial_private.subscriptions(user_id,plan_id,price_id,billing_period,status,source,
        external_subscription_ref,period_starts_at,period_ends_at,auto_renew)
        values(p_owner,price.plan_id,price.id,price.billing_period,
          case when coverage_end>checked_at then 'active' else 'expired' end,shop,
          'native:sandbox:' || chain.id::text || case when kind='grace' then ':grace' else '' end,
          coverage_start,coverage_end,true) returning id into membership;
    else
      membership := chain.membership_id;
      if kind='cancel' then
        update commercial_private.subscriptions set auto_renew=false,cancel_at_period_end=true where id=membership;
      elsif kind in ('refund','revoke','expire') then
        update commercial_private.subscriptions set auto_renew=false,cancel_at_period_end=false,
          status=case kind when 'refund' then 'refunded' when 'revoke' then 'cancelled' else 'expired' end where id=membership;
      end if;
    end if;
    update commercial_private.native_chains set current_transaction=txn, last_version=version_at,
      state=kind,membership_id=membership where id=chain.id;
  end if;
  insert into commercial_private.native_events(environment,store,application,event_ref,user_id,app_user_id,evidence,outcome,reason)
    values ('sandbox',shop,app,event_key,p_owner,identity_id,p_fact,result,reason);
  return result;
end;
$$;
revoke all on function commercial_private.native_purchase_allowed(uuid), commercial_private.apply_native_fixture(uuid,jsonb)
  from public,anon,authenticated,service_role;

-- Install the same fence in either order. 8C owns all legacy checks.
create function commercial_private.install_native_deletion_fence()
returns void language plpgsql security invoker set search_path='' as $$
begin
  if to_regnamespace('account_deletion_private') is null then return; end if;
  if to_regprocedure('account_deletion_private.pre_native_reference(uuid)') is not null then return; end if;
  alter function account_deletion_private.has_billing_reference(uuid) rename to pre_native_reference;
  execute $ddl$
    create function account_deletion_private.has_billing_reference(p_owner uuid)
    returns boolean language sql stable security invoker set search_path='' as $fn$
      select account_deletion_private.pre_native_reference(p_owner)
        or exists (select from commercial_private.native_chains where user_id=p_owner)
        or exists (select from commercial_private.native_events where user_id=p_owner)
    $fn$
  $ddl$;
  revoke all on function account_deletion_private.has_billing_reference(uuid) from public,anon,authenticated,service_role;
end;
$$;
revoke all on function commercial_private.install_native_deletion_fence() from public,anon,authenticated,service_role;
select commercial_private.install_native_deletion_fence();
commit;
