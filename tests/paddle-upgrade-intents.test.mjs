import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { disposablePostgres, postgresUnavailable } from './helpers/disposable-postgres.mjs';
import { id, install, owner, seedCatalog, seedPaid } from './helpers/paddle-quote-db.mjs';
import { acceptedUpgradeTerms, upgradeSettlementSnapshot } from './helpers/paddle-upgrade-db.mjs';

const reserve = 'select public.reserve_paddle_upgrade($1,$2,$3,$4,$5) as result';
const read = 'select public.read_paddle_upgrade($1,$2) as result';
const claim = 'select public.claim_paddle_upgrade($1,$2,$3) as result';
const record = 'select public.record_paddle_event($1,$2,$3,$4) as result';
const apply = 'select public.apply_paddle_upgrade_event($1,$2) as result';
const quote = "select public.read_paddle_quote_context($1,'ultra',$2) as result";
const hash = number => number.toString(16).padStart(64, '0');
const changeId = number => owner(1000 + number);

test('PGlite exercises the durable upgrade inbox and preserves historical commercial state', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const exec = command => db.exec(command);
  await install(exec, 14);
  await seedCatalog(exec);
  const call = async (statement, args) => (await db.query(statement, args)).rows[0].result;
  const entitlement = user => call('select public.get_commercial_status($1) as result', [owner(user)]);
  const begin = async (user, { interval = 'month', funding } = {}) => {
    await exec(seedPaid(user, { interval }));
    const context = await call(quote, [owner(user), interval]);
    assert.equal(context.status, 'eligible');
    return call(reserve, [owner(user), changeId(user), hash(user), interval, acceptedUpgradeTerms(context, funding)]);
  };
  const dispatch = (user, outcome) => call(claim, [owner(user), changeId(user), outcome]);
  const deliver = async (intent, type, state = 'paid', payload = upgradeSettlementSnapshot(intent, state)) => {
    const eventId = type === 'transaction.paid' ? intent.pendingEventId : intent.eventId;
    const noted = await call(record, [eventId, type, intent.receiptAt, intent.transactionId]);
    if (noted.status === 'duplicate') return noted;
    return call(apply, [eventId, payload]);
  };

  await t.test('monthly mixed settlement grants Ultra once and keeps original facts and RevenueCat identity', async () => {
    const intent = await begin(1);
    assert.equal(intent.status, 'requested');
    assert.equal(intent.interval, 'month');
    assert.equal(intent.terms.sourcePriceId, 'pro-month-usd-v1');
    assert.equal(intent.terms.targetPriceId, 'ultra-month-usd-v2');
    await exec("insert into commercial_private.ai_operations (user_id,operation_id,operation,modality,fingerprint,requires_goals,state,reserved_at,expires_at,settled_at)"
      + " values ('" + owner(1) + "','" + owner(777) + "','coach','text',repeat('1',64),false,'consumed',clock_timestamp(),clock_timestamp()+interval '2 minutes',clock_timestamp())");
    await exec("select commercial_private.enqueue_revenuecat_paddle_sync('" + intent.terms.subscriptionId + "', clock_timestamp())");
    const stable = await call("select jsonb_build_object("
      + "'account',(select to_jsonb(a) from commercial_private.paddle_accounts a where user_id=$1),"
      + "'usage',(select to_jsonb(a) from commercial_private.ai_operations a where user_id=$1),"
      + "'sync',(select to_jsonb(a) from commercial_private.revenuecat_paddle_sync a where user_id=$1)) as result", [owner(1)]);
    assert.ok(stable.sync);
    const original = await call("select to_jsonb(p) - 'superseded_at' - 'superseded_by_transaction_id' as result from commercial_private.paddle_payments p where membership_id=$1", [intent.terms.membershipId]);
    const claimed = await dispatch(1, 'settled');
    assert.equal(claimed.status, 'pending');
    assert.equal((await entitlement(1)).entitlements.plan, 'pro');
    assert.equal((await deliver(claimed, 'transaction.paid', 'pending')).status, 'applied');
    assert.equal((await entitlement(1)).entitlements.plan, 'pro');
    assert.equal((await deliver(claimed, 'transaction.completed')).status, 'applied');
    const current = await entitlement(1);
    assert.equal(current.entitlements.plan, 'ultra');
    assert.equal(current.usage.daily.used, 1);
    assert.equal(current.usage.monthly.used, 1);
    assert.equal(Date.parse(current.entitlements.subscription.periodEndsAt), Date.parse(intent.terms.periodEndsAt));
    assert.equal(Date.parse(current.entitlements.subscription.periodStartsAt), Date.parse(claimed.receiptAt));
    assert.equal((await deliver(claimed, 'transaction.completed')).status, 'duplicate');
    assert.equal((await deliver(claimed, 'transaction.paid', 'pending')).status, 'duplicate');
    assert.equal((await call(read, [owner(1), changeId(1)])).status, 'settled');
    assert.equal((await dispatch(1, 'failed')).receipt, 'settled');
    const paid = await call("select jsonb_build_object('kind',settlement_kind,'capture',captured_amount_cents,'credit',credit_amount_cents) as result from commercial_private.paddle_payments where transaction_id=$1", [claimed.transactionId]);
    assert.deepEqual(paid, { kind: 'upgrade', capture: 175, credit: 25 });
    const historical = await call("select to_jsonb(p) - 'superseded_at' - 'superseded_by_transaction_id' as result from commercial_private.paddle_payments p where membership_id=$1", [intent.terms.membershipId]);
    assert.deepEqual(historical, original);
    const prior = await call('select jsonb_build_object(\'end\',period_ends_at,\'status\',status,\'price\',price_id) as result from commercial_private.subscriptions where id=$1', [intent.terms.membershipId]);
    assert.equal(Date.parse(prior.end), Date.parse(intent.terms.periodEndsAt));
    assert.equal(prior.status, 'expired');
    assert.equal(prior.price, 'pro-month-usd-v1');
    const historicalStable = await call("select jsonb_build_object("
      + "'account',(select to_jsonb(a) from commercial_private.paddle_accounts a where user_id=$1),"
      + "'usage',(select to_jsonb(a) from commercial_private.ai_operations a where user_id=$1),"
      + "'sync',(select to_jsonb(a) from commercial_private.revenuecat_paddle_sync a where user_id=$1)) as result", [owner(1)]);
    assert.deepEqual(historicalStable, stable);
    assert.deepEqual(await call('select public.claim_revenuecat_paddle_sync($1) as result', [intent.terms.subscriptionId]), { status: 'empty' });
  });

  await t.test('annual full-credit settlement and late signed pending event preserve the original renewal', async () => {
    const original = await begin(2, { interval: 'year', funding: 'credit' });
    const saved = await dispatch(2, 'settled');
    assert.equal((await deliver(saved, 'transaction.completed')).status, 'applied');
    assert.equal((await deliver(saved, 'transaction.paid', 'pending')).status, 'ignored');
    const status = await entitlement(2);
    assert.equal(status.entitlements.plan, 'ultra');
    assert.equal(status.entitlements.subscription.billingPeriod, 'year');
    assert.equal(Date.parse(status.entitlements.subscription.periodEndsAt), Date.parse(original.terms.periodEndsAt));
    const paid = await call("select jsonb_build_object('capture',captured_amount_cents,'credit',credit_amount_cents,'tax',settled_tax_cents) as result from commercial_private.paddle_payments where transaction_id=$1", [saved.transactionId]);
    assert.deepEqual(paid, { capture: 0, credit: 200, tax: 0 });
    assert.deepEqual(await call('select public.claim_revenuecat_paddle_sync($1) as result', [original.terms.subscriptionId]), { status: 'empty' });
  });

  await t.test('pure cash can settle after response loss and an expired accepted quote', async () => {
    const original = await begin(3, { funding: 'cash' });
    assert.deepEqual(await call(read, [owner(3), changeId(3)]), original);
    const persisted = await dispatch(3, 'settled');
    await db.query("update commercial_private.paddle_upgrade_intents set quote_expires_at=clock_timestamp()-interval '1 second' where intent_id=$1", [changeId(3)]);
    const resumed = await dispatch(3, 'review');
    assert.deepEqual(resumed, persisted);
    assert.equal((await deliver(resumed, 'transaction.completed')).status, 'applied');
    assert.equal((await entitlement(3)).entitlements.plan, 'ultra');
    const paid = await call("select jsonb_build_object('capture',captured_amount_cents,'credit',credit_amount_cents) as result from commercial_private.paddle_payments where transaction_id=$1", [persisted.transactionId]);
    assert.deepEqual(paid, { capture: 200, credit: 0 });
  });

  await t.test('a definitive failure or ambiguous receipt retains Pro and cannot redispatch', async () => {
    await begin(4);
    const failure = await dispatch(4, 'failed');
    assert.equal(failure.status, 'pending');
    assert.equal((await deliver(failure, 'transaction.payment_failed', 'failed')).status, 'applied');
    assert.equal((await dispatch(4, 'settled')).status, 'failed');
    assert.equal((await entitlement(4)).entitlements.plan, 'pro');

    const original = await begin(5);
    const ambiguous = await dispatch(5, 'review');
    assert.equal(ambiguous.status, 'review_required');
    assert.deepEqual(await dispatch(5, 'settled'), ambiguous);
    assert.equal((await call(reserve, [owner(5), changeId(6), hash(6), 'month', original.terms])).status, 'conflict');
    assert.equal((await entitlement(5)).entitlements.plan, 'pro');
  });

  await t.test('pending evidence, ineligible owner and quote expiry do not alter the paid right', async () => {
    const original = await begin(6);
    const pending = await dispatch(6, 'pending');
    assert.equal(pending.status, 'pending');
    assert.equal((await deliver(pending, 'transaction.paid', 'pending')).status, 'applied');
    assert.equal((await entitlement(6)).entitlements.plan, 'pro');
    assert.deepEqual(await call(read, [owner(5), changeId(6)]), { status: 'unavailable' });
    assert.equal((await call(claim, [owner(5), changeId(6), 'settled'])).status, 'unavailable');
    assert.equal((await call(reserve, [owner(5), changeId(6), hash(6), 'month', original.terms])).status, 'conflict');

    const waiting = await begin(7);
    await db.query("update commercial_private.paddle_upgrade_intents set quote_expires_at=clock_timestamp()-interval '1 second' where intent_id=$1", [waiting.intentId]);
    const expired = await dispatch(7, 'settled');
    assert.equal(expired.status, 'failed');
    assert.equal(expired.receipt, null);
    assert.equal((await entitlement(7)).entitlements.plan, 'pro');
  });

  await t.test('a new quote can safely release an expired request that was never dispatched', async () => {
    const abandoned = await begin(9);
    await db.query("update commercial_private.paddle_upgrade_intents set quote_expires_at=clock_timestamp()-interval '1 second' where intent_id=$1", [abandoned.intentId]);
    const fresh = await call(quote, [owner(9), 'month']);
    const replacement = await call(reserve, [owner(9), changeId(90), hash(90), 'month', acceptedUpgradeTerms(fresh)]);
    assert.equal(replacement.status, 'requested');
    const previous = await call(read, [owner(9), abandoned.intentId]);
    assert.equal(previous.status, 'failed');
    assert.equal(previous.receipt, null);
    assert.equal((await entitlement(9)).entitlements.plan, 'pro');
  });

  await t.test('untrusted quote modifications and altered canonical settlement fail closed', async () => {
    await exec(seedPaid(8));
    const context = await call(quote, [owner(8), 'month']);
    const terms = acceptedUpgradeTerms(context);
    for (const modified of [
      { ...terms, dueTodayCents: 176 },
      { ...terms, targetPaddlePriceId: id('pri', 999) },
      { ...terms, source: 'paddle_preview' },
      { ...terms, quoteExpiresAt: new Date(Date.now() - 1).toISOString() },
      { ...terms, currency: 'EUR' },
    ]) {
      assert.equal((await call(reserve, [owner(8), changeId(8), hash(8), 'month', modified])).status, 'ineligible');
    }
    const fresh = await call(reserve, [owner(8), changeId(8), hash(8), 'month', terms]);
    assert.equal(fresh.status, 'requested');
    assert.equal((await call(reserve, [owner(8), changeId(8), hash(9), 'month', terms])).status, 'conflict');
    const claimed = await dispatch(8, 'settled');
    const wrong = upgradeSettlementSnapshot(claimed);
    wrong.upgradeSettlement.capturedCents += 1;
    assert.equal((await deliver(claimed, 'transaction.completed', 'paid', wrong)).status, 'ignored');
    assert.equal((await call(read, [owner(8), changeId(8)])).status, 'review_required');
    assert.equal((await entitlement(8)).entitlements.plan, 'pro');
  });
});

test('native PostgreSQL serializes confirms and persists one atomic simulator receipt', { skip: postgresUnavailable, timeout: 120_000 }, async t => {
  const { sql, session, until } = await disposablePostgres(t);
  await install(sql, 14);
  await seedCatalog(sql);
  sql(seedPaid(1));
  const terms = acceptedUpgradeTerms(JSON.parse(sql("select public.read_paddle_quote_context('" + owner(1) + "','ultra','month')")));
  assert.equal(sql("select not has_function_privilege('authenticated','public.reserve_paddle_upgrade(uuid,uuid,text,text,jsonb)','EXECUTE')"
    + " and not has_table_privilege('service_role','commercial_private.paddle_upgrade_intents','SELECT')"), 't');

  const reserveSql = (intent, digest) => "select public.reserve_paddle_upgrade('" + owner(1) + "','" + intent + "','" + digest
    + "','month',$terms$" + JSON.stringify(terms) + "$terms$::jsonb);\n";
  const first = session('begin;\nset local role service_role;\n' + reserveSql(changeId(1), hash(1)));
  await until(() => first.out.includes('"requested"'), 'first transaction must hold the owner lock');
  const second = session("set application_name='calori-upgrade-reserve-contender';\nset role service_role;\n"
    + reserveSql(changeId(2), hash(2)));
  second.child.stdin.end();
  try {
    await until(() => sql("select exists (select from pg_stat_activity where application_name='calori-upgrade-reserve-contender' and wait_event_type='Lock')") === 't',
      'a simultaneous reserve must wait on the owner lock');
  } finally {
    first.child.stdin.end('commit;\n');
  }
  const [winner, loser] = await Promise.all([first.done, second.done]);
  assert.equal(winner.code, 0, winner.err);
  assert.equal(loser.code, 0, loser.err);
  assert.equal(JSON.parse(winner.out).status, 'requested');
  assert.deepEqual(JSON.parse(loser.out), { status: 'conflict' });

  const claimSql = outcome => "select public.claim_paddle_upgrade('" + owner(1) + "','" + changeId(1) + "','" + outcome + "');\n";
  const firstClaim = session('begin;\nset local role service_role;\n' + claimSql('settled'));
  await until(() => firstClaim.out.includes('"settled"'), 'first simulator claimant must hold its receipt lock');
  const secondClaim = session("set application_name='calori-upgrade-claim-contender';\nset role service_role;\n" + claimSql('failed'));
  secondClaim.child.stdin.end();
  try {
    await until(() => sql("select exists (select from pg_stat_activity where application_name='calori-upgrade-claim-contender' and wait_event_type='Lock')") === 't',
      'a simultaneous claim must wait for the first receipt');
  } finally {
    firstClaim.child.stdin.end('commit;\n');
  }
  const [committed, replay] = await Promise.all([firstClaim.done, secondClaim.done]);
  assert.equal(committed.code, 0, committed.err);
  assert.equal(replay.code, 0, replay.err);
  assert.equal(JSON.parse(committed.out).receipt, 'settled');
  assert.deepEqual(JSON.parse(replay.out), JSON.parse(committed.out));
  assert.equal(sql("select count(*) from commercial_private.paddle_upgrade_intents where state='pending' and receipt='settled'"), '1');
});

test('016 migrates a populated 015 without 017 or 018 and preserves an in-flight 014 upgrade', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const exec = statement => db.exec(statement);
  const call = async (statement, args = []) => (await db.query(statement, args)).rows[0].result;
  await install(exec, 15);
  await seedCatalog(exec);
  await exec(seedPaid(1));
  await exec(`insert into commercial_private.ai_operations
    (user_id,operation_id,operation,modality,fingerprint,requires_goals,state,reserved_at,expires_at,settled_at)
    values ('${owner(1)}',gen_random_uuid(),'coach','text',repeat('a',64),false,'consumed',now(),now()+interval '5 minutes',now());
    select commercial_private.enqueue_revenuecat_paddle_sync(null, clock_timestamp());`);

  const status = () => call('select public.get_commercial_status($1) as result', [owner(1)]);
  const terms = acceptedUpgradeTerms(await call(quote, [owner(1), 'month']));
  assert.equal((await call(reserve, [owner(1), changeId(1), hash(1), 'month', terms])).status, 'requested');
  const pending = await call(claim, [owner(1), changeId(1), 'settled']);
  assert.equal(pending.status, 'pending');
  assert.equal((await call(record, [pending.pendingEventId, 'transaction.paid', pending.receiptAt, pending.transactionId])).status, 'pending');
  assert.equal((await call(apply, [pending.pendingEventId, upgradeSettlementSnapshot(pending, 'pending')])).status, 'applied');

  const snapshots = {
    subscriptions: 'to_jsonb(row)', paddle_subscriptions: 'to_jsonb(row)', paddle_payments: 'to_jsonb(row)',
    paddle_accounts: 'to_jsonb(row)', paddle_prices: 'to_jsonb(row)', paddle_events: 'to_jsonb(row)',
    ai_operations: 'to_jsonb(row)', revenuecat_paddle_sync: 'to_jsonb(row)',
    paddle_upgrade_intents: "to_jsonb(row) - 'evidence_conflict' - 'response_kind' - 'response_at'",
  };
  const snapshot = () => Promise.all(Object.entries(snapshots).map(([table, columns]) => call(
    `select jsonb_agg(${columns} order by ${columns}) as result from commercial_private.${table} row`,
  )));
  const before = await snapshot();
  const migration = new URL('../supabase/proposals/commercial-v7-a/016_paddle_sandbox_upgrades.sql', import.meta.url);
  await exec(await readFile(migration, 'utf8'));
  assert.deepEqual(await snapshot(), before);
  assert.equal(await call("select to_regclass('commercial_private.commercial_identities') is null and to_regclass('commercial_private.native_chains') is null as result"), true);
  assert.equal((await status()).entitlements.plan, 'pro');

  const realClaim = "select public.claim_paddle_sandbox_upgrade($1,$2,$3,'month',$4) as result";
  assert.deepEqual(await call(realClaim, [owner(1), changeId(2), hash(2), { ...terms, source: 'paddle_preview' }]),
    { status: 'conflict' });
  assert.equal((await call(record, [pending.eventId, 'transaction.completed', pending.receiptAt, pending.transactionId])).status, 'pending');
  assert.equal((await call(apply, [pending.eventId, upgradeSettlementSnapshot(pending)])).status, 'applied');
  assert.equal((await call(apply, [pending.eventId, upgradeSettlementSnapshot(pending)])).status, 'duplicate');
  assert.equal((await call(read, [owner(1), changeId(1)])).status, 'settled');
  const settled = await status();
  assert.equal(settled.entitlements.plan, 'ultra');
  assert.equal(settled.usage.monthly.used, 1);
  assert.equal(Date.parse(settled.entitlements.subscription.periodEndsAt), Date.parse(terms.periodEndsAt));
});

test('016 grants one irreversible dispatch across PostgreSQL sessions, without provisional provider IDs', {
  skip: postgresUnavailable, timeout: 120_000,
}, async t => {
  const { sql, session, until } = await disposablePostgres(t);
  await install(sql, 16);
  await seedCatalog(sql);
  sql(seedPaid(1));
  const terms = acceptedUpgradeTerms(JSON.parse(sql("select public.read_paddle_quote_context('" + owner(1) + "','ultra','month')")));
  terms.source = 'paddle_preview';
  const claim = n => "select public.claim_paddle_sandbox_upgrade('" + owner(1) + "','" + changeId(n) + "','" + hash(n)
    + "','month',$terms$" + JSON.stringify(terms) + "$terms$::jsonb);\n";
  const first = session('begin;\nset local role service_role;\n' + claim(1));
  try {
    await until(() => first.out.includes('"dispatch"'), 'first dispatch claimed');
    const second = session("set application_name='calori-sandbox-contender';\nset role service_role;\n" + claim(2));
    second.child.stdin.end();
    await until(() => sql("select exists (select from pg_stat_activity where application_name='calori-sandbox-contender' and wait_event_type='Lock')") === 't',
      'second claim waits');
    first.child.stdin.end('commit;\n');
    const [winner, loser] = await Promise.all([first.done, second.done]);
    assert.equal(winner.code, 0, winner.err);
    assert.equal(loser.code, 0, loser.err);
    assert.equal(JSON.parse(winner.out).dispatch, true);
    assert.deepEqual(JSON.parse(loser.out), { status: 'conflict' });
  } finally {
    if (!first.child.stdin.writableEnded) first.child.stdin.end('rollback;\n');
  }
  assert.equal(JSON.parse(sql(claim(1))).status, 'conflict');
  const renewal = "statement_timestamp() + interval '29 minutes'";
  sql(seedPaid(2).replaceAll("statement_timestamp() - interval '1 day' + interval '1 month'", renewal));
  const closeContext = JSON.parse(sql("select public.read_paddle_quote_context('" + owner(2) + "','ultra','month')"));
  assert.equal(closeContext.status, 'eligible');
  const closeTerms = acceptedUpgradeTerms(closeContext);
  const previousContract = "$terms$" + JSON.stringify(closeTerms) + "$terms$::jsonb";
  assert.equal(sql("select commercial_private.paddle_upgrade_terms_valid(" + previousContract + ", clock_timestamp())"), 't');
  const sandboxContract = previousContract + " || '{\"source\":\"paddle_preview\"}'::jsonb";
  assert.deepEqual(JSON.parse(sql("select public.claim_paddle_sandbox_upgrade('" + owner(2) + "','" + changeId(9) + "','" + hash(9)
    + "','month'," + sandboxContract + ")")), { status: 'ineligible' });

  assert.equal(sql("select count(*) from commercial_private.paddle_upgrade_intents where state='processing' and transaction_id is null and event_id is null and response_at is null"), '1');
  assert.equal(sql("select has_function_privilege('authenticated','public.claim_paddle_sandbox_upgrade(uuid,uuid,text,text,jsonb)','EXECUTE')"), 'f');
});
