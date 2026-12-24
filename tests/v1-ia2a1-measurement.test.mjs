import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inMobileStaging } from '../server/mobileStagingContext.ts';
import { logAIRequest } from '../server/aiSecurity.ts';
import { simulatedAIEnvironment } from '../scripts/int2/transport.mjs';
import { totalAttemptCost } from '../server/aiCost.ts';
import { measureAttempt, compareTasks } from '../scripts/coach-intelligence/ia2a1.mjs';

// Simulate imported usage, including errors, with an arbitrary rate for the arithmetic.
// No request adapter, provider SDK, secret, user content or network in this suite.
const rate = { provider: 'openai', model: 'fixture-model', tier: 'default', modality: 'text', version: 'test-only',
  from: '2026-12-01', through: '2026-12-31', input: 10, cached: 2, output: 20 };
const usage = { input_tokens: 100, input_tokens_details: { cached_tokens: 30 },
  output_tokens: 50, output_tokens_details: { reasoning_tokens: 10 }, total_tokens: 150 };
const message = { type: 'message', role: 'assistant', status: 'completed',
  content: [{ type: 'output_text', text: 'PRIVATE FIXTURE' }] };
const openai = { provider: 'openai', model: rate.model, status: 200, date: '2026-12-24', source: 'captured', modality: 'text',
  response: { model: rate.model, status: 'completed', service_tier: 'default', usage, output: [{ type: 'reasoning' }, message] } };
const gemini = { provider: 'gemini', model: 'gemini-3.5-flash-lite', status: 200, date: openai.date,
  source: 'captured', modality: 'text', response: { usageMetadata: { promptTokenCount: 100, cachedContentTokenCount: 30,
    candidatesTokenCount: 40, thoughtsTokenCount: 10, totalTokenCount: 150 },
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'PRIVATE FIXTURE' }] } }] } };
const o = (fields = {}, price = rate) => measureAttempt({ ...openai, response: { ...openai.response, ...fields } }, price);
const g = (fields = {}) => measureAttempt({ ...gemini, response: { ...gemini.response, ...fields } });
const task = (attempt, extra = {}) => ({ id: 'N01', rep: 1, input_sha256: 'a'.repeat(64), attempts: [attempt], usable: true, latencyMs: 80, ...extra });

test('IA.2A.1 · known cache and reasoning are priced exactly once per provider', () => {
  assert.equal(o().estimatedCostNanoUsd, 70 * 10 + 30 * 2 + 50 * 20);
  assert.equal(g().estimatedCostNanoUsd, 70 * 300 + 30 * 30 + 50 * 2500);
  for (const attempt of [o(), g()]) {
    assert.equal(attempt.outcome, 'text');
    assert.equal(attempt.totalTokens, 150);
    assert.equal(attempt.thoughtsTokens, 10);
    assert.doesNotMatch(JSON.stringify(attempt), /PRIVATE FIXTURE/);
  }
});

test('IA.2A.1 · absent, inconsistent and unsupported usage or rates remain unpriced', () => {
  assert.equal(measureAttempt(openai).estimatedCostNanoUsd, null);
  for (const override of [{ input: -1 }, { cached: 0.1 }, { input: Number.MAX_SAFE_INTEGER }, { through: '2026-12-23' },
    { from: '2026-02-31' }, { tier: 'priority' }, { modality: 'image' }, { model: 'other' }, { provider: 'gemini' }, { version: '' }])
    assert.equal(o({}, { ...rate, ...override }).estimatedCostNanoUsd, null);
  for (const override of [{ input_tokens_details: {} }, { input_tokens_details: { cached_tokens: 101 } },
    { total_tokens: 149 }, { output_tokens: null }, { output_tokens_details: { reasoning_tokens: 51 } }])
    assert.equal(o({ usage: { ...usage, ...override } }).estimatedCostNanoUsd, null);
  for (const attempt of [o({ service_tier: 'priority' }), o({ model: 'other' }), g({ modelVersion: 'other' }),
    g({ usageMetadata: null }), measureAttempt({ ...gemini, modality: 'audio' }), measureAttempt({ ...openai, status: null }, rate)])
    assert.equal(attempt.estimatedCostNanoUsd, null);
  assert.equal(totalAttemptCost(0, []), 0);
  assert.equal(totalAttemptCost(1, []), null);
  assert.equal(totalAttemptCost(2, [o(), { estimatedCostNanoUsd: Number.MAX_SAFE_INTEGER }]), null);
});

test('IA.2A.1 · refusals, truncation, mixed tools and transport failures never count as usable text', () => {
  const refusal = { ...message, content: [{ type: 'refusal', refusal: 'PRIVATE FIXTURE' }] };
  for (const [attempt, outcome] of [
    [o({ output: [refusal] }), 'refused'], [o({ output: [message, { type: 'function_call' }] }), 'invalid'],
    [o({ status: 'incomplete' }), 'incomplete'], [o({ output: [message, message] }), 'invalid'],
    [g({ candidates: [{ finishReason: 'MAX_TOKENS' }] }), 'incomplete'],
    [g({ promptFeedback: { blockReason: 'SAFETY' } }), 'refused'],
    [g({ candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'private' }] } }] }), 'invalid'],
    [measureAttempt({ ...gemini, status: 429 }), 'http_error'], [measureAttempt({ ...openai, status: null }), 'transport_error'],
  ]) {
    assert.equal(attempt.outcome, outcome);
    assert.throws(() => compareTasks([task(attempt)]), /attempt sequence/);
  }
});

test('IA.2A.1 · charge all attempts, including failures, per independently accepted task', () => {
  const first = o({ status: 'incomplete' });
  const report = compareTasks([task(g()), task(o(), { attempts: [first, o()] }),
    task(g(), { rep: 2, usable: false, latencyMs: null }), task(first, { rep: 2, usable: false, latencyMs: 240 })]);
  assert.equal(report.pairs, 2);
  assert.deepEqual(report.openai, { tasks: 2, useful: 1, attempts: 3, retries: 1, pricedAttempts: 3, totalNanoUsd: 5280,
    nanoUsdPerUseful: 5280, measuredLatencies: 2, p50Ms: 160, p95Ms: 240 });
  assert.equal(report.gemini.measuredLatencies, 1);
  assert.equal(report.gemini.nanoUsdPerUseful, 2 * g().estimatedCostNanoUsd);
  const noPrice = compareTasks([task(g(), { usable: false }), task(o(), { attempts: [o({ usage: null }), o()] })]);
  assert.equal(noPrice.gemini.nanoUsdPerUseful, null);
  assert.equal(noPrice.openai.nanoUsdPerUseful, null);
  assert.equal(noPrice.openai.totalNanoUsd, null);
});

test('IA.2A.1 · cannot mix fixture spend, incomplete pairs, local shortcuts or changed inputs', () => {
  const os = measureAttempt({ ...openai, source: 'synthetic' }, rate);
  const gs = measureAttempt({ ...gemini, source: 'synthetic' });
  const fixture = compareTasks([task(os), task(gs)]);
  assert.equal(fixture.gemini.totalNanoUsd, null);
  assert.equal(fixture.openai.totalNanoUsd, null);
  for (const rows of [[task(g()), task(os)], [task(g()), task(g())], [task(o())], [],
    [task(o()), task(g(), { input_sha256: 'b'.repeat(64) })], [task(o()), task(g(), { attempts: [] })],
    [task(o()), task(g(), { attempts: [o(), g()] })]]) assert.throws(() => compareTasks(rows));
});

test('IA.2A.1 · isolated INT.2, mobile telemetry and local turns are separable without credentials', t => {
  const events = [];
  t.mock.method(console, 'info', line => events.push(JSON.parse(line)));
  const attempt = { ...g(), latencyMs: 10 };
  const state = { startedAt: Date.now(), providerCalls: 1, providerAttempts: [attempt], model: gemini.model,
    usageReportedCalls: 1, promptTokens: 100, totalTokens: 150, outputTokens: 40 };
  assert.equal(simulatedAIEnvironment(), 'int2_preview');
  inMobileStaging({}, () => logAIRequest(state, new Response()));
  assert.equal(events[0].providerSource, 'synthetic');
  assert.equal(events[0].environment, 'mobile_staging');
  assert.equal(events[0].estimatedCostNanoUsd, null);
  assert.equal(events[0].providerAttempts[0].estimatedCostNanoUsd, null);
  assert.equal(attempt.estimatedCostNanoUsd, g().estimatedCostNanoUsd);
  logAIRequest({ ...state, providerCalls: 0, providerAttempts: [], usageReportedCalls: 0 }, new Response());
  assert.equal(events[1].provider, null);
  assert.equal(events[1].estimatedCostNanoUsd, 0);
});
