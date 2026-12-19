import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { createPaddleQuoteHandler } from '../api/commercial/quote.ts';
import { createPaddleUpgradeHandler } from '../api/commercial/upgrade.ts';
import { AIError } from '../server/aiSecurity.ts';
import { paddleQuoteOrigin } from '../server/paddle/quoteLaboratory.ts';
import { simulatedPaddleQuoteProvider } from '../server/paddle/quoteSimulation.ts';
import { deliverSimulatedUpgrade } from '../server/paddle/upgradeSimulation.ts';
import { handlePaddleWebhook } from '../server/paddle/webhooks.ts';
import { id, install, owner, seedCatalog, seedPaid } from './helpers/paddle-quote-db.mjs';

const argsForRpc = {
  get_commercial_status: ['p_user_id'],
  read_paddle_quote_context: ['p_user_id', 'p_plan', 'p_interval'],
  read_paddle_upgrade: ['p_user_id', 'p_intent_id'],
  reserve_paddle_upgrade: ['p_user_id', 'p_intent_id', 'p_quote_fingerprint', 'p_interval', 'p_terms'],
  claim_paddle_upgrade: ['p_user_id', 'p_intent_id', 'p_outcome'],
  record_paddle_event: ['p_event_id', 'p_event_type', 'p_occurred_at', 'p_entity_id'],
  apply_paddle_upgrade_event: ['p_event_id', 'p_snapshot'],
  apply_paddle_event: ['p_event_id', 'p_snapshot'],
};

function post(path, account, body, intentId) {
  return new Request(paddleQuoteOrigin + path, {
    method: 'POST',
    headers: {
      Origin: paddleQuoteOrigin, 'Content-Type': 'application/json',
      Authorization: 'Bearer ' + owner(account), ...(intentId ? { 'Idempotency-Key': intentId } : {}),
    },
    body: JSON.stringify(body),
  });
}

function signedRenewalEvent(event, webhookSecret) {
  const body = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', webhookSecret).update(`${timestamp}:${body}`).digest('hex');
  return new Request(paddleQuoteOrigin + '/api/commercial/paddle/webhook', {
    method: 'POST', body, headers: { 'Paddle-Signature': `ts=${timestamp};h1=${signature}` },
  });
}

function annualRenewal(binding, starts, ends) {
  const bought = binding.source;
  const cycle = { interval: 'year', frequency: 1 };
  const item = { quantity: 1, price: {
    id: bought.priceId, product_id: bought.productId, type: 'standard', billing_cycle: cycle,
    unit_price: { amount: String(bought.amountCents), currency_code: 'USD' },
    unit_price_overrides: [], trial_period: null,
  } };
  const period = { starts_at: starts, ends_at: ends };
  const updated = new Date().toISOString();
  const customer = binding.customerId, subscriptionId = binding.subscriptionId;
  const transactionId = id('txn', 300);
  const total = String(bought.amountCents);
  return {
    subscription: {
      id: subscriptionId, customer_id: customer, status: 'active', currency_code: 'USD', collection_mode: 'automatic',
      discount: null, scheduled_change: null, items: [item], billing_cycle: cycle, updated_at: updated,
      current_billing_period: period, next_billed_at: ends,
    },
    transaction: {
      id: transactionId, customer_id: customer, subscription_id: subscriptionId, status: 'completed',
      currency_code: 'USD', collection_mode: 'automatic', origin: 'subscription_recurring', discount_id: null,
      items: [item], billing_period: period, updated_at: updated, adjustments: [],
      details: { totals: { grand_total: total, balance: '0', credit: '0', discount: '0', currency_code: 'USD' } },
      payments: [{ status: 'captured', amount: total }],
    },
    event: { event_id: id('evt', 300), event_type: 'transaction.completed',
      occurred_at: updated, data: { id: transactionId, updated_at: updated } },
  };
}

test('signed upgrades, deferred projections and renewal preserve the same owned payment history', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const exec = sql => db.exec(sql);
  await install(exec, 15);
  await seedCatalog(exec);
  // PGlite reads its clock from Date. Start after installation so the two
  // catalog versions have different timestamps, then advance through renewal.
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await exec(seedPaid(1));
  // Leave a small legitimate amount of the legacy annual subscription unused
  // so the simulator can cover the entire prorated upgrade with account credit.
  await exec(seedPaid(2, { interval: 'year', settlement: 'credit', daysRemaining: 4 }));
  const consume = owners => db.query(`
    insert into commercial_private.ai_operations (
      user_id, operation_id, operation, modality, fingerprint, requires_goals,
      state, reserved_at, expires_at, settled_at
    ) select id, gen_random_uuid(), 'meal_estimate', 'text', repeat('a', 64), false,
      'consumed', now(), now() + interval '5 minutes', now()
    from auth.users where id = any($1::uuid[])
  `, [owners]);
  await consume([owner(1), owner(2)]);

  const calls = [];
  const rpc = async (name, payload) => {
    assert.ok(Object.hasOwn(argsForRpc, name), `Unexpected local RPC ${name}`);
    const keys = argsForRpc[name];
    assert.deepEqual(Object.keys(payload).sort(), [...keys].sort());
    calls.push(name);
    const args = keys.map(key => {
      const value = payload[key];
      return value && typeof value === 'object' ? JSON.stringify(value) : value;
    });
    const { rows: [row] } = await db.query(
      `select public.${name}(${keys.map((_, index) => '$' + (index + 1)).join(',')}) as result`, args,
    );
    return row.result;
  };
  const status = account => rpc('get_commercial_status', { p_user_id: account });
  const authenticate = async request => {
    for (const n of [1, 2]) if (request.headers.get('Authorization') === 'Bearer ' + owner(n)) return owner(n);
    throw new AIError('unauthorized', 401, 'Synthetic session required');
  };
  const callsToDeliver = [];
  let changeCanonical = subscription => subscription;
  let previews = 0;
  const provider = (binding, now) => {
    const simulated = simulatedPaddleQuoteProvider(binding, now);
    return { ...simulated,
      readSubscription: async id => changeCanonical(await simulated.readSubscription(id)),
      previewSubscription: (...args) => { previews++; return simulated.previewSubscription(...args); },
    };
  };
  const shared = { enabled: () => true, authenticate, status, rpc, provider, now: Date.now };
  const quote = createPaddleQuoteHandler(shared);
  const upgrade = createPaddleUpgradeHandler({
    ...shared, outcome: () => 'settled', deliver: async (...args) => {
      callsToDeliver.push(args[0].eventId);
      await deliverSimulatedUpgrade(...args);
    },
  });

  const quoteFor = async (account, plan, interval) => {
    const response = await quote.fetch(post('/api/commercial/quote', account, { plan, interval }));
    assert.equal(response.status, 200);
    return response.json();
  };
  const readContext = (account, plan, interval) => rpc('read_paddle_quote_context', {
    p_user_id: owner(account), p_plan: plan, p_interval: interval,
  });
  const instant = (actual, expected) => assert.equal(new Date(actual).toISOString(), new Date(expected).toISOString());

  let annualAfterUpgrade;
  for (const [account, interval] of [[1, 'month'], [2, 'year']]) {
    await t.test(interval + ' preserves the original paid cycle and usage', async () => {
      const intentId = owner(200 + account);
      const { rows: [identity] } = await db.query('select app_user_id from commercial_private.paddle_accounts where user_id = $1', [owner(account)]);
      const otherId = owner(account === 1 ? 2 : 1);
      let accepted, before, after;
      await exec('set role service_role');
      try {
        before = await status(owner(account));
        const otherBefore = await status(otherId);
        assert.equal(before.entitlements.plan, 'pro');
        assert.equal(before.usage.daily.used, 1);
        accepted = await quoteFor(account, 'ultra', interval);
        assert.equal(accepted.status, 'preview');
        assert.equal(accepted.current.price.id, `pro-${interval}-usd-v1`);
        assert.equal(accepted.target.price.id, `ultra-${interval}-usd-v2`);
        assert.equal(accepted.historicalPrice.id, accepted.current.price.id);
        instant(accepted.billingCycle.startsAt, accepted.coverage.startsAt);
        instant(accepted.billingCycle.endsAt, accepted.coverage.endsAt);
        assert.ok(accepted.money.existingCreditCents > 0);
        assert.equal(accepted.money.dueTodayCents === 0, interval === 'year');
        const selection = { plan: 'ultra', interval, quoteToken: accepted.quoteToken };
        const confirm = () => upgrade.fetch(post('/api/commercial/upgrade', account, selection, intentId));
        const first = await confirm();
        assert.equal(first.status, 200);
        assert.deepEqual(await first.json(), { status: 'settled', intentId });
        const repeated = await confirm();
        assert.equal(repeated.status, 200);
        assert.deepEqual(await repeated.json(), { status: 'settled', intentId });
        after = await status(owner(account));
        assert.equal(after.entitlements.plan, 'ultra');
        assert.equal(after.entitlements.subscription.priceId, `ultra-${interval}-usd-v2`);
        assert.equal(after.entitlements.subscription.periodEndsAt, before.entitlements.subscription.periodEndsAt);
        assert.equal(after.usage.daily.used, before.usage.daily.used);
        assert.equal(after.usage.monthly.used, before.usage.monthly.used);
        assert.deepEqual(await status(otherId), otherBefore);

        const otherInterval = interval === 'month' ? 'year' : 'month';
        const previewCount = previews;
        const quoteCallStart = calls.length;
        await exec('begin read only');
        try {
          for (const [plan, nextInterval, transition] of [
            ['pro', interval, 'downgrade'],
            ['ultra', otherInterval, 'interval_change'],
            ['pro', otherInterval, 'plan_and_interval'],
            ['free', null, 'cancel'],
          ]) {
            const projected = await quoteFor(account, plan, nextInterval);
            assert.equal(projected.status, 'projection');
            assert.equal(projected.source, 'policy');
            assert.equal(projected.transition, transition);
            assert.equal(projected.quoteToken, null);
            assert.equal(projected.money.nextChargeCents, null);
            assert.equal(projected.current.price.id, accepted.target.price.id);
            assert.equal(projected.historicalPrice.id, accepted.current.price.id);
            instant(projected.billingCycle.startsAt, before.entitlements.subscription.periodStartsAt);
            instant(projected.billingCycle.endsAt, before.entitlements.subscription.periodEndsAt);
            instant(projected.billingCycle.renewsAt, before.entitlements.subscription.periodEndsAt);
            instant(projected.coverage.startsAt, after.entitlements.subscription.periodStartsAt);
            instant(projected.coverage.endsAt, before.entitlements.subscription.periodEndsAt);
            assert.ok(Date.parse(projected.coverage.startsAt) > Date.parse(projected.billingCycle.startsAt));
            instant(projected.effectiveAt, before.entitlements.subscription.periodEndsAt);
            if (transition === 'cancel') assert.equal(projected.renewsAt, null);
            else instant(projected.renewsAt, before.entitlements.subscription.periodEndsAt);
            assert.equal(projected.quota.daily.used, before.usage.daily.used);
            assert.equal(projected.quota.monthly.used, before.usage.monthly.used);
          }
          assert.equal(previews, previewCount);
          assert.ok(calls.slice(quoteCallStart).every(name => ['get_commercial_status', 'read_paddle_quote_context'].includes(name)));
          if (interval === 'year') annualAfterUpgrade = await readContext(account, 'pro', interval);
        } finally {
          await exec('rollback');
        }
      } finally {
        await exec('reset role');
      }
      const { rows: coverage } = await db.query(`select id, plan_id, status, price_id, period_starts_at, period_ends_at
        from commercial_private.subscriptions where user_id = $1 order by period_starts_at`, [owner(account)]);
      assert.deepEqual(coverage.map(entry => [entry.plan_id, entry.status]), [['pro', 'expired'], ['ultra', 'active']]);
      assert.equal(coverage[0].id, before.entitlements.subscription.id);
      assert.equal(coverage[0].period_starts_at.toISOString(), new Date(before.entitlements.subscription.periodStartsAt).toISOString());
      assert.equal(coverage[0].period_ends_at.toISOString(), coverage[1].period_ends_at.toISOString());
      const { rows: payments } = await db.query(`select transaction_id, user_id, membership_id, internal_price_id,
        settlement_kind, credit_amount_cents, captured_amount_cents, superseded_by_transaction_id
        from commercial_private.paddle_payments where user_id = $1 order by settlement_kind = 'upgrade', transaction_id`, [owner(account)]);
      assert.equal(payments.length, 2);
      assert.equal(payments[0].transaction_id, id('txn', account));
      assert.equal(payments[0].internal_price_id, accepted.current.price.id);
      assert.equal(payments[0].superseded_by_transaction_id, payments[1].transaction_id);
      assert.equal(payments[1].membership_id, coverage[1].id);
      assert.equal(payments[1].settlement_kind, 'upgrade');
      assert.equal(Number(payments[1].credit_amount_cents), accepted.money.existingCreditCents);
      assert.equal(Number(payments[1].captured_amount_cents), accepted.money.dueTodayCents);
      const { rows } = await db.query(`select event.event_type, event.outcome, intent.app_user_id
        from commercial_private.paddle_upgrade_intents intent
        join commercial_private.paddle_events event using (environment, event_id)
        where intent.intent_id = $1`, [intentId]);
      assert.deepEqual(rows, [{ event_type: 'transaction.completed', outcome: 'applied', app_user_id: identity.app_user_id }]);
    });
  }
  assert.equal(callsToDeliver.length, 2);
  assert.equal(new Set(callsToDeliver).size, 2);
  for (const name of ['claim_paddle_upgrade', 'record_paddle_event', 'apply_paddle_upgrade_event']) {
    assert.equal(calls.filter(value => value === name).length, 2);
  }

  await t.test('incomplete or conflicting canonical dates produce no deferred date', async () => {
    await exec('set role service_role');
    try {
      for (const change of [
        subscription => ({ ...subscription, next_billed_at: null }),
        subscription => ({ ...subscription, next_billed_at: new Date(Date.parse(subscription.next_billed_at) + 86_400_000).toISOString() }),
        subscription => ({ ...subscription, current_billing_period: { ...subscription.current_billing_period,
          starts_at: annualAfterUpgrade.periodStartsAt } }),
      ]) {
        changeCanonical = change;
        const result = await quoteFor(2, 'pro', 'year');
        assert.equal(result.status, 'unavailable');
        assert.equal(result.effectiveAt, undefined);
        assert.equal(result.renewsAt, undefined);
      }
    } finally {
      changeCanonical = subscription => subscription;
      await exec('reset role');
    }
  });

  await t.test('the signed next renewal advances the cycle once and leaves older payments and usage intact', async () => {
    assert.equal(annualAfterUpgrade.status, 'eligible');
    const starts = new Date(annualAfterUpgrade.billingPeriodEndsAt);
    const { rows: [{ cycle_end: ends }] } = await db.query(
      "select $1::timestamptz + interval '1 year' as cycle_end", [starts.toISOString()],
    );
    t.mock.timers.setTime(starts.getTime() + 60_000);
    await consume([owner(2)]);

    const renewal = annualRenewal(annualAfterUpgrade, starts.toISOString(), ends.toISOString());
    const endpointReads = new Map([
      [`/transactions/${renewal.transaction.id}?include=adjustments`, renewal.transaction],
      [`/subscriptions/${renewal.subscription.id}`, renewal.subscription],
    ]);
    const webhookSecret = 'pdl_ntfset_synthetic_annual_renewal';
    const notify = event => handlePaddleWebhook(signedRenewalEvent(event, webhookSecret), {
      getConfig: () => ({ webhookSecret }),
      now: Date.now, rpc,
      read: async (_config, path) => {
        assert.ok(endpointReads.has(path), `Unexpected provider read ${path}`);
        return endpointReads.get(path);
      },
    });
    const ledger = userId => db.query(`select transaction_id, user_id, membership_id, internal_price_id,
      settlement_kind, credit_amount_cents, captured_amount_cents, superseded_at, superseded_by_transaction_id
      from commercial_private.paddle_payments where user_id = $1 order by transaction_id`, [userId]);
    const beforePayments = (await ledger(owner(2))).rows;
    const otherPayments = (await ledger(owner(1))).rows;
    const before = await status(owner(2));
    const otherBefore = await status(owner(1));
    assert.equal(before.usage.daily.used, 1);
    assert.equal(otherBefore.entitlements.plan, 'ultra');

    await exec('set role service_role');
    try {
      assert.equal((await notify(renewal.event)).status, 200);
      assert.equal((await notify(renewal.event)).status, 200);
      const stale = { event_id: id('evt', 301), event_type: 'subscription.updated',
        occurred_at: annualAfterUpgrade.providerUpdatedAt,
        data: { id: renewal.subscription.id, updated_at: annualAfterUpgrade.providerUpdatedAt } };
      endpointReads.set(`/subscriptions/${renewal.subscription.id}`, {
        ...renewal.subscription, updated_at: annualAfterUpgrade.providerUpdatedAt,
        current_billing_period: { starts_at: annualAfterUpgrade.billingPeriodStartsAt, ends_at: annualAfterUpgrade.billingPeriodEndsAt },
        next_billed_at: annualAfterUpgrade.billingPeriodEndsAt,
      });
      assert.equal((await notify(stale)).status, 200);
      const after = await status(owner(2));
      assert.equal(after.entitlements.plan, 'ultra');
      assert.equal(after.usage.daily.used, before.usage.daily.used);
      assert.equal(after.usage.monthly.used, before.usage.monthly.used);
      assert.deepEqual(await status(owner(1)), otherBefore);
      const projected = await quoteFor(2, 'pro', 'month');
      assert.equal(projected.transition, 'plan_and_interval');
      assert.equal(projected.historicalPrice.id, 'ultra-year-usd-v2');
      instant(projected.coverage.startsAt, starts);
      instant(projected.coverage.endsAt, ends);
      instant(projected.billingCycle.startsAt, starts);
      instant(projected.billingCycle.endsAt, ends);
      instant(projected.billingCycle.renewsAt, ends);
      instant(projected.effectiveAt, ends);
    } finally {
      await exec('reset role');
    }

    const afterPayments = (await ledger(owner(2))).rows;
    assert.equal(afterPayments.length, beforePayments.length + 1);
    assert.deepEqual(afterPayments.filter(payment => payment.transaction_id !== renewal.transaction.id), beforePayments);
    assert.deepEqual((await ledger(owner(1))).rows, otherPayments);
    const { rows } = await db.query('select event_id, outcome from commercial_private.paddle_events where event_id in ($1, $2) order by event_id',
      [renewal.event.event_id, id('evt', 301)]);
    assert.deepEqual(rows, [{ event_id: renewal.event.event_id, outcome: 'applied' }, { event_id: id('evt', 301), outcome: 'ignored' }]);
  });
});
