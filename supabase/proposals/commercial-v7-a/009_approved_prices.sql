-- Versioned GLOBAL USD offers for the isolated commercial laboratory.
-- Apply after 004. Install independently verified Sandbox mappings as separate data.
begin;

insert into commercial_private.prices (id, plan_id, billing_period, currency, market, amount_cents, version) values
  ('pro-month-usd-v2', 'pro', 'month', 'USD', 'GLOBAL', 499, 2),
  ('pro-year-usd-v2', 'pro', 'year', 'USD', 'GLOBAL', 3593, 2),
  ('ultra-month-usd-v2', 'ultra', 'month', 'USD', 'GLOBAL', 999, 2),
  ('ultra-year-usd-v2', 'ultra', 'year', 'USD', 'GLOBAL', 7193, 2);

-- Checkout opens only once every current offer has a Sandbox binding on the same products.
-- Historical bindings remain valid for webhooks, renewals, refunds and RevenueCat.
create function commercial_private.paddle_sandbox_catalog_ready()
returns boolean
language sql stable security definer set search_path = ''
as $$
  with current_prices as (
    select distinct on (price.plan_id, price.billing_period)
      price.id, price.plan_id, price.billing_period, price.amount_cents
    from commercial_private.prices price
    where price.plan_id in ('pro', 'ultra')
      and price.currency = 'USD' and price.market = 'GLOBAL'
      and price.effective_from <= pg_catalog.statement_timestamp()
    order by price.plan_id, price.billing_period, price.effective_from desc
  )
  select commercial_private.is_enabled()
    and pg_catalog.count(*) = 4
    and pg_catalog.count(distinct mapping.product_id) = 2
    and pg_catalog.count(distinct mapping.product_id) filter (where price.plan_id = 'pro') = 1
    and pg_catalog.count(distinct mapping.product_id) filter (where price.plan_id = 'ultra') = 1
  from current_prices price
  join (values
    ('pro-month-usd-v2', 499), ('pro-year-usd-v2', 3593),
    ('ultra-month-usd-v2', 999), ('ultra-year-usd-v2', 7193)
  ) as approved(id, amount_cents) using (id, amount_cents)
  join commercial_private.paddle_prices mapping on mapping.environment = 'sandbox' and mapping.internal_price_id = price.id
  left join commercial_private.paddle_prices previous on previous.environment = 'sandbox'
    and previous.internal_price_id = price.plan_id || '-' || price.billing_period || '-usd-v1'
  where previous.product_id is null or previous.product_id = mapping.product_id
$$;

create function public.paddle_sandbox_catalog_ready()
returns boolean
language sql stable security invoker set search_path = ''
as $$
  select commercial_private.paddle_sandbox_catalog_ready()
$$;

revoke execute on function commercial_private.paddle_sandbox_catalog_ready(), public.paddle_sandbox_catalog_ready()
  from public, anon, authenticated, service_role;
grant execute on function commercial_private.paddle_sandbox_catalog_ready(), public.paddle_sandbox_catalog_ready()
  to service_role;

notify pgrst, 'reload schema';
commit;
