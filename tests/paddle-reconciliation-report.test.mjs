import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const root = new URL('../', import.meta.url);
const proposal = 'supabase/proposals/commercial-v7-a/';
const sql = (path, base = root) => readFile(new URL(path, base), 'utf8');
const entityId = (prefix, character) => `${prefix}_${character.repeat(26)}`;
const owner = '00000000-0000-4000-8000-000000000001';
const otherOwner = '00000000-0000-4000-8000-000000000002';
const appUserId = '00000000-0000-4000-8000-000000000003';
const otherAppUserId = '00000000-0000-4000-8000-000000000004';
const membershipId = '00000000-0000-4000-8000-000000000005';
const otherMembershipId = '00000000-0000-4000-8000-000000000006';
const customerId = entityId('ctm', 'c');
const otherCustomerId = entityId('ctm', 'd');
const transactionId = entityId('txn', 't');
const otherTransactionId = entityId('txn', 'u');
const subscriptionId = entityId('sub', 's');
const otherSubscriptionId = entityId('sub', 'r');
const productId = entityId('pro', 'p');
const priceId = entityId('pri', 'p');
const newerPriceId = entityId('pri', 'q');
const eventId = entityId('evt', 'e');
const otherEventId = entityId('evt', 'f');
const lineItemId = entityId('txnitm', 'l');
const adjustmentId = entityId('adj', 'a');
const startsAt = '2026-12-05T14:12:22.333Z';
const endsAt = '2027-01-05T14:12:22.333Z';
const occurredAt = '2026-12-05T14:12:24.111Z';
const window = { from: '2026-12-04T00:00:00.000Z', to: '2026-12-10T00:00:00.000Z' };
const privateMarker = 'private-address-or-transfer-token';
const fixtureEmail = 'calori-staging-reporta@example.test';

const commercialProposals = [
  '001_catalog.sql', '002_ai_quota.sql', '003_catalog_read.sql', '004_paddle_checkout.sql',
  '005_paddle_events.sql', '006_paddle_renewals.sql', '007_paddle_recovery.sql',
  '008_revenuecat_paddle.sql', '009_approved_prices.sql', '010_paddle_credit_renewal.sql', '011_paddle_report.sql',
];

async function expandPsql(file) {
  const source = await readFile(file, 'utf8');
  const includes = [...source.matchAll(/^\\ir (\S+)[^\n]*$/gm)];
  const expanded = await Promise.all(includes.map(([, path]) => expandPsql(new URL(path, file))));
  return source.replace(/^\\set[^\n]*$/gm, '').replace(/^\\ir (\S+)[^\n]*$/gm, () => expanded.shift());
}

async function seedAgreement(db, account) {
  await db.query('insert into auth.users(id,email) values ($1,$2)', [account.owner, account.email]);
  await db.query(`insert into commercial_private.paddle_accounts (environment, user_id, customer_id, app_user_id)
    values ('sandbox', $1, $2, $3)`, [account.owner, account.customerId, account.appUserId]);
  await db.query(`insert into commercial_private.paddle_subscriptions
    (environment, subscription_id, user_id, customer_id, internal_price_id, provider_status, provider_updated_at,
      provider_period_starts_at, provider_period_ends_at)
    values ('sandbox', $1, $2, $3, 'pro-month-usd-v1', 'active', $4, $5, $6)`,
  [account.subscriptionId, account.owner, account.customerId, occurredAt, startsAt, endsAt]);
  await db.query(`insert into commercial_private.paddle_checkouts
    (environment, user_id, internal_price_id, customer_id, transaction_id, state, payment_status, payment_updated_at)
    values ('sandbox', $1, 'pro-month-usd-v1', $2, $3, 'paid', 'paid', $4)`,
  [account.owner, account.customerId, account.transactionId, occurredAt]);
  await db.query(`insert into commercial_private.subscriptions
    (id, user_id, plan_id, price_id, billing_period, status, source, external_subscription_ref, period_starts_at, period_ends_at, auto_renew)
    values ($1, $2, 'pro', 'pro-month-usd-v1', 'month', 'active', 'web', $3, $4, $5, true)`,
  [account.membershipId, account.owner, `paddle:sandbox:${account.subscriptionId}`, startsAt, endsAt]);
  await db.query(`insert into commercial_private.paddle_payments
    (environment, transaction_id, subscription_id, user_id, customer_id, internal_price_id, membership_id)
    values ('sandbox', $1, $2, $3, $4, 'pro-month-usd-v1', $5)`,
  [account.transactionId, account.subscriptionId, account.owner, account.customerId, account.membershipId]);
  await db.query(`insert into commercial_private.paddle_events
    (environment, event_id, event_type, occurred_at, entity_id, processed_at, outcome)
    values ('sandbox', $1, 'transaction.completed', $2, $3, $2, 'applied')`,
  [account.eventId, occurredAt, account.transactionId]);
  await db.query(`insert into commercial_private.revenuecat_paddle_sync
    (environment, subscription_id, user_id, customer_id, internal_price_id, app_user_id, synced_at, next_attempt_at)
    values ('sandbox', $1, $2, $3, 'pro-month-usd-v1', $4, $5, null)`,
  [account.subscriptionId, account.owner, account.customerId, account.appUserId, occurredAt]);
}

async function setupPostgres(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await db.exec(await sql('tests/fixtures/staging-platform-contract.sql'));
  await db.exec('alter table auth.users add column email text');
  await db.exec(await expandPsql(new URL('supabase/proposals/staging-v9-1/010_bootstrap.psql', root)));
  for (const file of commercialProposals) await db.exec(await sql(proposal + file));
  await db.query(`insert into commercial_private.paddle_prices (environment, internal_price_id, product_id, price_id)
    values ('sandbox', 'pro-month-usd-v1', $1, $2), ('sandbox', 'pro-month-usd-v2', $1, $3)`,
  [productId, priceId, newerPriceId]);
  await seedAgreement(db, {
    owner, appUserId, membershipId, customerId, transactionId, subscriptionId, eventId,
    email: fixtureEmail,
  });
  await seedAgreement(db, {
    owner: otherOwner, appUserId: otherAppUserId, membershipId: otherMembershipId, customerId: otherCustomerId,
    transactionId: otherTransactionId, subscriptionId: otherSubscriptionId, eventId: otherEventId,
    email: 'calori-staging-reportb@example.test',
  });
  return db;
}

async function readOnlyReport(db, userId, ids = []) {
  await db.exec('begin read only; set local role service_role;');
  try {
    const result = await db.query('select public.read_paddle_report_snapshot($1,$2,$3,$4) as snapshot',
      [userId, window.from, window.to, ids]);
    return result.rows[0].snapshot;
  } finally {
    await db.exec('rollback');
  }
}

async function commercialData(db) {
  const tables = await db.query(`select tablename from pg_catalog.pg_tables
    where schemaname = 'commercial_private' order by tablename`);
  const data = [];
  for (const { tablename } of tables.rows) {
    assert.match(tablename, /^[a-z_][a-z0-9_]*$/);
    const { rows } = await db.query(`select to_jsonb(record) as record from commercial_private.${tablename} record order by 1`);
    data.push({ tablename, rows });
  }
  return data;
}

function providerRecords() {
  const cycle = { interval: 'month', frequency: 1 };
  const period = { starts_at: startsAt, ends_at: endsAt };
  const item = { quantity: 1, price: {
    id: priceId, product_id: productId, billing_cycle: cycle, trial_period: null, type: 'standard',
    unit_price: { amount: '399', currency_code: 'USD' }, unit_price_overrides: [],
  } };
  const transaction = {
    id: transactionId, updated_at: occurredAt, created_at: startsAt, billed_at: startsAt,
    collection_mode: 'automatic', origin: 'api', status: 'completed',
    subscription_id: subscriptionId, customer_id: customerId, currency_code: 'USD', discount_id: null,
    custom_data: { private_note: privateMarker }, billing_details: { address: privateMarker },
    items: [item], billing_period: period, adjustments: [],
    payments: [{ status: 'captured', amount: '439', card: { last4: '4242' } }],
    details: {
      totals: { balance: '0', grand_total: '439', grand_total_tax: '40', currency_code: 'USD', discount: '0', credit: '0' },
      line_items: [{ id: lineItemId, quantity: 1, price_id: priceId,
        totals: { subtotal: '399', tax: '40', total: '439', discount: '0' } }],
    },
  };
  const subscription = {
    id: subscriptionId, updated_at: occurredAt, status: 'active', collection_mode: 'automatic',
    customer_id: customerId, currency_code: 'USD', discount: null,
    items: [structuredClone(item)], current_billing_period: period, first_billed_at: startsAt, billing_cycle: cycle,
    management_urls: { update_payment_method: `https://example.invalid/?token=${privateMarker}` },
  };
  const event = {
    event_id: eventId, event_type: 'transaction.completed', occurred_at: occurredAt,
    data: { id: transactionId, customer_id: customerId, private_note: privateMarker },
  };
  return { transactions: [transaction], subscriptions: [subscription], events: [event], complete: true };
}

function fromProviderAdjustment(action, status, subtotal = '399', tax = '40', total = '439') {
  const totals = { subtotal, tax, total };
  return {
    id: adjustmentId, action, status, type: 'partial', updated_at: occurredAt,
    transaction_id: transactionId, customer_id: customerId, subscription_id: subscriptionId, currency_code: 'USD',
    items: [{ item_id: lineItemId, totals }], totals: { ...totals, currency_code: 'USD' },
  };
}

function localRecords() {
  return {
    account: { userId: owner, customerId, appUserId },
    prices: [
      { internalPriceId: 'pro-month-usd-v1', priceId, productId, amountCents: 399, currency: 'USD', interval: 'month' },
      { internalPriceId: 'pro-month-usd-v2', priceId: newerPriceId, productId, amountCents: 499, currency: 'USD', interval: 'month' },
    ],
    checkouts: [{ transactionId, internalPriceId: 'pro-month-usd-v1' }],
    subscriptions: [{ subscriptionId, customerId, internalPriceId: 'pro-month-usd-v1', status: 'active',
      periodStartsAt: startsAt, periodEndsAt: endsAt }],
    payments: [{ transactionId, subscriptionId, customerId, internalPriceId: 'pro-month-usd-v1', membershipId,
      kind: 'cash', subtotalCents: null, taxCents: null, creditCents: null, capturedCents: null, supersededAt: null }],
    coverages: [{ id: membershipId, subscriptionId, internalPriceId: 'pro-month-usd-v1', status: 'active',
      periodStartsAt: startsAt, periodEndsAt: endsAt }],
    events: [{ eventId, entityId: transactionId, eventType: 'transaction.completed', occurredAt,
      outcome: 'applied', recoveryOutcome: null }],
    revenueCat: [{ subscriptionId, appUserId, internalPriceId: 'pro-month-usd-v1', syncedAt: occurredAt, lastError: null }],
  };
}

async function buildReport(local, provider) {
  const { buildPaddleReconciliationReport } = await import('../server/paddle/reconciliationReport.ts');
  return buildPaddleReconciliationReport(local, provider, window);
}

function assertFindings(report, ...expected) {
  const codes = report.findings.map(finding => finding.code);
  for (const code of expected) assert.ok(codes.includes(code), `Expected ${code}; observed ${codes.join(', ')}`);
}

test('report SQL is service-only, covers one Sandbox owner and preserves every commercial table in a read-only transaction', async t => {
  const db = await setupPostgres(t);
  const call = 'select public.read_paddle_report_snapshot($1,$2,$3)';
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    try {
      await assert.rejects(db.query(call, [owner, window.from, window.to]), /permission denied/);
    } finally {
      await db.exec('reset role');
    }
  }
  const productionCustomer = entityId('ctm', 'j');
  const productionSubscription = entityId('sub', 'j');
  const ineligibleOwner = '00000000-0000-4000-8000-000000000007';
  const productionEvent = entityId('evt', 'j');
  const otherSubscriptionEvent = entityId('evt', 'k');
  const mislabeledProductionEvent = entityId('evt', 'l');
  const olderEvent = entityId('evt', 'g');
  const cutoffEvent = entityId('evt', 'h');
  const pendingAdjustment = entityId('evt', 'i');
  await db.query(`insert into commercial_private.paddle_prices (environment, internal_price_id, price_id, product_id)
    values ('production', 'pro-month-usd-v1', $1, $2)`, [priceId, productId]);
  await db.query(`insert into commercial_private.paddle_accounts (environment, user_id, customer_id)
    values ('production', $1, $2)`, [owner, productionCustomer]);
  await db.query(`insert into auth.users(id,email) values ($1, 'independent-fixture@example.test')`, [ineligibleOwner]);
  await db.query(`insert into commercial_private.paddle_accounts (environment, user_id, customer_id)
    values ('sandbox', $1, $2)`, [ineligibleOwner, entityId('ctm', 'k')]);
  await db.query(`insert into commercial_private.paddle_subscriptions
    (environment, subscription_id, user_id, customer_id, internal_price_id, provider_status, provider_updated_at)
    values ('production', $1, $2, $3, 'pro-month-usd-v1', 'active', $4)`, [productionSubscription, owner, productionCustomer, occurredAt]);
  await db.query(`insert into commercial_private.paddle_events
    (environment, event_id, event_type, occurred_at, entity_id, processed_at, outcome) values
    ('sandbox', $1, 'transaction.updated', $2, $3, $2, 'applied'),
    ('sandbox', $4, 'transaction.updated', $5, $3, null, null),
    ('sandbox', $6, 'adjustment.created', $7, $8, null, null),
    ('production', $9, 'transaction.updated', $7, $3, null, null),
    ('sandbox', $10, 'subscription.updated', $7, $11, null, null),
    ('sandbox', $12, 'subscription.updated', $7, $13, null, null)`,
  [olderEvent, window.from, transactionId, cutoffEvent, window.to, pendingAdjustment, occurredAt, adjustmentId,
    productionEvent, otherSubscriptionEvent, otherSubscriptionId, mislabeledProductionEvent, productionSubscription]);
  const before = await commercialData(db);
  const snapshot = await readOnlyReport(db, owner);
  const otherSnapshot = await readOnlyReport(db, otherOwner);
  assert.equal(await readOnlyReport(db, ineligibleOwner, [transactionId, adjustmentId]), null);
  assert.equal(snapshot.account.customerId, customerId);
  assert.equal(otherSnapshot.account.customerId, otherCustomerId);
  assert.deepEqual(snapshot.subscriptions.map(row => row.subscriptionId), [subscriptionId]);
  assert.deepEqual(otherSnapshot.subscriptions.map(row => row.subscriptionId), [otherSubscriptionId]);
  assert.deepEqual(snapshot.payments.map(row => row.transactionId), [transactionId]);
  assert.deepEqual(otherSnapshot.payments.map(row => row.transactionId), [otherTransactionId]);
  assert.deepEqual(snapshot.coverages.map(row => row.id), [membershipId]);
  assert.deepEqual(otherSnapshot.coverages.map(row => row.id), [otherMembershipId]);
  assert.deepEqual(snapshot.revenueCat.map(row => row.appUserId), [appUserId]);
  assert.deepEqual(snapshot.events.map(row => row.eventId).sort(), [eventId, olderEvent].sort());
  assert.deepEqual(otherSnapshot.events.map(row => row.eventId).sort(), [otherEventId, otherSubscriptionEvent].sort());
  const scoped = await readOnlyReport(db, owner, [adjustmentId, otherTransactionId, otherSubscriptionId, productionSubscription]);
  assert.deepEqual(scoped.events.map(row => row.eventId).sort(), [eventId, olderEvent, pendingAdjustment].sort());
  assert.equal(scoped.events.find(row => row.eventId === pendingAdjustment).outcome, null);
  for (const token of [otherOwner, otherAppUserId, otherCustomerId, otherTransactionId, cutoffEvent,
    productionCustomer, productionSubscription, fixtureEmail]) {
    assert.ok(!JSON.stringify(snapshot).includes(token));
  }
  assert.deepEqual((await buildReport(snapshot, providerRecords())).findings, []);
  await assert.rejects(readOnlyReport(db, owner, ['not-a-provider-id']), /invalid Paddle report entity IDs/);
  assert.deepEqual(await readOnlyReport(db, owner), snapshot);
  assert.deepEqual(await commercialData(db), before);
});

test('consistent historical price and equivalent timestamps yield a stable, sanitized reconciliation', async () => {
  const provider = providerRecords();
  const local = localRecords();
  // PostgreSQL and Paddle can serialize the same instant using different offsets and fractional precision.
  local.coverages[0].periodStartsAt = '2026-12-05T11:12:22.333000-03:00';
  const originalLocal = structuredClone(local);
  const originalProvider = structuredClone(provider);
  const report = await buildReport(local, provider);
  assert.equal(report.complete, true);
  assert.deepEqual(report.findings, []);
  assert.deepEqual(await buildReport(local, provider), report);
  assert.deepEqual(local, originalLocal);
  assert.deepEqual(provider, originalProvider);
  for (const token of [owner, appUserId, customerId, privateMarker, '4242', 'management_urls']) {
    assert.ok(!JSON.stringify(report).includes(token));
  }
});

test('paid transactions without coverage and local coverage without a payment are diagnosed', async () => {
  const local = localRecords();
  local.payments = [];
  local.coverages = [];
  assertFindings(await buildReport(local, providerRecords()), 'missing_coverage');
  local.coverages = localRecords().coverages;
  assertFindings(await buildReport(local, providerRecords()), 'invalid_coverage');
});

test('missing renewal, provider terms and RevenueCat drift surface independently', async () => {
  const local = localRecords();
  const provider = providerRecords();
  provider.transactions[0].origin = 'subscription_recurring';
  local.payments = [];
  local.coverages = [];
  assertFindings(await buildReport(local, provider), 'missing_renewal');
  provider.subscriptions[0].items[0].price.id = newerPriceId;
  provider.subscriptions[0].current_billing_period = { starts_at: startsAt, ends_at: '2027-01-08T14:12:22.333Z' };
  local.payments = localRecords().payments;
  local.coverages = localRecords().coverages;
  local.revenueCat[0].internalPriceId = 'pro-month-usd-v2';
  assertFindings(await buildReport(local, provider), 'price_mismatch', 'period_mismatch', 'revenuecat_mismatch');
});

test('event order and identical retries do not affect the pending and missing inbox findings', async () => {
  const local = localRecords();
  const provider = providerRecords();
  local.events[0].outcome = null;
  const observedEvent = { ...provider.events[0], event_id: otherEventId, occurred_at: '2026-12-06T15:00:00.000Z' };
  provider.events.push(observedEvent);
  const report = await buildReport(local, provider);
  assertFindings(report, 'pending_event', 'missing_event');
  provider.events.reverse();
  provider.events.push(structuredClone(observedEvent));
  assert.deepEqual(await buildReport(local, provider), report);
  const conflictingEvent = { ...observedEvent, event_type: 'transaction.paid' };
  provider.events.push(conflictingEvent);
  const conflicting = await buildReport(local, provider);
  assert.equal(conflicting.complete, false);
  assertFindings(conflicting, 'ambiguous_binding');
  assert.ok(!conflicting.findings.some(row => row.code === 'missing_event' && row.reference === otherEventId));
  provider.events = [observedEvent, conflictingEvent, ...provider.events];
  assert.deepEqual(await buildReport(local, provider), conflicting);
});

test('renewal settled fully with credit confirms zero cash and flags an amount mismatch', async () => {
  const local = localRecords();
  const provider = providerRecords();
  const transaction = provider.transactions[0];
  Object.assign(transaction, { origin: 'subscription_recurring', payments: [] });
  Object.assign(transaction.details.totals, {
    subtotal: '399', tax: '40', total: '439', credit: '439', credit_to_balance: '0', grand_total: '0', grand_total_tax: '0',
  });
  Object.assign(local.payments[0], { kind: 'credit', subtotalCents: 399, taxCents: 40, creditCents: 439, capturedCents: 0 });
  assert.deepEqual((await buildReport(local, provider)).findings, []);
  local.payments[0].creditCents = 438;
  assertFindings(await buildReport(local, provider), 'credit_mismatch');
});

test('pending disputes and unapplied approved full refunds preserve current coverage in report mode', async () => {
  const local = localRecords();
  const provider = providerRecords();
  const transaction = provider.transactions[0];
  transaction.adjustments = [fromProviderAdjustment('chargeback', 'pending_approval')];
  assertFindings(await buildReport(local, provider), 'dispute_pending');
  transaction.adjustments = [fromProviderAdjustment('refund', 'approved', '200', '20', '220')];
  assert.ok(!(await buildReport(local, provider)).findings.some(row => row.code === 'adjustment_unapplied'));
  transaction.adjustments = [fromProviderAdjustment('refund', 'approved')];
  assertFindings(await buildReport(local, provider), 'adjustment_unapplied');
  assert.equal(local.coverages[0].status, 'active');
});

test('provider identity mismatches and incomplete reads cannot justify automatic recovery', async () => {
  const local = localRecords();
  const provider = providerRecords();
  provider.transactions[0].customer_id = otherCustomerId;
  const mismatch = await buildReport(local, provider);
  assertFindings(mismatch, 'ambiguous_binding');
  for (const token of [owner, appUserId, customerId, otherCustomerId, privateMarker, '4242', 'management_urls']) {
    assert.ok(!JSON.stringify(mismatch).includes(token));
  }
  provider.complete = false;
  const incomplete = await buildReport(local, provider);
  assert.equal(incomplete.complete, false);
  assertFindings(incomplete, 'provider_unverified');
});
