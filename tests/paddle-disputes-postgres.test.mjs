import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';

const root = new URL('../', import.meta.url);
const proposals = new URL('supabase/proposals/commercial-v7-a/', root);
const internalPrice = 'pro-month-usd-v1';
const currency = 'USD';
const amountCents = 399;
const taxCents = 35;
const totalCents = amountCents + taxCents;
const day = 86_400_000;
const id = (prefix, number) => `${prefix}_${number.toString(36).padStart(26, '0')}`;
const productId = id('pro', 1);
const priceId = id('pri', 1);

async function expandPsql(file) {
  const source = await readFile(file, 'utf8');
  const includes = [...source.matchAll(/^\\ir (\S+)[^\n]*$/gm)];
  const expanded = await Promise.all(includes.map(([, path]) => expandPsql(new URL(path, file))));
  return source.replace(/^\\set[^\n]*$/gm, '').replace(/^\\ir (\S+)[^\n]*$/gm, () => expanded.shift());
}

async function installCommercialLab(exec) {
  await exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await exec(await readFile(new URL('tests/fixtures/staging-platform-contract.sql', root), 'utf8'));
  await exec('alter table auth.users add column email text');
  await exec(await expandPsql(new URL('supabase/proposals/staging-v9-1/010_bootstrap.psql', root)));
  const proposalNames = (await readdir(proposals)).filter(name => /^0(?:0[1-9]|1[0-2])_.*\.sql$/.test(name)).sort();
  assert.equal(proposalNames.length, 12);
  for (const name of proposalNames) await exec(await readFile(new URL(name, proposals), 'utf8'));
}

async function setup(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await installCommercialLab(statement => db.exec(statement));
  await db.exec('update commercial_private.settings set enabled=true');
  await db.query(`insert into commercial_private.paddle_prices values ('sandbox',$1,$2,$3)`,
    [internalPrice, productId, priceId]);
  const scalar = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.value;
  const now = await scalar('select clock_timestamp() as value');
  const base = now.getTime();
  const at = ms => new Date(base + ms).toISOString();
  let number = 1;
  let version = -60_000;
  const tick = () => at(version++);

  async function asRole(role, operation) {
    await db.exec(`set role ${role}`);
    try {
      return await operation();
    } finally {
      await db.exec('reset role');
    }
  }

  function rpc(name, ...values) {
    const parameters = values.map((_, index) => `$${index + 1}`).join(',');
    return asRole('service_role', () => scalar(`select public.${name}(${parameters}) as value`, values));
  }

  async function seed({ start = at(-2 * day), end = at(28 * day), status = 'active', settlement = 'cash' } = {}) {
    const sequence = number++;
    const owner = randomUUID();
    const customerId = id('ctm', sequence);
    const subscriptionId = id('sub', sequence);
    const transactionId = id('txn', sequence);
    const lineId = id('txnitm', sequence);
    const membership = randomUUID();
    const appUserId = randomUUID();
    const paidEvent = id('evt', number++);
    const paidAt = at(-day);
    await db.query('insert into auth.users(id,email) values($1,$2)', [owner, `calori-staging-d${sequence}@example.test`]);
    await db.query(`insert into commercial_private.paddle_accounts (environment,user_id,customer_id,app_user_id)
      values ('sandbox',$1,$2,$3)`, [owner, customerId, appUserId]);
    await db.query(`insert into commercial_private.paddle_subscriptions
      (environment,subscription_id,user_id,customer_id,internal_price_id,provider_status,provider_updated_at,
        provider_period_starts_at,provider_period_ends_at)
      values ('sandbox',$1,$2,$3,$4,'active',$5,$6,$7)`, [subscriptionId, owner, customerId, internalPrice, paidAt, start, end]);
    await db.query(`insert into commercial_private.subscriptions
      (id,user_id,plan_id,price_id,billing_period,status,source,external_subscription_ref,period_starts_at,period_ends_at,auto_renew)
      values ($1,$2,'pro',$3,'month',$4,'web',$5,$6,$7,$4='active')`,
    [membership, owner, internalPrice, status, `paddle:sandbox:${subscriptionId}`, start, end]);
    await db.query(`insert into commercial_private.paddle_payments
      (environment,transaction_id,subscription_id,user_id,customer_id,internal_price_id,membership_id,
       settlement_kind,settled_subtotal_cents,settled_tax_cents,credit_amount_cents,captured_amount_cents)
      values ('sandbox',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [transactionId, subscriptionId, owner, customerId,
      internalPrice, membership, settlement, ...(settlement === 'cash' ? [null, null, null, null] : [amountCents, taxCents, totalCents, 0])]);
    if (settlement === 'cash') {
      await db.query(`insert into commercial_private.paddle_checkouts
        (environment,user_id,internal_price_id,customer_id,transaction_id,state,payment_status,payment_updated_at)
        values ('sandbox',$1,$2,$3,$4,'paid',$5,$6)`, [owner, internalPrice, customerId, transactionId,
        status === 'refunded' ? 'reversed' : 'paid', paidAt]);
    }
    await db.query(`insert into commercial_private.paddle_events
      (environment,event_id,event_type,occurred_at,entity_id,processed_at,outcome)
      values ('sandbox',$1,'transaction.completed',$2,$3,$2,'applied')`, [paidEvent, paidAt, transactionId]);
    return { owner, customerId, subscriptionId, transactionId, lineId, membership, paidEvent, paidAt, start, end };
  }

  function adjustment(account, action, status = 'approved', fields = {}) {
    return { id: id('adj', number++), action, status, createdAt: tick(), updatedAt: tick(), lineId: account.lineId,
      subtotalCents: amountCents, taxCents, totalCents, ...fields };
  }

  function reversed(chargeback) {
    return { ...chargeback, status: 'reversed', updatedAt: tick() };
  }

  function snapshot(account, trigger, adjustments, fields = {}) {
    return {
      source: 'adjustment', paymentState: 'noop', adjustmentId: trigger.id, providerUpdatedAt: trigger.updatedAt,
      currency, productId, priceId, interval: 'month', frequency: 1, quantity: 1, unitAmountCents: amountCents,
      transactionId: account.transactionId, subscriptionId: account.subscriptionId, customerId: account.customerId,
      periodStartsAt: account.start, periodEndsAt: account.end, subscriptionStatus: 'active',
      subscriptionUpdatedAt: account.paidAt, subscriptionPeriodStartsAt: account.start, subscriptionPeriodEndsAt: account.end,
      disputeEvidence: { complete: true, payment: { lineId: account.lineId, subtotalCents: amountCents, taxCents, totalCents }, adjustments },
      ...fields,
    };
  }

  async function record(data, type = `${data.source}.updated`) {
    const event = id('evt', number++);
    const entity = data[`${data.source}Id`];
    assert.deepEqual(await rpc('record_paddle_event', event, type, tick(), entity), { status: 'pending' });
    return event;
  }

  async function deliver(data, type) {
    const event = await record(data, type);
    const result = await rpc('apply_paddle_event', event, data);
    return { event, result };
  }

  async function revoke(account, funds = adjustment(account, 'chargeback')) {
    const { event, result } = await deliver(snapshot(account, funds, [funds], { paymentState: 'revoked' }));
    assert.equal(result.status, 'applied');
    assert.equal(await state(account), 'refunded');
    return { event, funds };
  }

  function reverseEvidence(account, funds) {
    const old = reversed(funds);
    const reverse = adjustment(account, 'chargeback_reverse');
    return { old, reverse, data: snapshot(account, reverse, [old, reverse]) };
  }

  async function renew(account) {
    const transactionId = id('txn', number++);
    const versionAt = tick();
    const start = at(-day);
    const end = at(29 * day);
    const data = { source: 'transaction', paymentState: 'paid', transactionOrigin: 'subscription_recurring',
      transactionId, subscriptionId: account.subscriptionId, customerId: account.customerId, currency,
      interval: 'month', frequency: 1, quantity: 1, unitAmountCents: amountCents, productId, priceId,
      periodStartsAt: start, periodEndsAt: end, providerUpdatedAt: versionAt, subscriptionStatus: 'active',
      subscriptionUpdatedAt: versionAt, subscriptionPeriodStartsAt: start, subscriptionPeriodEndsAt: end };
    const { result } = await deliver(data, 'transaction.completed');
    assert.equal(result.status, 'applied');
    return { ...account, transactionId, membership: (await payment({ transactionId })).membership_id, start, end,
      paidAt: versionAt, lineId: id('txnitm', number++) };
  }

  const coverage = account => scalar('select to_jsonb(c) as value from commercial_private.subscriptions c where id=$1', [account.membership]);
  const payment = account => scalar(`select to_jsonb(p) as value from commercial_private.paddle_payments p
    where environment='sandbox' and transaction_id=$1`, [account.transactionId]);
  const inbox = event => scalar(`select to_jsonb(e) as value from commercial_private.paddle_events e
    where environment='sandbox' and event_id=$1`, [event]);
  const plan = async account => (await rpc('get_commercial_status', account.owner)).entitlements.plan;
  const usage = async account => (await rpc('get_commercial_status', account.owner)).usage;
  const checkout = account => scalar(`select payment_status as value from commercial_private.paddle_checkouts
    where environment='sandbox' and transaction_id=$1`, [account.transactionId]);
  const state = async account => (await coverage(account)).status;
  const disputes = account => scalar(`select coalesce(jsonb_agg(to_jsonb(d) order by revoked_at,event_id),'[]') as value
    from commercial_private.paddle_coverage_disputes d where environment='sandbox' and transaction_id=$1`, [account.transactionId]);
  const adjustmentHistory = account => scalar(`select coalesce(jsonb_agg(to_jsonb(h) order by to_jsonb(h)),'[]') as value
    from commercial_private.paddle_adjustment_history h where to_jsonb(h)->>'transaction_id'=$1`, [account.transactionId]);

  return { db, rpc, scalar, asRole, at, tick, seed, adjustment, reversed, snapshot, deliver, revoke, reverseEvidence,
    renew, coverage, payment, inbox, plan, usage, checkout, state, disputes, adjustmentHistory };
}

test('Paddle disputes preserve the original ledger and only restore an eligible recorded coverage', async t => {
  const lab = await setup(t);

  await t.test('an approved cash chargeback revokes; an exact canonical reverse restores once with quotas and history intact', async () => {
    const account = await lab.seed();
    const operation = randomUUID();
    assert.deepEqual(await lab.rpc('reserve_commercial_ai', account.owner, operation, 'text', 'meal_estimate', 'a'.repeat(64)), { outcome: 'reserved' });
    assert.deepEqual(await lab.rpc('settle_commercial_ai', account.owner, operation, true), { outcome: 'consumed' });
    const originalPayment = await lab.payment(account);
    const originalCoverage = await lab.coverage(account);
    const originalEvent = await lab.inbox(account.paidEvent);
    const originalUsage = await lab.usage(account);
    const originalOperation = await lab.scalar('select to_jsonb(a) as value from commercial_private.ai_operations a where operation_id=$1', [operation]);

    const { event: revocationEvent, funds } = await lab.revoke(account);
    const recordedRevocation = await lab.inbox(revocationEvent);
    assert.equal(await lab.plan(account), 'free');
    assert.equal(await lab.checkout(account), 'reversed');
    const [revocation] = await lab.disputes(account);
    assert.equal(revocation.cause, 'chargeback');
    assert.equal(revocation.chargeback_id, funds.id);
    assert.equal(revocation.reversal_id, null);

    const { reverse, data } = lab.reverseEvidence(account, funds);
    const { event, result } = await lab.deliver(data);
    assert.equal(result.status, 'applied');
    assert.equal(await lab.plan(account), 'pro');
    assert.equal(await lab.checkout(account), 'paid');
    assert.deepEqual(await lab.payment(account), originalPayment);
    assert.deepEqual(await lab.coverage(account), originalCoverage);
    assert.deepEqual(await lab.inbox(account.paidEvent), originalEvent);
    assert.deepEqual(await lab.inbox(revocationEvent), recordedRevocation);
    assert.deepEqual(await lab.usage(account), originalUsage);
    assert.equal(originalUsage.daily.used, 1);
    assert.equal(originalUsage.monthly.used, 1);
    assert.deepEqual(await lab.scalar('select to_jsonb(a) as value from commercial_private.ai_operations a where operation_id=$1', [operation]), originalOperation);
    const [restored] = await lab.disputes(account);
    assert.equal(restored.reversal_id, reverse.id);
    assert.ok(restored.restored_at);
    const history = await lab.adjustmentHistory(account);
    assert.equal(history.length, 3, 'approved chargeback, reversed chargeback, and approved reversal retain separate evidence');
    assert.deepEqual(await lab.rpc('apply_paddle_event', event, data), { status: 'duplicate' });
    await lab.deliver(data);
    await lab.deliver(lab.snapshot(account, funds, [funds], { paymentState: 'revoked' }));
    assert.deepEqual(await lab.disputes(account), [restored]);
    assert.deepEqual(await lab.adjustmentHistory(account), history);
    assert.deepEqual(await lab.coverage(account), originalCoverage, 'obsolete approval cannot replay a revocation after a verified reverse');
  });

  await t.test('warnings, their reversals and pending approval do not revoke an intact coverage', async () => {
    const account = await lab.seed();
    const original = await lab.coverage(account);
    const warning = lab.adjustment(account, 'chargeback_warning');
    await lab.deliver(lab.snapshot(account, warning, [warning]));
    const warningReverse = lab.adjustment(account, 'chargeback_warning_reverse');
    await lab.deliver(lab.snapshot(account, warningReverse, [lab.reversed(warning), warningReverse]));
    const pending = lab.adjustment(account, 'chargeback', 'pending_approval');
    await lab.deliver(lab.snapshot(account, pending, [pending]));
    assert.deepEqual(await lab.coverage(account), original);
    assert.deepEqual(await lab.disputes(account), []);
  });

  await t.test('partial amounts, unmatched lines, missing pairing, or incomplete reads keep revocation in place', async () => {
    for (const scenario of ['partial', 'line', 'pair', 'incomplete', 'currency', 'payment']) {
      const account = await lab.seed();
      const { funds } = await lab.revoke(account);
      const { old, reverse, data } = lab.reverseEvidence(account, funds);
      const evidence = data.disputeEvidence;
      if (scenario === 'partial') evidence.adjustments = [old, { ...reverse, subtotalCents: 150, taxCents: 15, totalCents: 165 }];
      if (scenario === 'line') evidence.adjustments = [old, { ...reverse, lineId: id('txnitm', 999) }];
      if (scenario === 'pair') evidence.adjustments = [reverse];
      if (scenario === 'incomplete') evidence.complete = false;
      if (scenario === 'currency') data.currency = 'EUR';
      if (scenario === 'payment') evidence.payment = { ...evidence.payment, subtotalCents: 1, totalCents: 36 };
      const retained = await lab.coverage(account);
      await lab.deliver(data);
      assert.deepEqual(await lab.coverage(account), retained, scenario);
      assert.ok((await lab.disputes(account)).every(entry => entry.restored_at === null && entry.reversal_id === null), scenario);
    }
  });

  await t.test('a second outstanding chargeback prevents restoration and equal competing reverses remain ambiguous', async () => {
    const account = await lab.seed();
    const { funds } = await lab.revoke(account);
    const second = lab.adjustment(account, 'chargeback');
    await lab.deliver(lab.snapshot(account, second, [funds, second], { paymentState: 'revoked' }));
    const { old, reverse } = lab.reverseEvidence(account, funds);
    await lab.deliver(lab.snapshot(account, reverse, [old, reverse, second]));
    assert.equal(await lab.state(account), 'refunded');
    const secondReverse = lab.adjustment(account, 'chargeback_reverse');
    await lab.deliver(lab.snapshot(account, secondReverse, [old, reverse, lab.reversed(second), secondReverse]));
    assert.equal(await lab.state(account), 'refunded');
    assert.ok((await lab.disputes(account)).every(entry => entry.restored_at === null));
  });

  await t.test('a newer refund blocks an old reverse even when the original adjustment reversed', async () => {
    const account = await lab.seed();
    const { funds } = await lab.revoke(account);
    const { old, reverse, data } = lab.reverseEvidence(account, funds);
    const refund = lab.adjustment(account, 'refund');
    const refundData = lab.snapshot(account, refund, [old, reverse, refund], { paymentState: 'revoked', refundRevokes: true });
    await lab.deliver(refundData);
    await lab.deliver(data);
    assert.equal(await lab.state(account), 'refunded');
    assert.equal(await lab.plan(account), 'free');
    assert.ok((await lab.adjustmentHistory(account)).some(entry => entry.action === 'refund' && entry.status === 'approved'));
    assert.ok((await lab.disputes(account)).every(entry => entry.restored_at === null));
  });

  await t.test('an out-of-order reversal can wait for the original inbox event but cannot establish a historical cause', async () => {
    const account = await lab.seed({ status: 'refunded' });
    const funds = lab.adjustment(account, 'chargeback');
    const { data } = lab.reverseEvidence(account, funds);
    const before = await lab.coverage(account);
    await lab.deliver(data);
    assert.ok((await lab.disputes(account)).every(entry => entry.cause !== 'chargeback' && entry.restored_at === null));
    assert.deepEqual(await lab.coverage(account), before);
    await lab.deliver(lab.snapshot(account, funds, [funds], { paymentState: 'revoked' }));
    await lab.deliver(data);
    assert.deepEqual(await lab.coverage(account), before, 'an already-refunded historical row cannot become a verified sole chargeback');
    assert.ok((await lab.disputes(account)).every(entry => entry.cause !== 'chargeback' && entry.restored_at === null));
  });

  await t.test('audited legacy recovery preserves the first inbox decision and cannot itself restore a coverage', async () => {
    const account = await lab.seed();
    const chargeback = lab.adjustment(account, 'chargeback');
    const { event, result } = await lab.deliver(lab.snapshot(account, chargeback, [], { disputeEvidence: undefined }));
    assert.equal(result.status, 'ignored');
    const originalInbox = await lab.inbox(event);
    const verified = lab.snapshot(account, chargeback, [chargeback], { paymentState: 'revoked' });
    assert.deepEqual(await lab.rpc('recover_paddle_event', event, verified), { status: 'applied' });
    assert.deepEqual(await lab.rpc('recover_paddle_event', event, verified), { status: 'duplicate' });
    assert.equal(await lab.state(account), 'refunded');
    assert.deepEqual(await lab.inbox(event), originalInbox);
    assert.equal(await lab.scalar(`select count(*)::integer as value from commercial_private.paddle_event_recoveries
      where event_id=$1 and outcome='applied' and original_outcome='ignored'`, [event]), 1);

    const { reverse, data } = lab.reverseEvidence(account, chargeback);
    const ignored = await lab.deliver(lab.snapshot(account, reverse, [], { disputeEvidence: undefined }));
    assert.deepEqual(await lab.rpc('recover_paddle_event', ignored.event, data), { status: 'ineligible' });
    assert.equal(await lab.state(account), 'refunded');
  });

  await t.test('an expired period and an effective cancellation block restoration', async () => {
    const elapsed = await lab.seed({ start: lab.at(-31 * day), end: lab.at(-day / 2) });
    const expiredReverse = lab.reverseEvidence(elapsed, (await lab.revoke(elapsed)).funds);
    await lab.deliver(expiredReverse.data);
    assert.equal(await lab.plan(elapsed), 'free');
    const [expiredDispute] = await lab.disputes(elapsed);
    assert.equal(expiredDispute.reversal_id, expiredReverse.reverse.id, 'the confirmed financial link survives an expired entitlement');
    assert.equal(expiredDispute.restored_at, null);

    const account = await lab.seed();
    const { data } = lab.reverseEvidence(account, (await lab.revoke(account)).funds);
    await lab.deliver({ source: 'subscription', paymentState: 'canceled', subscriptionId: account.subscriptionId,
      customerId: account.customerId, currency, priceId, productId, interval: 'month', frequency: 1,
      providerUpdatedAt: lab.tick(), subscriptionStatus: 'canceled', subscriptionPeriodStartsAt: null,
      subscriptionPeriodEndsAt: null }, 'subscription.canceled');
    assert.equal(await lab.scalar('select provider_status as value from commercial_private.paddle_subscriptions where subscription_id=$1', [account.subscriptionId]), 'canceled');
    await lab.deliver(data);
    assert.equal(await lab.state(account), 'refunded');
    assert.equal(await lab.plan(account), 'free');
  });

  await t.test('a successor payment and another active entitlement independently block old restoration', async () => {
    const replaced = await lab.seed();
    const { funds } = await lab.revoke(replaced);
    const renewal = await lab.renew(replaced);
    await lab.revoke(renewal);
    assert.equal(await lab.plan(replaced), 'free');
    // 010 need not mark a refunded predecessor: the later verified purchase still supersedes the old access.
    assert.equal((await lab.payment(replaced)).superseded_at, null);
    await lab.deliver(lab.reverseEvidence(replaced, funds).data);
    assert.equal(await lab.state(replaced), 'refunded');
    assert.equal(await lab.state(renewal), 'refunded');

    const account = await lab.seed();
    const { funds: chargeback } = await lab.revoke(account);
    await lab.db.query(`insert into commercial_private.subscriptions
      (user_id,plan_id,price_id,billing_period,status,source,period_starts_at,period_ends_at)
      values ($1,'pro',$2,'month','active','manual',$3,$4)`, [account.owner, internalPrice, account.start, account.end]);
    await lab.deliver(lab.reverseEvidence(account, chargeback).data);
    assert.equal(await lab.state(account), 'refunded');
    assert.equal(await lab.scalar(`select count(*)::integer as value from commercial_private.subscriptions
      where user_id=$1 and status in ('active','past_due')`, [account.owner]), 1);
  });

  await t.test('credit-covered renewals and a different synthetic owner cannot change cash coverage', async () => {
    const credit = await lab.seed({ settlement: 'credit' });
    const funds = lab.adjustment(credit, 'chargeback');
    const originalPayment = await lab.payment(credit);
    const originalCoverage = await lab.coverage(credit);
    await lab.deliver(lab.snapshot(credit, funds, [funds], { paymentState: 'revoked' }));
    await lab.deliver(lab.reverseEvidence(credit, funds).data);
    assert.deepEqual(await lab.payment(credit), originalPayment);
    assert.deepEqual(await lab.coverage(credit), originalCoverage);
    assert.equal(originalPayment.captured_amount_cents, 0);

    const a = await lab.seed();
    const b = await lab.seed();
    const { funds: original } = await lab.revoke(a);
    const { data } = lab.reverseEvidence(a, original);
    const beforeB = await lab.coverage(b);
    await lab.deliver({ ...data, customerId: b.customerId, subscriptionId: b.subscriptionId });
    await lab.deliver({ ...data, transactionId: b.transactionId });
    const conflictingAdjustment = { ...original, lineId: b.lineId };
    await lab.deliver(lab.snapshot(b, conflictingAdjustment, [conflictingAdjustment], { paymentState: 'revoked' }));
    assert.deepEqual(await lab.coverage(b), beforeB);
    assert.equal(await lab.state(a), 'refunded');
    assert.deepEqual(await lab.disputes(b), []);
  });

  await t.test('the adjustment history and privileged apply function reject browser roles', async () => {
    for (const role of ['anon', 'authenticated', 'service_role']) {
      await lab.asRole(role, async () => {
        for (const table of ['paddle_adjustment_history', 'paddle_coverage_disputes']) {
          await assert.rejects(lab.db.query(`select * from commercial_private.${table}`), /permission denied/);
        }
        if (role !== 'service_role') await assert.rejects(lab.db.query('select public.apply_paddle_event(null,null)'), /permission denied/);
      });
    }
  });
});

test('native PostgreSQL installs the dispute proposal with an isolated read-only report',
  { skip: postgresUnavailable, timeout: 120_000 }, async t => {
    const { sql } = await disposablePostgres(t);
    await installCommercialLab(sql);

    assert.equal(sql(`select bool_and(c.relrowsecurity and not has_table_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,DELETE'))
      from (values ('anon'),('authenticated'),('service_role')) r(role)
      cross join pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='commercial_private' and c.relname in
      ('paddle_adjustment_identities','paddle_adjustment_history','paddle_coverage_disputes')`), 't');
    assert.equal(sql(`select provolatile='s' and not prosecdef
      and has_function_privilege('service_role',oid,'EXECUTE')
      and not has_function_privilege('authenticated',oid,'EXECUTE')
      and not has_function_privilege('anon',oid,'EXECUTE')
      from pg_proc where oid='public.read_paddle_report_snapshot(uuid,timestamptz,timestamptz,text[])'::regprocedure`), 't');

    const owner = '00000000-0000-4000-8000-000000000011';
    const customer = id('ctm', 87);
    sql(`insert into auth.users(id,email) values ('${owner}','calori-staging-dispute@example.test');
      insert into commercial_private.paddle_accounts (environment,user_id,customer_id) values ('sandbox','${owner}','${customer}');`);
    const report = JSON.parse(sql(`begin read only; set local role service_role;
      select public.read_paddle_report_snapshot('${owner}',now()-interval '1 hour',now()); rollback;`));
    assert.equal(report.account.customerId, customer);
    assert.deepEqual(report.disputes, []);
  });
