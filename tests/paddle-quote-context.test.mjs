import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';

const root = new URL('../', import.meta.url);
const proposals = new URL('supabase/proposals/commercial-v7-a/', root);
const owner = n => `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
const id = (prefix, n) => `${prefix}_${n.toString().padStart(26, '0')}`;
const notAvailable = { status: 'unavailable' };
const call = 'select public.read_paddle_quote_context($1, $2, $3) as result';

async function expandPsql(file) {
  const source = await readFile(file, 'utf8');
  const includes = [...source.matchAll(/^\\ir (\S+)[^\n]*$/gm)];
  const expanded = await Promise.all(includes.map(([, relative]) => expandPsql(new URL(relative, file))));
  return source.replace(/^\\set[^\n]*$/gm, '').replace(/^\\ir (\S+)[^\n]*$/gm, () => expanded.shift());
}

async function install(exec) {
  await exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await exec(await readFile(new URL('tests/fixtures/staging-platform-contract.sql', root), 'utf8'));
  await exec('alter table auth.users add column email text');
  await exec(await expandPsql(new URL('supabase/proposals/staging-v9-1/010_bootstrap.psql', root)));
  const names = (await readdir(proposals)).filter(name => /^0(?:0[1-9]|1[0-3])_.*\.sql$/.test(name)).sort();
  assert.equal(names.length, 13);
  for (const name of names) await exec(await readFile(new URL(name, proposals), 'utf8'));
}

async function seedCatalog(exec) {
  await exec(`
    update commercial_private.settings set enabled = true;
    insert into commercial_private.paddle_prices (environment, internal_price_id, product_id, price_id)
      select 'sandbox', id, 'pro_' || lpad((case plan_id when 'pro' then 1 else 2 end)::text,26,'0'),
        'pri_' || lpad((row_number() over (order by id))::text,26,'0')
      from commercial_private.prices where plan_id in ('pro','ultra');
  `);
}

const seedUser = n => `insert into auth.users (id,email)
  values ('${owner(n)}','calori-staging-quote${n}@example.test')`;

function seedPaid(n, { plan = 'pro', interval = 'month', settlement = 'cash', environment = 'sandbox', membershipOwner = n } = {}) {
  const price = `${plan}-${interval}-usd-v1`;
  const subscriber = id('sub', n), customer = id('ctm', n), transaction = id('txn', n), membership = owner(100 + n);
  const terms = settlement === 'cash' ? 'null, null, null, null' : '1699, 0, 1699, 0';
  return `
    ${seedUser(n)};
    insert into commercial_private.paddle_accounts (environment,user_id,customer_id) values ('${environment}','${owner(n)}','${customer}');
    with period as (
      select statement_timestamp() - interval '1 day' as starts,
        statement_timestamp() - interval '1 day' + interval '1 ${interval}' as ends
    ), agreement as (
      insert into commercial_private.paddle_subscriptions (
        environment,subscription_id,user_id,customer_id,internal_price_id,provider_status,provider_updated_at,
        provider_period_starts_at,provider_period_ends_at
      ) select '${environment}','${subscriber}','${owner(n)}','${customer}','${price}','active',starts,starts,ends from period
      returning subscription_id
    ), coverage as (
      insert into commercial_private.subscriptions (
        id,user_id,plan_id,price_id,billing_period,status,source,external_subscription_ref,period_starts_at,period_ends_at,auto_renew
      ) select '${membership}','${owner(membershipOwner)}','${plan}','${price}','${interval}','active','web',
        'paddle:${environment}:' || subscription_id,starts,ends,true from period cross join agreement
      returning id
    )
    insert into commercial_private.paddle_payments (
      environment,transaction_id,subscription_id,user_id,customer_id,internal_price_id,membership_id,
      settlement_kind,settled_subtotal_cents,settled_tax_cents,credit_amount_cents,captured_amount_cents
    ) select '${environment}','${transaction}','${subscriber}','${owner(n)}','${customer}','${price}',id,
      '${settlement}',${terms} from coverage;
  `;
}

const snapshot = `select jsonb_build_object(
  'history', (select jsonb_agg(to_jsonb(e) order by id) from commercial_private.subscription_events e),
  'subscriptions', (select jsonb_agg(to_jsonb(s) order by id) from commercial_private.subscriptions s),
  'agreements', (select jsonb_agg(to_jsonb(s) order by environment, subscription_id) from commercial_private.paddle_subscriptions s),
  'payments', (select jsonb_agg(to_jsonb(p) order by environment, transaction_id) from commercial_private.paddle_payments p),
  'checkouts', (select jsonb_agg(to_jsonb(c) order by id) from commercial_private.paddle_checkouts c),
  'accounts', (select jsonb_agg(to_jsonb(a) order by environment, user_id) from commercial_private.paddle_accounts a),
  'prices', (select jsonb_agg(to_jsonb(p) order by id) from commercial_private.prices p),
  'quota', (select jsonb_agg(to_jsonb(o) order by user_id, operation_id) from commercial_private.ai_operations o),
  'disputes', (select jsonb_agg(to_jsonb(d) order by event_id) from commercial_private.paddle_coverage_disputes d)
) as result`;

test('PGlite quote context resolves only the authenticated synthetic owner and keeps commercial rows unchanged', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await install(command => db.exec(command));
  await seedCatalog(command => db.exec(command));
  await db.exec(seedPaid(1));
  await db.exec(seedPaid(2, { interval: 'year', settlement: 'credit' }));
  await db.exec(seedUser(3));
  await db.exec(`
    insert into auth.users(id,email) values ('${owner(4)}','unapproved@example.test');
    insert into commercial_private.paddle_prices (environment,internal_price_id,product_id,price_id)
      values ('production','pro-month-usd-v1','${id('pro', 90)}','${id('pri', 90)}');
    ${seedPaid(5, { environment: 'production' })}
    ${seedUser(7)};
    ${seedPaid(6, { membershipOwner: 7 })}
    insert into commercial_private.ai_operations
      (user_id,operation_id,operation,modality,fingerprint,requires_goals,state,reserved_at,expires_at,settled_at)
    values ('${owner(1)}','${owner(200)}','coach','text',repeat('1',64),false,'consumed',
      now()-interval '5 minutes',now()+interval '5 minutes',now());
  `);
  const run = async (n, plan, interval) => {
    await db.exec('begin read only; set local role service_role');
    try {
      return (await db.query(call, [owner(n), plan, interval])).rows[0].result;
    } finally {
      await db.exec('rollback');
    }
  };
  const before = (await db.query(snapshot)).rows[0].result;
  const monthly = await run(1, 'ultra', 'month');
  const annual = await run(2, 'ultra', 'year');
  assert.equal(monthly.status, 'eligible');
  assert.equal(monthly.ownerId, owner(1));
  assert.equal(monthly.environment, 'sandbox');
  assert.equal(monthly.customerId, id('ctm', 1));
  assert.equal(monthly.subscriptionId, id('sub', 1));
  assert.equal(monthly.membershipId, owner(101));
  assert.ok(Date.parse(monthly.periodStartsAt) < Date.parse(monthly.periodEndsAt));
  assert.equal(monthly.source.internalPriceId, 'pro-month-usd-v1');
  assert.equal(monthly.source.amountCents, 399);
  assert.equal(monthly.source.version, 1);
  assert.equal(monthly.target.internalPriceId, 'ultra-month-usd-v2');
  assert.equal(monthly.target.amountCents, 999);
  assert.equal(monthly.target.version, 2);
  assert.equal(annual.status, 'eligible');
  assert.equal(annual.ownerId, owner(2));
  assert.equal(annual.subscriptionId, id('sub', 2));
  assert.equal(annual.source.internalPriceId, 'pro-year-usd-v1');
  assert.equal(annual.source.amountCents, 1699);
  assert.equal(annual.target.amountCents, 7193);
  assert.equal((await run(1, 'ultra', 'year')).target.internalPriceId, 'ultra-year-usd-v2');
  const cancel = await run(1, 'free', null);
  assert.equal(cancel.status, 'eligible');
  assert.equal(cancel.target, null);
  assert.equal(cancel.source.internalPriceId, monthly.source.internalPriceId);
  const start = await run(3, 'pro', 'month');
  assert.equal(start.status, 'eligible');
  assert.equal(start.source, null);
  assert.equal(start.subscriptionId, null);
  assert.equal(start.customerId, null);
  assert.equal(start.membershipId, null);
  assert.equal(start.target.amountCents, 499);
  assert.deepEqual(await run(1, 'pro', 'month'), notAvailable);
  assert.deepEqual(await run(3, 'free', null), notAvailable);
  assert.deepEqual(await run(4, 'pro', 'month'), notAvailable);
  assert.deepEqual(await run(5, 'ultra', 'month'), notAvailable);
  assert.deepEqual(await run(6, 'ultra', 'month'), notAvailable);
  assert.deepEqual(await run(7, 'ultra', 'month'), notAvailable);
  assert.deepEqual(await run(1, 'pri_other_price', 'month'), notAvailable);
  assert.deepEqual(await run(1, 'ultra', '1'), notAvailable);
  assert.deepEqual(await run(1, 'free', 'month'), notAvailable);
  assert.deepEqual((await db.query(snapshot)).rows[0].result, before);

  await db.exec('begin');
  await db.exec(`update commercial_private.paddle_subscriptions set provider_period_ends_at = provider_period_ends_at + interval '1 day'
    where environment='sandbox' and subscription_id='${id('sub', 1)}'`);
  const mismatch = (await db.query(call,[owner(1), 'ultra','month'])).rows[0].result;
  assert.deepEqual(mismatch, notAvailable);
  await db.exec('rollback');

  await db.exec(`
    insert into commercial_private.paddle_subscriptions
      (environment,subscription_id,user_id,customer_id,internal_price_id,provider_status,provider_updated_at)
    values ('sandbox','${id('sub', 99)}','${owner(1)}','${id('ctm', 1)}','pro-month-usd-v1','past_due',now());
  `);
  assert.deepEqual(await run(1, 'ultra', 'month'), notAvailable);
  assert.equal((await run(2, 'ultra', 'year')).status, 'eligible');

  await db.exec(`
    insert into commercial_private.prices (id,plan_id,billing_period,currency,market,amount_cents,version)
      values ('ultra-month-usd-v90','ultra','month','USD','GLOBAL',1200,90);
  `);
  assert.deepEqual(await run(2, 'ultra', 'month'), notAvailable);
});

test('PostgreSQL 17 quote context can run in a readonly transaction and rejects unprivileged callers',
  { skip: postgresUnavailable, timeout: 120_000 }, async t => {
    const { sql } = await disposablePostgres(t);
    await install(sql);
    await seedCatalog(sql);
    sql(seedPaid(1));
    assert.equal(sql(`select provolatile = 's' and not prosecdef
      and has_function_privilege('service_role',oid,'EXECUTE')
      and not has_function_privilege('authenticated',oid,'EXECUTE')
      and not has_function_privilege('anon',oid,'EXECUTE')
      from pg_proc where oid='public.read_paddle_quote_context(uuid,text,text)'::regprocedure`), 't');
    const { context, status } = JSON.parse(sql(`begin read only; set local role service_role;
      select jsonb_build_object(
        'context', public.read_paddle_quote_context('${owner(1)}','ultra','month'),
        'status', public.get_commercial_status('${owner(1)}')
      ); rollback;`));
    assert.equal(context.subscriptionId, id('sub', 1));
    assert.equal(context.source.version, 1);
    assert.equal(context.target.version, 2);
    assert.equal(status.entitlements.subscription.id, context.membershipId);
    assert.equal(status.usage.daily.used, 0);
  });
