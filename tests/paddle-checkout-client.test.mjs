import assert from 'node:assert/strict';
import { test } from 'node:test';
import { supabase } from '../src/lib/supabase.ts';
import {
  confirmPaddleUpgrade, getPaddleSubscriptionQuote, getPaddleUpgradeStatus, openPaddleCheckout, openPaddlePortal,
  reconcilePaddleUpgrade,
} from '../src/services/paddleCheckout.ts';
import { replaceDictationGlobal } from './fixtures/coach-dictation.mjs';

const transactionId = 'txn_' + 'a'.repeat(26);
const upgradeReference = { intentId: 'caf0ac89-7e91-4a3b-96c9-4c8da48e2c0e', interval: 'month' };
const session = id => ({ data: { session: { user: { id }, access_token: 'synthetic' } }, error: null });
const checkout = (changes = {}) => Response.json({ environment: 'sandbox', transactionId, clientToken: 'test_synthetic', ...changes });

test('native laboratory never requests a Paddle checkout or portal and never loads its SDK', async t => {
  replaceDictationGlobal(t, globalThis, 'Capacitor', { isNativePlatform: () => true });
  const sessionRead = t.mock.method(supabase.auth, 'getSession', async () => session('account-a'));
  const request = t.mock.method(globalThis, 'fetch', async () => assert.fail('Native sales reached the network'));
  const signal = new AbortController().signal;
  await assert.rejects(openPaddleCheckout('account-a', 'pro', 'month', {
    signal, beforeOpen: () => assert.fail('Native checkout opened'),
  }), { code: 'unavailable' });
  await assert.rejects(openPaddlePortal('account-a', signal), { code: 'unavailable' });
  await assert.rejects(getPaddleSubscriptionQuote('account-a', { plan: 'ultra', interval: 'year' }, 'es', signal), { code: 'unavailable' });
  await assert.rejects(confirmPaddleUpgrade('account-a', upgradeReference, 'synthetic', 'es', signal), { code: 'unavailable' });
  await assert.rejects(getPaddleUpgradeStatus('account-a', upgradeReference.intentId, 'es', signal), { code: 'unavailable' });
  await assert.rejects(reconcilePaddleUpgrade('account-a', upgradeReference.intentId, 'es', signal), { code: 'unavailable' });
  assert.equal(sessionRead.mock.callCount(), 0);
  assert.equal(request.mock.callCount(), 0);
});

test('the quote client sends only plan and interval and discards a response after account changes', async t => {
  let owner = 'account-a';
  t.mock.method(supabase.auth, 'getSession', async () => session(owner));
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ status: 'unavailable', reason: 'review_required' }));
  const signal = new AbortController().signal;
  const wanted = { plan: 'ultra', interval: 'year', subscriptionId: 'ignored', amount: 1 };
  assert.deepEqual(await getPaddleSubscriptionQuote('account-a', wanted, 'es', signal),
    { status: 'unavailable', reason: 'review_required' });
  const [path, init] = request.mock.calls[0].arguments;
  assert.equal(path, '/api/commercial/quote?lang=es');
  assert.equal(init.method, 'POST');
  assert.equal(init.cache, 'no-store');
  assert.equal(init.headers.Authorization, 'Bearer synthetic');
  assert.deepEqual(JSON.parse(init.body), { plan: 'ultra', interval: 'year' });

  request.mock.mockImplementation(async () => {
    owner = 'account-b';
    return Response.json({ status: 'unavailable', reason: 'review_required' });
  });
  await assert.rejects(getPaddleSubscriptionQuote('account-a', wanted, 'en', signal), { code: 'session' });
});

test('upgrade client sends only the accepted selection and token and recovers with read-only requests', async t => {
  t.mock.method(supabase.auth, 'getSession', async () => session('account-a'));
  const { intentId, interval } = upgradeReference;
  const request = t.mock.method(globalThis, 'fetch', async (_url, init) => Response.json(
    { status: init.method === 'POST' ? 'pending' : 'settled', intentId },
  ));
  const signal = new AbortController().signal;
  assert.deepEqual(await confirmPaddleUpgrade('account-a', { ...upgradeReference, dueTodayCents: 1 },
    'synthetic-quote', 'es', signal), { status: 'pending', intentId });
  const [post, confirm] = request.mock.calls[0].arguments;
  assert.equal(post, '/api/commercial/upgrade?lang=es');
  assert.equal(confirm.method, 'POST');
  assert.equal(confirm.cache, 'no-store');
  assert.equal(confirm.headers['Idempotency-Key'], intentId);
  assert.deepEqual(JSON.parse(confirm.body), { plan: 'ultra', interval, quoteToken: 'synthetic-quote' });
  assert.deepEqual(await getPaddleUpgradeStatus('account-a', intentId, 'en', signal), { status: 'settled', intentId });
  const [get, lookup] = request.mock.calls[1].arguments;
  assert.equal(get, '/api/commercial/upgrade?lang=en&intentId=' + intentId);
  assert.equal(lookup.method, 'GET');
  assert.equal(lookup.body, undefined);
  assert.equal(lookup.headers['Idempotency-Key'], undefined);
  assert.deepEqual(await reconcilePaddleUpgrade('account-a', intentId, 'en', signal), { status: 'pending', intentId });
  const [reconcilePath, reconcile] = request.mock.calls[2].arguments;
  assert.equal(reconcilePath, '/api/commercial/upgrade/reconcile?lang=en');
  assert.equal(reconcile.method, 'POST');
  assert.equal(reconcile.redirect, 'error');
  assert.deepEqual(JSON.parse(reconcile.body), { intentId });
  assert.equal(reconcile.headers['Idempotency-Key'], undefined);
});

test('the upgrade client preserves stale-quote errors and rejects responses for other sessions and intents', async t => {
  let owner = 'account-a';
  t.mock.method(supabase.auth, 'getSession', async () => session(owner));
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ status: 'quote_changed' }, { status: 409 }));
  const signal = new AbortController().signal;
  assert.deepEqual(await confirmPaddleUpgrade('account-a', upgradeReference, 'synthetic-quote', 'en', signal),
    { status: 'quote_changed' });
  request.mock.mockImplementation(async () => Response.json({ status: 'settled', intentId: 'other' }));
  await assert.rejects(getPaddleUpgradeStatus('account-a', upgradeReference.intentId, 'en', signal), { code: 'unavailable' });
  request.mock.mockImplementation(async () => {
    owner = 'account-b';
    return Response.json({ status: 'settled', intentId: upgradeReference.intentId });
  });
  await assert.rejects(getPaddleUpgradeStatus('account-a', upgradeReference.intentId, 'en', signal), { code: 'session' });
});

test('only the authenticated intent API can authorize an explicit retry after a lookup miss', async t => {
  t.mock.method(supabase.auth, 'getSession', async () => session('account-a'));
  const request = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  const signal = new AbortController().signal;
  const { intentId } = upgradeReference;
  await assert.rejects(getPaddleUpgradeStatus('account-a', intentId, 'en', signal), { code: 'unavailable' });
  request.mock.mockImplementation(async () => Response.json({ status: 'not_found', intentId }, { status: 404 }));
  assert.deepEqual(await getPaddleUpgradeStatus('account-a', intentId, 'en', signal), { status: 'not_found', intentId });
});

test('an authenticated confirmation may return a canonical intent previously registered for another tab', async t => {
  t.mock.method(supabase.auth, 'getSession', async () => session('account-a'));
  const canonical = '00f0ac89-7e91-4a3b-96c9-4c8da48e2c0e';
  t.mock.method(globalThis, 'fetch', async () => Response.json({ status: 'pending', intentId: canonical }));
  const signal = new AbortController().signal;
  assert.deepEqual(await confirmPaddleUpgrade('account-a', upgradeReference, 'synthetic-quote', 'es', signal),
    { status: 'pending', intentId: canonical });
  await assert.rejects(getPaddleUpgradeStatus('account-a', upgradeReference.intentId, 'es', signal), { code: 'unavailable' });
});

test('a server-created Sandbox transaction goes to Paddle by reference and dismissal and logout cannot grant access', async t => {
  let emit;
  const calls = [];
  const sdk = {
    Environment: { set: value => calls.push(['environment', value]) },
    Initialize: ({ token, eventCallback }) => { calls.push(['initialize', token]); emit = eventCallback; },
    Checkout: { open: value => calls.push(['open', value]), close: () => calls.push(['close']) },
  };
  replaceDictationGlobal(t, globalThis, 'window', { Paddle: sdk });
  t.mock.method(supabase.auth, 'getSession', async () => session('account-a'));
  const request = t.mock.method(globalThis, 'fetch', async () => checkout());
  const signal = new AbortController().signal;
  const results = [];
  const options = { signal, language: 'es', theme: 'dark', beforeOpen: () => calls.push(['before']), onDismiss: value => results.push(value) };

  await openPaddleCheckout('account-a', 'pro', 'year', options);
  const [url, init] = request.mock.calls[0].arguments;
  assert.equal(url, '/api/commercial/checkout');
  assert.equal(init.headers.Authorization, 'Bearer synthetic');
  assert.deepEqual(JSON.parse(init.body), { plan: 'pro', interval: 'year' });
  assert.deepEqual(calls, [['environment', 'sandbox'], ['initialize', 'test_synthetic'], ['before'], ['open', {
    transactionId, settings: { displayMode: 'overlay', allowLogout: false, showAddDiscounts: false,
      allowedPaymentMethods: ['card'], locale: 'es', theme: 'dark' },
  }]]);
  emit({ name: 'checkout.completed', data: { transaction_id: 'txn_' + 'b'.repeat(26) } });
  emit({ name: 'checkout.payment.failed', data: { transaction_id: transactionId } });
  emit({ name: 'checkout.closed', data: { transaction_id: transactionId } });
  assert.deepEqual(results, ['closed']);

  await openPaddleCheckout('account-a', 'pro', 'year', options);
  emit({ name: 'checkout.completed', data: { transaction_id: transactionId } });
  emit({ name: 'checkout.closed', data: { transaction_id: transactionId } });
  assert.deepEqual(results, ['closed', 'completed']);
  assert.equal(calls.filter(([kind]) => kind === 'initialize').length, 1);

  const logout = new AbortController();
  await openPaddleCheckout('account-a', 'pro', 'year', { ...options, signal: logout.signal });
  logout.abort();
  emit({ name: 'checkout.closed', data: { transaction_id: transactionId } });
  assert.deepEqual(calls.at(-1), ['close']);
  assert.deepEqual(results, ['closed', 'completed']);
  assert.ok(request.mock.calls.every(({ arguments: [path] }) => path === '/api/commercial/checkout'));
});

test('a stale session, live token and invalid transaction never open checkout', async t => {
  let account = 'account-a';
  let result = () => checkout({ clientToken: 'live_synthetic' });
  t.mock.method(supabase.auth, 'getSession', async () => session(account));
  const request = t.mock.method(globalThis, 'fetch', async () => result());
  const options = { signal: new AbortController().signal, beforeOpen: () => assert.fail('Checkout opened') };
  await assert.rejects(openPaddleCheckout('another', 'ultra', 'month', options), { code: 'session' });
  assert.equal(request.mock.callCount(), 0);
  await assert.rejects(openPaddleCheckout('account-a', 'ultra', 'month', options), { code: 'unavailable' });
  result = () => checkout({ transactionId: 'not-a-paddle-id' });
  await assert.rejects(openPaddleCheckout('account-a', 'ultra', 'month', options), { code: 'unavailable' });
  result = () => { account = 'other'; return checkout(); };
  await assert.rejects(openPaddleCheckout('account-a', 'ultra', 'month', options), { code: 'session' });
});

test('portal opens only the official Sandbox origin and does not send a customer identifier from the browser', async t => {
  const destinations = [];
  replaceDictationGlobal(t, globalThis, 'window', { location: { assign: url => destinations.push(url) } });
  t.mock.method(supabase.auth, 'getSession', async () => session('account-a'));
  let url = 'https://sandbox-customer-portal.paddle.com/cpl_synthetic?action=overview&token=synthetic';
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ url }));
  const signal = new AbortController().signal;
  await openPaddlePortal('account-a', signal);
  assert.deepEqual(destinations, [url]);
  const [path, { body }] = request.mock.calls[0].arguments;
  assert.equal(path, '/api/commercial/portal');
  assert.deepEqual(JSON.parse(body), {});
  for (url of ['https://customer-portal.paddle.com/cpl_synthetic', 'http://sandbox-customer-portal.paddle.com/cpl_synthetic',
    'https://sandbox-customer-portal.paddle.com.example.test/cpl_synthetic']) {
    await assert.rejects(openPaddlePortal('account-a', signal), { code: 'portal' });
  }
  assert.equal(destinations.length, 1);
});
