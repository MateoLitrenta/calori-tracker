import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import upgrade from '../api/commercial/upgrade.ts';
import { paddleQuoteOrigin } from '../server/paddle/quoteLaboratory.ts';
import { buildCatalogData } from '../scripts/staging/commercial-ui-catalog.mjs';
import { createUpgradeFixture } from '../scripts/staging/commercial-upgrade-fixture.mjs';

const catalog = await buildCatalogData();
const quotePath = paddleQuoteOrigin + '/api/commercial/quote?lang=en';
const upgradePath = paddleQuoteOrigin + '/api/commercial/upgrade?lang=en';
const auth = owner => ({ Authorization: 'Bearer synthetic-session-' + owner });
const request = (url, body, owner = 'pro', headers = {}) => new Request(url, {
  method: 'POST', body: JSON.stringify(body),
  headers: { ...auth(owner), Origin: paddleQuoteOrigin, 'Content-Type': 'application/json', ...headers },
});

async function preview(lab, owner = 'pro', interval = 'month') {
  const response = await lab.quoteHandler.fetch(request(quotePath, { plan: 'ultra', interval }, owner));
  assert.equal(response.status, 200);
  const quote = await response.json();
  assert.equal(quote.status, 'preview');
  return quote;
}

function confirm(lab, id, token, { owner = 'pro', interval = 'month', extra = {}, url = upgradePath } = {}) {
  return lab.upgradeHandler.fetch(request(url, { plan: 'ultra', interval, quoteToken: token, ...extra },
    owner, { 'Idempotency-Key': id }));
}

async function read(lab, id, owner = 'pro') {
  return (await lab.upgradeHandler.fetch(new Request(upgradePath + '&intentId=' + id, { headers: auth(owner) }))).json();
}

test('monthly and annual confirmations settle through a signed synthetic event and retain the original quotas and expiry', async () => {
  for (const [owner, interval] of [['pro', 'month'], ['monthly', 'year']]) {
    const lab = createUpgradeFixture(catalog);
    const before = structuredClone(lab.statuses[owner]), id = randomUUID();
    const quote = await preview(lab, owner, interval);
    const response = await confirm(lab, id, quote.quoteToken, { owner, interval });
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await response.json(), { status: 'settled', intentId: id });
    assert.deepEqual(await read(lab, id, owner), { status: 'settled', intentId: id });
    assert.equal(lab.statuses[owner].entitlements.plan, 'ultra');
    assert.equal(lab.statuses[owner].entitlements.subscription.periodEndsAt, before.entitlements.subscription.periodEndsAt);
    assert.equal(lab.statuses[owner].usage.monthly.used, before.usage.monthly.used);
    assert.equal(lab.intents.get(id).terms.sourcePriceId, before.entitlements.subscription.priceId);
    assert.equal(lab.settlements[0].snapshot.upgradeSettlement.capturedCents, quote.money.dueTodayCents);
    assert.ok(quote.money.existingCreditCents > 0 && quote.money.dueTodayCents > 0);
  }
});

test('a quote covered completely by synthetic credit is settled without a capture', async () => {
  const lab = createUpgradeFixture(catalog);
  lab.now.value = Date.parse('2027-01-01T12:00:00Z');
  const quote = await preview(lab);
  assert.equal(quote.money.dueTodayCents, 0);
  assert.ok(quote.money.existingCreditCents > 0);
  const id = randomUUID();
  assert.deepEqual(await (await confirm(lab, id, quote.quoteToken)).json(), { status: 'settled', intentId: id });
  assert.equal(lab.settlements[0].snapshot.upgradeSettlement.capturedCents, 0);
});

test('expired, repriced, foreign and manipulated confirmations never reserve or dispatch', async () => {
  for (const condition of ['expired', 'repriced', 'foreign', 'amount', 'interval']) {
    const lab = createUpgradeFixture(catalog);
    const id = randomUUID();
    if (condition === 'repriced') {
      const end = Date.parse('2027-01-01T15:00:00Z'), start = Date.parse('2026-12-01T15:00:00Z');
      // Cross one cent boundary for the target while staying within the quote TTL.
      lab.now.value = Math.floor(end - (500.5 / 999) * (end - start)) - 1000;
    }
    const quote = await preview(lab);
    if (condition === 'expired') lab.now.value += 120_000;
    if (condition === 'repriced') lab.now.value += 2000;
    const response = await confirm(lab, id, quote.quoteToken, {
      owner: condition === 'foreign' ? 'audio' : 'pro', interval: condition === 'interval' ? 'year' : 'month',
      extra: condition === 'amount' ? { dueTodayCents: 0 } : {},
    });
    if (condition === 'amount') assert.equal(response.status, 400);
    else assert.deepEqual(await response.json(), { status: condition === 'expired' ? 'quote_expired' : 'quote_changed' });
    assert.equal(lab.intents.size, 0);
    assert.equal(lab.dispatches.length, 0);
  }
});

test('simultaneous accepts and replays are idempotent and status only discloses the owner’s opaque intent', async () => {
  const lab = createUpgradeFixture(catalog);
  const quote = await preview(lab), id = randomUUID();
  const replies = await Promise.all([confirm(lab, id, quote.quoteToken), confirm(lab, id, quote.quoteToken)]);
  for (const reply of replies) assert.deepEqual(await reply.json(), { status: 'settled', intentId: id });
  assert.equal(lab.dispatches.length, 1);
  assert.equal(lab.settlements.length, 1);
  assert.equal(lab.events.size, 1);
  assert.deepEqual(await read(lab, id, 'audio'), { status: 'not_found', intentId: id });
  lab.now.value += 240_000;
  assert.deepEqual(await (await confirm(lab, id, quote.quoteToken)).json(), { status: 'settled', intentId: id });
  assert.deepEqual(await (await confirm(lab, id, quote.quoteToken, { interval: 'year' })).json(), { status: 'conflict' });
  assert.deepEqual(await (await confirm(lab, id, quote.quoteToken + 'x')).json(), { status: 'conflict' });
  assert.equal(lab.dispatches.length, 1);
});

test('interruptions before dispatch, after receipt and before webhook can resume explicitly without a second charge', async () => {
  for (const fault of ['beforeClaim', 'afterClaim', 'beforeWebhook']) {
    const lab = createUpgradeFixture(catalog);
    const quote = await preview(lab), id = randomUUID();
    lab.faults[fault] = true;
    const response = await confirm(lab, id, quote.quoteToken);
    assert.equal(response.status, fault === 'beforeWebhook' ? 200 : 503);
    assert.equal((await read(lab, id)).status, fault === 'beforeClaim' ? 'requested' : 'pending');
    assert.equal(lab.statuses.pro.entitlements.plan, 'pro');
    assert.equal(lab.dispatches.length, fault === 'beforeClaim' ? 0 : 1);
    assert.deepEqual(await (await confirm(lab, id, quote.quoteToken)).json(), { status: 'settled', intentId: id });
    assert.equal(lab.dispatches.length, 1);
    assert.equal(lab.settlements.length, 1);
  }
});

test('the recovery route verifies the owner and can redeliver a receipt but cannot dispatch an undispatched intention', async () => {
  const path = paddleQuoteOrigin + '/api/commercial/upgrade/reconcile?lang=en';
  const lab = createUpgradeFixture(catalog);
  const first = await preview(lab), intentId = randomUUID();
  lab.faults.beforeClaim = true;
  assert.equal((await confirm(lab, intentId, first.quoteToken)).status, 503);
  assert.deepEqual(await (await lab.upgradeHandler.fetch(request(path, { intentId }))).json(), { status: 'requested', intentId });
  assert.deepEqual(await (await lab.upgradeHandler.fetch(request(path, { intentId }, 'audio'))).json(), { status: 'not_found', intentId });
  assert.equal(lab.dispatches.length, 0);
  lab.faults.afterClaim = true;
  assert.equal((await confirm(lab, intentId, first.quoteToken)).status, 503);
  lab.now.value += 180_000;
  assert.deepEqual(await read(lab, intentId), { status: 'pending', intentId });
  assert.deepEqual(await (await lab.upgradeHandler.fetch(request(path, { intentId }))).json(), { status: 'settled', intentId });
  assert.equal(lab.dispatches.length, 1);
  assert.equal(lab.settlements.length, 1);
});

test('pending, rejected and ambiguous receipts preserve existing paid coverage and confirmation stays laboratory-only', async () => {
  for (const outcome of ['pending', 'failed', 'review']) {
    const lab = createUpgradeFixture(catalog, outcome);
    const preserved = structuredClone(lab.statuses.pro);
    const quote = await preview(lab), id = randomUUID();
    const expected = { status: outcome === 'review' ? 'review_required' : outcome, intentId: id };
    assert.deepEqual(await (await confirm(lab, id, quote.quoteToken)).json(), expected);
    assert.deepEqual(await read(lab, id), expected);
    assert.equal(lab.dispatches.length, 1);
    assert.equal(lab.settlements.length, 0);
    assert.deepEqual(lab.statuses.pro, preserved);
    assert.equal((await upgrade.fetch(request(upgradePath, { plan: 'ultra', interval: 'month', quoteToken: quote.quoteToken }))).status, 503);
    assert.equal((await confirm(lab, id, quote.quoteToken, { url: 'https://caloritracker.app/api/commercial/upgrade' })).status, 403);
  }
});
