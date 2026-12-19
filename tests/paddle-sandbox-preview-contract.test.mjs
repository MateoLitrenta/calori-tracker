import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPaddleQuote, readPaddleQuoteBinding } from '../server/paddle/quote.ts';
import { fakePaddleId, sandboxMonthlyPreviewFixture } from './fixtures/paddle-sandbox-monthly-preview.mjs';

function scenario() {
  const data = sandboxMonthlyPreviewFixture();
  const binding = readPaddleQuoteBinding(data.binding);
  assert.ok(binding);
  const calls = [];
  const response = {
    environment: 'sandbox', method: 'PATCH', path: `/subscriptions/${binding.subscriptionId}/preview`, data: data.preview,
  };
  const input = {
    binding, status: data.status, ownerId: binding.ownerId, selection: { plan: 'ultra', interval: 'month' },
    now: Date.parse(data.observedAt), secret: 'fixture-only-sandbox-preview-contract-secret',
    provider: {
      source: 'paddle_preview',
      async readSubscription(id) {
        calls.push(['GET', id]);
        return data.canonical;
      },
      async previewSubscription(id, request) {
        calls.push(['PREVIEW', id, request]);
        return response;
      },
    },
  };
  return { ...data, input, calls, response };
}

test('observed Sandbox preview accepts an id-less response and the signed source credit', async () => {
  const { input, calls, binding, preview, status, effectiveAt, endsAt } = scenario();
  assert.equal(Object.hasOwn(preview, 'id'), false);
  const oldStatus = structuredClone(status);
  const oldPreview = structuredClone(preview);
  const quote = await buildPaddleQuote(input);

  assert.equal(quote.status, 'preview');
  assert.equal(quote.source, 'paddle_preview');
  assert.equal(quote.transition, 'upgrade');
  assert.equal(quote.currency, 'USD');
  assert.deepEqual(quote.money, {
    remainingTimeCreditCents: 305, newProratedChargeCents: 765, taxCents: 39,
    existingCreditCents: 0, dueTodayCents: 460, nextChargeCents: 1088,
  });
  assert.equal(quote.effectiveAt, effectiveAt);
  assert.equal(quote.renewsAt, endsAt);
  assert.deepEqual(quote.billingCycle, { startsAt: binding.periodStartsAt, endsAt, renewsAt: endsAt });
  assert.deepEqual(quote.coverage, { startsAt: binding.periodStartsAt, endsAt });
  assert.equal(quote.current.price.amountCents, 399);
  assert.equal(quote.current.price.version, 1);
  assert.equal(quote.historicalPrice.version, 1);
  assert.equal(quote.target.price.amountCents, 999);
  assert.equal(quote.target.price.version, 2);
  assert.deepEqual(quote.quota.monthly, { used: 1, currentLimit: 100, projectedLimit: 200, projectedRemaining: 199 });
  assert.deepEqual(status, oldStatus);
  assert.deepEqual(preview, oldPreview);
  assert.deepEqual(calls, [['GET', binding.subscriptionId], ['PREVIEW', binding.subscriptionId, {
    method: 'PATCH', path: `/subscriptions/${binding.subscriptionId}/preview`,
    body: { items: [{ price_id: binding.target.priceId, quantity: 1 }],
      proration_billing_mode: 'prorated_immediately', on_payment_failure: 'prevent_change' },
  }]]);
});

test('the preview may explicitly return the already verified subscription id', async () => {
  const { binding, input, preview } = scenario();
  preview.id = binding.subscriptionId;
  assert.equal((await buildPaddleQuote(input)).status, 'preview');
});

test('the historical line may be absent when the preview records zero remaining-time credit', async () => {
  const { input, preview } = scenario();
  const immediate = preview.immediate_transaction.details;
  immediate.line_items.pop();
  Object.assign(immediate.totals, {
    subtotal: '702', tax: '63', total: '765', balance: '765', grand_total: '765', grand_total_tax: '63',
  });
  preview.update_summary.credit.amount = '0';
  preview.update_summary.result.amount = '765';

  const quote = await buildPaddleQuote(input);
  assert.equal(quote.status, 'preview');
  assert.equal(quote.money.remainingTimeCreditCents, 0);
  assert.equal(quote.money.dueTodayCents, 765);

  preview.update_summary.credit.amount = '-1';
  preview.update_summary.charge.amount = '766';
  assert.deepEqual(await buildPaddleQuote(input), { status: 'unavailable', reason: 'review_required' });
  preview.update_summary.credit.amount = '0';
  preview.update_summary.charge.amount = '765';
  immediate.totals.subtotal = '701';
  immediate.totals.tax = '64';
  immediate.totals.grand_total_tax = '64';
  assert.deepEqual(await buildPaddleQuote(input), { status: 'unavailable', reason: 'review_required' });
});

test('the preview envelope must prove the exact Sandbox request even when it has no id', async (t) => {
  const failures = [
    ['wrong environment', ({ response }) => { response.environment = 'production'; }],
    ['wrong method', ({ response }) => { response.method = 'GET'; }],
    ['path for a different subscription', ({ response }) => { response.path = `/subscriptions/${fakePaddleId('sub', 'x')}/preview`; }],
    ['mutation endpoint', ({ response, binding }) => { response.path = `/subscriptions/${binding.subscriptionId}`; }],
    ['missing path', ({ response }) => { delete response.path; }],
    ['explicit null id', ({ preview }) => { preview.id = null; }],
    ['explicit unrelated id', ({ preview }) => { preview.id = fakePaddleId('sub', 'x'); }],
    ['unrelated customer', ({ preview }) => { preview.customer_id = fakePaddleId('ctm', 'x'); }],
    ['preview older than the canonical GET', ({ canonical, preview }) => {
      canonical.updated_at = '2026-12-13T19:20:00Z';
      preview.updated_at = '2026-12-12T20:43:59Z';
    }],
  ];
  for (const [name, change] of failures) {
    await t.test(name, async () => {
      const sample = scenario();
      change(sample);
      assert.deepEqual(await buildPaddleQuote(sample.input), { status: 'unavailable', reason: 'review_required' });
    });
  }
});

test('the canonical GET still requires the expected subscription id and customer before the preview', async (t) => {
  for (const [name, change] of [
    ['missing subscription id', (value) => { delete value.id; }],
    ['incorrect subscription id', (value) => { value.id = fakePaddleId('sub', 'x'); }],
    ['incorrect customer id', (value) => { value.customer_id = fakePaddleId('ctm', 'x'); }],
  ]) {
    await t.test(name, async () => {
      const sample = scenario();
      change(sample.canonical);
      assert.deepEqual(await buildPaddleQuote(sample.input), { status: 'unavailable', reason: 'not_eligible' });
      assert.deepEqual(sample.calls, [['GET', sample.binding.subscriptionId]]);
    });
  }
});

test('rejects mismatched signed lines, totals and billing periods in the Sandbox shape', async (t) => {
  const immediate = (preview) => preview.immediate_transaction.details;
  const next = (preview) => preview.next_transaction.details;
  const failures = [
    ['positive quantity on source credit', (preview) => { immediate(preview).line_items[1].quantity = 1; }],
    ['negative quantity on target charge', (preview) => { immediate(preview).line_items[0].quantity = -1; }],
    ['credit line absent', (preview) => { immediate(preview).line_items.pop(); }],
    ['wrong source price', (preview) => { immediate(preview).line_items[1].price_id = fakePaddleId('pri', 'x'); }],
    ['duplicate target price', (preview) => { immediate(preview).line_items[1].price_id = immediate(preview).line_items[0].price_id; }],
    ['positive source credit amounts', (preview) => {
      Object.assign(immediate(preview).line_items[1].totals, { subtotal: '281', tax: '24', total: '305' });
    }],
    ['non-integral line amount', (preview) => { immediate(preview).line_items[1].totals.subtotal = '-281.0'; }],
    ['amount line omits tax', (preview) => { delete immediate(preview).line_items[1].totals.tax; }],
    ['line total does not add up', (preview) => { immediate(preview).line_items[1].totals.total = '-304'; }],
    ['summary credits do not match line totals despite the same net', (preview) => {
      preview.update_summary.credit.amount = '-304';
      preview.update_summary.charge.amount = '764';
    }],
    ['line breakdown does not match the transaction aggregate', (preview) => {
      Object.assign(immediate(preview).line_items[0].totals, { subtotal: '701', tax: '64' });
    }],
    ['unsupported currency on totals', (preview) => { immediate(preview).totals.currency_code = 'EUR'; }],
    ['incorrect aggregate balance', (preview) => { immediate(preview).totals.balance = '459'; }],
    ['credit line appears on renewal', (preview) => { next(preview).line_items.push(immediate(preview).line_items[1]); }],
    ['renewal charge amount does not match its transaction', (preview) => {
      Object.assign(next(preview).line_items[0].totals, { subtotal: '998', total: '1087' });
    }],
    ['moved subscription renewal', (preview) => { preview.next_billed_at = '2027-01-06T18:47:00+00:00'; }],
    ['immediate transaction outside preview window', (preview) => {
      preview.immediate_transaction.billing_period.starts_at = '2026-12-14T23:40:00+00:00';
    }],
    ['immediate transaction changes the paid end', (preview) => {
      preview.immediate_transaction.billing_period.ends_at = '2027-01-06T18:47:00+00:00';
    }],
    ['next transaction starts later than original renewal', (preview) => {
      preview.next_transaction.billing_period.starts_at = '2027-01-06T18:47:00+00:00';
    }],
  ];
  for (const [name, change] of failures) {
    await t.test(name, async () => {
      const sample = scenario();
      change(sample.preview);
      assert.deepEqual(await buildPaddleQuote(sample.input), { status: 'unavailable', reason: 'review_required' });
    });
  }
});
