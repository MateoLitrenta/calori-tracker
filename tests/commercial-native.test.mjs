import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { disposablePostgres, postgresUnavailable } from './helpers/disposable-postgres.mjs';
import { installDeletionPlatform } from './helpers/commercial-deletion-platform.mjs';
import { install, owner, seedCatalog, seedUser, seedPaid } from './helpers/paddle-quote-db.mjs';
import { reconcileNativeFixture } from '../server/nativeSubscriptions.ts';

const database = 'http://127.0.0.1:56321';
const hooks = registerHooks({
  load(url, context, next) {
    if (url.endsWith('/src/lib/supabaseConfig.ts')) return { format: 'module', shortCircuit: true,
      source: "export const supabaseUrl='http://127.0.0.1:56321', supabasePublishableKey='fixture';" };
    return next(url, context);
  },
});
const { default: statusEndpoint } = await import('../api/commercial/status.ts');
hooks.deregister();

const iso = offset => new Date(Date.now() + offset * 1000).toISOString();
const hash = n => n.toString(16).padStart(64,'0');
const application = store => 'test.invalid.calori.' + store;
const catalog = ['apple','google'].flatMap(store => ['pro','ultra'].flatMap(plan => ['month','year'].map(interval => ({
  store, plan, interval, product: store === 'apple' ? plan + '.' + interval : plan,
  basePlan: store === 'apple' ? '' : interval, offer: interval === 'year' ? 'fixture' : '',
}))));
const mappings = catalog.flatMap(p => [1,2].map(v => `
  insert into commercial_private.native_products(environment,store,application,product,base_plan,offer,price_id,valid_from)
    values ('sandbox','${p.store}','${application(p.store)}','${p.product}','${p.basePlan}','${p.offer}',
      '${p.plan}-${p.interval}-usd-v${v}', now()-interval '${v===1 ? 365 : 7} days');`)).join('');
const identity = n => "select public.resolve_commercial_identity('" + owner(n) + "')->>'appUserId' as result";
const checkout = n => "select public.reserve_paddle_checkout('" + owner(n) + "','ultra','month') as result";
const allowed = n => "select commercial_private.native_purchase_allowed('" + owner(n) + "') as result";
const count = table => 'select count(*)::int as result from commercial_private.' + table;
const applySql = 'select commercial_private.apply_native_fixture($1,$2::jsonb) as result';
function fact(appUserId, product, n, extra = {}) {
  const { store, basePlan, offer } = product;
  return { store, application: application(store), environment: 'sandbox', product: product.product, basePlan, offer,
    appUserId, kind: 'purchase', eventId: randomUUID(), versionAt: iso(-60), startsAt: iso(-600), endsAt: iso(3600),
    currency: 'EUR', amountMicros: 3650000,
    ...(store === 'apple' ? { chainRef: String(n), transactionRef: String(n) }
      : { chainRef: hash(n), tokenHash: hash(n), transactionRef: 'order-' + n }), ...extra };
}
const later = (f, kind, offset, extra = {}) => ({ ...f, eventId: randomUUID(), kind, versionAt: iso(offset), ...extra });

async function laboratory(t, through = 18) {
  const db = new PGlite();
  t.after(() => db.close());
  const exec = sql => db.exec(sql);
  const result = async (sql, args = []) => (await db.query(sql, args)).rows[0].result;
  await install(exec, through);
  await seedCatalog(exec);
  if (through===18) await exec(mappings);
  const user = async n => { await exec(seedUser(n)); return result(identity(n)); };
  const apply = (n,f) => result(applySql,[owner(n), JSON.stringify(f)]);
  const status = n => result('select public.get_commercial_status($1) as result',[owner(n)]);
  return { exec,result,user,apply,status };
}

test('7D.2 all eight mappings use 017 and the authenticated status endpoint across devices', async t => {
  const { exec,result,user,apply,status } = await laboratory(t);
  const previous = process.env;
  process.env = { CALORI_COMMERCIAL_REQUIRE_SCHEMA:'true', SUPABASE_AI_SECRET_KEY:'sb_secret_fixture' };
  t.after(() => { process.env = previous; });
  let session;
  t.mock.method(globalThis,'fetch', async (url, init) => {
    if (url === database + '/auth/v1/user') return Response.json({ id: session });
    assert.equal(url, database + '/rest/v1/rpc/get_commercial_status');
    assert.deepEqual(JSON.parse(init.body), { p_user_id: session });
    return Response.json(await result('select public.get_commercial_status($1) as result',[session]));
  });
  async function device(n, platform) {
    session = owner(n);
    const claims = { sub: session, role: 'authenticated', aud: 'authenticated', iss: database + '/auth/v1',
      exp: Math.floor(Date.now()/1000)+600 };
    const jwt = 'fixture.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.signed';
    const response = await statusEndpoint.fetch(new Request('http://127.0.0.1:4230/api/commercial/status?plan=ultra', {
      headers: { Authorization: 'Bearer '+jwt, 'User-Agent': platform },
    }));
    assert.equal(response.status,200);
    return response.json();
  }
  for (const [i,p] of catalog.entries()) {
    const n=i+1, appId=await user(n);
    const f=fact(appId,p,n);
    const charge = randomUUID();
    assert.equal((await result(`select public.reserve_commercial_ai($1,$2,'text','meal_estimate',repeat('a',64)) as result`,[owner(n),charge])).outcome,'reserved');
    assert.equal((await result('select public.settle_commercial_ai($1,$2,true) as result',[owner(n),charge])).outcome,'consumed');
    assert.equal(await result(allowed(n)),true);
    const notice={...f,aliases:[],originalAppUserId:appId,transfer:false};
    const provider = async () => p.store==='apple'
      ? {...f,originalTransactionId:f.chainRef,transactionId:f.transactionRef}
      : {...f,rootTokenHash:f.chainRef,orderId:f.transactionRef};
    assert.equal(await reconcileNativeFixture({userId:owner(n),appUserId:appId},application(p.store),
      notice,provider,(userId,evidence)=>result(applySql,[userId,JSON.stringify(evidence)])),'applied');
    assert.equal(await apply(n,f),'duplicate');
    assert.equal(await apply(n,later(f,'restore',-10)),'restored');
    assert.equal(await apply(n,later(f,'restore',-9)),'restored');
    assert.equal(await result(identity(n)),appId);
    for (const platform of ['web','ios','android']) {
      const state=await device(n,platform);
      assert.equal(state.entitlements.plan,p.plan);
      assert.equal(state.entitlements.subscription.source,p.store);
      assert.equal(state.entitlements.subscription.priceId,p.plan+'-'+p.interval+'-usd-v2');
      assert.equal(state.usage.monthly.used,1);
      assert.ok(!JSON.stringify(state).includes(appId));
    }
    assert.equal((await result(checkout(n))).status,'subscription_exists');
  }
  assert.equal(await result(count('paddle_accounts')),0);
  assert.equal(await result(count('native_payments')),8);
  assert.equal(await result(count('subscriptions')),8);
  const b = await user(9);
  assert.equal((await device(9,'ios')).entitlements.plan,'free');
  assert.equal(await apply(9,fact(b,catalog[0],1,{ kind:'restore' })),'review');
  assert.equal((await status(9)).entitlements.plan,'free');
  await exec(seedPaid(10));
  const web=await result(identity(10));
  assert.equal(await result(allowed(10)),false);
  assert.equal(await apply(10,fact(web,catalog[2],10)),'review');
  for (const platform of ['ios','android']) assert.equal((await device(10,platform)).entitlements.subscription.source,'web');
  assert.equal(await result("select count(*)::int as result from commercial_private.native_events where reason='other_subscription' and evidence->>'currency'='EUR'"),1);
  assert.equal(await result("select has_function_privilege('service_role','commercial_private.apply_native_fixture(uuid,jsonb)','EXECUTE') as result"),false);
  for (const role of ['anon','authenticated','service_role']) {
    await exec('set role '+role);
    await assert.rejects(result(count('native_events')), /permission denied/);
    await assert.rejects(apply(9,fact(b,catalog[0],9)), /permission denied/);
    await exec('reset role');
  }
});

test('billing lifecycle retains paid history, separates grace and never revives a revoked period', async t => {
  const { result,user,apply,status } = await laboratory(t);
  const a = await user(1);
  const old = fact(a,catalog[0],101,{ startsAt:iso(-864000),endsAt:iso(-3600),versionAt:iso(-864000) });
  assert.equal(await apply(1,old),'applied');
  assert.equal((await status(1)).entitlements.subscription.priceId,'pro-month-usd-v1');
  assert.equal((await status(1)).entitlements.plan,'free');
  assert.equal(await apply(1,later(old,'billing_issue',-3700)),'applied');
  assert.equal(await apply(1,later(old,'grace',-3600,{ graceUntil:iso(1800) })),'applied');
  assert.equal((await status(1)).entitlements.plan,'pro');
  assert.equal(await apply(1,later(old,'billing_issue',-3000)),'applied');
  assert.equal(await apply(1,later(old,'grace',-2900,{ graceUntil:iso(3600) })),'review');
  const paid = later(old,'recover',-500,{ startsAt:iso(-600), endsAt:iso(5000), transactionRef:'102' });
  assert.equal(await apply(1,paid),'applied');
  assert.equal((await status(1)).entitlements.subscription.priceId,'pro-month-usd-v2');
  assert.equal(await apply(1,later(paid,'cancel',-400)),'applied');
  const cancelled = await status(1);
  assert.equal(cancelled.entitlements.plan,'pro');
  assert.equal(cancelled.entitlements.subscription.cancelAtPeriodEnd,true);
  assert.equal(await apply(1,later(old,'expire',-3000)),'stale');
  assert.equal(await apply(1,later(paid,'billing_issue',-350)),'applied');
  assert.equal((await status(1)).entitlements.plan,'pro');
  const changed = later(paid,'change',-200,{ product:'ultra.month',transactionRef:'103',startsAt:iso(-210) });
  assert.equal(await apply(1,changed),'applied');
  assert.equal((await status(1)).entitlements.plan,'ultra');
  assert.equal(await apply(1,later(changed,'refund',-100)),'applied');
  assert.equal(await apply(1,later(changed,'restore',-50)),'history_only');
  assert.equal((await status(1)).entitlements.plan,'free');
  assert.equal(await result(count('native_payments')),3);
  const b=await user(2);
  const first=fact(b,catalog[4],202,{startsAt:iso(-6000),endsAt:iso(-3000),versionAt:iso(-5900)});
  assert.equal(await apply(2,first),'applied');
  assert.equal(await apply(2,later(first,'expire',-2900)),'applied');
  const renewal=later(first,'renew',-2800,{transactionRef:'order-202-1',startsAt:first.endsAt,endsAt:iso(5000)});
  assert.equal(await apply(2,renewal),'applied');
  assert.equal((await status(2)).entitlements.plan,'pro');
  const change=later(renewal,'change',-200,{product:'ultra',tokenHash:hash(203),linkedHash:first.tokenHash,
    transactionRef:'order-203',startsAt:iso(-220)});
  assert.equal(await apply(2,{...change,transactionRef:'wrong-link',eventId:randomUUID(),linkedHash:hash(500)}),'review');
  assert.equal(await apply(2,change),'applied');
  assert.equal((await status(2)).entitlements.plan,'ultra');
  assert.equal(await apply(2,later(change,'revoke',-100)),'applied');
  assert.equal(await apply(2,later(change,'renew',-90)),'duplicate');
  assert.equal((await status(2)).entitlements.plan,'free');
  assert.equal(await result(count('native_payments')),6);
  assert.equal(await result(count('native_chains')),2);
});

test('contradictory observations are retained, and neither cross-environment nor foreign identity grants access', async t => {
  const { result,user,apply,status } = await laboratory(t);
  const a=await user(1), b=await user(2);
  const f=fact(a,catalog[4],14);
  for (const patch of [{environment:'production'},{appUserId:b},{tokenHash:'unhashed'},{receipt:'unexpected'}]) {
    assert.equal(await apply(1,{...f,...patch}),'rejected');
  }
  assert.equal(await apply(1,f),'applied');
  assert.equal(await apply(1,{...f,amountMicros:999}),'review');
  assert.equal(await apply(1,later(f,'renew',-50,{amountMicros:999})),'review');
  assert.equal(await apply(2,{...f,eventId:randomUUID(),appUserId:b}),'review');
  assert.equal(await apply(1,fact(a,catalog[3],19)),'review');
  assert.equal(await result(count('native_events')),5);
  assert.equal(await result(count('native_payments')),1);
  assert.equal((await status(1)).entitlements.plan,'pro');
  assert.equal((await status(2)).entitlements.plan,'free');
  assert.equal(await result("select count(*)::int as result from commercial_private.native_events where outcome='review'"),4);
});

test('RevenueCat hints require an independent matching canonical snapshot and a single known owner', async () => {
  const appUserId=randomUUID(), userId=owner(1);
  const sample=fact(appUserId,catalog[0],10);
  const notice={...sample,originalAppUserId:appUserId,aliases:[],transfer:false};
  const canonical={...sample,transactionId:'10',originalTransactionId:'10'};
  const calls=[];
  const run=(event={},period={})=>reconcileNativeFixture({appUserId,userId},sample.application,
    {...notice,...event},async()=>({...canonical,...period}),async (user,f)=>{calls.push([user,f]);return 'applied';});
  for(const patch of [{aliases:[randomUUID()]},{transfer:true},{originalAppUserId:randomUUID()},{environment:'production'},
    {transactionRef:'11'},{application:'other'},{product:'unknown'},{store:'google'}]) assert.equal(await run(patch),'review');
  assert.equal(await run({}, {appUserId:randomUUID()}),'review');
  assert.equal(calls.length,0);
  assert.equal(await run({kind:'refund',amountMicros:1}),'applied');
  assert.equal(calls[0][0],userId);
  assert.equal(calls[0][1].amountMicros,sample.amountMicros);
  assert.equal(calls[0][1].kind,'purchase');
});

for (const first of ['8C','018']) test('native deletion fence in installation order '+first+' first', async t => {
  const { exec,result,user,apply } = await laboratory(t, first==='018' ? 18 : 17);
  await installDeletionPlatform(exec);
  const proposal = path => readFileSync(new URL('../supabase/proposals/'+path,import.meta.url),'utf8');
  await exec(proposal('account-deletion-8c/001_account_deletion.sql'));
  if (first==='8C') {
    await exec(proposal('commercial-v7-a/018_native_subscriptions.sql'));
    await exec(mappings);
  }
  const a=await user(1), b=await user(2), free=await user(3);
  await exec('insert into auth.sessions select id,id,null from auth.users');
  const begin=n=>result(`select public.calori_begin_account_deletion('${owner(n)}','${owner(50+n)}',repeat('a',64),'${owner(n)}') as result`);
  const apple=fact(a,catalog[1],111);
  assert.equal(await apply(1,apple),'applied');
  assert.equal((await begin(1)).status,'blocked');
  assert.equal(await apply(1,later(apple,'cancel',-40)),'applied');
  assert.equal(await apply(1,later(apple,'revoke',-30)),'applied');
  assert.equal((await begin(1)).status,'blocked');
  assert.equal(await apply(2,fact(b,catalog[5],112)),'applied');
  assert.equal((await begin(2)).status,'blocked');
  const c=await user(4);
  await exec(`insert into auth.sessions values ('${owner(4)}','${owner(4)}',null)`);
  assert.equal(await apply(4,fact(c,catalog[3],113,{product:'unmapped'})),'review');
  assert.equal((await begin(4)).status,'blocked');
  assert.equal((await begin(3)).status,'pending');
  await assert.rejects(apply(3,fact(free,catalog[6],114,{kind:'restore'})),/unavailable for writes/);
  assert.equal(await result(count('native_events')),5);
});

test('PostgreSQL 17 serializes native confirmations and web checkout with durable conflicting charges',
  {skip:postgresUnavailable,timeout:120_000},async t=>{
    const {sql,session,until}=await disposablePostgres(t);
    await install(sql,18);
    await seedCatalog(sql);
    sql(mappings+seedUser(1)+';'+seedUser(2)+';'+seedUser(3));
    const command=(n,index)=>{
      const f=fact(sql(identity(n)),catalog[index],200+n);
      return "select commercial_private.apply_native_fixture('"+owner(n)+"',$fact$"+JSON.stringify(f)+"$fact$::jsonb)";
    };
    async function compete(first,second) {
      const leader=session('begin;\n'+first+';\n');
      let contender;
      try {
        await until(()=>leader.out.includes('applied') || leader.out.includes('reserved'),'leader holds owner lock');
        contender=session("set application_name='native-contender';\n"+second+';\n');
        contender.child.stdin.end();
        await until(()=>sql("select exists(select from pg_stat_activity where application_name='native-contender' and wait_event_type='Lock')")==='t',
          'the second provider waits');
      } finally {
        leader.child.stdin.end('commit;\n');
      }
      const [a,b]=await Promise.all([leader.done,contender.done]);
      assert.equal(a.code,0,a.err);
      assert.equal(b.code,0,b.err);
      return b.out;
    }
    assert.equal(await compete(command(1,0),command(1,6)),'review');
    assert.equal(JSON.parse(await compete(command(2,6),checkout(2))).status,'subscription_exists');
    assert.equal(await compete(checkout(3),command(3,0)),'review');
    assert.equal(sql("select count(*) from commercial_private.native_events where outcome='review' and reason='other_subscription'"),'2');
    assert.equal(sql("select count(*) from commercial_private.subscriptions where status='active'"),'2');
    assert.equal(sql("select count(*) from commercial_private.paddle_checkouts where state='reserved'"),'1');
  });
