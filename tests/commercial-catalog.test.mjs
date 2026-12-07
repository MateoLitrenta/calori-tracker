import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { commercialReferencePlans, commercialReferencePrices } from '../src/lib/commercialReferenceCatalog.ts';
import { fixtures } from '../scripts/staging/fixtures.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const free = '7a100000-0000-4000-8000-000000000001';
const pro = '7a100000-0000-4000-8000-000000000002';
const ultra = '7a100000-0000-4000-8000-000000000003';

function expandPsql(file) {
  return readFileSync(file, 'utf8').replace(/^\\set[^\n]*$/gm, '')
    .replace(/^\\ir (\S+)[^\n]*$/gm, (_, path) => expandPsql(new URL(path, file)));
}

async function asRole(db, role, operation) {
  await db.exec(`set role ${role}`);
  try { return await operation(); }
  finally { await db.exec('reset role'); }
}

async function entitlements(db, user) {
  return asRole(db, 'service_role', async () => {
    const { rows } = await db.query('select public.get_commercial_entitlements($1) as value', [user]);
    return rows[0].value;
  });
}

async function insert(db, table, record) {
  const fields = Object.keys(record);
  await db.query(`insert into ${table} (${fields.join(', ')}) values (${fields.map((_, index) => '$' + (index + 1)).join(', ')})`,
    Object.values(record));
}

async function addSubscription(db, user, plan, period, from = '-1 day', to = '29 days', status = 'active') {
  const { rows } = await db.query(`insert into commercial_private.subscriptions
    (user_id, plan_id, price_id, billing_period, source, status, period_starts_at, period_ends_at, auto_renew)
    values ($1, $2, $3, $4, 'manual', $5, now() + $6::interval, now() + $7::interval, true) returning id`,
  [user, plan, `${plan}-${period}-usd-v1`, period, status, from, to]);
  return rows[0].id;
}

async function legacySnapshot(db) {
  const tables = ['profiles', 'daily_logs', 'meals', 'workouts', 'coach_goals', 'ai_private.daily_usage'];
  const { rows } = await db.query(`select ${tables.map((table, index) =>
    `(select jsonb_agg(to_jsonb(item) order by to_jsonb(item)) from ${table} as item) as data_${index}`).join(', ')}`);
  return rows[0];
}

test('commercial catalog upgrades the existing schema and preserves legacy data and role boundaries', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await db.exec(read('tests/fixtures/staging-platform-contract.sql'));
  await db.exec(expandPsql(new URL('supabase/proposals/staging-v9-1/010_bootstrap.psql', root)));
  await db.query('insert into auth.users (id) values ($1), ($2), ($3)', [free, pro, ultra]);
  const { rows: [{ day }] } = await db.query('select current_date::text as day');
  const original = fixtures(free, 'A', day);
  await insert(db, 'profiles', original.profile);
  for (const [table, records] of Object.entries({ daily_logs: original.days, meals: original.meals, workouts: original.workouts,
    coach_goals: original.goals })) {
    for (const record of records) await insert(db, table, record);
  }
  await asRole(db, 'service_role', () => db.query("select public.reserve_ai_quota($1, 'text', 30)", [free]));
  const earlier = await legacySnapshot(db);
  await db.exec(read('supabase/proposals/commercial-v7-a/001_catalog.sql'));
  assert.deepEqual(await legacySnapshot(db), earlier);

  await t.test('resolves the exact plan matrix and initial USD offers from the same catalog', async () => {
    const proId = await addSubscription(db, pro, 'pro', 'month');
    const ultraId = await addSubscription(db, ultra, 'ultra', 'year', '-3 months', '9 months');
    const expected = [
      [free, 'free', null, { daily: 2, monthly: 30, photoDaily: 1, audioDaily: 0, activeGoals: 0 }, 'none', []],
      [pro, 'pro', proId, { daily: 10, monthly: 100, photoDaily: 2, audioDaily: 3, activeGoals: 3 }, 'basic', [7]],
      [ultra, 'ultra', ultraId, { daily: 30, monthly: 200, photoDaily: 6, audioDaily: 10, activeGoals: 8 }, 'advanced', [7, 14, 30]],
    ];
    for (const [user, plan, subscriptionId, limits, planning, analysisDays] of expected) {
      const result = await entitlements(db, user);
      const premium = plan !== 'free';
      assert.equal(result.enabled, false);
      assert.equal(result.plan, plan);
      assert.equal(result.subscription?.id ?? null, subscriptionId);
      assert.deepEqual(result.limits, limits);
      assert.deepEqual(commercialReferencePlans.find(summary => summary.plan === plan), {
        plan, limits: result.limits, capabilities: result.capabilities,
      });
      assert.deepEqual(result.capabilities, { mealEstimate: true, coach: premium, workoutEstimate: premium, dictation: premium,
        analysisDays, planning, goals: premium });
      assert.deepEqual(result.prices.map(({ plan, billingPeriod, amountCents }) => [plan, billingPeriod, amountCents]), [
        ['free', 'month', 0], ['free', 'year', 0], ['pro', 'month', 399], ['pro', 'year', 1699], ['ultra', 'month', 599], ['ultra', 'year', 2299],
      ]);
      assert.ok(result.prices.every(price => price.currency === 'USD' && price.market === 'GLOBAL' && price.version === 1));
    }
  });

  await t.test('protects data and activation against callers without the service role', async () => {
    for (const role of ['anon', 'authenticated']) {
      await asRole(db, role, async () => {
        await assert.rejects(db.query('select public.get_commercial_entitlements($1)', [ultra]), { code: '42501' });
        await assert.rejects(db.query('select * from commercial_private.subscriptions'), { code: '42501' });
        await assert.rejects(db.exec('update commercial_private.settings set enabled = true'), { code: '42501' });
      });
    }
    await asRole(db, 'service_role', async () => {
      await assert.rejects(db.exec('update commercial_private.settings set enabled = true'), { code: '42501' });
      await assert.rejects(db.exec("update commercial_private.subscriptions set status = 'active'"), { code: '42501' });
      await assert.rejects(db.query('select public.get_commercial_entitlements(null)'), { code: '22004' });
    });
    await db.exec('update commercial_private.settings set enabled = true');
    assert.equal((await entitlements(db, pro)).enabled, true);
    await db.exec('delete from commercial_private.settings');
    await assert.rejects(entitlements(db, pro), { code: 'P0002' });
    await db.exec('insert into commercial_private.settings (enabled) values (true)');
  });

  await t.test('keeps the purchased price immutable when an offer changes or a regional price exists', async () => {
    await db.exec(read('supabase/proposals/commercial-v7-a/004_paddle_checkout.sql'));
    await db.exec(read('supabase/proposals/commercial-v7-a/009_approved_prices.sql'));
    await db.exec(`insert into commercial_private.prices (id, plan_id, billing_period, currency, market, amount_cents, version, effective_from) values
      ('pro-month-usd-v3', 'pro', 'month', 'USD', 'GLOBAL', 599, 3, clock_timestamp() + interval '2 days'),
      ('pro-month-usd-ar-v1', 'pro', 'month', 'USD', 'AR', 319, 1, clock_timestamp());`);
    const result = await entitlements(db, pro);
    assert.equal(result.subscription.priceId, 'pro-month-usd-v1');
    const price = result.prices.find(price => price.plan === 'pro' && price.billingPeriod === 'month');
    assert.equal(price.id, 'pro-month-usd-v2');
    assert.equal(price.amountCents, 499);
    assert.deepEqual(result.prices.map(({ plan, billingPeriod, amountCents }) => [plan, billingPeriod, amountCents]), [
      ['free', 'month', 0], ['free', 'year', 0], ['pro', 'month', 499], ['pro', 'year', 3593], ['ultra', 'month', 999], ['ultra', 'year', 7193],
    ]);
    assert.deepEqual(commercialReferencePrices, result.prices.map(({ plan, billingPeriod, currency, market, amountCents }) =>
      ({ plan, billingPeriod, currency, market, amountCents })));
    await assert.rejects(db.exec("update commercial_private.prices set amount_cents = 1 where id = 'pro-month-usd-v1'"), { code: '23514' });
    await assert.rejects(db.query('update commercial_private.subscriptions set period_ends_at = now() where user_id = $1', [pro]),
      { code: '23514' });
  });

  await t.test('scheduled cancellation preserves access until expiry and transitions never remove prior records', async () => {
    const old = (await entitlements(db, ultra)).subscription.id;
    await assert.rejects(addSubscription(db, ultra, 'pro', 'month'), { code: '23505' });
    await db.query('update commercial_private.subscriptions set auto_renew = false, cancel_at_period_end = true where id = $1', [old]);
    const closing = await entitlements(db, ultra);
    assert.equal(closing.plan, 'ultra');
    assert.equal(closing.subscription.cancelAtPeriodEnd, true);

    await db.query("update commercial_private.subscriptions set status = 'expired' where id = $1", [old]);
    const expired = await addSubscription(db, free, 'pro', 'month', '-32 days', '-2 days');
    const noAccess = await entitlements(db, free);
    assert.equal(noAccess.plan, 'free');
    assert.equal(noAccess.subscription.id, expired);
    assert.equal(noAccess.subscription.status, 'expired');
    const future = await addSubscription(db, ultra, 'pro', 'year', '1 month', '13 months', 'pending');
    assert.equal((await entitlements(db, ultra)).plan, 'free');
    await db.query("update commercial_private.subscriptions set status = 'cancelled' where id = $1", [future]);
    const downgraded = await addSubscription(db, ultra, 'pro', 'month');
    assert.equal((await entitlements(db, ultra)).subscription.id, downgraded);
    assert.equal((await entitlements(db, ultra)).plan, 'pro');
    const { rows } = await db.query(`select status, auto_renew, cancel_at_period_end from commercial_private.subscription_events
      where subscription_id = $1 order by id`, [old]);
    assert.deepEqual(rows, [
      { status: 'active', auto_renew: true, cancel_at_period_end: false },
      { status: 'active', auto_renew: false, cancel_at_period_end: true },
      { status: 'expired', auto_renew: false, cancel_at_period_end: true },
    ]);
    assert.deepEqual(await legacySnapshot(db), earlier);
  });
});
