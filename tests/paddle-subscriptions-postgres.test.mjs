import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const paidOffers = [
  { plan: 'pro', interval: 'month', amount: 399 },
  { plan: 'pro', interval: 'year', amount: 1699 },
  { plan: 'ultra', interval: 'month', amount: 599 },
  { plan: 'ultra', interval: 'year', amount: 2299 },
];
const madeId = (prefix, sequence) => prefix + '_' + sequence.toString(36).padStart(26, '0');

function expandPsql(file) {
  return readFileSync(file, 'utf8').replace(/^\\set[^\n]*$/gm, '')
    .replace(/^\\ir (\S+)[^\n]*$/gm, (_, path) => expandPsql(new URL(path, file)));
}

test('Paddle proposals preserve authenticated entitlement and billing state in disposable PostgreSQL', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await db.exec(read('tests/fixtures/staging-platform-contract.sql'));
  await db.exec('alter table auth.users add column email text');
  await db.exec(expandPsql(new URL('supabase/proposals/staging-v9-1/010_bootstrap.psql', root)));
  for (const file of ['001_catalog.sql', '002_ai_quota.sql', '003_catalog_read.sql', '004_paddle_checkout.sql', '005_paddle_events.sql']) {
    await db.exec(read('supabase/proposals/commercial-v7-a/' + file));
  }
  const offers = paidOffers.map((item, index) => ({
    ...item, uid: randomUUID(), internalId: `${item.plan}-${item.interval}-usd-v1`,
    productId: madeId('pro', item.plan === 'pro' ? 1 : 2), priceId: madeId('pri', index + 1),
  }));
  const [proMonth, proYear, ultraMonth, ultraYear] = offers;
  const renew = { ...proMonth, uid: randomUUID() };
  const reverse = { ...ultraMonth, uid: randomUUID() };
  const ordinaryUser = randomUUID();
  for (const [index, { uid }] of [...offers, renew, reverse].entries()) {
    await db.query('insert into auth.users(id,email) values($1,$2)', [uid, `calori-staging-a${index}@example.test`]);
  }
  await db.query("insert into auth.users(id,email) values($1,'regular@example.test')", [ordinaryUser]);
  const one = async (statement, params = []) => (await db.query(statement, params)).rows[0]?.value ?? null;
  const asRole = async (role, call) => {
    await db.exec('set role ' + role);
    try { return await call(); } finally { await db.exec('reset role'); }
  };
  const rpc = (name, ...args) => asRole('service_role', () =>
    one(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) as value`, args));
  const reserve = (offer, market = 'US') => rpc('reserve_paddle_checkout', offer.uid, offer.plan, offer.interval, market);
  const portal = uid => rpc('get_paddle_customer', uid);
  const status = uid => rpc('get_commercial_status', uid);
  const now = await one('select clock_timestamp() as value');
  const clock = offsetMinutes => new Date(now.getTime() + offsetMinutes * 60_000).toISOString();
  const date = offset => one('select (clock_timestamp() + $1::interval) as value', [offset]).then(value => value.toISOString());
  let nextNumber = 10;
  async function openCheckout(offer) {
    const response = await reserve(offer);
    assert.equal(response.status, 'reserved');
    assert.equal(response.priceId, offer.priceId);
    assert.equal(response.amountCents, offer.amount);
    const customerId = response.customerId ?? madeId('ctm', nextNumber);
    const transactionId = madeId('txn', nextNumber);
    const subscriptionId = madeId('sub', nextNumber++);
    assert.equal(await rpc('bind_paddle_customer', response.checkoutId, customerId), true);
    assert.equal(await rpc('attach_paddle_checkout', response.checkoutId, customerId, transactionId), true);
    return { ...offer, checkoutId: response.checkoutId, appUserId: response.appUserId, customerId, transactionId, subscriptionId };
  }
  async function snapshot(checkout, fields = {}) {
    return {
      source: 'transaction', paymentState: 'paid', transactionOrigin: 'api', subscriptionStatus: 'active',
      transactionId: checkout.transactionId, subscriptionId: checkout.subscriptionId, customerId: checkout.customerId,
      productId: checkout.productId, priceId: checkout.priceId, currency: 'USD', interval: checkout.interval,
      frequency: 1, unitAmountCents: checkout.amount, quantity: 1, periodStartsAt: await date('-1 day'),
      periodEndsAt: await date('1 ' + checkout.interval + ' -1 day'), providerUpdatedAt: clock(0),
      subscriptionUpdatedAt: clock(0), ...fields,
    };
  }
  async function record(data, type = data.source === 'transaction' ? 'transaction.completed' : data.source + '.updated') {
    const eventId = madeId('evt', nextNumber++);
    const entity = data[data.source + 'Id'];
    const recorded = await rpc('record_paddle_event', eventId, type, data.providerUpdatedAt, entity);
    assert.deepEqual(recorded, { status: 'pending' });
    return { eventId, entity, type };
  }
  const apply = async (event, data) => (await rpc('apply_paddle_event', event.eventId, data)).status;
  const send = async (data, type) => apply(await record(data, type), data);

  await t.test('disabled by default, with no browser-accessible RPCs or billing records', async () => {
    assert.deepEqual(await reserve(proMonth), { status: 'unavailable' });
    assert.deepEqual(await status(proMonth.uid), { enabled: false });
    for (const role of ['anon', 'authenticated']) {
      await asRole(role, async () => {
        const calls = [
          [`select public.reserve_paddle_checkout($1,'pro','month','US')`, [proMonth.uid]],
          [`select public.get_paddle_customer($1)`, [proMonth.uid]],
          [`select public.bind_paddle_customer($1,null)`, [proMonth.uid]],
          [`select public.attach_paddle_checkout($1,null,null)`, [proMonth.uid]],
          [`select public.release_paddle_checkout($1)`, [proMonth.uid]],
          [`select public.record_paddle_event(null,null,null,null)`, []],
          [`select public.apply_paddle_event(null,null)`, []],
          ['select * from commercial_private.paddle_events', []],
        ];
        for (const [statement, args] of calls) await assert.rejects(db.query(statement, args), /permission denied/);
      });
    }
    await asRole('service_role', () => assert.rejects(db.query('select * from commercial_private.paddle_accounts'), /permission denied/));
    await db.exec('update commercial_private.settings set enabled=true');
    await db.query("insert into commercial_private.paddle_prices values('production',$1,$2,$3)",
      [proMonth.internalId, proMonth.productId, proMonth.priceId]);
    assert.deepEqual(await reserve(proMonth), { status: 'unavailable' });
    for (const { internalId, productId, priceId } of offers) {
      await db.query("insert into commercial_private.paddle_prices values('sandbox',$1,$2,$3)", [internalId, productId, priceId]);
    }
    assert.deepEqual(await reserve({ ...proMonth, uid: ordinaryUser }), { status: 'unavailable' });
  });

  let first;
  let second;
  await t.test('server catalog chooses the four offers and an abandoned checkout reuses its transaction and customer', async () => {
    first = await openCheckout(proMonth);
    second = await openCheckout(proYear);
    const pause = await reserve(ultraMonth);
    assert.equal(pause.status, 'reserved');
    assert.deepEqual(await reserve(ultraMonth), { status: 'busy' });
    assert.equal(await rpc('release_paddle_checkout', pause.checkoutId), true);
    assert.equal(await rpc('release_paddle_checkout', first.checkoutId), false);
    assert.equal(await rpc('bind_paddle_customer', first.checkoutId, second.customerId), false);
    assert.equal(await rpc('attach_paddle_checkout', first.checkoutId, second.customerId, first.transactionId), false);
    const resume = await reserve(proMonth);
    assert.equal(resume.status, 'resume');
    assert.equal(resume.transactionId, first.transactionId);
    assert.equal(resume.appUserId, first.appUserId);
    assert.notEqual(resume.appUserId, first.uid);
    assert.deepEqual(await reserve({ ...proMonth, interval: 'year' }), { status: 'busy' });
    assert.equal(await portal(proMonth.uid), null);
    assert.equal((await status(proMonth.uid)).entitlements.plan, 'free');
  });

  await t.test('pending and declined transactions never provision access; only provider cancellation releases the reservation', async () => {
    const checkout = await openCheckout(ultraYear);
    const data = await snapshot(checkout);
    assert.equal(await send({ ...data, paymentState: 'pending' }, 'transaction.ready'), 'applied');
    assert.equal(await send({ ...data, paymentState: 'failed', providerUpdatedAt: clock(1) }, 'transaction.payment_failed'), 'applied');
    assert.equal(await send({ ...data, paymentState: 'pending' }, 'transaction.updated'), 'applied');
    assert.equal(await one('select payment_status as value from commercial_private.paddle_checkouts where id=$1', [checkout.checkoutId]), 'failed');
    assert.equal((await status(checkout.uid)).entitlements.plan, 'free');
    assert.equal((await reserve(checkout)).transactionId, checkout.transactionId);
    assert.equal(await send({ ...data, paymentState: 'canceled', providerUpdatedAt: clock(2) }, 'transaction.canceled'), 'applied');
    assert.equal((await reserve(checkout)).status, 'reserved');
    const next = await reserve(checkout);
    assert.equal(next.status, 'busy', 'Reservation remains durable until attached or known not to have been posted');
    const reservationId = await one("select id as value from commercial_private.paddle_checkouts where state='reserved' and user_id=$1", [checkout.uid]);
    assert.equal(await rpc('release_paddle_checkout', reservationId), true);
  });

  await t.test('owner, product, amount, interval, currency, quantity and state are validated before checkout is provisioned', async () => {
    const purchased = await snapshot(first);
    for (const altered of [
      { customerId: second.customerId }, { productId: madeId('pro', 99) }, { priceId: second.priceId },
      { currency: 'EUR' }, { interval: 'year' }, { frequency: 2 }, { quantity: 2 },
      { unitAmountCents: 1 }, { periodEndsAt: await date('50 days') }, { subscriptionStatus: 'trialing' },
      { transactionOrigin: 'subscription_recurring' },
    ]) {
      assert.equal(await send({ ...purchased, ...altered }), 'ignored');
    }
    assert.equal(await send(purchased, 'transaction.paid'), 'ignored');
    assert.equal((await status(first.uid)).entitlements.plan, 'free');
    // A processor failure can lose the request, but preserves the durable inbox for the same event.
    const original = await record(purchased);
    await assert.rejects(rpc('apply_paddle_event', original.eventId, { ...purchased, providerUpdatedAt: 'bad date' }), /invalid input syntax for type timestamp/);
    assert.equal(await one('select outcome as value from commercial_private.paddle_events where event_id=$1', [original.eventId]), null);
    const operationId = randomUUID();
    assert.deepEqual(await rpc('reserve_commercial_ai', first.uid, operationId, 'text', 'meal_estimate', 'c'.repeat(64)),
      { outcome: 'reserved' });
    assert.deepEqual(await rpc('settle_commercial_ai', first.uid, operationId, true), { outcome: 'consumed' });
    await db.query('insert into public.daily_logs (user_id,date,water_ml) values($1,current_date,1200)', [first.uid]);
    assert.equal(await apply(original, purchased), 'applied');
    assert.equal(await apply(original, purchased), 'duplicate');
    assert.deepEqual(await rpc('record_paddle_event', original.eventId, original.type, purchased.providerUpdatedAt, original.entity), { status: 'duplicate' });
    assert.equal((await status(first.uid)).entitlements.plan, 'pro');
    assert.equal((await status(first.uid)).usage.daily.used, 1);
    assert.equal(await one('select water_ml as value from public.daily_logs where user_id=$1', [first.uid]), 1200);
    assert.equal((await reserve(first)).status, 'subscription_exists');
    assert.deepEqual(await portal(first.uid), { customerId: first.customerId, subscriptionId: first.subscriptionId });
    assert.equal(await portal(ordinaryUser), null);
  });

  await t.test('monthly and annual Pro and Ultra purchases use the same settlement path', async () => {
    for (const checkout of [second, await openCheckout(ultraMonth), await openCheckout(ultraYear)]) {
      assert.equal(await send(await snapshot(checkout)), 'applied');
      const result = (await status(checkout.uid)).entitlements;
      assert.equal(result.plan, checkout.plan);
      assert.equal(result.subscription.billingPeriod, checkout.interval);
      assert.equal(result.subscription.priceId, checkout.internalId);
    }
  });

  await t.test('renewal does not duplicate subscriptions and refund of an older period leaves new coverage intact', async () => {
    const checkout = await openCheckout(renew);
    const oldEnd = await date('-1 day');
    const past = await snapshot(checkout, { periodStartsAt: await date('-1 month -1 day'), periodEndsAt: oldEnd });
    assert.equal(await send(past), 'applied');
    assert.equal((await status(checkout.uid)).entitlements.subscription.status, 'expired');
    const another = await snapshot(checkout, { transactionId: madeId('txn', 100),
      transactionOrigin: 'subscription_recurring', periodStartsAt: oldEnd, providerUpdatedAt: clock(1), subscriptionUpdatedAt: clock(1) });
    assert.equal(await send(another), 'applied');
    assert.equal(await send(another), 'applied');
    assert.equal(await one('select count(*)::int as value from commercial_private.subscriptions where user_id=$1', [checkout.uid]), 2);
    assert.equal(await send({ ...past, source: 'adjustment', adjustmentId: madeId('adj', 100),
      paymentState: 'revoked', providerUpdatedAt: clock(2) }), 'applied');
    const current = (await status(checkout.uid)).entitlements;
    assert.equal(current.plan, 'pro');
    assert.equal(current.subscription.status, 'active');
    assert.equal((await reserve(checkout)).status, 'subscription_exists');
  });

  await t.test('scheduled cancellation preserves access and old events never restore canceled or reversed terms', async () => {
    const checkout = second;
    const origin = await snapshot(checkout);
    const bought = (await status(checkout.uid)).entitlements.subscription;
    const scheduled = { ...origin, source: 'subscription', transactionId: null, paymentState: 'pending',
      providerUpdatedAt: clock(2), scheduledCancelAt: bought.periodEndsAt };
    assert.equal(await send(scheduled), 'applied');
    assert.equal(await send({ ...scheduled, scheduledCancelAt: null, providerUpdatedAt: clock(1) }), 'ignored');
    const interim = (await status(checkout.uid)).entitlements;
    assert.equal(interim.plan, 'pro');
    assert.equal(interim.subscription.cancelAtPeriodEnd, true);
    assert.equal(interim.subscription.autoRenew, false);
    assert.equal(await send({ ...scheduled, providerUpdatedAt: clock(3),
      paymentState: 'canceled', scheduledCancelAt: null, subscriptionStatus: 'canceled' }, 'subscription.canceled'), 'applied');
    assert.equal((await status(checkout.uid)).entitlements.subscription.status, 'cancelled');
    assert.equal((await status(checkout.uid)).entitlements.plan, 'free');
    assert.equal(await send(origin), 'applied');
    assert.equal((await status(checkout.uid)).entitlements.plan, 'free');

    const checkoutWithRefund = await openCheckout(reverse);
    const confirmed = await snapshot(checkoutWithRefund, { paymentRevoked: true });
    const notice = { ...confirmed, source: 'adjustment', adjustmentId: madeId('adj', 101), paymentState: 'revoked' };
    const adjustment = await record(notice);
    assert.equal(await apply(adjustment, notice), 'retry');
    assert.equal(await send(confirmed), 'applied');
    assert.equal(await apply(adjustment, notice), 'applied');
    assert.equal(await send({ ...confirmed, paymentRevoked: false }), 'applied');
    assert.equal((await status(checkoutWithRefund.uid)).entitlements.subscription.status, 'refunded');
    assert.equal((await status(checkoutWithRefund.uid)).entitlements.plan, 'free');
  });
});
