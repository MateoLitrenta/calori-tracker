import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';
import { id, install, owner, seedCatalog, seedPaid, seedUser } from './helpers/paddle-quote-db.mjs';

const notAvailable = { status: 'unavailable' };
const call = 'select public.read_paddle_quote_context($1, $2, $3) as result';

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
