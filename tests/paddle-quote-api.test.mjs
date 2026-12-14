import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPaddleQuoteHandler } from '../api/commercial/quote.ts';
import { paddleQuoteLaboratoryEnabled, paddleQuoteOrigin } from '../server/paddle/quoteLaboratory.ts';
import { buildCatalogData, accountIds } from '../scripts/staging/commercial-ui-catalog.mjs';
import { createQuoteFixture } from '../scripts/staging/commercial-quote-fixture.mjs';

const catalog = await buildCatalogData();
const upgrade = { plan: 'ultra', interval: 'month' };

function quoteRequest(selection = upgrade, { owner = 'pro', method = 'POST', url = paddleQuoteOrigin + '/api/commercial/quote',
  origin = paddleQuoteOrigin, authorized = true, rawBody } = {}) {
  return new Request(url, {
    method, headers: { 'Content-Type': 'application/json', Origin: origin,
      ...(authorized ? { Authorization: 'Bearer synthetic-session-' + owner } : {}) },
    body: method === 'GET' ? undefined : rawBody ?? JSON.stringify(selection),
  });
}

test('quote API is restricted to the local laboratory, origin, method and session', async () => {
  assert.equal(paddleQuoteLaboratoryEnabled(), false, 'the tracked checkout points to hosted Supabase');
  const fixture = createQuoteFixture(catalog);
  const blocked = createPaddleQuoteHandler({ ...fixture.dependencies, enabled: () => false });
  assert.equal((await blocked.fetch(quoteRequest())).status, 503);
  for (const env of ['preview.example.test', 'api-beta.caloritracker.app', 'caloritracker.app']) {
    assert.equal((await fixture.handler.fetch(quoteRequest(upgrade, {
      url: 'https://' + env + '/api/commercial/quote', origin: 'https://' + env,
    }))).status, 403);
  }
  assert.equal((await fixture.handler.fetch(quoteRequest(upgrade, { method: 'GET' }))).status, 405);
  assert.equal((await fixture.handler.fetch(quoteRequest(upgrade, { authorized: false }))).status, 401);
  assert.equal((await fixture.handler.fetch(quoteRequest(upgrade, { origin: 'https://example.test' }))).status, 403);
  assert.deepEqual(fixture.readings, []);
});

test('quote API denies manipulated selectors and identifiers before reading the commercial context', async () => {
  const { handler, readings } = createQuoteFixture(catalog);
  for (const selection of [
    { ...upgrade, subscriptionId: 'sub_' + 'a'.repeat(26) }, { ...upgrade, userId: accountIds.audio },
    { ...upgrade, priceId: 'pri_' + 'a'.repeat(26) }, { ...upgrade, amountCents: 0 },
    { plan: 'free', interval: 'year' }, { interval: 'year' }, { plan: 'ultra', interval: 'week' },
  ]) assert.equal((await handler.fetch(quoteRequest(selection))).status, 400);
  assert.equal((await handler.fetch(quoteRequest(upgrade, { rawBody: JSON.stringify({ ...upgrade, extra: 'x'.repeat(600) }) }))).status, 400);
  assert.equal((await handler.fetch(quoteRequest(upgrade, { url: paddleQuoteOrigin + '/api/commercial/quote?owner=' + accountIds.audio }))).status, 400);
  assert.deepEqual(readings, []);
});

test('quote API resolves A/B exclusively from authenticated owners and keeps amounts simulated and private', async () => {
  const fixture = createQuoteFixture(catalog);
  const before = JSON.stringify(fixture.statuses);
  const a = await fixture.handler.fetch(quoteRequest());
  const b = await fixture.handler.fetch(quoteRequest({ plan: 'pro', interval: 'year' }, { owner: 'audio' }));
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  const immediate = await a.json(), deferred = await b.json();
  assert.equal(immediate.source, 'paddle_simulated');
  assert.equal(immediate.status, 'preview');
  assert.equal(deferred.source, 'policy');
  assert.equal(deferred.status, 'projection');
  assert.equal(immediate.current.price.id, 'pro-month-usd-v1');
  assert.equal(immediate.current.price.amountCents, 399);
  assert.equal(deferred.current.plan, 'ultra');
  assert.equal(a.headers.get('Cache-Control'), 'no-store');
  assert.equal(a.headers.get('Referrer-Policy'), 'no-referrer');
  assert.doesNotMatch(JSON.stringify(immediate), /(?:sub|ctm|pri)_[a-z0-9]{26}|synthetic-session/);
  assert.deepEqual(fixture.readings, [
    { name: 'read_paddle_quote_context', p_user_id: accountIds.pro, p_plan: 'ultra', p_interval: 'month' },
    { name: 'read_paddle_quote_context', p_user_id: accountIds.audio, p_plan: 'pro', p_interval: 'year' },
  ]);
  assert.equal(JSON.stringify(fixture.statuses), before);
  const anotherOwner = createPaddleQuoteHandler({ ...fixture.dependencies,
    rpc: (name, params) => fixture.dependencies.rpc(name, { ...params, p_user_id: accountIds.audio }),
  });
  assert.equal((await (await anotherOwner.fetch(quoteRequest())).json()).status, 'unavailable');
});

test('the route does not call a live Paddle provider even when one is offered', async () => {
  const fixture = createQuoteFixture(catalog);
  const rejectCall = () => assert.fail('live provider was invoked');
  const handler = createPaddleQuoteHandler({ ...fixture.dependencies, provider: () => ({
    source: 'paddle_preview', readSubscription: rejectCall, previewSubscription: rejectCall,
  }) });
  assert.equal((await handler.fetch(quoteRequest())).status, 503);
});
