import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const root = new URL('../../', import.meta.url);
const proposals = new URL('supabase/proposals/commercial-v7-a/', root);
const owner = n => `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
const id = (prefix, n) => `${prefix}_${n.toString().padStart(26, '0')}`;

async function expandPsql(file) {
  const source = await readFile(file, 'utf8');
  const includes = [...source.matchAll(/^\\ir (\S+)[^\n]*$/gm)];
  const expanded = await Promise.all(includes.map(([, relative]) => expandPsql(new URL(relative, file))));
  return source.replace(/^\\set[^\n]*$/gm, '').replace(/^\\ir (\S+)[^\n]*$/gm, () => expanded.shift());
}

async function install(exec, through = 13) {
  await exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await exec(await readFile(new URL('tests/fixtures/staging-platform-contract.sql', root), 'utf8'));
  await exec('alter table auth.users add column email text');
  await exec(await expandPsql(new URL('supabase/proposals/staging-v9-1/010_bootstrap.psql', root)));
  const names = (await readdir(proposals)).filter(name => /^\d{3}_.*\.sql$/.test(name) && Number(name.slice(0,3)) <= through).sort();
  assert.equal(names.length, through);
  for (const name of names) await exec(await readFile(new URL(name, proposals), 'utf8'));
}

async function seedCatalog(exec) {
  await exec(`
    update commercial_private.settings set enabled = true;
    insert into commercial_private.paddle_prices (environment, internal_price_id, product_id, price_id)
      select 'sandbox', id, 'pro_' || lpad((case plan_id when 'pro' then 1 else 2 end)::text,26,'0'),
        'pri_' || lpad((row_number() over (order by id))::text,26,'0')
      from commercial_private.prices where plan_id in ('pro','ultra');
  `);
}

const seedUser = n => `insert into auth.users (id,email)
  values ('${owner(n)}','calori-staging-quote${n}@example.test')`;

function seedPaid(n, {
  plan = 'pro', interval = 'month', settlement = 'cash', environment = 'sandbox', membershipOwner = n, daysRemaining,
} = {}) {
  const price = `${plan}-${interval}-usd-v1`;
  const subscriber = id('sub', n), customer = id('ctm', n), transaction = id('txn', n), membership = owner(100 + n);
  const terms = settlement === 'cash' ? 'null, null, null, null' : '1699, 0, 1699, 0';
  assert.ok(daysRemaining === undefined || (Number.isSafeInteger(daysRemaining) && daysRemaining > 0));
  const starts = daysRemaining === undefined ? "statement_timestamp() - interval '1 day'"
    : `statement_timestamp() + interval '${daysRemaining} days' - interval '1 ${interval}'`;
  const ends = daysRemaining === undefined ? `${starts} + interval '1 ${interval}'`
    : `statement_timestamp() + interval '${daysRemaining} days'`;
  return `
    ${seedUser(n)};
    insert into commercial_private.paddle_accounts (environment,user_id,customer_id) values ('${environment}','${owner(n)}','${customer}');
    with period as (
      select ${starts} as starts, ${ends} as ends
    ), agreement as (
      insert into commercial_private.paddle_subscriptions (
        environment,subscription_id,user_id,customer_id,internal_price_id,provider_status,provider_updated_at,
        provider_period_starts_at,provider_period_ends_at
      ) select '${environment}','${subscriber}','${owner(n)}','${customer}','${price}','active',starts,starts,ends from period
      returning subscription_id
    ), coverage as (
      insert into commercial_private.subscriptions (
        id,user_id,plan_id,price_id,billing_period,status,source,external_subscription_ref,period_starts_at,period_ends_at,auto_renew
      ) select '${membership}','${owner(membershipOwner)}','${plan}','${price}','${interval}','active','web',
        'paddle:${environment}:' || subscription_id,starts,ends,true from period cross join agreement
      returning id
    )
    insert into commercial_private.paddle_payments (
      environment,transaction_id,subscription_id,user_id,customer_id,internal_price_id,membership_id,
      settlement_kind,settled_subtotal_cents,settled_tax_cents,credit_amount_cents,captured_amount_cents
    ) select '${environment}','${transaction}','${subscriber}','${owner(n)}','${customer}','${price}',id,
      '${settlement}',${terms} from coverage;
  `;
}

export { id, install, owner, seedCatalog, seedPaid, seedUser };
