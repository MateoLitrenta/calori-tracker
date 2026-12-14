import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { createPaddleQuoteHandler } from '../api/commercial/quote.ts';
import { createPaddleUpgradeHandler } from '../api/commercial/upgrade.ts';
import { AIError } from '../server/aiSecurity.ts';
import { paddleQuoteOrigin } from '../server/paddle/quoteLaboratory.ts';
import { simulatedPaddleQuoteProvider } from '../server/paddle/quoteSimulation.ts';
import { deliverSimulatedUpgrade } from '../server/paddle/upgradeSimulation.ts';
import { id, install, owner, seedCatalog, seedPaid } from './helpers/paddle-quote-db.mjs';

const argsForRpc = {
  get_commercial_status: ['p_user_id'],
  read_paddle_quote_context: ['p_user_id', 'p_plan', 'p_interval'],
  read_paddle_upgrade: ['p_user_id', 'p_intent_id'],
  reserve_paddle_upgrade: ['p_user_id', 'p_intent_id', 'p_quote_fingerprint', 'p_interval', 'p_terms'],
  claim_paddle_upgrade: ['p_user_id', 'p_intent_id', 'p_outcome'],
  record_paddle_event: ['p_event_id', 'p_event_type', 'p_occurred_at', 'p_entity_id'],
  apply_paddle_upgrade_event: ['p_event_id', 'p_snapshot'],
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

test('a signed simulated upgrade settles once through the API and the actual PostgreSQL schema', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const exec = sql => db.exec(sql);
  await install(exec, 14);
  await seedCatalog(exec);
  await exec(seedPaid(1));
  // Leave a small legitimate amount of the legacy annual subscription unused
  // so the simulator can cover the entire prorated upgrade with account credit.
  await exec(seedPaid(2, { interval: 'year', settlement: 'credit', daysRemaining: 4 }));
  await db.query(`
    insert into commercial_private.ai_operations (
      user_id, operation_id, operation, modality, fingerprint, requires_goals,
      state, reserved_at, expires_at, settled_at
    ) select id, gen_random_uuid(), 'meal_estimate', 'text', repeat('a', 64), false,
      'consumed', now(), now() + interval '5 minutes', now()
    from auth.users where id in ($1, $2)
  `, [owner(1), owner(2)]);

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
  const clock = Date.now();
  const callsToDeliver = [];
  const shared = { enabled: () => true, authenticate, status, rpc, provider: simulatedPaddleQuoteProvider, now: () => clock };
  const quote = createPaddleQuoteHandler(shared);
  const upgrade = createPaddleUpgradeHandler({
    ...shared, outcome: () => 'settled', deliver: async (...args) => {
      callsToDeliver.push(args[0].eventId);
      await deliverSimulatedUpgrade(...args);
    },
  });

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
        const response = await quote.fetch(post('/api/commercial/quote', account, { plan: 'ultra', interval }));
        assert.equal(response.status, 200);
        accepted = await response.json();
        assert.equal(accepted.status, 'preview');
        assert.equal(accepted.current.price.id, `pro-${interval}-usd-v1`);
        assert.equal(accepted.target.price.id, `ultra-${interval}-usd-v2`);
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
});
