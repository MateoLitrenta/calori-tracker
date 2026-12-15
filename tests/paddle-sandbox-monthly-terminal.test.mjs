import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fakePaddleId, sandboxMonthlyPreviewFixture } from './fixtures/paddle-sandbox-monthly-preview.mjs';

const localApi = 'http://127.0.0.1:56321';
const sandbox = 'https://sandbox-api.paddle.com';
const configURL = new URL('../src/lib/supabaseConfig.ts', import.meta.url).href;
const hooks = registerHooks({
  load(url, context, next) {
    if (url !== configURL) return next(url, context);
    return { shortCircuit: true, format: 'module',
      source: "export const supabaseUrl = 'http://127.0.0.1:56321', supabasePublishableKey = 'local-fixture';" };
  },
});
const { runPaddleSandboxMonthlyUpgrade } = await import('../scripts/staging/paddle-sandbox-monthly-upgrade.mjs');
hooks.deregister();

const sessionToken = owner => 'fixture.' + Buffer.from(JSON.stringify({
  sub: owner, iss: localApi + '/auth/v1', aud: 'authenticated', role: 'authenticated', exp: 4_102_444_800,
})).toString('base64url') + '.fixture-signature';
const jwt = sessionToken(sandboxMonthlyPreviewFixture().binding.ownerId);
const localServiceKey = 'sb_secret_local_fixture';
const readKey = 'pdl_sdbx_fixture_read';
const writeKey = 'pdl_sdbx_fixture_write';
const signatureSecret = 'pdl_ntfset_' + 's'.repeat(30);
const recoveryIntent = '00000000-0000-4000-8000-000000000010';
const expectedOffer = 'pri_01m990atr6n35ys32efntgknrp';
const expectedProduct = 'pro_01m91jh8gf275kgb2pn28fycyp';
const confirmation = 'CONFIRMO A/G USD 4.60';

function currentFixture() {
  const sample = sandboxMonthlyPreviewFixture();
  const offset = Date.now() - Date.parse(sample.observedAt);
  const move = value => {
    if (value === sample.binding.target.priceId) return expectedOffer;
    if (value === sample.binding.target.productId) return expectedProduct;
    if (typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value)) return new Date(Date.parse(value) + offset).toISOString();
    if (Array.isArray(value)) return value.map(move);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, move(entry)]));
    return value;
  };
  return move(sample);
}

function setup(t, scenario = {}) {
  const sample = currentFixture();
  const { ownerId, customerId, subscriptionId } = sample.binding;
  const previous = process.env;
  process.env = {
    CALORI_PADDLE_ENVIRONMENT: 'sandbox', CALORI_PADDLE_LAB_ACK: 'synthetic-only',
    CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL: localApi, SUPABASE_AI_SECRET_KEY: localServiceKey,
    CALORI_COMMERCIAL_REQUIRE_SCHEMA: 'true', CALORI_PADDLE_SANDBOX_SALES: 'false', ...scenario.env,
  };
  const directory = mkdtempSync(join(tmpdir(), 'calori-paddle-terminal-test-'));
  t.after(() => {
    process.env = previous;
    rmSync(directory, { recursive: true, force: true });
  });
  const file = join(directory, 'private-fixtures.json');
  const sampleScope = { label: 'A/G', owner: ownerId, customer: customerId, subscriptions: [subscriptionId] };
  writeFileSync(file, JSON.stringify(scenario.duplicate ? [sampleScope, sampleScope] : [sampleScope]), { mode: 0o600 });

  const calls = [];
  let quoteContexts = 0;
  let previews = 0;
  let claimedIntent = null;
  t.mock.method(globalThis, 'fetch', async (target, init) => {
    const url = new URL(target);
    const call = { origin: url.origin, path: url.pathname + url.search, method: init.method, body: init.body && JSON.parse(init.body),
      authorization: new Headers(init.headers).get('Authorization'), apikey: new Headers(init.headers).get('apikey') };
    calls.push(call);
    if (call.origin === localApi) {
      if (call.path === '/auth/v1/user') {
        assert.equal(call.authorization, 'Bearer ' + sessionToken(scenario.otherOwner ?? ownerId));
        return Response.json({ id: scenario.otherOwner ?? ownerId });
      }
      assert.equal(call.authorization, null);
      assert.equal(call.apikey, localServiceKey);
      assert.equal(call.method, 'POST');
      assert.equal(call.body.p_user_id, ownerId);
      if (call.path === '/rest/v1/rpc/get_commercial_status') return Response.json(sample.status);
      if (call.path === '/rest/v1/rpc/read_paddle_quote_context') {
        quoteContexts++;
        assert.deepEqual(call.body, { p_user_id: ownerId, p_plan: 'ultra', p_interval: 'month' });
        const context = scenario.bindingChange?.(quoteContexts, sample.binding) ?? sample.binding;
        return Response.json(context);
      }
      if (call.path === '/rest/v1/rpc/read_paddle_upgrade') {
        const row = scenario.recover || scenario.existing
          ? { status: 'pending', intentId: recoveryIntent, terms: { source: 'paddle_preview' } }
          : claimedIntent === call.body.p_intent_id ? { status: 'processing', intentId: claimedIntent } : {};
        if (claimedIntent) assert.equal(process.env.CALORI_PADDLE_UPGRADE_WRITE_KEY, undefined);
        return Response.json(row);
      }
      if (call.path === '/rest/v1/rpc/claim_paddle_sandbox_upgrade') {
        claimedIntent = call.body.p_intent_id;
        return Response.json({
          status: 'processing', dispatch: true, intentId: call.body.p_intent_id, quoteFingerprint: call.body.p_quote_fingerprint,
        });
      }
      if (call.path === '/rest/v1/rpc/record_paddle_sandbox_response') {
        assert.equal(call.body.p_outcome, 'acknowledged');
        if (scenario.lostRecord) return new Response(null, { status: 503 });
        return Response.json({ status: 'processing', intentId: call.body.p_intent_id });
      }
      assert.fail('Unexpected local command');
    }
    assert.equal(call.origin, sandbox);
    assert.equal(init.redirect, 'error');
    if (call.path === '/subscriptions/' + subscriptionId && call.method === 'GET') {
      assert.equal(call.authorization, 'Bearer ' + readKey);
      return Response.json({ data: { ...sample.canonical, custom_data: null } });
    }
    if (call.path === '/subscriptions/' + subscriptionId + '/preview' && call.method === 'PATCH') {
      assert.equal(call.authorization, 'Bearer ' + readKey);
      previews++;
      const preview = structuredClone(sample.preview);
      if (scenario.priceChange && previews === 2) {
        const amounts = [preview.immediate_transaction.details.totals, preview.immediate_transaction.details.line_items[0].totals];
        for (const totals of amounts) {
          for (const key of ['subtotal', 'total', 'balance', 'grand_total']) {
            if (Object.hasOwn(totals, key)) totals[key] = String(Number(totals[key]) + 1);
          }
        }
        preview.update_summary.charge.amount = '766';
        preview.update_summary.result.amount = '461';
      }
      return Response.json({ data: preview });
    }
    assert.equal(call.path, '/subscriptions/' + subscriptionId);
    assert.equal(call.method, 'PATCH');
    assert.equal(call.authorization, 'Bearer ' + writeKey);
    return Response.json({ data: {
      id: subscriptionId, customer_id: customerId, custom_data: call.body.custom_data,
      items: [{ quantity: 1, price: { id: expectedOffer } }],
    } });
  });
  return { file, calls, sample };
}

function scriptedTerminal(answers, interactive = true) {
  const output = [], prompts = [];
  return {
    output, prompts,
    interactive: () => interactive,
    async question(text, hidden = false) {
      prompts.push({ text, hidden });
      assert.ok(answers.length, 'Unexpected prompt');
      return answers.shift();
    },
    report(row) { output.push(row); },
  };
}

const remote = calls => calls.filter(call => call.origin === sandbox);

test('Terminal preview uses the scoped quote handler and hides identities, keys and quote token', async (t) => {
  const { file, calls, sample } = setup(t);
  const io = scriptedTerminal([jwt, readKey]);
  assert.equal(await runPaddleSandboxMonthlyUpgrade(['preview', file], io), 0);
  assert.deepEqual(remote(calls).map(call => [call.method, call.path]), [
    ['GET', '/subscriptions/' + sample.binding.subscriptionId], ['PATCH', '/subscriptions/' + sample.binding.subscriptionId + '/preview'],
  ]);
  assert.deepEqual(io.prompts.map(({ hidden }) => hidden), [true, true]);
  assert.equal(io.output.length, 1);
  assert.equal(io.output[0].moneyCents.dueTodayCents, 460);
  assert.doesNotMatch(JSON.stringify(io.output), /sub_|ctm_|pri_|pdl_sdbx_|fixture\.local|quoteToken|v1\./);
  assert.equal(process.env.CALORI_PADDLE_QUOTE_API_KEY, undefined);
});

test('a foreign Auth owner or changed quote binding sends zero Paddle requests', async (t) => {
  await t.test('owner mismatch', async (subtest) => {
    const otherOwner = '00000000-0000-4000-8000-000000000005';
    const { file, calls } = setup(subtest, { otherOwner });
    const io = scriptedTerminal([sessionToken(otherOwner), readKey]);
    assert.equal(await runPaddleSandboxMonthlyUpgrade(['preview', file], io), 1);
    assert.deepEqual(calls.map(call => call.path), ['/auth/v1/user']);
    assert.equal(io.output[0].httpStatus, 401);
  });
  await t.test('binding mismatch', async (subtest) => {
    const { file, calls } = setup(subtest, { bindingChange: (_n, binding) => ({ ...binding, subscriptionId: fakePaddleId('sub', 'x') }) });
    const io = scriptedTerminal([jwt, readKey]);
    assert.equal(await runPaddleSandboxMonthlyUpgrade(['preview', file], io), 1);
    assert.equal(remote(calls).length, 0);
  });
});

test('Terminal confirmation reuses the Windows handler and dispatches only after new acceptance', async (t) => {
  const { file, calls, sample } = setup(t);
  const io = scriptedTerminal([jwt, readKey, recoveryIntent, signatureSecret, confirmation, writeKey]);
  assert.equal(await runPaddleSandboxMonthlyUpgrade(['execute-once', file], io), 0);
  assert.deepEqual(io.prompts.map(({ hidden }) => hidden), [true, true, false, true, false, true]);
  assert.match(io.prompts[4].text, /CONFIRMO A\/G USD 4\.60/);
  const base = '/subscriptions/' + sample.binding.subscriptionId;
  const outgoing = remote(calls);
  assert.deepEqual(outgoing.map(call => [call.method, call.path]), [
    ['GET', base], ['PATCH', base + '/preview'], ['GET', base], ['PATCH', base + '/preview'], ['PATCH', base],
  ]);
  const reference = io.output.find(row => row.status === 'revalidating').intentId;
  assert.equal(reference, recoveryIntent);
  assert.deepEqual(outgoing.at(-1).body, {
    items: [{ price_id: expectedOffer, quantity: 1 }], proration_billing_mode: 'prorated_immediately', on_payment_failure: 'prevent_change',
    custom_data: { calori_upgrade_intent_id: reference },
  });
  assert.equal(calls.filter(call => call.path.endsWith('/claim_paddle_sandbox_upgrade')).length, 1);
  assert.equal(io.output[0].stage, 'before');
  assert.equal(io.output[0].status, 'not_found');
  assert.equal(io.output.at(-1).stage, 'after');
  assert.equal(io.output.at(-1).status, 'processing');
  assert.equal(process.env.CALORI_PADDLE_UPGRADE_WRITE_KEY, undefined);
  assert.doesNotMatch(JSON.stringify(io.output), /sub_|ctm_|pri_|pdl_sdbx_|pdl_ntfset_|quoteToken/);
});

test('cancellation does not ask for a write key and quote drift cannot dispatch', async (t) => {
  await t.test('declined phrase', async (subtest) => {
    const { file, calls } = setup(subtest);
    const io = scriptedTerminal([jwt, readKey, recoveryIntent, signatureSecret, 'Cancelar']);
    assert.equal(await runPaddleSandboxMonthlyUpgrade(['execute-once', file], io), 0);
    assert.equal(io.prompts.length, 5);
    assert.equal(io.output.at(-1).status, 'cancelled');
    assert.equal(remote(calls).length, 2);
    assert.equal(calls.some(call => call.path.endsWith('/claim_paddle_sandbox_upgrade')), false);
  });
  await t.test('changed amount at second preview', async (subtest) => {
    const { file, calls } = setup(subtest, { priceChange: true });
    const io = scriptedTerminal([jwt, readKey, recoveryIntent, signatureSecret, confirmation, writeKey]);
    assert.equal(await runPaddleSandboxMonthlyUpgrade(['execute-once', file], io), 1);
    assert.equal(io.output.at(-2).status, 'quote_changed');
    assert.equal(io.output.at(-1).status, 'not_found');
    assert.equal(remote(calls).length, 4);
    assert.equal(calls.some(call => call.path.endsWith('/claim_paddle_sandbox_upgrade')), false);
  });
  await t.test('changed customer at second binding', async (subtest) => {
    const { file, calls } = setup(subtest, { bindingChange: (n, binding) => n === 2 ? { ...binding, customerId: fakePaddleId('ctm', 'x') } : binding });
    const io = scriptedTerminal([jwt, readKey, recoveryIntent, signatureSecret, confirmation, writeKey]);
    assert.equal(await runPaddleSandboxMonthlyUpgrade(['execute-once', file], io), 1);
    assert.equal(remote(calls).length, 2);
    assert.equal(calls.some(call => call.path.endsWith('/claim_paddle_sandbox_upgrade')), false);
  });
});

test('an existing intent blocks a new preview and a lost record response is followed only by a durable read', async (t) => {
  await t.test('existing approved intent', async (subtest) => {
    const { file, calls } = setup(subtest, { existing: true });
    const io = scriptedTerminal([jwt, readKey, recoveryIntent, signatureSecret]);
    assert.equal(await runPaddleSandboxMonthlyUpgrade(['execute-once', file], io), 1);
    assert.equal(io.output[0].status, 'pending');
    assert.equal(remote(calls).length, 0);
  });
  await t.test('uncertain record response', async (subtest) => {
    const { file, calls, sample } = setup(subtest, { lostRecord: true });
    const io = scriptedTerminal([jwt, readKey, '00000000-0000-4000-8000-000000000011', signatureSecret, confirmation, writeKey]);
    assert.equal(await runPaddleSandboxMonthlyUpgrade(['execute-once', file], io), 1);
    assert.equal(io.output.at(-2).httpStatus, 503);
    assert.equal(io.output.at(-1).status, 'processing');
    assert.equal(remote(calls).filter(call => call.method === 'PATCH' && call.path === '/subscriptions/' + sample.binding.subscriptionId).length, 1);
  });
});

test('recovery uses the existing intent state only and never sends or retries Paddle traffic', async (t) => {
  const { file, calls } = setup(t, { recover: true });
  const io = scriptedTerminal([jwt, readKey, recoveryIntent, signatureSecret]);
  assert.equal(await runPaddleSandboxMonthlyUpgrade(['recover', file], io), 0);
  assert.deepEqual(io.prompts.map(({ hidden }) => hidden), [true, true, false, true]);
  assert.equal(io.output[0].status, 'pending');
  assert.deepEqual(calls.map(call => call.path), ['/auth/v1/user', '/rest/v1/rpc/read_paddle_upgrade']);
  assert.equal(calls[1].body.p_intent_id, recoveryIntent);
});

test('rejects noninteractive, inherited write secrets and ambiguous private scope before networking', async (t) => {
  const { file, calls } = setup(t, { duplicate: true });
  const unattended = scriptedTerminal([], false);
  await assert.rejects(runPaddleSandboxMonthlyUpgrade(['preview', file], unattended), /Private local laboratory required/);
  process.env.CALORI_PADDLE_UPGRADE_WRITE_KEY = writeKey;
  const io = scriptedTerminal([]);
  await assert.rejects(runPaddleSandboxMonthlyUpgrade(['preview', file], io), /Private local laboratory required/);
  delete process.env.CALORI_PADDLE_UPGRADE_WRITE_KEY;
  await assert.rejects(runPaddleSandboxMonthlyUpgrade(['preview', file], io), /Invalid private scope/);
  assert.deepEqual(io.prompts, []);
  assert.deepEqual(calls, []);
});
