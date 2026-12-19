import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { disposablePostgres, postgresUnavailable } from './helpers/disposable-postgres.mjs';
import { id, install, owner, seedCatalog, seedPaid, seedUser } from './helpers/paddle-quote-db.mjs';
import { acceptedUpgradeTerms, upgradeSettlementSnapshot } from './helpers/paddle-upgrade-db.mjs';

const literal = value => "'" + value.replaceAll("'", "''") + "'";
const json = value => literal(JSON.stringify(value)) + '::jsonb';
const unavailable = { status: 'unavailable' };

test('PostgreSQL 17 reads split billing and coverage only through the proven upgrade chain', {
  skip: postgresUnavailable,
  timeout: 120_000,
}, async t => {
  const { sql } = await disposablePostgres(t);
  await install(sql, 14);
  await seedCatalog(sql);
  sql(seedPaid(1));
  sql(seedPaid(2, { interval: 'year' }));
  sql(seedUser(3));
  sql(`
    insert into commercial_private.ai_operations (
      user_id, operation_id, operation, modality, fingerprint, requires_goals,
      state, reserved_at, expires_at, settled_at
    ) values ('${owner(1)}', '${owner(700)}', 'meal_estimate', 'text', repeat('a',64), false,
      'consumed', now(), now() + interval '5 minutes', now())
  `);

  const asService = statement => JSON.parse(sql(`begin; set local role service_role; ${statement}; commit;`));
  const read = (account, plan, interval, fault = '') => JSON.parse(sql(`
    begin ${fault ? '' : 'read only'}; ${fault}
    set local role service_role;
    select public.read_paddle_quote_context('${owner(account)}', ${literal(plan)}, ${interval === null ? 'null' : literal(interval)});
    rollback;
  `));
  const original = read(1, 'ultra', 'month');
  assert.equal(original.status, 'eligible');
  const changeId = owner(800);
  const terms = acceptedUpgradeTerms(original);
  assert.equal(asService(`select public.reserve_paddle_upgrade('${owner(1)}', '${changeId}', repeat('f',64), 'month', ${json(terms)})`).status, 'requested');
  const persisted = asService(`select public.claim_paddle_upgrade('${owner(1)}', '${changeId}', 'settled')`);
  assert.equal(persisted.status, 'pending');
  assert.equal(asService(`select public.record_paddle_event('${persisted.eventId}', 'transaction.completed', '${persisted.receiptAt}', '${persisted.transactionId}')`).status, 'pending');
  assert.equal(asService(`select public.apply_paddle_upgrade_event('${persisted.eventId}', ${json(upgradeSettlementSnapshot(persisted))})`).status, 'applied');
  assert.deepEqual(read(1, 'pro', 'month'), unavailable);

  const tables = ['subscriptions', 'paddle_subscriptions', 'paddle_payments', 'paddle_events',
    'paddle_accounts', 'paddle_upgrade_intents', 'subscription_events', 'ai_operations'];
  const fingerprint = () => sql('select ' + tables.map(table =>
    `(select md5(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t))::text, '')) from commercial_private.${table} t)`,
  ).join(" || ':' || "));
  const preserved = fingerprint();
  sql(await readFile(new URL('../supabase/proposals/commercial-v7-a/015_paddle_quote_billing_cycle.sql', import.meta.url), 'utf8'));
  assert.equal(fingerprint(), preserved);

  assert.equal(sql(`
    select bool_and(provolatile = 's'
      and has_function_privilege('service_role', oid, 'EXECUTE')
      and not has_function_privilege('authenticated', oid, 'EXECUTE')
      and not has_function_privilege('anon', oid, 'EXECUTE'))
    from pg_proc
    where oid in ('public.read_paddle_quote_context(uuid,text,text)'::regprocedure,
      'commercial_private.read_paddle_quote_context(uuid,text,text)'::regprocedure)
  `), 't');
  assert.throws(
    () => sql(`begin; set local role authenticated; select public.read_paddle_quote_context('${owner(1)}', 'pro', 'month'); rollback;`),
    error => /permission denied/.test(String(error.stderr)),
  );

  const projected = read(1, 'pro', 'month');
  assert.equal(projected.status, 'eligible');
  assert.equal(projected.ownerId, owner(1));
  assert.notEqual(projected.membershipId, original.membershipId);
  assert.equal(projected.billingPeriodStartsAt, original.periodStartsAt);
  assert.equal(projected.billingPeriodEndsAt, original.periodEndsAt);
  assert.equal(projected.periodStartsAt, persisted.receiptAt);
  assert.equal(projected.periodEndsAt, original.periodEndsAt);
  assert.ok(Date.parse(projected.periodStartsAt) > Date.parse(projected.billingPeriodStartsAt));
  assert.deepEqual(projected.historical, original.source);
  assert.deepEqual(projected.source, original.target);
  assert.equal(projected.target.internalPriceId, 'pro-month-usd-v2');
  assert.equal(read(1, 'free', null).target, null);

  const other = read(2, 'ultra', 'year');
  assert.equal(other.ownerId, owner(2));
  assert.notEqual(other.subscriptionId, projected.subscriptionId);
  assert.equal(other.billingPeriodStartsAt, other.periodStartsAt);
  assert.equal(other.billingPeriodEndsAt, other.periodEndsAt);
  assert.deepEqual(other.historical, other.source);
  const free = read(3, 'pro', 'month');
  assert.equal(free.status, 'eligible');
  assert.deepEqual([free.billingPeriodStartsAt, free.billingPeriodEndsAt, free.periodStartsAt, free.periodEndsAt, free.historical], Array(5).fill(null));

  for (const fault of [
    `update commercial_private.paddle_payments set superseded_at = null, superseded_by_transaction_id = null where transaction_id = '${id('txn', 1)}';`,
    `update commercial_private.paddle_events set outcome = 'ignored' where event_id = '${persisted.eventId}';`,
    `update commercial_private.paddle_upgrade_intents set accepted_terms = accepted_terms - 'effectiveAt' where intent_id = '${changeId}';`,
    `update commercial_private.paddle_upgrade_intents set accepted_terms = jsonb_set(accepted_terms, '{effectiveAt}', '"invalid"'::jsonb)
      where intent_id = '${changeId}';`,
    `update commercial_private.paddle_subscriptions set provider_period_starts_at = null, provider_period_ends_at = null
      where subscription_id = '${original.subscriptionId}';`,
    `update commercial_private.paddle_subscriptions set provider_period_ends_at = provider_period_ends_at + interval '1 hour'
      where subscription_id = '${original.subscriptionId}';`,
  ]) assert.deepEqual(read(1, 'pro', 'month', fault), unavailable);
  assert.deepEqual(read(2, 'ultra', 'year', `update commercial_private.paddle_subscriptions
    set provider_period_starts_at = provider_period_starts_at - interval '1 hour'
    where subscription_id = '${other.subscriptionId}';`), unavailable);
  assert.equal(fingerprint(), preserved);
});
