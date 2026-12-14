import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createPaddleQuoteHandler } from '../../api/commercial/quote.ts';
import { createPaddleUpgradeHandler } from '../../api/commercial/upgrade.ts';
import { deliverSimulatedUpgrade } from '../../server/paddle/upgradeSimulation.ts';
import { accountIds, clock } from './commercial-ui-catalog.mjs';
import { createQuoteFixture } from './commercial-quote-fixture.mjs';

const reference = (prefix, id) => prefix + '_' + createHash('sha256').update(id).digest('hex').slice(0, 26);
const empty = { status: 'unavailable' };

/** In-process laboratory harness for browser and fault-injection runs. SQL is tested separately. */
export function createUpgradeFixture(catalog, outcome = 'settled') {
  const quote = createQuoteFixture(catalog);
  const calls = [], dispatches = [], settlements = [], events = new Map(), intents = new Map(), faults = {};
  const now = { value: Date.parse(clock) };
  for (const status of Object.values(quote.statuses)) {
    if (status.paddleSandbox?.quote) status.paddleSandbox.upgrade = true;
  }
  const rpc = async (name, params) => {
    calls.push(name);
    const { p_user_id: owner, p_intent_id: id } = params;
    const record = intents.get(id);
    if (name === 'read_paddle_quote_context') return quote.dependencies.rpc(name, params);
    if (name === 'read_paddle_upgrade') return record?.owner === owner ? { ...record } : empty;
    if (name === 'reserve_paddle_upgrade') {
      if (record) return record.owner === owner && record.quoteFingerprint === params.p_quote_fingerprint ? { ...record } : { status: 'conflict' };
      const duplicate = [...intents.values()].find(row => row.owner === owner && row.quoteFingerprint === params.p_quote_fingerprint);
      if (duplicate) return { ...duplicate };
      if ([...intents.values()].some(row => row.owner === owner && !['failed', 'settled'].includes(row.status))) return { status: 'conflict' };
      const requested = { status: 'requested', owner, intentId: id, interval: params.p_interval, quoteFingerprint: params.p_quote_fingerprint,
        requestedAt: new Date(now.value).toISOString(), transactionId: reference('txn', id),
        eventId: reference('evt', id + ':final'), pendingEventId: reference('evt', id + ':pending'), terms: params.p_terms, receipt: null };
      intents.set(id, requested);
      return { ...requested };
    }
    if (name === 'claim_paddle_upgrade') {
      if (record?.owner !== owner) return empty;
      if (record.status !== 'requested') return { ...record };
      if (faults.beforeClaim) {
        faults.beforeClaim = false;
        throw new Error('Interrupted before committing receipt');
      }
      if (Date.parse(record.terms.quoteExpiresAt) <= now.value) {
        record.status = 'failed';
        return { ...record };
      }
      record.receiptAt = new Date(now.value).toISOString();
      record.processingAt = record.receiptAt;
      record.receipt = params.p_outcome;
      record.status = record.receipt === 'review' ? 'review_required' : 'pending';
      dispatches.push(id);
      if (faults.afterClaim) {
        faults.afterClaim = false;
        throw new Error('Receipt committed before an interrupted response');
      }
      return { ...record };
    }
    const { p_event_id: eventId } = params;
    if (name === 'record_paddle_event') {
      if (events.get(eventId)?.applied) return { status: 'duplicate' };
      events.set(eventId, { applied: false, params });
      return { status: 'pending' };
    }
    if (name === 'apply_paddle_upgrade_event') {
      const snapshot = params.p_snapshot;
      const intent = intents.get(snapshot.upgradeIntentId);
      assert.ok(intent);
      assert.equal(snapshot.transactionId, intent.transactionId);
      const entry = events.get(eventId);
      assert.ok(entry);
      if (entry.applied) return { status: 'duplicate' };
      entry.applied = true;
      if (snapshot.paymentState === 'paid') {
        assert.equal(intent.receipt, 'settled');
        assert.equal(snapshot.upgradeSettlement.capturedCents, intent.terms.dueTodayCents);
        const account = Object.keys(accountIds).find(key => accountIds[key] === intent.owner);
        const status = quote.statuses[account], next = catalog.plans.find(plan => plan.plan === 'ultra');
        Object.assign(status.entitlements, next);
        Object.assign(status.entitlements.subscription, { plan: 'ultra', priceId: intent.terms.targetPriceId });
        for (const key of ['daily', 'monthly', 'photoDaily', 'audioDaily']) {
          status.usage[key].limit = next.limits[key];
          status.usage[key].remaining = Math.max(0, next.limits[key] - status.usage[key].used);
        }
        intent.status = 'settled';
        settlements.push({ id: intent.intentId, snapshot });
      } else if (snapshot.paymentState === 'failed') {
        assert.equal(intent.receipt, 'failed');
        intent.status = 'failed';
      }
      return { status: 'applied' };
    }
    throw new Error('Unexpected laboratory upgrade RPC');
  };
  const dependencies = { ...quote.dependencies, rpc, outcome: () => outcome, now: () => now.value,
    deliver: async (...args) => {
      if (faults.beforeWebhook) {
        faults.beforeWebhook = false;
        throw new Error('Interrupted after receipt and before delivery');
      }
      return deliverSimulatedUpgrade(...args);
    } };
  return { statuses: quote.statuses, dependencies, calls, dispatches, settlements, events, intents, faults, now,
    quoteHandler: createPaddleQuoteHandler(dependencies), upgradeHandler: createPaddleUpgradeHandler(dependencies) };
}
