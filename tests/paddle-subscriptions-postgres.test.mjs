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
  for (const file of ['001_catalog.sql', '002_ai_quota.sql', '003_catalog_read.sql', '004_paddle_checkout.sql',
    '005_paddle_events.sql', '006_paddle_renewals.sql']) {
    await db.exec(read('supabase/proposals/commercial-v7-a/' + file));
  }
  const offers = paidOffers.map((item, index) => ({
    ...item, uid: randomUUID(), internalId: `${item.plan}-${item.interval}-usd-v1`,
    productId: madeId('pro', item.plan === 'pro' ? 1 : 2), priceId: madeId('pri', index + 1),
  }));
  const [proMonth, proYear, ultraMonth, ultraYear] = offers;
  const renew = { ...proMonth, uid: randomUUID() };
  const advance = { ...proMonth, uid: randomUUID() };
  const retimed = { ...proMonth, uid: randomUUID() };
  const nextFailed = { ...proMonth, uid: randomUUID() };
  const outOfOrder = { ...proMonth, uid: randomUUID() };
  const advanceRefunds = [0, 1].map(() => ({ ...proMonth, uid: randomUUID() }));
  const overlap = { ...proMonth, uid: randomUUID() };
  const reverse = { ...ultraMonth, uid: randomUUID() };
  const ordinaryUser = randomUUID();
  for (const [index, { uid }] of [...offers, renew, advance, retimed, nextFailed, outOfOrder, ...advanceRefunds, overlap, reverse].entries()) {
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
    const transaction = {
      source: 'transaction', paymentState: 'paid', transactionOrigin: 'api', subscriptionStatus: 'active',
      transactionId: checkout.transactionId, subscriptionId: checkout.subscriptionId, customerId: checkout.customerId,
      productId: checkout.productId, priceId: checkout.priceId, currency: 'USD', interval: checkout.interval,
      frequency: 1, unitAmountCents: checkout.amount, quantity: 1, periodStartsAt: await date('-1 day'),
      periodEndsAt: await date('1 ' + checkout.interval + ' -1 day'), providerUpdatedAt: clock(0),
      subscriptionUpdatedAt: clock(0), ...fields,
    };
    return { subscriptionPeriodStartsAt: transaction.periodStartsAt, subscriptionPeriodEndsAt: transaction.periodEndsAt,
      ...transaction };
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
          [`select commercial_private.apply_paddle_event_internal(null,null,true)`, []],
          ['select * from commercial_private.paddle_events', []],
        ];
        for (const [statement, args] of calls) await assert.rejects(db.query(statement, args), /permission denied/);
      });
    }
    await asRole('service_role', () => assert.rejects(db.query('select * from commercial_private.paddle_accounts'), /permission denied/));
    await asRole('service_role', () => assert.rejects(db.query(
      'select commercial_private.apply_paddle_event_internal(null,null,true)'), /permission denied/));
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
    assert.equal(await one(`select s.status as value from commercial_private.paddle_payments p
      join commercial_private.subscriptions s on s.id = p.membership_id where p.transaction_id=$1`, [past.transactionId]), 'refunded');
    assert.equal(await one(`select s.status as value from commercial_private.paddle_payments p
      join commercial_private.subscriptions s on s.id = p.membership_id where p.transaction_id=$1`, [another.transactionId]), 'active');
    assert.equal((await reserve(checkout)).status, 'subscription_exists');
  });

  await t.test('a billing-date edit and failed early renewal preserve prepaid access until a verified capture replaces it', async () => {
    const checkout = await openCheckout(advance);
    const purchased = await snapshot(checkout);
    const newStart = await date('-20 minutes');
    const newEnd = await one('select ($1::timestamptz + interval \'1 month\') as value', [newStart]);
    assert.equal(await send(purchased), 'applied');
    const quotaOperation = randomUUID();
    assert.deepEqual(await rpc('reserve_commercial_ai', checkout.uid, quotaOperation, 'text', 'meal_estimate', 'e'.repeat(64)),
      { outcome: 'reserved' });
    assert.deepEqual(await rpc('settle_commercial_ai', checkout.uid, quotaOperation, true), { outcome: 'consumed' });
    const calendarChange = { ...purchased, source: 'subscription', paymentState: 'pending',
      providerUpdatedAt: clock(1), subscriptionPeriodEndsAt: newStart };
    assert.equal(await send(calendarChange), 'applied');
    const earlier = await snapshot(checkout, { transactionId: madeId('txn', 102), transactionOrigin: 'subscription_recurring',
      periodStartsAt: newStart, periodEndsAt: newEnd.toISOString(), providerUpdatedAt: clock(4), subscriptionUpdatedAt: clock(3) });
    assert.equal(await send({ ...earlier, paymentState: 'failed', providerUpdatedAt: clock(2) }, 'transaction.payment_failed'), 'ignored');
    assert.equal(await send({ ...calendarChange, subscriptionStatus: 'past_due', paymentState: 'failed',
      providerUpdatedAt: clock(2) }, 'subscription.past_due'), 'applied');
    const before = (await status(checkout.uid)).entitlements;
    assert.equal(before.plan, 'pro');
    assert.equal(new Date(before.subscription.periodEndsAt).toISOString(), purchased.periodEndsAt);
    assert.equal(new Date(await one(`select provider_period_ends_at as value from commercial_private.paddle_subscriptions
      where subscription_id=$1`, [checkout.subscriptionId])).toISOString(), newStart);
    assert.equal(await one('select count(*)::int as value from commercial_private.paddle_payments where user_id=$1', [checkout.uid]), 1);

    const paid = await record(earlier);
    assert.equal(await apply(paid, earlier), 'applied');
    assert.equal(await apply(paid, earlier), 'duplicate');
    assert.equal(await send(earlier), 'applied');
    assert.equal(await send(calendarChange), 'ignored');
    const after = await status(checkout.uid);
    assert.equal(after.entitlements.plan, 'pro');
    assert.equal(new Date(after.entitlements.subscription.periodStartsAt).toISOString(), newStart);
    assert.equal(new Date(after.entitlements.subscription.periodEndsAt).toISOString(), newEnd.toISOString());
    assert.equal(after.usage.daily.used, 1);
    assert.equal(await one(`select count(*)::int as value from commercial_private.subscriptions where user_id=$1
      and status in ('active','past_due')`, [checkout.uid]), 1);
    assert.equal(await one(`select count(*)::int as value from commercial_private.paddle_payments p
      join commercial_private.subscriptions s on s.id = p.membership_id where p.transaction_id=$1 and p.user_id=$2
      and p.customer_id=$3 and p.subscription_id=$4 and p.internal_price_id=$5 and s.period_starts_at=$6
      and s.period_ends_at=$7 and s.status='expired' and p.superseded_at=$8 and p.superseded_by_transaction_id=$9`,
    [purchased.transactionId, checkout.uid, checkout.customerId, checkout.subscriptionId, checkout.internalId,
      purchased.periodStartsAt, purchased.periodEndsAt, newStart, earlier.transactionId]), 1);
    const refund = { ...purchased, source: 'adjustment', adjustmentId: madeId('adj', 102), paymentState: 'revoked',
      providerUpdatedAt: clock(5) };
    assert.equal(await send(refund), 'applied');
    assert.equal(await send(refund), 'applied');
    assert.equal((await status(checkout.uid)).entitlements.subscription.id, after.entitlements.subscription.id);
    assert.equal((await status(checkout.uid)).usage.daily.used, 1);
  });

  await t.test('an older captured renewal delivered after a newer cycle is retained as history without granting access', async () => {
    const checkout = await openCheckout(outOfOrder);
    const initial = await snapshot(checkout);
    assert.equal(await send(initial), 'applied');
    const latest = await snapshot(checkout, { transactionId: madeId('txn', 103), transactionOrigin: 'subscription_recurring',
      periodStartsAt: await date('-30 minutes'), periodEndsAt: await date('1 month -30 minutes'),
      providerUpdatedAt: clock(4), subscriptionUpdatedAt: clock(4) });
    assert.equal(await send(latest), 'applied');
    const current = (await status(checkout.uid)).entitlements.subscription;
    assert.equal(await one(`select superseded_by_transaction_id as value from commercial_private.paddle_payments
      where transaction_id=$1`, [initial.transactionId]), latest.transactionId);
    const previous = await snapshot(checkout, { transactionId: madeId('txn', 104), transactionOrigin: 'subscription_recurring',
      periodStartsAt: await date('-12 hours'), periodEndsAt: await date('1 month -12 hours'),
      subscriptionPeriodStartsAt: latest.periodStartsAt, subscriptionPeriodEndsAt: latest.periodEndsAt,
      providerUpdatedAt: clock(2), subscriptionUpdatedAt: clock(4) });
    assert.equal(await send(previous), 'applied');
    assert.equal(await send(previous), 'applied');
    assert.equal((await status(checkout.uid)).entitlements.subscription.id, current.id);
    assert.equal(await one(`select count(*)::int as value from commercial_private.paddle_payments p
      join commercial_private.subscriptions s on s.id = p.membership_id where p.transaction_id=$1 and s.status='expired'
      and p.superseded_by_transaction_id=$2`, [previous.transactionId, latest.transactionId]), 1);
    assert.equal(await one(`select count(*)::int as value from commercial_private.paddle_payments p
      join commercial_private.subscriptions s on s.id = p.membership_id where p.transaction_id=$1 and s.status='expired'
      and s.period_ends_at=$2 and p.superseded_at=$3 and p.superseded_by_transaction_id=$4`,
    [initial.transactionId, initial.periodEndsAt, previous.periodStartsAt, previous.transactionId]), 1);
  });

  await t.test('editing the next billing date before delivery of a captured renewal keeps the original paid duration', async () => {
    const checkout = await openCheckout(retimed);
    const initial = await snapshot(checkout);
    assert.equal(await send(initial), 'applied');
    const initialMembership = (await status(checkout.uid)).entitlements.subscription.id;
    const paidStart = await date('-15 minutes');
    const paidEnd = await date('1 month -15 minutes');
    const scheduledEnd = await date('2 days');
    const edited = await snapshot(checkout, { source: 'subscription', paymentState: 'pending', providerUpdatedAt: clock(3),
      subscriptionPeriodStartsAt: paidStart, subscriptionPeriodEndsAt: scheduledEnd, scheduledCancelAt: scheduledEnd });
    assert.equal(await send(edited), 'applied');
    const before = (await status(checkout.uid)).entitlements.subscription;
    assert.equal(before.id, initialMembership);
    assert.equal(before.cancelAtPeriodEnd, true);
    assert.equal(new Date(before.periodEndsAt).toISOString(), initial.periodEndsAt);

    const capture = await snapshot(checkout, { transactionId: madeId('txn', 108), transactionOrigin: 'subscription_recurring',
      periodStartsAt: paidStart, periodEndsAt: paidEnd, providerUpdatedAt: clock(2), subscriptionUpdatedAt: clock(3),
      subscriptionPeriodStartsAt: paidStart, subscriptionPeriodEndsAt: scheduledEnd, scheduledCancelAt: scheduledEnd });
    const completion = await record(capture);
    assert.equal(await apply(completion, capture), 'applied');
    assert.equal(await apply(completion, capture), 'duplicate');
    const settled = (await status(checkout.uid)).entitlements;
    assert.equal(settled.plan, 'pro');
    assert.notEqual(settled.subscription.id, initialMembership);
    assert.equal(settled.subscription.cancelAtPeriodEnd, true);
    assert.equal(new Date(settled.subscription.periodStartsAt).toISOString(), paidStart);
    assert.equal(new Date(settled.subscription.periodEndsAt).toISOString(), paidEnd);
    assert.equal(new Date(await one(`select provider_period_ends_at as value from commercial_private.paddle_subscriptions
      where subscription_id=$1`, [checkout.subscriptionId])).toISOString(), scheduledEnd);
    assert.equal(await one(`select superseded_by_transaction_id as value from commercial_private.paddle_payments
      where transaction_id=$1`, [initial.transactionId]), capture.transactionId);
  });

  await t.test('an uncollected next cycle cannot make a late, still valid captured payment historical', async () => {
    const checkout = await openCheckout(nextFailed);
    const firstEnd = await date('-2 days');
    const initial = await snapshot(checkout, { periodStartsAt: await date('-1 month -2 days'), periodEndsAt: firstEnd });
    assert.equal(await send(initial), 'applied');
    const next = await snapshot(checkout, { transactionId: madeId('txn', 110), transactionOrigin: 'subscription_recurring',
      periodStartsAt: await date('-20 minutes'), periodEndsAt: await date('1 month -20 minutes'),
      paymentState: 'failed', subscriptionStatus: 'past_due', providerUpdatedAt: clock(4) });
    assert.equal(await send({ ...next, source: 'subscription', providerUpdatedAt: clock(3) }, 'subscription.past_due'), 'applied');
    assert.equal(await send(next, 'transaction.payment_failed'), 'ignored');
    assert.equal((await status(checkout.uid)).entitlements.plan, 'free');

    const capture = await snapshot(checkout, { transactionId: madeId('txn', 109), transactionOrigin: 'subscription_recurring',
      periodStartsAt: firstEnd, periodEndsAt: await date('1 month -2 days'), subscriptionStatus: 'past_due',
      subscriptionPeriodStartsAt: next.periodStartsAt, subscriptionPeriodEndsAt: next.periodEndsAt,
      providerUpdatedAt: clock(2), subscriptionUpdatedAt: clock(3) });
    const completed = await record(capture);
    assert.equal(await apply(completed, capture), 'applied');
    assert.equal(await apply(completed, capture), 'duplicate');
    const effective = (await status(checkout.uid)).entitlements;
    assert.equal(effective.plan, 'pro');
    assert.equal(new Date(effective.subscription.periodEndsAt).toISOString(), capture.periodEndsAt);
    assert.equal(effective.subscription.autoRenew, false);
    assert.equal(await one(`select count(*)::int as value from commercial_private.paddle_payments
      where user_id=$1`, [checkout.uid]), 2);
    assert.equal(await one(`select superseded_by_transaction_id as value from commercial_private.paddle_payments
      where transaction_id=$1`, [capture.transactionId]), null);
  });

  await t.test('an early capture already refunded when first read converges with a later refund', async () => {
    for (const [index, offer] of advanceRefunds.entries()) {
      const checkout = await openCheckout(offer);
      const initial = await snapshot(checkout);
      assert.equal(await send(initial), 'applied');
      const capture = await snapshot(checkout, { transactionId: madeId('txn', 105 + index), paymentRevoked: index === 0,
        transactionOrigin: 'subscription_recurring', periodStartsAt: await date('-30 minutes'),
        periodEndsAt: await date('1 month -30 minutes'), providerUpdatedAt: clock(2), subscriptionUpdatedAt: clock(2) });
      const refund = { ...capture, source: 'adjustment', adjustmentId: madeId('adj', 105 + index),
        paymentState: 'revoked', providerUpdatedAt: clock(3) };
      const adjustment = await record(refund);
      if (index === 0) assert.equal(await apply(adjustment, refund), 'retry');
      assert.equal(await send(capture), 'applied');
      assert.equal(await apply(adjustment, refund), 'applied');
      assert.equal(await apply(adjustment, refund), 'duplicate');
      assert.equal((await status(checkout.uid)).entitlements.plan, 'free');
      assert.equal((await status(checkout.uid)).entitlements.subscription.status, 'refunded');
      assert.equal(await one(`select count(*)::int as value from commercial_private.paddle_payments p
        join commercial_private.subscriptions s on s.id = p.membership_id where p.transaction_id=$1 and s.status='expired'
        and p.superseded_by_transaction_id=$2`, [initial.transactionId, capture.transactionId]), 1);
    }
  });

  await t.test('a Paddle renewal cannot replace a covering entitlement from a different source', async () => {
    const checkout = await openCheckout(overlap);
    const initial = await snapshot(checkout, { periodStartsAt: await date('-1 month -1 day'), periodEndsAt: await date('-1 day') });
    assert.equal(await send(initial), 'applied');
    await db.query(`insert into commercial_private.subscriptions
      (user_id,plan_id,price_id,billing_period,status,source,period_starts_at,period_ends_at)
      values($1,'ultra','ultra-month-usd-v1','month','active','manual',$2,$3)`,
    [checkout.uid, await date('-3 hours'), await date('1 month -3 hours')]);
    const renewal = await snapshot(checkout, { transactionId: madeId('txn', 107), transactionOrigin: 'subscription_recurring',
      periodStartsAt: await date('-1 hour'), periodEndsAt: await date('1 month -1 hour'),
      providerUpdatedAt: clock(2), subscriptionUpdatedAt: clock(2) });
    assert.equal(await send(renewal), 'ignored');
    assert.equal((await status(checkout.uid)).entitlements.plan, 'ultra');
  });

  await t.test('scheduled cancellation preserves access and old events never restore canceled or reversed terms', async () => {
    const checkout = second;
    const origin = await snapshot(checkout);
    const bought = (await status(checkout.uid)).entitlements.subscription;
    const scheduled = { ...origin, source: 'subscription', transactionId: null, paymentState: 'pending',
      subscriptionPeriodStartsAt: bought.periodStartsAt, subscriptionPeriodEndsAt: bought.periodEndsAt,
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

  await t.test('RevenueCat backfills a paid Sandbox owner and retries without changing coverage or quota', async () => {
    await db.exec(read('supabase/proposals/commercial-v7-a/007_paddle_recovery.sql'));
    const productionOwner = randomUUID();
    await db.query("insert into auth.users(id,email) values($1,'calori-staging-prod@example.test')", [productionOwner]);
    await db.query("insert into commercial_private.paddle_accounts (environment,user_id,customer_id) values('production',$1,$2)",
      [productionOwner, first.customerId]);
    await db.query(`insert into commercial_private.paddle_subscriptions (environment,subscription_id,user_id,customer_id,
      internal_price_id,provider_status,provider_updated_at) values('production',$1,$2,$3,$4,'active',now())`,
    [first.subscriptionId, productionOwner, first.customerId, first.internalId]);
    const productionMembership = await one(`insert into commercial_private.subscriptions
      (user_id,plan_id,price_id,billing_period,status,source,external_subscription_ref,period_starts_at,period_ends_at)
      values($1,'pro',$2,'month','active','web',$3,now()-interval '1 day',now()+interval '1 day') returning id as value`,
    [productionOwner, first.internalId, 'paddle:production:' + first.subscriptionId]);
    await db.query(`insert into commercial_private.paddle_payments
      (environment,transaction_id,subscription_id,user_id,customer_id,internal_price_id,membership_id)
      values('production',$1,$2,$3,$4,$5,$6)`,
    [first.transactionId, first.subscriptionId, productionOwner, first.customerId, first.internalId, productionMembership]);

    await db.exec(read('supabase/proposals/commercial-v7-a/008_revenuecat_paddle.sql'));
    for (const role of ['anon', 'authenticated', 'service_role']) {
      await asRole(role, async () => {
        await assert.rejects(db.query('select * from commercial_private.revenuecat_paddle_sync'), /permission denied/);
        if (role === 'service_role') return;
        await assert.rejects(db.query('select public.claim_revenuecat_paddle_sync()'), /permission denied/);
        await assert.rejects(db.query('select public.settle_revenuecat_paddle_sync(null,null,null)'), /permission denied/);
      });
    }
    assert.equal(await one(`select count(*)::int as value from commercial_private.revenuecat_paddle_sync
      where subscription_id=$1 and environment='sandbox' and user_id=$2 and app_user_id=$3`,
    [first.subscriptionId, first.uid, first.appUserId]), 1);
    assert.equal(await one(`select count(*)::int as value from commercial_private.revenuecat_paddle_sync
      where environment='production' or user_id=$1`, [productionOwner]), 0);
    assert.equal(await one(`select count(*)::int as value from commercial_private.revenuecat_paddle_sync
      where user_id in ($1,$2,$3)`, [second.uid, reverse.uid, ordinaryUser]), 0);

    const originalStatus = await status(first.uid);
    const controlStatus = await status(ordinaryUser);
    assert.equal(originalStatus.usage.daily.used, 1);
    const claim = () => rpc('claim_revenuecat_paddle_sync', first.subscriptionId);
    const settle = (job, outcome) => rpc('settle_revenuecat_paddle_sync', job.subscriptionId, job.leaseToken, outcome);
    const lost = await claim();
    assert.deepEqual([lost.status, lost.environment, lost.subscriptionId, lost.appUserId, lost.priceId, lost.attempt],
      ['claimed', 'sandbox', first.subscriptionId, first.appUserId, first.priceId, 1]);
    assert.deepEqual(await claim(), { status: 'empty' });
    await db.query(`update commercial_private.revenuecat_paddle_sync set lease_expires_at=now()-interval '1 second'
      where subscription_id=$1`, [first.subscriptionId]);
    assert.deepEqual(await settle(lost, 'synced'), { status: 'stale' });

    const secondAttempt = await claim();
    assert.notEqual(secondAttempt.leaseToken, lost.leaseToken);
    assert.equal(secondAttempt.attempt, 2);
    assert.deepEqual(await settle(secondAttempt, 'temporary_error'), { status: 'retry' });
    assert.equal(await one(`select next_attempt_at > now() and last_error='temporary_error' as value
      from commercial_private.revenuecat_paddle_sync where subscription_id=$1`, [first.subscriptionId]), true);
    assert.deepEqual(await claim(), { status: 'empty' });
    assert.deepEqual(await status(first.uid), originalStatus);
    await db.query(`update commercial_private.revenuecat_paddle_sync set next_attempt_at=now()-interval '1 second'
      where subscription_id=$1`, [first.subscriptionId]);
    const recovered = await claim();
    assert.equal(recovered.appUserId, lost.appUserId);
    assert.equal(recovered.subscriptionId, lost.subscriptionId);
    assert.deepEqual(await settle(recovered, 'synced'), { status: 'synced' });
    assert.deepEqual(await settle(recovered, 'synced'), { status: 'stale' });
    assert.deepEqual(await claim(), { status: 'empty' });
    assert.deepEqual(await status(first.uid), originalStatus);
    assert.deepEqual(await status(ordinaryUser), controlStatus);
  });

  await t.test('RevenueCat discovers subsequent captures and skips pending jobs after the payment is fully refunded', async () => {
    const uid = randomUUID();
    await db.query("insert into auth.users(id,email) values($1,'calori-staging-revenuecat@example.test')", [uid]);
    const checkout = await openCheckout({ ...proMonth, uid });
    const claim = () => rpc('claim_revenuecat_paddle_sync', checkout.subscriptionId);
    assert.deepEqual(await claim(), { status: 'empty' });
    const purchased = await snapshot(checkout);
    assert.equal(await send(purchased), 'applied');
    const job = await claim();
    assert.equal(job.appUserId, checkout.appUserId);
    assert.deepEqual(await rpc('settle_revenuecat_paddle_sync', job.subscriptionId, job.leaseToken, 'provider_rejected'), { status: 'retry' });
    const refund = { ...purchased, source: 'adjustment', adjustmentId: madeId('adj', 111),
      paymentState: 'revoked', providerUpdatedAt: clock(4) };
    assert.equal(await send(refund), 'applied');
    await db.query(`update commercial_private.revenuecat_paddle_sync set next_attempt_at=now()-interval '1 second'
      where subscription_id=$1`, [checkout.subscriptionId]);
    assert.deepEqual(await claim(), { status: 'empty' });
    assert.equal((await status(uid)).entitlements.subscription.status, 'refunded');
  });

  await t.test('approved offers need separate Sandbox bindings and leave historical subscriptions on their purchased price', async () => {
    const before = await status(first.uid);
    await db.exec(read('supabase/proposals/commercial-v7-a/009_approved_prices.sql'));
    const current = await status(first.uid);
    assert.deepEqual(current.entitlements.subscription, before.entitlements.subscription);
    assert.deepEqual(current.entitlements.limits, before.entitlements.limits);
    assert.deepEqual(current.usage, before.usage);
    assert.equal(current.entitlements.subscription.priceId, proMonth.internalId);
    assert.equal(await one('select amount_cents as value from commercial_private.prices where id=$1', [proMonth.internalId]), 399);

    const approved = offers.map((offer, index) => ({
      ...offer, uid: randomUUID(), amount: [499, 3593, 999, 7193][index],
      internalId: offer.internalId.replace(/v1$/, 'v2'), priceId: madeId('pri', 200 + index),
    }));
    for (const [index, offer] of approved.entries()) {
      await db.query('insert into auth.users(id,email) values($1,$2)',
        [offer.uid, `calori-staging-v2${index}@example.test`]);
    }
    const list = () => rpc('paddle_sandbox_catalog_ready');
    const map = (environment, offer) => db.query('insert into commercial_private.paddle_prices values($1,$2,$3,$4)',
      [environment, offer.internalId, offer.productId, offer.priceId]);
    assert.equal(await list(), false);
    assert.deepEqual(await reserve(approved[0], 'GLOBAL'), { status: 'unavailable' });
    await map('production', approved[0]);
    assert.equal(await list(), false);
    await asRole('authenticated', () => assert.rejects(db.query('select public.paddle_sandbox_catalog_ready()'), /permission denied/));

    await db.exec('begin');
    try {
      for (const [index, offer] of approved.entries()) {
        await map('sandbox', index === 0 ? { ...offer, productId: madeId('pro', 15) } : offer);
      }
      assert.equal(await list(), false, 'An offer on a replacement product cannot open checkout.');
    } finally {
      await db.exec('rollback');
    }
    for (const [index, offer] of approved.entries()) {
      await map('sandbox', offer);
      assert.equal(await list(), index === approved.length - 1);
    }

    for (const offer of approved) {
      const checkout = await openCheckout(offer);
      const purchased = await snapshot(checkout);
      assert.equal(await send({ ...purchased, paymentState: 'failed' }, 'transaction.payment_failed'), 'applied');
      assert.equal((await status(offer.uid)).entitlements.plan, 'free');
      const event = await record(purchased);
      assert.equal(await apply(event, purchased), 'applied');
      assert.equal(await apply(event, purchased), 'duplicate');
      const paid = (await status(offer.uid)).entitlements;
      assert.equal(paid.plan, offer.plan);
      assert.equal(paid.capabilities.coach, true);
      assert.equal(paid.subscription.priceId, offer.internalId);
      assert.equal(await one('select count(*)::int as value from commercial_private.subscriptions where user_id=$1', [offer.uid]), 1);
      const linked = await rpc('claim_revenuecat_paddle_sync', checkout.subscriptionId);
      assert.deepEqual([linked.environment, linked.appUserId, linked.priceId], ['sandbox', checkout.appUserId, offer.priceId]);
    }

    const renewal = await snapshot(first, { transactionId: madeId('txn', 201), transactionOrigin: 'subscription_recurring',
      periodStartsAt: await date('-30 minutes'), periodEndsAt: await date('1 month -30 minutes'),
      providerUpdatedAt: clock(5), subscriptionUpdatedAt: clock(5) });
    assert.equal(await send(renewal), 'applied');
    assert.equal((await status(first.uid)).entitlements.subscription.priceId, first.internalId);
    assert.equal((await status(first.uid)).usage.daily.used, before.usage.daily.used);
    assert.deepEqual(await rpc('claim_revenuecat_paddle_sync', first.subscriptionId), { status: 'empty' });
  });
});
