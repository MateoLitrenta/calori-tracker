import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { createHmac, randomUUID } from 'node:crypto';
import { id, install, owner, seedCatalog, seedPaid } from './helpers/paddle-quote-db.mjs';
import { sandboxMonthlyPreviewFixture } from './fixtures/paddle-sandbox-monthly-preview.mjs';

// Use the retained laboratory's loopback configuration in this test process only.
const hooks = registerHooks({
  load(url, context, next) {
    if (url.endsWith('/src/lib/supabaseConfig.ts')) return {
      shortCircuit: true, format: 'module',
      source: "export const supabaseUrl='http://127.0.0.1:56321', supabasePublishableKey='fixture';",
    };
    return next(url, context);
  },
});
const { inPaddleLaboratory, sandboxUpgradePermit, paddleQuoteLaboratoryEnabled, paddleUpgradeLaboratoryEnabled } = await import('../server/paddle/quoteLaboratory.ts');
const { generatePaddleLaboratoryQuote, laboratoryQuoteDependencies, compareLaboratoryQuote } =
  await import('../server/paddle/quoteService.ts');
const { simulatedPaddleQuoteProvider } = await import('../server/paddle/quoteSimulation.ts');
const { handlePaddleWebhook, reconcilePaddleEvent } = await import('../server/paddle/webhooks.ts');
const { dispatchSandboxUpgrade } = await import('../server/paddle/upgradeSandbox.ts');
const { default: upgrade, createPaddleUpgradeHandler } = await import('../api/commercial/upgrade.ts');
hooks.deregister();

const env = {
  CALORI_PADDLE_QUOTE_MODE: 'sandbox_preview', CALORI_PADDLE_QUOTE_API_KEY: 'pdl_sdbx_fixture_only',
  CALORI_PADDLE_ENVIRONMENT: 'sandbox', CALORI_PADDLE_LAB_ACK: 'synthetic-only',
  CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL: 'http://127.0.0.1:56321', SUPABASE_AI_SECRET_KEY: 'fixture',
  CALORI_COMMERCIAL_REQUIRE_SCHEMA: 'true', CALORI_PADDLE_SANDBOX_SALES: 'false',
};
function setup(t, transport) {
  const original = process.env;
  process.env = { ...env };
  t.after(() => { process.env = original; });
  return t.mock.method(globalThis, 'fetch', transport);
}
async function run(fixture, account = fixture.binding.ownerId) {
  const { binding, observedAt, status } = fixture;
  const result = await generatePaddleLaboratoryQuote(account, { plan: 'ultra', interval: binding.target.interval }, 'es', {
    ...laboratoryQuoteDependencies, now: () => Date.parse(observedAt), status: async () => status,
    rpc: async name => {
      assert.equal(name, 'read_paddle_quote_context');
      return binding;
    },
  });
  return result.quote;
}

test('Sandbox quote is explicit, sales off, incompatible with upgrades and never falls back to simulation', async t => {
  const fetch = setup(t, () => assert.fail());
  assert.ok(paddleQuoteLaboratoryEnabled());
  assert.equal(paddleUpgradeLaboratoryEnabled(), false);
  for (const change of [
    { VERCEL_ENV: 'preview' }, { CALORI_PADDLE_ENVIRONMENT: 'production' }, { CALORI_PADDLE_QUOTE_API_KEY: 'pdl_live_fixture' },
    { CALORI_PADDLE_QUOTE_API_KEY: '', CALORI_PADDLE_API_KEY: env.CALORI_PADDLE_QUOTE_API_KEY },
    { CALORI_PADDLE_SANDBOX_SALES: 'true' }, { CALORI_PADDLE_UPGRADE_MODE: 'simulated' },
    { CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL: 'https://hosted.invalid' }, { CALORI_PADDLE_LAB_ACK: '' },
  ]) {
    process.env = { ...env, ...change };
    assert.equal(paddleQuoteLaboratoryEnabled(), false);
    await assert.rejects(run(sandboxMonthlyPreviewFixture()));
  }
  process.env = { ...env };
  for (const suffix of ['', '/reconcile']) {
    const response = await upgrade.fetch(new Request('http://127.0.0.1:4230/api/commercial/upgrade' + suffix, { method: 'POST' }));
    assert.equal(response.status, 503);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('monthly Sandbox quote signs only the verified preview, never the update endpoint', async t => {
  const fixture = sandboxMonthlyPreviewFixture();
  const before = structuredClone(fixture);
  const fetch = setup(t, async (_, init) => Response.json({ data: init.method === 'GET' ? fixture.canonical : fixture.preview }));
  const quote = await run(fixture);
  const base = 'https://sandbox-api.paddle.com/subscriptions/' + fixture.binding.subscriptionId;
  assert.deepEqual(fetch.mock.calls.map(({ arguments: [url, init] }) => [url, init.method, init.body && JSON.parse(init.body)]), [
    [base, 'GET', undefined], [base + '/preview', 'PATCH', {
      items: [{ price_id: fixture.binding.target.priceId, quantity: 1 }],
      proration_billing_mode: 'prorated_immediately', on_payment_failure: 'prevent_change',
    }],
  ]);
  for (const { arguments: [, init] } of fetch.mock.calls) {
    assert.equal(init.redirect, 'error');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.headers.Authorization, 'Bearer ' + env.CALORI_PADDLE_QUOTE_API_KEY);
    assert.equal(init.headers['Paddle-Version'], '1');
  }
  assert.equal(quote.source, 'paddle_preview');
  assert.deepEqual([quote.current.price.amountCents, quote.target.price.amountCents, quote.money.dueTodayCents], [399, 999, 460]);
  assert.equal(compareLaboratoryQuote(quote.quoteToken, quote.quoteToken, Date.parse(fixture.observedAt)), 'valid');
  assert.equal(compareLaboratoryQuote(quote.quoteToken, quote.quoteToken, Date.parse(quote.expiresAt)), 'expired');
  assert.deepEqual(fixture, before);
  assert.doesNotMatch(JSON.stringify(quote), /pdl_sdbx_|sub_|ctm_|pri_/);
});

test('different owner, mismatched customer and forged update path stop before preview', async t => {
  const fixture = sandboxMonthlyPreviewFixture();
  const fetch = setup(t, async () => Response.json({ data: { ...fixture.canonical, customer_id: 'ctm_' + 'x'.repeat(26) } }));
  assert.equal((await run(fixture, owner(99))).status, 'unavailable');
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal((await run(fixture)).status, 'unavailable');
  const provider = laboratoryQuoteDependencies.provider(fixture.binding);
  const id = fixture.binding.subscriptionId;
  await assert.rejects(provider.previewSubscription(id, { method: 'PATCH', path: '/subscriptions/' + id }));
  assert.throws(() => provider.readSubscription(id + '/../other'));
  assert.equal(fetch.mock.callCount(), 1);
});

test('partial, inconsistent, rate-limited, failed and timed out responses fail closed without retry', async t => {
  const fixture = sandboxMonthlyPreviewFixture();
  let respond;
  const fetch = setup(t, async (_, init) => init.method === 'GET' ? Response.json({ data: fixture.canonical }) : respond(init));
  for (respond of [
    () => Response.json({}), () => Response.json({ data: { ...fixture.preview, id: 'sub_' + 'x'.repeat(26) } }),
    () => new Response('private', { status: 429 }), () => new Response('private', { status: 503 }),
    ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
  ]) {
    const start = fetch.mock.callCount();
    assert.deepEqual(await run(fixture), { status: 'unavailable', reason: 'review_required' });
    assert.equal(fetch.mock.callCount(), start + 2);
  }
});

test('annual synthetic HTTP preview works with 015 in a read-only PGlite transaction', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const exec = sql => db.exec(sql);
  await install(exec, 15);
  await seedCatalog(exec);
  await exec(seedPaid(2, { interval: 'year', settlement: 'credit' }));
  await exec('begin read only; set local role service_role');
  const read = async sql => (await db.query(sql, [owner(2)])).rows[0].result;
  const binding = await read("select public.read_paddle_quote_context($1,'ultra','year') as result");
  const status = await read('select public.get_commercial_status($1) as result');
  const now = Date.now();
  const wire = simulatedPaddleQuoteProvider(binding, now);
  setup(t, async (url, init) => Response.json({ data: init.method === 'GET'
    ? await wire.readSubscription(binding.subscriptionId)
    : (await wire.previewSubscription(binding.subscriptionId, {
      method: init.method, path: new URL(url).pathname, body: JSON.parse(init.body),
    })).data }));
  const quote = await run({ binding, status, observedAt: new Date(now).toISOString() });
  assert.equal(quote.source, 'paddle_preview');
  assert.equal(quote.current.price.amountCents, 1699);
  assert.equal(quote.target.price.amountCents, binding.target.amountCents);
  await exec('rollback');
});

test('sole Sandbox update observes the renewal lock and journals ambiguous outcomes without retry', async t => {
  const { binding: base, observedAt } = sandboxMonthlyPreviewFixture();
  const observed = Date.parse(observedAt);
  const intent = randomUUID();
  const fingerprint = 'a'.repeat(64);
  let result, status, failure;
  const transport = setup(t, () => {
    if (failure) throw new DOMException('aborted', 'AbortError');
    return status === 200 ? Response.json({ data: result }) : new Response(null, { status });
  });
  const schedule = globalThis.setTimeout;
  const timer = t.mock.method(globalThis, 'setTimeout', (callback, delay, ...args) =>
    schedule(callback, delay, ...args));
  Object.assign(process.env, {
    CALORI_PADDLE_UPGRADE_MODE: 'sandbox_once', CALORI_PADDLE_UPGRADE_INTENT: intent,
    CALORI_PADDLE_UPGRADE_SUBSCRIPTION: base.subscriptionId,
    CALORI_PADDLE_UPGRADE_WEBHOOK_SECRET: 'pdl_ntfset_' + 't'.repeat(32),
    CALORI_PADDLE_UPGRADE_WRITE_KEY: 'pdl_sdbx_write_fixture',
  });
  const quote = {
    status: 'preview', source: 'paddle_preview', transition: 'upgrade', currency: 'USD', effectiveAt: observedAt, money: {},
  };
  const evidence = { metadata: null, split: {} };
  await inPaddleLaboratory(async () => {
    let time, periodMs;
    const dispatch = (rpc) => dispatchSandboxUpgrade(base.ownerId, intent, fingerprint, observed + 120_000, {
      quote, evidence, binding: { ...base, periodEndsAt: new Date(observed + periodMs).toISOString() },
    }, rpc, () => time);
    time = observed;
    periodMs = 30 * 60_000;
    assert.equal((await dispatch(() => assert.fail('must stop before claim'))).status, 'unavailable');
    periodMs += 500;
    const journal = async (name, params) => {
      if (name === 'claim_paddle_sandbox_upgrade') {
        time = observed + 500;
        return { dispatch: true, intentId: intent, quoteFingerprint: fingerprint, status: 'processing' };
      }
      assert.equal(name, 'record_paddle_sandbox_response');
      return { outcome: params.p_outcome };
    };
    assert.deepEqual(await dispatch(journal), { outcome: 'unsent' });
    assert.equal(transport.mock.callCount(), 0);

    periodMs += 60_000;
    const validItem = { quantity: 1, price: { id: base.target.priceId } };
    const acknowledged = {
      id: base.subscriptionId, customer_id: base.customerId, custom_data: { calori_upgrade_intent_id: intent },
      items: [validItem],
    };
    for (const scenario of [
      { status: 200, result: acknowledged, outcome: 'acknowledged' },
      { status: 200, result: { ...acknowledged, items: [{ ...validItem, quantity: 2 }] }, outcome: 'unknown' },
      { status: 422, outcome: 'rejected' },
      ...[408, 409, 429, 500].map(status => ({ status, outcome: 'unknown' })),
      { failure: true, outcome: 'unknown' },
    ]) {
      ({ result, status, failure } = scenario);
      const before = transport.mock.callCount();
      time = observed;
      timer.mock.resetCalls();
      assert.deepEqual(await dispatch(journal), { outcome: scenario.outcome });
      assert.equal(transport.mock.callCount(), before + 1);
      const [url, init] = transport.mock.calls.at(-1).arguments;
      assert.equal(new URL(url).pathname, '/subscriptions/' + base.subscriptionId);
      assert.equal(init.method, 'PATCH');
      assert.ok(timer.mock.calls.some(call => call.arguments[1] === 25_000));
    }
  });
});

test('016 authenticates a single Sandbox dispatch and settles only canonical signed evidence', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const exec = sql => db.exec(sql);
  await install(exec, 16);
  await seedCatalog(exec);
  const origin = 'http://127.0.0.1:4230/api/commercial/';
  const secret = 'pdl_ntfset_' + 't'.repeat(32);
  const write = 'pdl_sdbx_write_fixture';
  const query = async (sql, args = []) => (await db.query(sql, args)).rows[0].result;
  const rpc = (name, params) => {
    const args = Object.values(params);
    return query('select public.' + name + '(' + args.map((_, i) => '$' + (i + 1)).join(',') + ') as result',
      args.map(x => typeof x === 'object' ? JSON.stringify(x) : x));
  };
  const status = user => rpc('get_commercial_status', { p_user_id: user });
  assert.equal(sandboxUpgradePermit(), null);
  let transport;
  setup(t, (...args) => transport(...args));
  for (const [index, scenario] of ['early', 'timeout', 'rejection', 'lost claim', 'lost response', 'mismatch'].entries()) {
    await t.test(scenario, () => inPaddleLaboratory(async () => {
      const n = index + 1;
      const annual = scenario === 'timeout';
      const interval = annual ? 'year' : 'month';
      await exec(seedPaid(n, { interval, daysRemaining: annual ? 4 : 15 }));
      await exec(`insert into commercial_private.ai_operations
        (user_id,operation_id,operation,modality,fingerprint,requires_goals,state,reserved_at,expires_at,settled_at)
        values ('${owner(n)}',gen_random_uuid(),'coach','text',repeat('a',64),false,'consumed',now(),now()+interval '5 minutes',now())`);
      const intent = randomUUID();
      const binding = await query("select public.read_paddle_quote_context($1,'ultra',$2) as result", [owner(n), interval]);
      const uuid = () => query("select app_user_id as result from commercial_private.paddle_accounts where user_id=$1", [owner(n)]);
      const appId = await uuid();
      const sub = binding.subscriptionId;
      const transactionId = id('txn', 500 + n);
      const base = 'https://sandbox-api.paddle.com/subscriptions/' + sub;
      process.env = { ...env, CALORI_PADDLE_UPGRADE_MODE: 'sandbox_once', CALORI_PADDLE_UPGRADE_INTENT: intent,
        CALORI_PADDLE_UPGRADE_SUBSCRIPTION: sub, CALORI_PADDLE_UPGRADE_WEBHOOK_SECRET: secret,
        CALORI_PADDLE_UPGRADE_WRITE_KEY: write };
      let now = Date.now();
      const wire = simulatedPaddleQuoteProvider(binding, now);
      const canonical = { ...await wire.readSubscription(sub), custom_data: { calori_checkout_id: randomUUID() } };
      let preview, transaction, subscription, occurred, earlyResult;
      const sent = [];
      async function notify(type = 'transaction.completed', event = n, key = secret) {
        const body = JSON.stringify({ event_id: id('evt', event), event_type: type, occurred_at: occurred,
          data: { id: transactionId, updated_at: occurred, origin: 'subscription_update',
            subscription_id: sub, custom_data: { calori_upgrade_intent_id: intent } } });
        const ts = Math.floor(Date.now() / 1000);
        const h1 = createHmac('sha256', key).update(ts + ':' + body).digest('hex');
        const request = new Request(origin + 'paddle/webhook', {
          method: 'POST', headers: { 'Paddle-Signature': 'ts=' + ts + ';h1=' + h1 }, body,
        });
        return (await handlePaddleWebhook(request, { rpc, now: Date.now })).status;
      }
      transport = async (url, init) => {
        if (url === base && init.method === 'PATCH') {
          const body = JSON.parse(init.body);
          sent.push({ body, auth: init.headers.Authorization, redirect: init.redirect });
          if (scenario === 'rejection') return new Response(null, { status: 422 });
          occurred = new Date().toISOString();
          subscription = { ...preview, id: sub, updated_at: occurred, custom_data: body.custom_data };
          const { details, billing_period } = structuredClone(preview.immediate_transaction);
          const amount = details.totals.grand_total;
          details.totals.balance = '0';
          details.line_items.forEach((line, i) => { line.id = id('txnitm', i + 1); });
          transaction = { id: transactionId, origin: 'subscription_update', customer_id: binding.customerId,
            subscription_id: sub, custom_data: body.custom_data, updated_at: occurred, status: 'completed',
            discount_id: null, currency_code: 'USD', collection_mode: 'automatic', adjustments: [],
            items: preview.items, billing_period, details, payments: amount === '0' ? [] : [{ status: 'captured', amount }] };
          if (scenario === 'early') earlyResult = await notify();
          if (annual) throw new DOMException('timeout', 'AbortError');
          return Response.json({ data: subscription });
        }
        assert.equal(init.headers.Authorization, 'Bearer ' + env.CALORI_PADDLE_QUOTE_API_KEY);
        if (url === base && init.method === 'GET') return Response.json({ data: subscription ?? canonical });
        if (url === base + '/preview' && init.method === 'PATCH') {
          preview = (await wire.previewSubscription(sub, { method: init.method, path: new URL(url).pathname,
            body: JSON.parse(init.body) })).data;
          return Response.json({ data: preview });
        }
        if (url === 'https://sandbox-api.paddle.com/transactions/' + transactionId + '?include=adjustments') {
          return Response.json({ data: transaction });
        }
        throw new Error('unexpected request');
      };
      const deps = { ...laboratoryQuoteDependencies, status, rpc, now: () => now };
      const selection = { plan: 'ultra', interval };
      const { quote } = await generatePaddleLaboratoryQuote(owner(n), selection, 'es', deps);
      assert.equal(quote.source, 'paddle_preview');
      const handler = createPaddleUpgradeHandler({ ...deps, enabled: paddleQuoteLaboratoryEnabled,
        authenticate: async () => owner(n), rpc: async (name, args) => {
          if (scenario === 'lost response' && name === 'record_paddle_sandbox_response') throw new Error();
          const result = await rpc(name, args);
          if (scenario === 'lost claim' && name === 'claim_paddle_sandbox_upgrade') throw new Error();
          return result;
        } });
      const confirm = (quoteToken = quote.quoteToken) => handler.fetch(new Request(origin + 'upgrade', {
        method: 'POST', headers: { origin: new URL(origin).origin, 'Content-Type': 'application/json', 'Idempotency-Key': intent },
        body: JSON.stringify({ ...selection, quoteToken }),
      }));
      const read = (user = owner(n)) => rpc('read_paddle_upgrade', { p_user_id: user, p_intent_id: intent });
      now += 121000;
      assert.equal((await confirm()).status, 410);
      now -= 121000;
      assert.equal((await confirm(quote.quoteToken + 'a')).status, 409);
      for (const key of ['pdl_live_fixture', env.CALORI_PADDLE_QUOTE_API_KEY, '']) {
        process.env.CALORI_PADDLE_UPGRADE_WRITE_KEY = key;
        assert.equal((await confirm()).status, 409);
      }
      process.env.CALORI_PADDLE_UPGRADE_WRITE_KEY = write;
      const savedMode = process.env.CALORI_PADDLE_UPGRADE_MODE;
      delete process.env.CALORI_PADDLE_UPGRADE_MODE;
      process.env.CALORI_PADDLE_QUOTE_MODE = 'simulated';
      const synthetic = await generatePaddleLaboratoryQuote(owner(n), selection, 'es', deps);
      process.env.CALORI_PADDLE_QUOTE_MODE = 'sandbox_preview';
      process.env.CALORI_PADDLE_UPGRADE_MODE = savedMode;
      assert.equal(synthetic.quote.source, 'paddle_simulated');
      assert.equal((await confirm(synthetic.quote.quoteToken)).status, 409);
      const saved = canonical.updated_at;
      canonical.updated_at = new Date(now).toISOString();
      preview = null;
      assert.equal((await confirm()).status, 409);
      canonical.updated_at = saved;
      assert.equal(sent.length, 0);
      const response = await confirm();
      assert.equal(response.status, scenario.startsWith('lost') ? 503 : 200);
      await confirm();
      assert.equal(sent.length, scenario === 'lost claim' ? 0 : 1);
      assert.equal((await read(owner(99))).status, 'unavailable');
      if (scenario === 'lost claim') return assert.equal((await read()).status, 'processing');
      assert.deepEqual(sent[0], { auth: 'Bearer ' + write, redirect: 'error', body: {
        items: [{ price_id: binding.target.priceId, quantity: 1 }], proration_billing_mode: 'prorated_immediately',
        on_payment_failure: 'prevent_change', custom_data: { ...canonical.custom_data, calori_upgrade_intent_id: intent },
      } });
      if (scenario !== 'early') assert.equal((await status(owner(n))).entitlements.plan, 'pro');
      else assert.equal(earlyResult, 200);
      if (scenario === 'rejection') return assert.equal((await read()).status, 'review_required');
      delete process.env.CALORI_PADDLE_UPGRADE_WRITE_KEY;
      assert.equal(await notify('transaction.completed', n, 'wrong'), 401);
      if (scenario === 'mismatch') {
        const good = structuredClone(transaction);
        for (const change of [{ customer_id: id('ctm', 99) }, { id: id('txn', 88) }, { origin: 'api' },
          { custom_data: { calori_upgrade_intent_id: randomUUID() } }]) {
          transaction = { ...good, ...change };
          assert.equal(await notify(), 503);
        }
        transaction = good;
        transaction.details.line_items[1].price_id = id('pri', 99);
        assert.equal(await notify(), 503);
        assert.equal((await status(owner(n))).entitlements.plan, 'pro');
        return assert.equal((await read()).status, 'review_required');
      }
      assert.equal((await reconcilePaddleEvent({ reconcile: true, source: 'transaction', entityId: transactionId },
        async () => transaction)).paymentState, 'noop');
      if (annual) {
        assert.equal(quote.money.dueTodayCents, 0);
        assert.equal((await read()).status, 'review_required');
        assert.equal(await notify('transaction.paid', n + 50), 200);
      }
      assert.equal(await notify(), 200);
      assert.equal(await notify(), 200);
      assert.equal(await notify('transaction.paid', n + 100), 200);
      assert.equal((await read()).status, 'settled');
      assert.equal(await uuid(), appId);
      const after = await status(owner(n));
      assert.equal(after.entitlements.plan, 'ultra');
      assert.equal(after.usage.monthly.used, 1);
      assert.equal(Date.parse(after.entitlements.subscription.periodEndsAt), Date.parse(binding.periodEndsAt));
      assert.equal(await query('select count(*)::int as result from commercial_private.paddle_payments where user_id=$1', [owner(n)]), 2);
    }));
    assert.equal(sandboxUpgradePermit(), null, 'deployed handlers never inherit the loopback scope');
  }
});
