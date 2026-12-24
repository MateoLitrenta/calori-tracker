import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { inMobileStaging } from '../server/mobileStagingContext.ts';
import { fetchGemini, logAIRequest } from '../server/aiSecurity.ts';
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
  source: 'captured', modality: 'text', response: { modelVersion: 'gemini-3.5-flash-lite', usageMetadata: { promptTokenCount: 100, cachedContentTokenCount: 30,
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
    nanoUsdPerUseful: 5280, measuredLatencies: 2, p50Ms: 160, p95Ms: 240,
    requestedModel: rate.model, effectiveModels: [rate.model], outcomes: { incomplete: 2, text: 1 },
    commercial: { unknown: 2 }, unpriced: {}, partialCostNanoUsd: 5280 });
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

const enabled = { cases: [{ id: 'N01', input_sha256: 'a'.repeat(64), modality: 'text' }], repetitions: 2 };

test('IA.2A.2A · all repetitions must match one enabled stimulus even when both arms drift together', () => {
  const pair = fields => [task(g(), fields), task(o(), fields)];
  const rows = [...pair({}), ...pair({ rep: 2 })];
  assert.equal(compareTasks(rows).quality, null);
  assert.deepEqual(compareTasks(rows, enabled).quality, { pairs: 2, geminiUseful: 2, openaiUseful: 2 });
  for (const input of [
    [...pair({}), ...pair({ rep: 2, input_sha256: 'b'.repeat(64) })],
    [...pair({}), ...[gemini, openai].map(base => task(measureAttempt({ ...base, modality: 'image' }), { rep: 2 }))],
    [...pair({}), ...pair({ rep: 3 })], pair({}), [...rows, ...pair({ id: 'N02' })],
    [...pair({}), ...pair({ id: 'N02', rep: 2 })], rows.slice(1),
  ]) assert.throws(() => compareTasks(input, enabled));
  for (const f of [{ modality: 'image' }, { id: 'N02' }, { input_sha256: 'c'.repeat(64) }])
    assert.throws(() => compareTasks(rows, { ...enabled, cases: [{ ...enabled.cases[0], ...f }] }));
  for (const fields of [{ model: undefined }, { model: '  ' }, { effectiveModel: undefined },
    { requestedModel: undefined }, { modality: undefined }, { modality: 'mixed' }]) {
    assert.throws(() => compareTasks([task({ ...g(), ...fields }), task(o())]), /attempt sequence/);
  }
  for (const fields of [{ model: undefined }, { model: '' }, { modality: undefined }, { modality: 'unknown' }])
    assert.throws(() => measureAttempt({ ...gemini, ...fields }), /Invalid attempt/);
});

test('IA.2A.2A · version drift excludes a pair from quality but keeps attempts, failures and partial spend', () => {
  const switched = g({ modelVersion: 'gemini-other-version' });
  const bad = measureAttempt({ ...openai, status: 503 }, rate);
  assert.equal(switched.requestedModel, gemini.model);
  assert.equal(switched.effectiveModel, 'gemini-other-version');
  assert.equal(switched.costUnavailable, 'model_mismatch');
  const report = compareTasks([
    task(g(), { commercialConsumption: 'consumed' }),
    task(o(), { attempts: [bad, o()], commercialConsumption: 'released', usable: false }),
    task(g(), { attempts: [switched, g()], rep: 2, commercialConsumption: 'uncertain' }),
    task(o({ model: 'o-other' }), { rep: 2 }),
  ], enabled);
  assert.deepEqual(report.quality, { pairs: 1, geminiUseful: 1, openaiUseful: 0 });
  assert.equal(report.excluded[0].key, 'N01/2');
  assert.equal(report.excluded[0].reasons.length, 2);
  assert.equal(report.gemini.retries, 1);
  assert.equal(report.openai.attempts, 3);
  assert.deepEqual(report.openai.outcomes, { http_error: 1, text: 2 });
  assert.deepEqual(report.gemini.commercial, { consumed: 1, uncertain: 1 });
  assert.deepEqual(report.openai.commercial, { released: 1, unknown: 1 });
  assert.equal(report.gemini.totalNanoUsd, null);
  assert.equal(report.openai.nanoUsdPerUseful, null);
  assert.equal(report.gemini.partialCostNanoUsd, 2 * 146900);
  assert.equal(report.openai.partialCostNanoUsd, 2 * 1760);
  assert.deepEqual(report.openai.unpriced, { model_mismatch: 1 });
  const missing = compareTasks([task(g({ modelVersion: undefined })), task(o())], { ...enabled, repetitions: 1 });
  assert.equal(missing.quality.pairs, 0);
  assert.equal(missing.excluded[0].reasons[0].effectiveModel, null);
});

test('IA.2A.2A · date, rate window, tiers, token coverage and tools determine whether any price is defensible', () => {
  for (const date of [undefined, null, '2026-02-31', '2026-12-32', '2026-12-03', '2027-01-01'])
    assert.equal(measureAttempt({ ...gemini, date }).estimatedCostNanoUsd, null);
  for (const date of ['2026-12-04', '2026-12-31'])
    assert.equal(measureAttempt({ ...gemini, date }).estimatedCostNanoUsd, 146900);
  const usageG = fields => g({ usageMetadata: { ...gemini.response.usageMetadata, ...fields } });
  for (const attempt of [
    g({ modelVersion: undefined }), g({ serviceTier: 'priority' }), g({ groundingMetadata: {} }),
    g({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'message', functionResponse: {} }] } }] }),
    usageG({ candidatesTokenCount: undefined }), usageG({ cachedContentTokenCount: undefined }),
    usageG({ totalTokenCount: undefined }), usageG({ thoughtsTokenCount: undefined }), usageG({ serviceTier: 'flex' }),
    usageG({ totalTokenCount: 160, toolUsePromptTokenCount: 10 }),
    usageG({ promptTokensDetails: [{ modality: 'AUDIO', tokenCount: 100 }] }),
    usageG({ promptTokensDetails: [{ modality: 'TEXT', tokenCount: 99 }] }),
    o({ model: undefined }), o({ output: [message, { type: 'web_search_call', status: 'completed' }] }),
    o({ usage: { ...usage, output_tokens_details: { audio_tokens: 1 } } }),
    measureAttempt({ ...openai, modality: 'audio' }, { ...rate, modality: 'audio' }),
  ]) {
    assert.equal(attempt.estimatedCostNanoUsd, null);
    assert.equal(attempt.costVersion, null);
    assert.ok(attempt.costUnavailable);
  }
});

test('IA.2A.2A · server and comparator use the same dated policy without logging private response data', async t => {
  const environment = { AI_TEXT_DAILY_LIMIT: '4', AI_AUDIO_DAILY_LIMIT: '4', AI_IMAGE_DAILY_LIMIT: '4',
    SUPABASE_AI_SECRET_KEY: 'sb_secret_synthetic' };
  const before = Object.fromEntries(Object.keys(environment).map(k => [k, process.env[k]]));
  Object.assign(process.env, environment);
  t.after(() => {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const events = [];
  let current;
  t.mock.method(Date, 'now', () => Date.parse(current.date));
  t.mock.method(console, 'info', line => events.push(JSON.parse(line)));
  t.mock.method(globalThis, 'fetch', async input => {
    if (input.endsWith('/rest/v1/rpc/reserve_ai_quota')) return Response.json({ allowed: true, retry_after_seconds: 1 });
    assert.equal(input, 'offline');
    return Response.json(current.response, { status: current.status });
  });
  for (const variant of [{}, { modality: 'image' }, { modality: 'audio' }, { date: '2027-01-01' },
    { response: { ...gemini.response, modelVersion: 'different' } }, { response: { ...gemini.response, modelVersion: undefined } },
    { response: { ...gemini.response, candidates: [{ finishReason: 'STOP',
      content: { parts: [{ text: 'PRIVATE FIXTURE' }, { functionCall: { name: 'tool' } }] } }] } },
    { response: { ...gemini.response, usageMetadata: { ...gemini.response.usageMetadata, totalTokenCount: undefined } } },
    { response: { ...gemini.response, usageMetadata: { ...gemini.response.usageMetadata, totalTokenCount: 151 } } }]) {
    current = { ...gemini, ...variant };
    const state = { startedAt: Date.now(), providerCalls: 0, model: current.model, modality: current.modality,
      promptTokens: null, outputTokens: null, totalTokens: null, usageReportedCalls: 0 };
    await fetchGemini('fixture', current.modality, state, 'offline', {});
    logAIRequest(state, new Response());
    const expected = measureAttempt(current);
    const event = events.at(-1);
    for (const key of ['requestedModel', 'effectiveModel', 'costUnavailable', 'estimatedCostNanoUsd', 'costVersion', 'date', 'modality'])
      assert.equal(event.providerAttempts[0][key], expected[key], key);
    assert.equal(event.estimatedCostNanoUsd, expected.estimatedCostNanoUsd);
    if (expected.tools) {
      assert.equal(expected.outcome, 'invalid');
      assert.equal(event.providerAttempts[0].costUnavailable, 'unsupported_tools');
    }
    assert.equal(event.providerRetries, 0);
    assert.equal(event.tokenCoverage, expected.tokensReconciled ? 'complete' : 'unavailable');
    assert.equal(event.pricedAttempts, expected.estimatedCostNanoUsd === null ? 0 : 1);
  }
  // A failed HTTP attempt has no trusted response metadata. Keep the error
  // and the first known amount, without assuming either a refund or a retry charge.
  current = gemini;
  const state = { startedAt: Date.now(), providerCalls: 0, model: current.model, modality: 'text',
    promptTokens: null, outputTokens: null, totalTokens: null, usageReportedCalls: 0, commercial: 'released' };
  await fetchGemini('fixture', current.modality, state, 'offline', {});
  current = { ...gemini, status: 503 };
  await assert.rejects(fetchGemini('fixture', current.modality, state, 'offline', {}), { code: 'provider_unavailable' });
  logAIRequest(state, new Response(null, { status: 503 }), 'provider_unavailable');
  const failure = events.at(-1);
  assert.equal(failure.providerCalls, 2);
  assert.equal(failure.providerRetries, 1);
  assert.equal(failure.providerAttempts[1].status, 503);
  assert.equal(failure.providerAttempts[1].outcome, 'http_error');
  assert.equal(failure.error, 'provider_unavailable');
  assert.equal(failure.usableResult, false);
  assert.equal(failure.commercialConsumption, 'released');
  assert.equal(failure.estimatedCostNanoUsd, null);
  assert.equal(failure.partialCostNanoUsd, 146900);
  assert.equal(failure.tokenCoverage, 'partial');
  assert.doesNotMatch(JSON.stringify(events), /PRIVATE FIXTURE|sb_secret_synthetic/);
});

test('IA.2A.2A · independent synthetic manifest of 62 cases × 3 rounds yields 186 complete pairs', () => {
  // Same shape as IA.2A, without access to the private stimuli or the blind reserve.
  const plan = { repetitions: 3, cases: Array.from({ length: 62 }, (_, i) => ({
    id: 'T' + (i + 1), input_sha256: createHash('sha256').update('synthetic-input-' + i).digest('hex'),
    modality: ['image', 'text', 'audio'][i % 3],
  })) };
  const rows = plan.cases.flatMap(({ id, input_sha256, modality }) =>
    [1, 2, 3].flatMap(rep => [gemini, openai].map(base =>
      task(measureAttempt({ ...base, source: 'synthetic', modality }, rate), { id, input_sha256, rep, latencyMs: null }))));
  const report = compareTasks(rows.reverse(), plan);
  assert.equal(report.manifestVerified, true);
  assert.equal(report.source, 'synthetic');
  assert.equal(report.pairs, 186);
  assert.equal(report.quality.pairs, 186);
  for (const group of [report.openai, report.gemini]) {
    assert.equal(group.pricedAttempts, 0);
    assert.equal(group.totalNanoUsd, null);
    assert.equal(group.partialCostNanoUsd, null);
  }
  assert.throws(() => compareTasks(rows.slice(6), plan), /enabled set/);
  assert.throws(() => compareTasks(rows.filter(t => t.rep !== 3), plan), /repetitions/);
  const duplicate = { ...plan, cases: [plan.cases[1], ...plan.cases.slice(1)] };
  assert.throws(() => compareTasks(rows, duplicate), /duplicate/);
});
