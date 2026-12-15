import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { disposablePostgres, postgresUnavailable } from './helpers/disposable-postgres.mjs';
import { id, install, owner, seedCatalog, seedPaid, seedUser } from './helpers/paddle-quote-db.mjs';
import { acceptedUpgradeTerms } from './helpers/paddle-upgrade-db.mjs';
import { syncRevenueCatPaddleSubscription } from '../server/paddle/revenuecatSync.ts';

const proposal = path => readFileSync(new URL('../supabase/proposals/' + path, import.meta.url), 'utf8');
const migration = proposal('commercial-v7-a/017_commercial_identity.sql');
const resolve = n => "select public.resolve_commercial_identity('" + owner(n) + "')->>'appUserId' as result";
const checkout = n => "select public.reserve_paddle_checkout('" + owner(n) + "','pro','month') as result";

test('017 migrates 001-016 in place and reuses the historical owner across providers', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const exec = sql => db.exec(sql);
  const value = async (sql, args = []) => (await db.query(sql, args)).rows[0].result;
  const rpc = (name, ...args) => value('select public.' + name + '(' + args.map((_,i) => '$' + (i+1)).join(',') + ') as result', args);
  await install(exec, 16);
  await seedCatalog(exec);
  await exec(seedPaid(1) + seedPaid(2, { plan: 'ultra', interval: 'year' }) + seedUser(3) + ';' + seedUser(4) + ';');
  await exec(`insert into commercial_private.paddle_accounts(environment,user_id) values ('production','${owner(3)}');
    insert into commercial_private.ai_operations
      (user_id,operation_id,operation,modality,fingerprint,requires_goals,state,reserved_at,expires_at,settled_at)
      values ('${owner(1)}',gen_random_uuid(),'coach','text',repeat('a',64),false,'consumed',now(),now()+interval '5 minutes',now());
    select commercial_private.enqueue_revenuecat_paddle_sync(null,clock_timestamp());`);
  const account = (n, env = 'sandbox') => value('select app_user_id as result from commercial_private.paddle_accounts where user_id=$1 and environment=$2', [owner(n), env]);
  const historical = await account(1);
  const context = await rpc('read_paddle_quote_context', owner(1), 'ultra', 'month');
  const terms = acceptedUpgradeTerms(context);
  terms.source = 'paddle_preview';
  const claim = await rpc('claim_paddle_sandbox_upgrade', owner(1), owner(300), 'a'.repeat(64), 'month', JSON.stringify(terms));
  assert.equal(claim.dispatch, true);
  const tables = ['prices','subscriptions','subscription_events','paddle_accounts','paddle_payments','paddle_subscriptions',
    'paddle_upgrade_intents','ai_operations','revenuecat_paddle_sync','paddle_prices'];
  const snapshot = () => Promise.all(tables.map(table => value(
    'select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) as result from commercial_private.' + table + ' t')));
  const before = await snapshot();
  await exec(migration);
  await exec('set role service_role');
  assert.equal(await value(resolve(1)), historical);
  assert.equal(await value(resolve(1)), historical);
  const b = await value(resolve(2));
  assert.notEqual(b, historical);
  const novel = await value(resolve(3));
  assert.equal(novel, await value(resolve(3)));
  assert.notEqual(novel, owner(3));
  assert.equal((await rpc('get_commercial_status', owner(1))).usage.monthly.used, 1);
  for (const [i, plan] of ['pro', 'ultra', 'free'].entries()) {
    const status = await rpc('get_commercial_status', owner(i+1));
    assert.equal(status.entitlements.plan, plan);
    assert.ok(!JSON.stringify(status).includes(await value(resolve(i+1))));
  }
  await exec('reset role');
  assert.deepEqual(await snapshot(), before);
  assert.notEqual(novel, await account(3, 'production'));
  assert.equal(await value("select count(*)::int as result from commercial_private.paddle_accounts where user_id=$1 and environment='sandbox'", [owner(3)]), 0);
  assert.equal((await value(checkout(3))).appUserId, novel);
  assert.equal(await account(3), novel);
  const paddleFirst = await value(checkout(4));
  assert.equal(paddleFirst.status, 'reserved');
  assert.equal(await value(resolve(4)), paddleFirst.appUserId);
  await assert.rejects(exec("update commercial_private.paddle_accounts set app_user_id=gen_random_uuid()"), /reassigned/);
  await assert.rejects(exec("update commercial_private.commercial_identities set user_id=gen_random_uuid()"), /reassigned/);
  await assert.rejects(exec("insert into commercial_private.paddle_accounts(environment,user_id,app_user_id) values('production',gen_random_uuid(),gen_random_uuid())"), /server assigned/);
  assert.equal(await value("select relrowsecurity as result from pg_class where oid='commercial_private.commercial_identities'::regclass"), true);
  for (const role of ['anon','authenticated','service_role']) {
    await exec('set role ' + role);
    await assert.rejects(exec('select * from commercial_private.commercial_identities'), /permission denied/);
    await assert.rejects(exec("select commercial_private.ensure_commercial_identity(gen_random_uuid(),'production')"), /permission denied/);
    if (role !== 'service_role') await assert.rejects(exec(resolve(1)), /permission denied/);
    await exec('reset role');
  }
  const synced = await syncRevenueCatPaddleSubscription('pdl_invented.public-key_test', id('sub',1),
    (name, params) => rpc(name, ...Object.values(params)), async (_, init) => {
      assert.deepEqual(JSON.parse(init.body), { app_user_id: historical, fetch_token: id('sub',1) });
      return Response.json({ subscriber: { original_app_user_id: historical, subscriptions: {
        [context.source.priceId]: { store: 'paddle', is_sandbox: true },
      } } });
    });
  assert.equal(synced, 'synced');
});

test('017 refuses an Auth identifier as a historical commercial alias and rolls back', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await install(sql => db.exec(sql), 16);
  await db.exec(seedUser(1) + ';' + seedUser(2) + `;
    insert into commercial_private.paddle_accounts(environment,user_id,app_user_id)
      values ('sandbox','${owner(1)}','${owner(2)}')`);
  await assert.rejects(db.exec(migration), /Commercial identity conflict/);
  await db.exec('rollback');
  assert.deepEqual((await db.query(`select app_user_id, to_regclass('commercial_private.commercial_identities') as registry
    from commercial_private.paddle_accounts`)).rows, [{ app_user_id: owner(2), registry: null }]);
});

test('PostgreSQL 17 serializes first identity resolution with another device and Paddle checkout',
  { skip: postgresUnavailable, timeout: 120_000 }, async t => {
    const { sql, session, until } = await disposablePostgres(t);
    await install(sql,17);
    await seedCatalog(sql);
    sql(seedUser(1));
    const first = session('begin; set local role service_role;\n' + resolve(1) + ';\n');
    const contenders = [];
    try {
      await until(() => first.out.includes('-'), 'commercial identity reserved');
      for (const query of [resolve(1), checkout(1)]) {
        const other = session("set application_name='identity-contender';set role service_role;\n" + query + ';\n');
        other.child.stdin.end();
        contenders.push(other);
      }
      await until(() => sql("select count(*) from pg_stat_activity where application_name='identity-contender' and wait_event_type='Lock'") === '2',
        'both clients wait on the commercial owner');
    } finally {
      first.child.stdin.end('commit;\n');
    }
    const [a,b,paddle] = await Promise.all([first,...contenders].map(s => s.done));
    for (const result of [a,b,paddle]) assert.equal(result.code, 0, result.err);
    assert.equal(a.out, b.out);
    assert.equal(JSON.parse(paddle.out).appUserId, a.out);
    assert.equal(sql('select count(*) from commercial_private.commercial_identities'), '1');
  });

// Minimal platform and record-storage contracts for the actual 8C proposal.
// No hosted Auth account, provider or Storage service participates.
test('8C blocks billed users, fences identity resolution and erases only the deleted free owner', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const exec = sql => db.exec(sql);
  const result = async sql => (await db.query(sql)).rows[0].result;
  await install(exec,17);
  await seedCatalog(exec);
  await exec(`
    create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade,not_after timestamptz);
    create table auth.identities(user_id uuid);
    create table auth.refresh_tokens(user_id text);
    alter table storage.objects add owner uuid, add owner_id text, add archived_at timestamptz,
      add is_versioned boolean default false, add is_delete_marker boolean default false;
    alter table storage.buckets add owner uuid, add owner_id text, add versioning_status text default 'DISABLED';
    create table storage.s3_multipart_uploads(bucket_id text,key text,owner_id text);
    create table storage.s3_multipart_uploads_parts(like storage.s3_multipart_uploads);
    alter table public.profiles add unique(id,user_id);
    alter table public.daily_logs add unique(id,user_id), add foreign key(profile_id,user_id) references public.profiles(id,user_id);
    alter table public.meals add foreign key(daily_log_id,user_id) references public.daily_logs(id,user_id);
    alter table public.workouts add foreign key(daily_log_id,user_id) references public.daily_logs(id,user_id);
    create schema calori_records_private;
    create table calori_records_private.owner_state(user_id uuid);
    create table calori_records_private.record_operations(user_id uuid);
    set calori.account_deletion_setup='empty-synthetic-only';`);
  await exec(proposal('account-deletion-8c/001_account_deletion.sql'));
  await exec(seedUser(1) + ';' + seedUser(2) + ';' + seedUser(3) + `;
    insert into auth.sessions select id,id,null from auth.users;`);
  const a = await result(resolve(1)), b = await result(resolve(2));
  assert.equal((await result(checkout(2))).appUserId, b);
  const start = n => result(`select public.calori_begin_account_deletion('${owner(n)}','${owner(20+n)}',repeat('a',64),'${owner(n)}') as result`);
  assert.equal((await start(2)).status, 'blocked');
  assert.equal((await start(1)).status, 'pending');
  assert.equal((await start(3)).status, 'pending');
  for (const n of [1,3]) await assert.rejects(exec(resolve(n)), /unavailable for writes/);
  assert.equal((await result(`select public.calori_prepare_account_deletion('${owner(21)}',repeat('a',64)) as result`)).status,'ready');
  await exec(`delete from auth.users where id='${owner(1)}'`);
  assert.equal((await result(`select public.calori_finish_account_deletion('${owner(21)}',repeat('a',64)) as result`)).status,'completed');
  assert.equal(await result(`select count(*)::int as result from commercial_private.commercial_identities where app_user_id='${a}'`),0);
  await assert.rejects(exec(resolve(1)), /unavailable/);
  assert.equal(await result(resolve(2)), b);
  await exec(seedUser(1));
  assert.notEqual(await result(resolve(1)), a);
});
