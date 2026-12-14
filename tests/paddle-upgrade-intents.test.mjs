import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { disposablePostgres, postgresUnavailable } from './helpers/disposable-postgres.mjs';
import { id, install, owner, seedCatalog, seedPaid } from './helpers/paddle-quote-db.mjs';

const reserve = 'select public.reserve_paddle_upgrade($1,$2,$3,$4,$5) as result';
const read = 'select public.read_paddle_upgrade($1,$2) as result';
const claim = 'select public.claim_paddle_upgrade($1,$2,$3) as result';
const record = 'select public.record_paddle_event($1,$2,$3,$4) as result';
const apply = 'select public.apply_paddle_upgrade_event($1,$2) as result';
const quote = "select public.read_paddle_quote_context($1,'ultra',$2) as result";
const hash = number => number.toString(16).padStart(64, '0');
const changeId = number => owner(1000 + number);

function accepted(context, funding = 'mixed') {
  const now = Date.now();
  const existingCreditCents = { mixed: 25, cash: 0, credit: 200 }[funding];
  return {
    source: 'paddle_simulated',
    currency: 'USD',
    effectiveAt: new Date(now).toISOString(),
    quoteExpiresAt: new Date(now + 110_000).toISOString(),
    periodStartsAt: context.periodStartsAt,
    periodEndsAt: context.periodEndsAt,
    providerUpdatedAt: context.providerUpdatedAt,
    subscriptionId: context.subscriptionId,
    customerId: context.customerId,
    membershipId: context.membershipId,
    sourcePriceId: context.source.internalPriceId,
    targetPriceId: context.target.internalPriceId,
    sourcePaddlePriceId: context.source.priceId,
    targetPaddlePriceId: context.target.priceId,
    sourceProductId: context.source.productId,
    targetProductId: context.target.productId,
    sourceUnitAmountCents: context.source.amountCents,
    targetUnitAmountCents: context.target.amountCents,
    remainingTimeCreditCents: 150,
    newProratedChargeCents: 350,
    taxCents: Math.round(20 * (200 - existingCreditCents) / 200),
    existingCreditCents,
    dueTodayCents: 200 - existingCreditCents,
    nextChargeCents: context.target.amountCents + 50,
    newSubtotalCents: 315,
    newTaxCents: 35,
    oldSubtotalCents: 135,
    oldTaxCents: 15,
  };
}

function snapshot(intent, fundingState = 'paid') {
  const { terms, transactionId, receiptAt, intentId, interval } = intent;
  return {
    source: 'transaction', transactionOrigin: 'subscription_update', paymentState: fundingState,
    transactionId, providerUpdatedAt: receiptAt, subscriptionUpdatedAt: receiptAt, upgradeIntentId: intentId,
    subscriptionId: terms.subscriptionId, customerId: terms.customerId,
    productId: terms.targetProductId, priceId: terms.targetPaddlePriceId, currency: terms.currency, interval,
    periodStartsAt: terms.effectiveAt, periodEndsAt: terms.periodEndsAt,
    subscriptionPeriodStartsAt: terms.periodStartsAt, subscriptionPeriodEndsAt: terms.periodEndsAt,
    upgradeSettlement: {
      sourcePriceId: terms.sourcePaddlePriceId, taxCents: terms.taxCents, capturedCents: terms.dueTodayCents,
      remainingTimeCreditCents: terms.remainingTimeCreditCents, newProratedChargeCents: terms.newProratedChargeCents,
      subtotalCents: terms.newSubtotalCents - terms.oldSubtotalCents, grossTaxCents: terms.newTaxCents - terms.oldTaxCents,
      existingCreditCents: terms.existingCreditCents,
    },
  };
}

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
    return call(reserve, [owner(user), changeId(user), hash(user), interval, accepted(context, funding)]);
  };
  const dispatch = (user, outcome) => call(claim, [owner(user), changeId(user), outcome]);
  const deliver = async (intent, type, state = 'paid', payload = snapshot(intent, state)) => {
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
    const replacement = await call(reserve, [owner(9), changeId(90), hash(90), 'month', accepted(fresh)]);
    assert.equal(replacement.status, 'requested');
    const previous = await call(read, [owner(9), abandoned.intentId]);
    assert.equal(previous.status, 'failed');
    assert.equal(previous.receipt, null);
    assert.equal((await entitlement(9)).entitlements.plan, 'pro');
  });

  await t.test('untrusted quote modifications and altered canonical settlement fail closed', async () => {
    await exec(seedPaid(8));
    const context = await call(quote, [owner(8), 'month']);
    const terms = accepted(context);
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
    const wrong = snapshot(claimed);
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
  const terms = accepted(JSON.parse(sql("select public.read_paddle_quote_context('" + owner(1) + "','ultra','month')")));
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
