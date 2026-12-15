import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandboxMonthlyUpgrade, sandboxMonthlyTargetPrice } from '../server/paddle/sandboxMonthlyUpgrade.ts';
import { fakePaddleId, sandboxMonthlyPreviewFixture } from './fixtures/paddle-sandbox-monthly-preview.mjs';

const intent = '00000000-0000-4000-8000-000000000013';
const another = '00000000-0000-4000-8000-000000000014';
const targetProduct = 'pro_01m91jh8gf275kgb2pn28fycyp';

function setup() {
  const data = sandboxMonthlyPreviewFixture();
  const { binding, status, canonical, preview, observedAt } = data;
  const scope = { ownerId: binding.ownerId, customerId: binding.customerId, subscriptionId: binding.subscriptionId };
  const oldTarget = binding.target.priceId;
  Object.assign(binding.target, { priceId: sandboxMonthlyTargetPrice, productId: targetProduct });
  Object.assign(preview.items[0].price, { id: sandboxMonthlyTargetPrice, product_id: targetProduct });
  for (const details of [preview.immediate_transaction.details, preview.next_transaction.details, preview.recurring_transaction_details]) {
    for (const line of details.line_items) {
      if (line.price_id === oldTarget) line.price_id = sandboxMonthlyTargetPrice;
    }
  }
  const state = {
    now: Date.parse(observedAt), source: 'paddle_preview', called: [], claimed: null, outcome: null,
    claimThrows: false, claimDelay: 0, wrongGrant: false, recordThrows: false,
  };
  const service = createSandboxMonthlyUpgrade(scope, {
    now: () => state.now,
    status: async () => status,
    provider: () => ({
      source: state.source,
      async readSubscription(id) {
        assert.equal(id, scope.subscriptionId);
        state.called.push('read');
        return canonical;
      },
      async previewSubscription(id, request) {
        assert.equal(id, scope.subscriptionId);
        state.called.push('preview');
        return { environment: 'sandbox', method: request.method, path: request.path, data: preview };
      },
    }),
    async rpc(name, args) {
      assert.equal(args.p_user_id, scope.ownerId);
      if (name === 'read_paddle_quote_context') return binding;
      if (name === 'claim_paddle_sandbox_monthly_upgrade') {
        state.called.push('claim');
        if (state.claimed) return { status: 'conflict' };
        state.claimed = { id: args.p_intent_id, terms: args.p_terms, digest: args.p_quote_fingerprint };
        state.now += state.claimDelay;
        if (state.claimThrows) throw new Error('Lost database response');
        return {
          status: 'claimed', intentId: args.p_intent_id, subscriptionId: scope.subscriptionId,
          targetPriceId: state.wrongGrant ? fakePaddleId('pri', 'x') : sandboxMonthlyTargetPrice,
        };
      }
      assert.equal(name, 'record_paddle_sandbox_monthly_upgrade');
      state.called.push('record');
      if (state.recordThrows) throw new Error('Lost database response');
      state.outcome = args.p_outcome;
      return { status: state.outcome };
    },
  });
  const dispatch = async (grant) => {
    assert.equal(state.claimed.id, grant.intentId);
    assert.equal(grant.targetPriceId, sandboxMonthlyTargetPrice);
    state.called.push('dispatch');
    return { status: 'acknowledged' };
  };
  return { service, data, state, dispatch };
}

test('fresh operator quote is revalidated and claimed durably before a single dispatch', async () => {
  const { service, state, data, dispatch } = setup();
  const before = structuredClone(data.status);
  const quote = await service.quote();
  assert.equal(quote.source, 'paddle_preview');
  assert.equal(quote.money.dueTodayCents, 460);
  assert.deepEqual(await service.confirm(quote.quoteToken, intent, dispatch), {
    status: 'acknowledged', intentId: intent, journaled: true,
  });
  assert.deepEqual(state.called, ['read', 'preview', 'read', 'preview', 'claim', 'dispatch', 'record']);
  assert.equal(state.claimed.terms.money.dueTodayCents, 460);
  assert.equal(state.claimed.terms.periodEndsAt, data.endsAt);
  assert.match(state.claimed.digest, /^[a-f0-9]{64}$/);
  assert.deepEqual(data.status, before);
});

test('concurrent confirmations and a replacement intent cannot dispatch twice', async () => {
  const { service, state, dispatch } = setup();
  const quote = await service.quote();
  const results = await Promise.all([
    service.confirm(quote.quoteToken, intent, dispatch),
    service.confirm(quote.quoteToken, intent, dispatch),
    service.confirm(quote.quoteToken, another, dispatch),
  ]);
  assert.equal(results.filter(result => result.status === 'acknowledged').length, 1);
  assert.equal(results.filter(result => result.status === 'blocked').length, 2);
  assert.equal(state.called.filter(value => value === 'dispatch').length, 1);
});

test('modified, expired, simulated and changed quotes do not reach the durable claim', async (t) => {
  for (const [name, change, expected] of [
    ['signature tampering', ({ quote }) => { quote.quoteToken += 'x'; }, 'quote_changed'],
    ['expiry', ({ quote, state }) => { state.now = Date.parse(quote.expiresAt); }, 'quote_expired'],
    ['simulated provider', ({ state }) => { state.source = 'paddle_simulated'; }, 'quote_changed'],
    ['other canonical owner', ({ data }) => { data.canonical.customer_id = fakePaddleId('ctm', 'x'); }, 'quote_changed'],
    ['other destination mapping', ({ data }) => { data.binding.target.priceId = fakePaddleId('pri', 'x'); }, 'quote_changed'],
    ['coherent but different credit applied', ({ data }) => {
      Object.assign(data.preview.immediate_transaction.details.totals, {
        credit: '1', grand_total: '459', balance: '459',
      });
    }, 'quote_changed'],
  ]) {
    await t.test(name, async () => {
      const sample = setup(), quote = await sample.service.quote();
      change({ ...sample, quote });
      assert.equal((await sample.service.confirm(quote.quoteToken, intent, sample.dispatch)).status, expected);
      assert.equal(sample.state.claimed, null);
      assert.equal(sample.state.called.includes('dispatch'), false);
    });
  }
});

test('an unconfirmed claim or a mismatched grant never dispatches', async () => {
  for (const flag of ['claimThrows', 'wrongGrant']) {
    const { service, state, dispatch } = setup();
    const quote = await service.quote();
    state[flag] = true;
    assert.equal((await service.confirm(quote.quoteToken, intent, dispatch)).status, 'claim_unconfirmed');
    assert.equal(state.called.includes('dispatch'), false);
    assert.equal((await service.confirm(quote.quoteToken, another, dispatch)).status, 'blocked');
  }
});

test('a quote that expires while claiming leaves a durable record without sending the change', async () => {
  const { service, state, dispatch } = setup();
  const quote = await service.quote();
  state.claimDelay = Date.parse(quote.expiresAt) - state.now;
  assert.equal((await service.confirm(quote.quoteToken, intent, dispatch)).status, 'not_sent');
  assert.equal(state.outcome, 'not_sent');
  assert.equal(state.called.includes('dispatch'), false);
});

test('pre-reception and post-reception timeouts, provider rejection and journal failure never reopen the claim', async (t) => {
  for (const mode of ['timeout_before', 'timeout_after', 'rejected', 'lost_journal']) {
    await t.test(mode, async () => {
      const { service, state, dispatch } = setup();
      const quote = await service.quote();
      let received = 0, attempts = 0;
      state.recordThrows = mode === 'lost_journal';
      const send = async (grant) => {
        attempts++;
        if (mode === 'timeout_before') throw new Error('Timed out');
        received++;
        if (mode === 'timeout_after') throw new Error('Timed out');
        if (mode === 'rejected') return { status: 'rejected' };
        return dispatch(grant);
      };
      const result = await service.confirm(quote.quoteToken, intent, send);
      assert.equal(result.status, mode.startsWith('timeout') ? 'ambiguous' : mode === 'rejected' ? 'rejected' : 'acknowledged');
      assert.equal(result.journaled, mode !== 'lost_journal');
      assert.equal((await service.confirm(quote.quoteToken, another, send)).status, 'blocked');
      assert.equal(attempts, 1);
      assert.equal(received, mode === 'timeout_before' ? 0 : 1);
    });
  }
});
