import assert from 'node:assert/strict';
import test from 'node:test';
import { compareTasks, measureAttempt } from '../scripts/coach-intelligence/ia2a1.mjs';

// Fabricated envelopes exercise both provider formats without a transport.
const fixture = { id: 'M12', input_sha256: 'c'.repeat(64), modality: 'image' };
const plan = { cases: [fixture], repetitions: 1 };
const base = { source: 'synthetic', status: 200, date: '2026-12-16', modality: fixture.modality };
const model = 'gemini-3.5-flash-lite';
const rate = { provider: 'openai', model: 'fixture', tier: 'default', modality: 'image',
  version: 'fixture', from: '2026-12-01', through: '2026-12-31', input: 10, cached: 2, output: 20 };
const tokens = (modality, tokenCount) => ({ modality, tokenCount });
const gemini = (details, fields, usage) => measureAttempt({ ...base, provider: 'gemini', model, ...fields,
  response: { modelVersion: model, candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'fixture' }] } }],
    usageMetadata: { promptTokenCount: 100, cachedContentTokenCount: 10, candidatesTokenCount: 10,
      thoughtsTokenCount: 5, totalTokenCount: 115, promptTokensDetails: details, ...usage } } });
const openai = (details, fields, usage) => measureAttempt({ ...base, provider: 'openai', model: rate.model, ...fields,
  response: { status: 'completed', model: rate.model, service_tier: 'default',
    output: [{ type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'fixture' }] }],
    usage: { input_tokens: 100, input_tokens_details: { cached_tokens: 10, ...details }, output_tokens: 10,
      output_tokens_details: { reasoning_tokens: 5 }, total_tokens: 110, ...usage } } }, rate);
const task = (...attempts) => ({ ...fixture, rep: 1, usable: true, latencyMs: 90, attempts });
const pair = a => compareTasks([task(a), task(a.provider === 'gemini' ? openai() : gemini())], plan);
const image = tokens('IMAGE', 100);

function contradicts(a) {
  const report = pair(a);
  assert.equal(report.quality.pairs, 0);
  assert.equal(report.visualUsage[a.provider].contradictory, 1);
  assert.deepEqual(report.excluded[0].reasons[0].conflicts, ['usage']);
  assert.equal(report.gemini.attempts, 1);
  assert.equal(report.openai.attempts, 1);
}

test('IA.2A.3C.2 · overflows and impossible token splits exclude either arm, including repeated modalities', () => {
  for (const kind of ['text', 'image', 'audio']) {
    for (const n of [101, -1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      contradicts(gemini([tokens(kind.toUpperCase(), n)]));
      contradicts(openai({ [kind + '_tokens']: n }));
    }
  }
  for (const kind of ['IMAGE', 'TEXT', 'MODALITY_UNSPECIFIED']) {
    contradicts(gemini([tokens('IMAGE', 83), tokens(kind, 18)]));
  }
  contradicts(gemini([tokens('IMAGE', Number.MAX_SAFE_INTEGER), image]));
  contradicts(openai({ text_tokens: 18, image_tokens: 83 }));
  const reconciled = gemini([tokens('IMAGE', 83), tokens('IMAGE', 17)]);
  assert.equal(reconciled.inputEvidence.usage.image, 100);
  assert.equal(pair(reconciled).quality.pairs, 1);
});

test('IA.2A.3C.2 · imported evidence is rechecked against totals even without a contradiction flag', () => {
  const legacy = JSON.parse(JSON.stringify(gemini([tokens('IMAGE', 101)])));
  delete legacy.inputEvidence.usage.contradictory;
  assert.equal(legacy.inputEvidence.usage.image, 101);
  contradicts(legacy);
  legacy.inputEvidence.usage.image = 90;
  legacy.inputEvidence.usage.complete = true;
  contradicts(legacy);
  for (const attempt of [gemini([image], {}, { cachedContentTokenCount: 101 }),
    gemini([image], {}, { promptTokenCount: -1 }), openai({ image_tokens: 100 }, {}, { input_tokens: -1 }),
    gemini([image], {}, { cacheTokensDetails: [tokens('IMAGE', 11)] }),
    gemini([image], {}, { candidatesTokensDetails: [tokens('TEXT', 11)] }),
    gemini([image], {}, { totalTokenCount: 114 }), openai({ image_tokens: 100, cached_tokens: 101 }),
    openai({ image_tokens: 100 }, {}, { output_tokens_details: { reasoning_tokens: 11 } }),
    openai({ image_tokens: 100 }, {}, { total_tokens: 111 }),
    openai({ image_tokens: 101 }, {}, { input_tokens: undefined })]) contradicts(attempt);
});

test('IA.2A.3C.2 · missing, partial and positive usage remain distinct and cache is not counted twice', () => {
  for (const [a, bucket] of [
    [openai(), 'missing'], [gemini(), 'missing'],
    [openai({ text_tokens: 95 }), 'incomplete'], [gemini([tokens('TEXT', 95)]), 'incomplete'],
    [openai({ image_tokens: 90 }), 'image'], [gemini([tokens('IMAGE', 90)]), 'image'],
    [openai({ image_tokens: 100 }), 'image'], [gemini([image]), 'image'],
    [gemini([image], {}, { thoughtsTokenCount: undefined }), 'image'],
  ]) {
    const report = pair(a);
    assert.equal(report.quality.pairs, 1);
    assert.equal(report.visualUsage[a.provider][bucket], 1);
  }
});

test('IA.2A.3C.2 · normalize MIME at both boundaries and retain genuine media discrepancies', () => {
  const request = mimeType => ({ contents: [{ role: 'user', parts: [{ inlineData: { mimeType, data: 'PRIVATE' } }] }] });
  const data = mime => ({ input: [{ role: 'user', content: [
    { type: 'input_image', image_url: 'data:' + mime + ';base64,PRIVATE' },
  ] }] });
  for (const mimeType of ['image/jpeg', ' image/jpeg', ' IMaGe/PNG\t; charset=binary ', 'image/webp  ']) {
    const attachment = { kind: 'image', mimeType };
    for (const a of [gemini([image], { attachment, request: request(mimeType) }),
      openai({ image_tokens: 100 }, { attachment, request: data(mimeType) })]) {
      assert.deepEqual(a.inputEvidence.sent, ['image']);
      assert.deepEqual(a.inputEvidence.attachments, ['image']);
      assert.equal(pair(a).quality.pairs, 1);
      assert.doesNotMatch(JSON.stringify(a), /PRIVATE|charset|jpeg|webp/i);
    }
  }
  for (const mime of [' Audio/ogg ', 'application/pdf', 'image/', 'image/png/other']) {
    for (const a of [gemini([image], { request: request(mime) }), openai({ image_tokens: 100 }, { request: data(mime) })])
      assert.deepEqual(pair(a).excluded[0].reasons[0].conflicts, ['sent']);
    const attachment = { kind: 'image', mime_type: mime };
    assert.deepEqual(pair(gemini([image], { attachment })).excluded[0].reasons[0].conflicts, ['attachments']);
  }
});

test('IA.2A.3C.2 · excluding an impossible retry keeps measured latencies, failures, tokens and verifiable prices', () => {
  // Exercise the import/pricing policy with fabricated counters, never an API call.
  const fields = { source: 'captured' };
  const failed = gemini([tokens('IMAGE', 101)], { ...fields, status: 503 });
  const good = gemini([image], fields);
  const peer = openai({ image_tokens: 100 }, fields);
  const report = compareTasks([task(failed, good), task(peer)], plan);
  assert.equal(report.quality.pairs, 0);
  assert.equal(report.excluded[0].reasons[0].attempt, 1);
  assert.equal(report.gemini.attempts, 2);
  assert.equal(report.gemini.retries, 1);
  assert.deepEqual(report.gemini.outcomes, { http_error: 1, text: 1 });
  assert.equal(failed.promptTokens, 100);
  assert.equal(failed.inputEvidence.usage.image, 101);
  assert.equal(failed.estimatedCostNanoUsd, null);
  assert.equal(report.gemini.totalNanoUsd, null);
  assert.equal(report.gemini.partialCostNanoUsd, 90 * 300 + 10 * 30 + 15 * 2500);
  assert.equal(report.openai.totalNanoUsd, 90 * 10 + 10 * 2 + 10 * 20);
  for (const summary of [report.gemini, report.openai]) {
    assert.equal(summary.measuredLatencies, 1);
    assert.equal(summary.p95Ms, 90);
  }
});
