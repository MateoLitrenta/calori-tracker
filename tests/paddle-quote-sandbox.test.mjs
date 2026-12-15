import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { install, owner, seedCatalog, seedPaid } from './helpers/paddle-quote-db.mjs';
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
const { paddleQuoteLaboratoryEnabled, paddleUpgradeLaboratoryEnabled } = await import('../server/paddle/quoteLaboratory.ts');
const { generatePaddleLaboratoryQuote, laboratoryQuoteDependencies, compareLaboratoryQuote } =
  await import('../server/paddle/quoteService.ts');
const { simulatedPaddleQuoteProvider } = await import('../server/paddle/quoteSimulation.ts');
const { default: upgrade } = await import('../api/commercial/upgrade.ts');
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
