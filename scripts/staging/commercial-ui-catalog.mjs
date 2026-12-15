import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const root = new URL('../../', import.meta.url);
const { PGlite } = createRequire(new URL('package.json', root))('@electric-sql/pglite');
const read = path => readFileSync(new URL(path, root), 'utf8');
export const clock = '2026-12-15T15:00:00Z';
const firstOfMonth = '2026-12-01T12:00:00Z';
const cases = ['free', 'pro', 'ultra', 'expired', 'downgrade', 'photo', 'audio', 'monthly', 'legacy'];
export const accountIds = Object.fromEntries(cases.map((name, index) => [
  name, '7b100000-0000-4000-8000-' + String(index + 1).padStart(12, '0'),
]));

function expandPsql(file) {
  return readFileSync(file, 'utf8').replace(/^\\set[^\n]*$/gm, '')
    .replace(/^\\ir (\S+)[^\n]*$/gm, (_, path) => expandPsql(new URL(path, file)));
}

export async function buildCatalogData() {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
    await db.exec(read('tests/fixtures/staging-platform-contract.sql'));
    await db.exec(expandPsql(new URL('supabase/proposals/staging-v9-1/010_bootstrap.psql', root)));
    // Seed the disposable price catalog on the same timeline as the fixed quote clock.
    const catalog = read('supabase/proposals/commercial-v7-a/001_catalog.sql');
    const priceDefault = 'effective_from timestamptz not null default now()';
    assert.ok(catalog.includes(priceDefault));
    await db.exec(catalog.replace(priceDefault, "effective_from timestamptz not null default '2026-11-01T00:00:00Z'::timestamptz"));
    await db.exec(read('supabase/proposals/commercial-v7-a/002_ai_quota.sql'));
    for (const proposal of ['003_catalog_read.sql', '004_paddle_checkout.sql']) {
      await db.exec(read('supabase/proposals/commercial-v7-a/' + proposal));
    }
    await db.exec("alter table commercial_private.prices alter column effective_from set default '2026-12-07T00:00:00Z'::timestamptz");
    await db.exec(read('supabase/proposals/commercial-v7-a/009_approved_prices.sql'));
    // A fixed, mid-month UTC clock makes quota and expiration review repeatable.
    await db.exec("create or replace function commercial_private.quota_now() returns timestamptz "
      + "language sql volatile security invoker set search_path='' as $$ select '2026-12-15T15:00:00Z'::timestamptz $$;");
    await db.exec('update commercial_private.settings set enabled = true');
    for (const id of Object.values(accountIds)) await db.query('insert into auth.users(id) values($1)', [id]);

    async function subscription(user, plan, billing, { status = 'active', cancel = false } = {}) {
      await db.query(`insert into commercial_private.subscriptions
        (user_id,plan_id,price_id,billing_period,source,status,period_starts_at,period_ends_at,auto_renew,cancel_at_period_end)
        select $1,$2,price.id,$3,'manual',$4,
          now() - interval '40 days',
          case when $4 = 'expired' then now() - interval '2 days' else now() + interval '45 days' end,
          $5,$6
        from commercial_private.prices price where plan_id = $2 and billing_period = $3 and currency = 'USD' and market = 'GLOBAL'
        order by version desc limit 1`, [accountIds[user], plan, billing, status, status === 'active' && !cancel, cancel]);
    }
    const readRpc = async (name, user) => {
      const { rows } = await db.query('select public.' + name + '($1) as value', [accountIds[user]]);
      return rows[0].value;
    };
    const entitlement = key => readRpc('get_commercial_entitlements', key);

    await subscription('pro', 'pro', 'month');
    await subscription('ultra', 'ultra', 'year', { cancel: true });
    await subscription('expired', 'pro', 'month', { status: 'expired' });
    await subscription('downgrade', 'ultra', 'year', { status: 'expired' });
    await subscription('downgrade', 'pro', 'month');
    await subscription('photo', 'pro', 'month');
    await subscription('audio', 'ultra', 'year');
    await subscription('monthly', 'pro', 'year');
    await subscription('legacy', 'ultra', 'year');

    async function consume(user, count, modality = 'text', date = clock) {
      const operations = { text: 'meal_estimate', image: 'meal_estimate', audio: 'transcribe' };
      await db.query(`insert into commercial_private.ai_operations
        (user_id,operation_id,operation,modality,fingerprint,requires_goals,state,reserved_at,expires_at,settled_at)
        select $1,gen_random_uuid(),$2,$3,repeat('a',64),false,'consumed',$4::timestamptz,
          $4::timestamptz + interval '2 minutes',$4::timestamptz
        from generate_series(1,$5)`, [accountIds[user], operations[modality], modality, date, count]);
    }

    const freeLimits = (await entitlement('free')).limits;
    const proLimits = (await entitlement('pro')).limits;
    const ultraLimits = (await entitlement('ultra')).limits;
    await consume('free', freeLimits.daily);
    await consume('pro', Math.max(1, Math.floor(proLimits.daily / 2)));
    await consume('pro', 1, 'image');
    await consume('ultra', Math.floor(ultraLimits.daily / 3));
    await consume('ultra', 1, 'audio');
    await consume('downgrade', proLimits.daily + 2);
    await consume('downgrade', proLimits.photoDaily + 1, 'image');
    await consume('photo', proLimits.photoDaily, 'image');
    await consume('audio', ultraLimits.audioDaily, 'audio');
    await consume('monthly', proLimits.monthly, 'text', firstOfMonth);

    const statuses = {};
    for (const key of cases.filter(key => key !== 'legacy')) statuses[key] = await readRpc('get_commercial_status', key);
    await db.exec('update commercial_private.settings set enabled = false');
    statuses.legacy = await readRpc('get_commercial_status', 'legacy');
    const plans = statuses.free.entitlements.catalog;
    const prices = statuses.free.entitlements.prices;
    assert.equal(statuses.expired.entitlements.plan, 'free');
    assert.equal(statuses.expired.entitlements.subscription.status, 'expired');
    assert.equal(statuses.downgrade.entitlements.plan, 'pro');
    assert.ok(statuses.downgrade.usage.daily.used > statuses.downgrade.usage.daily.limit);
    assert.equal(statuses.monthly.usage.daily.used, 0);
    assert.equal(statuses.monthly.usage.monthly.remaining, 0);
    assert.deepEqual(prices.map(({ plan, billingPeriod }) => [plan,billingPeriod]),
      plans.flatMap(({ plan }) => [[plan,'month'],[plan,'year']]));
    assert.ok(prices.every(price => Date.parse(price.effectiveFrom) <= Date.parse(clock)));
    return { statuses, plans, prices };
  } finally {
    await db.close();
  }
}
