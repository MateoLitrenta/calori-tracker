import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { disposablePostgres, postgresUnavailable } from './helpers/disposable-postgres.mjs';
import { id, install, owner, seedCatalog, seedPaid } from './helpers/paddle-quote-db.mjs';
import { acceptedUpgradeTerms } from './helpers/paddle-upgrade-db.mjs';

const claim = 'select public.claim_paddle_sandbox_monthly_upgrade($1,$2,$3,$4) as result';
const read = 'select public.read_paddle_sandbox_monthly_upgrade($1,$2) as result';
const record = 'select public.record_paddle_sandbox_monthly_upgrade($1,$2,$3) as result';
const reserveSimulation = "select public.reserve_paddle_upgrade($1,$2,$3,'month',$4) as result";
const quote = "select public.read_paddle_quote_context($1,'ultra','month') as result";
const hash = n => n.toString(16).padStart(64, '0');
const intent = n => owner(1000 + n);
const seedAuthorized = n => `${seedPaid(n)}; update auth.users set email='calori-staging-g@example.test' where id='${owner(n)}'`;

function acceptedTerms(context) {
  const now = Date.now();
  return {
    source: 'paddle_preview', currency: 'USD', subscriptionId: context.subscriptionId,
    customerId: context.customerId, membershipId: context.membershipId,
    sourcePriceId: context.source.priceId, targetPriceId: context.target.priceId,
    sourceProductId: context.source.productId, targetProductId: context.target.productId,
    sourceInternalPriceId: context.source.internalPriceId, targetInternalPriceId: context.target.internalPriceId,
    periodStartsAt: context.periodStartsAt, periodEndsAt: context.periodEndsAt,
    providerUpdatedAt: context.providerUpdatedAt,
    acceptedAt: new Date(now).toISOString(), quoteExpiresAt: new Date(now + 60_000).toISOString(),
    money: { remainingTimeCreditCents: 305, newProratedChargeCents: 765, taxCents: 39,
      existingCreditCents: 0, dueTodayCents: 460, nextChargeCents: 1088 },
  };
}

test('PGlite exercises the isolated real-attempt ledger and preserves all paid state', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const exec = statement => db.exec(statement);
  await install(exec, 16);
  await seedCatalog(exec);
  const call = async (statement, args = []) => (await db.query(statement, args)).rows[0].result;
  await exec(seedPaid(2));
  await exec(seedAuthorized(1));

  await t.test('restricts RPCs to the backend role and denies all table access', async () => {
    const permissions = await call(`select jsonb_build_object(
      'anon denied', not has_function_privilege('anon','public.claim_paddle_sandbox_monthly_upgrade(uuid,uuid,text,jsonb)','EXECUTE')
        and not has_function_privilege('anon','public.read_paddle_sandbox_monthly_upgrade(uuid,uuid)','EXECUTE')
        and not has_function_privilege('anon','public.record_paddle_sandbox_monthly_upgrade(uuid,uuid,text)','EXECUTE'),
      'authenticated denied', not has_function_privilege('authenticated','public.claim_paddle_sandbox_monthly_upgrade(uuid,uuid,text,jsonb)','EXECUTE')
        and not has_function_privilege('authenticated','public.read_paddle_sandbox_monthly_upgrade(uuid,uuid)','EXECUTE')
        and not has_function_privilege('authenticated','public.record_paddle_sandbox_monthly_upgrade(uuid,uuid,text)','EXECUTE'),
      'backend RPC', has_function_privilege('service_role','public.claim_paddle_sandbox_monthly_upgrade(uuid,uuid,text,jsonb)','EXECUTE')
        and has_function_privilege('service_role','public.read_paddle_sandbox_monthly_upgrade(uuid,uuid)','EXECUTE')
        and has_function_privilege('service_role','public.record_paddle_sandbox_monthly_upgrade(uuid,uuid,text)','EXECUTE'),
      'table denied', not has_table_privilege('service_role','commercial_private.paddle_sandbox_monthly_upgrade_intents','SELECT,INSERT,UPDATE,DELETE'),
      'RLS', (select relrowsecurity from pg_class where oid='commercial_private.paddle_sandbox_monthly_upgrade_intents'::regclass)
    ) as result`);
    assert.deepEqual(Object.values(permissions), [true, true, true, true, true]);
  });

  await t.test('rejects expired, mismatched or substituted terms and any other owner', async () => {
    const context = await call(quote, [owner(1)]);
    const terms = acceptedTerms(context);
    const variants = [
      { source: 'paddle_simulated' }, { currency: 'EUR' }, { note: 'unexpected' },
      { subscriptionId: id('sub', 2) }, { customerId: id('ctm', 2) }, { membershipId: owner(102) },
      { sourcePriceId: id('pri', 99) }, { targetPriceId: id('pri', 99) }, { sourceProductId: id('pro', 99) },
      { targetProductId: id('pro', 99) }, { sourceInternalPriceId: 'pro-month-usd-v2' },
      { targetInternalPriceId: 'ultra-year-usd-v2' }, { periodStartsAt: terms.periodEndsAt },
      { providerUpdatedAt: '2000-01-01T00:00:00Z' }, { acceptedAt: 'infinity' },
      { acceptedAt: '2026-13-32T00:00:00Z' }, { quoteExpiresAt: new Date(Date.now() - 1000).toISOString() },
      { money: { ...terms.money, dueTodayCents: 461 } }, { money: { ...terms.money, taxCents: '39' } },
    ];
    for (const variant of variants) {
      assert.deepEqual(await call(claim, [owner(1), intent(1), hash(1), { ...terms, ...variant }]), { status: 'ineligible' });
    }
    assert.deepEqual(await call(claim, [owner(2), intent(2), hash(2), acceptedTerms(await call(quote, [owner(2)]))]),
      { status: 'ineligible' });
    assert.deepEqual(await call(claim, [owner(1), intent(1), 'bad-digest', terms]), { status: 'ineligible' });
    assert.deepEqual(await call(read, [owner(1), intent(1)]), { status: 'unavailable' });
  });

  await t.test('blocks an unresolved simulated upgrade on the same owner', async () => {
    const context = await call(quote, [owner(1)]);
    const requested = await call(reserveSimulation, [owner(1), intent(3), hash(3), acceptedUpgradeTerms(context)]);
    assert.equal(requested.status, 'requested');
    assert.deepEqual(await call(claim, [owner(1), intent(1), hash(1), acceptedTerms(context)]), { status: 'conflict' });
    await exec(`update commercial_private.paddle_upgrade_intents set state='failed' where intent_id='${intent(3)}'`);
  });

  await t.test('claims once, records one transport outcome, and preserves Pro data', async () => {
    const snapshot = `select jsonb_build_object(
      'coverage',(select to_jsonb(row) from commercial_private.subscriptions row where user_id=$1),
      'payment',(select to_jsonb(row) from commercial_private.paddle_payments row where user_id=$1),
      'agreement',(select to_jsonb(row) from commercial_private.paddle_subscriptions row where user_id=$1),
      'account',(select to_jsonb(row) from commercial_private.paddle_accounts row where user_id=$1),
      'usage',(select jsonb_agg(to_jsonb(row)) from commercial_private.ai_operations row where user_id=$1),
      'events',(select jsonb_agg(to_jsonb(row)) from commercial_private.paddle_events row),
      'sync',(select jsonb_agg(to_jsonb(row)) from commercial_private.revenuecat_paddle_sync row)
    ) as result`;
    const before = await call(snapshot, [owner(1)]);
    const context = await call(quote, [owner(1)]);
    const terms = acceptedTerms(context);
    terms.providerUpdatedAt = terms.acceptedAt;
    await exec('set role service_role');
    try {
      assert.deepEqual(await call(claim, [owner(1), intent(1), hash(1), terms]), {
        status: 'claimed', intentId: intent(1), subscriptionId: terms.subscriptionId, targetPriceId: terms.targetPriceId,
      });
      assert.deepEqual(await call(claim, [owner(1), intent(1), hash(1), terms]), { status: 'conflict' });
      const dispatched = await call(read, [owner(1), intent(1)]);
      assert.equal(dispatched.status, 'dispatching');
      assert.equal(dispatched.quoteFingerprint, hash(1));
      assert.ok(Number.isFinite(Date.parse(dispatched.dispatchedAt)));
      assert.equal(dispatched.recordedAt, null);
      assert.deepEqual(dispatched.terms, terms);
      assert.deepEqual(await call(read, [owner(2), intent(1)]), { status: 'unavailable' });
      assert.deepEqual(await call(record, [owner(2), intent(1), 'acknowledged']), { status: 'unavailable' });
      assert.deepEqual(await call(record, [owner(1), intent(1), 'settled']), { status: 'unavailable' });
      assert.deepEqual(await call(record, [owner(1), intent(1), 'rejected']), { status: 'rejected' });
      const recorded = await call(read, [owner(1), intent(1)]);
      assert.equal(recorded.status, 'rejected');
      assert.ok(Date.parse(recorded.recordedAt) >= Date.parse(recorded.dispatchedAt));
      assert.deepEqual(await call(record, [owner(1), intent(1), 'rejected']), { status: 'rejected' });
      assert.deepEqual(await call(read, [owner(1), intent(1)]), recorded);
      assert.deepEqual(await call(record, [owner(1), intent(1), 'acknowledged']), { status: 'conflict' });
      assert.deepEqual(await call(claim, [owner(1), intent(4), hash(4), acceptedTerms(context)]), { status: 'conflict' });
      assert.deepEqual(await call(reserveSimulation, [owner(1), intent(4), hash(4), acceptedUpgradeTerms(context)]),
        { status: 'conflict' });
    } finally {
      await exec('reset role');
    }
    assert.deepEqual(await call(snapshot, [owner(1)]), before);
    assert.equal(before.coverage.plan_id, 'pro');
  });
});

test('native PostgreSQL gives one committed claimant the right to dispatch', { skip: postgresUnavailable, timeout: 120_000 }, async t => {
  const { sql, session, until } = await disposablePostgres(t);
  await install(sql, 16);
  await seedCatalog(sql);
  sql(seedAuthorized(1));
  const context = JSON.parse(sql(`select public.read_paddle_quote_context('${owner(1)}','ultra','month')`));
  const terms = acceptedTerms(context);
  const statement = n => `select public.claim_paddle_sandbox_monthly_upgrade('${owner(1)}', '${intent(n)}', '${hash(n)}',
    $terms$${JSON.stringify(terms)}$terms$::jsonb);\n`;
  const first = session('begin;\nset local role service_role;\n' + statement(1));
  let second;
  let simulation;
  try {
    await until(() => first.out.includes('"claimed"'), 'the open transaction must have the claim');
    second = session("set application_name='calori-real-upgrade-contender';\nset role service_role;\n" + statement(2));
    second.child.stdin.end();
    const simulatedTerms = JSON.stringify(acceptedUpgradeTerms(context));
    simulation = session(`set application_name='calori-simulated-upgrade-contender';\nset role service_role;\n
      select public.reserve_paddle_upgrade('${owner(1)}', '${intent(3)}', '${hash(3)}', 'month', $terms$${simulatedTerms}$terms$::jsonb);\n`);
    simulation.child.stdin.end();
    await until(() => sql(`select count(*) from pg_stat_activity where application_name in
      ('calori-real-upgrade-contender','calori-simulated-upgrade-contender') and wait_event_type='Lock'`) === '2',
    'both contenders must wait on the shared owner lock');
  } finally {
    first.child.stdin.end('commit;\n');
  }
  const [winner, loser, simulator] = await Promise.all([first.done, second.done, simulation.done]);
  assert.equal(winner.code, 0, winner.err);
  assert.equal(loser.code, 0, loser.err);
  assert.equal(simulator.code, 0, simulator.err);
  assert.equal(JSON.parse(winner.out).status, 'claimed');
  assert.deepEqual(JSON.parse(loser.out), { status: 'conflict' });
  assert.deepEqual(JSON.parse(simulator.out), { status: 'conflict' });
  assert.deepEqual(JSON.parse(sql(`select public.record_paddle_sandbox_monthly_upgrade('${owner(1)}','${intent(1)}','not_sent')`)),
    { status: 'not_sent' });
  assert.deepEqual(JSON.parse(sql(statement(4))), { status: 'conflict' });
  assert.equal(sql(`select count(*) from commercial_private.paddle_sandbox_monthly_upgrade_intents where user_id='${owner(1)}'`), '1');
});
