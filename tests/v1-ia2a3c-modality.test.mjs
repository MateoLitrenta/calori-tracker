import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareTasks, measureAttempt } from '../scripts/coach-intelligence/ia2a1.mjs';
import { fetchGemini, logAIRequest } from '../server/aiSecurity.ts';
import { inMobileStaging } from '../server/mobileStagingContext.ts';

// In-memory input and usage only. No provider adapter or recorded user data.
const model = 'gemini-3.5-flash-lite';
const fixture = { id: 'M01', input_sha256: 'b'.repeat(64), modality: 'image' };
const base = { source: 'synthetic', date: '2026-12-16', status: 200, modality: fixture.modality };
const text = { text: 'PRIVATE_TEXT' };
const image = { inlineData: { mimeType: 'image/jpeg', data: 'PRIVATE_BYTES' } };
const request = (...parts) => ({ contents: [{ role: 'user', parts }] });
const tokens = (modality, tokenCount) => ({ modality, tokenCount });
const onlyText = [tokens('TEXT', 100)];
const onlyAudio = [tokens('AUDIO', 100)];
const visual = [tokens('TEXT', 40), tokens('IMAGE', 60)];
const response = promptTokensDetails => ({
  modelVersion: model, candidates: [{ finishReason: 'STOP', content: { parts: [text] } }],
  usageMetadata: { promptTokenCount: 100, cachedContentTokenCount: 20, candidatesTokenCount: 10,
    thoughtsTokenCount: 5, totalTokenCount: 115, promptTokensDetails,
    cacheTokensDetails: [tokens('TEXT', 20)], candidatesTokensDetails: [tokens('TEXT', 10)] },
});
const gemini = (details, fields) => measureAttempt({ ...base, provider: 'gemini', model, response: response(details), ...fields });
const openai = (details, fields) => measureAttempt({ ...base, provider: 'openai', model: 'fixture', ...fields,
  response: { model: 'fixture', status: 'completed', usage: { input_tokens: 100, input_tokens_details: details },
    output: [{ role: 'assistant', type: 'message', status: 'completed', content: [{ type: 'output_text', ...text }] }] } });
const task = (attempts, rep = 1) => ({ id: fixture.id, input_sha256: fixture.input_sha256, attempts, rep,
  usable: true, latencyMs: null });
const compare = (g, o = openai()) => compareTasks([task([g]), task([o])], { cases: [fixture], repetitions: 1 });

test('IA.2A.3C · positive image usage is distinct from text, audio and zero image tokens', () => {
  for (const details of [onlyText, onlyAudio, [...onlyText, tokens('IMAGE', 0)], [tokens('IMAGE', 70), tokens('AUDIO', 30)]]) {
    const g = gemini(details, { request: request(text, image), attachment: { kind: 'image' } });
    assert.equal(g.modality, 'image');
    assert.equal(g.inputEvidence.usage.complete, true);
    assert.equal(g.promptTokens, 100);
    assert.equal(g.totalTokens, 115);
    assert.equal(g.costUnavailable, 'synthetic');
    const report = compare(g);
    assert.deepEqual(report.quality, { pairs: 0, geminiUseful: 0, openaiUseful: 0 });
    assert.deepEqual(report.excluded, [{ key: 'M01/1', reasons: [
      { provider: 'gemini', attempt: 1, reason: 'modality_mismatch', modality: 'image', conflicts: ['usage'] },
    ] }]);
    assert.equal(report.gemini.attempts, 1);
    assert.equal(report.openai.attempts, 1);
  }
  const covered = gemini([tokens('TEXT', 40), tokens('IMAGE', 25), tokens('IMAGE', 35)]);
  assert.deepEqual(covered.inputEvidence.usage, { text: 40, image: 60, audio: null, other: null, complete: true });
  assert.equal(compare(covered).quality.pairs, 1);
});

test('IA.2A.3C · missing or partial prompt detail cannot establish text-only use from cache, output or residual tokens', () => {
  for (const details of [undefined, null, []]) {
    const g = gemini(details);
    assert.deepEqual(g.inputEvidence, { sent: null, attachments: null, usage: null });
    const report = compare(g);
    assert.equal(report.quality.pairs, 1);
    assert.equal(report.visualUsage.gemini.missing, 1);
  }
  // IA.2A.3C.2 · a subtotal above the entire prompt is impossible, not partial.
  const overflow = gemini([tokens('TEXT', 101)]);
  assert.equal(overflow.inputEvidence.usage.complete, false);
  const excluded = compare(overflow);
  assert.equal(excluded.quality.pairs, 0);
  assert.equal(excluded.visualUsage.gemini.contradictory, 1);
  assert.equal(excluded.gemini.attempts, 1);
  assert.equal(excluded.openai.attempts, 1);
  for (const details of [[tokens('TEXT', 90)], [tokens('TEXT', '100')],
    [tokens('MODALITY_UNSPECIFIED', 100)], [null]]) {
    const g = gemini(details);
    assert.equal(g.inputEvidence.usage.complete, false);
    const report = compare(g);
    assert.equal(report.quality.pairs, 1);
    assert.equal(report.visualUsage.gemini.incomplete, 1);
  }
  const legacy = gemini();
  delete legacy.inputEvidence;
  assert.equal(compare(legacy).quality.pairs, 1);
  assert.throws(() => compare({ ...legacy, inputEvidence: { sent: 'image' } }), /attempt sequence/);
});

test('IA.2A.3C · neither an available file nor a prior photo proves delivery in the current turn', () => {
  const attachment = { kind: 'image', ...image.inlineData };
  for (const payload of [request(text), request(text, { inlineData: { mimeType: 'image/png', data: ' ' } }),
    { contents: [...request(image).contents, { role: 'model', parts: [text] }, ...request(text).contents] }]) {
    const g = gemini(undefined, { attachment, request: payload });
    assert.deepEqual(g.inputEvidence, { sent: ['text'], attachments: ['image'], usage: null });
    assert.deepEqual(compare(g).excluded[0].reasons[0].conflicts, ['sent']);
  }
  const g = gemini(onlyText, { request: request(text), attachments: [{ kind: 'audio' }] });
  assert.deepEqual(compare(g).excluded[0].reasons[0].conflicts, ['sent', 'attachments', 'usage']);
  const wrongMime = gemini(visual, { request: request(text, image), attachment: { kind: 'image', mimeType: 'audio/ogg' } });
  assert.deepEqual(wrongMime.inputEvidence.attachments, ['image', 'audio']);
  assert.deepEqual(compare(wrongMime).excluded[0].reasons[0].conflicts, ['attachments']);
  const sent = gemini(undefined, { request: JSON.stringify(request(text, image)), attachment });
  assert.deepEqual(sent.inputEvidence.sent, ['text', 'image']);
  assert.equal(compare(sent).quality.pairs, 1);
  assert.doesNotMatch(JSON.stringify(sent), /PRIVATE_|jpeg/);
});

test('IA.2A.3C · contradictory evidence in either arm excludes the pair even when a response is useful', () => {
  const imageInput = { input: [{ role: 'user', content: [{ type: 'input_image', file_id: 'PRIVATE_ID' }] }] };
  const o = openai({ cached_tokens: 10 }, { request: imageInput });
  assert.equal(o.inputEvidence.usage, null);
  assert.deepEqual(o.inputEvidence.sent, ['image']);
  assert.doesNotMatch(JSON.stringify(o), /PRIVATE_/);
  assert.equal(compare(gemini(visual), o).quality.pairs, 1);
  for (const peer of [openai({ audio_tokens: 50 }), openai({ image_tokens: 0 }), openai({}, { request: { input: 'text' } })]) {
    const report = compare(gemini(visual), peer);
    assert.equal(report.excluded[0].reasons[0].provider, 'openai');
    assert.equal(report.quality.pairs, 0);
  }
});

test('IA.2A.3C · an excluded retry keeps known amounts and counts, including failed and unpriced attempts', () => {
  // Exercise the import arithmetic using fabricated counters and a fixed historical date.
  const imported = { source: 'captured' };
  const failed = gemini(onlyText, { ...imported, status: 503 });
  const audio = gemini(onlyAudio, imported);
  const good = gemini(visual, imported);
  const peer = openai(undefined, imported);
  const price = 80 * 300 + 20 * 30 + 15 * 2500;
  assert.equal(failed.estimatedCostNanoUsd, price);
  assert.equal(audio.estimatedCostNanoUsd, null);
  assert.equal(audio.inputEvidence.usage.audio, 100);
  assert.equal(audio.totalTokens, 115);
  const report = compareTasks([task([failed, good]), task([peer]), task([audio], 2), task([peer], 2),
    task([good], 3), task([peer], 3)], { cases: [fixture], repetitions: 3 });
  assert.equal(report.pairs, 3);
  assert.deepEqual(report.visualUsage.gemini, { image: 2, contradictory: 2, incomplete: 0, missing: 0 });
  assert.deepEqual(report.visualUsage.openai, { image: 0, contradictory: 0, incomplete: 0, missing: 3 });
  assert.deepEqual(report.excluded.map(e => [e.key, e.reasons[0].attempt]), [['M01/1', 1], ['M01/2', 1]]);
  assert.deepEqual(report.quality, { pairs: 1, geminiUseful: 1, openaiUseful: 1 });
  assert.deepEqual(report.gemini.outcomes, { http_error: 1, text: 3 });
  assert.equal(report.gemini.attempts, 4);
  assert.equal(report.gemini.retries, 1);
  assert.equal(report.gemini.pricedAttempts, 3);
  assert.equal(report.gemini.partialCostNanoUsd, 3 * price);
  assert.equal(report.gemini.totalNanoUsd, null);
  assert.equal(report.gemini.nanoUsdPerUseful, null);
});

test('IA.2A.3C · telemetry observes the actual body in memory without storing prompts, bytes or secrets', async t => {
  const events = [];
  t.mock.method(console, 'info', event => events.push(JSON.parse(event)));
  const context = { dailyLimits: { image: 1 }, serviceKey: 'sb_secret_PRIVATE_KEY', supabaseUrl: 'offline',
    fetch: async url => {
      if (url === 'offline/rest/v1/rpc/reserve_ai_quota') return Response.json({ allowed: true, retry_after_seconds: 1 });
      assert.equal(url, 'offline');
      return Response.json(response(onlyText));
    } };
  const state = { startedAt: Date.now(), model, modality: 'image', providerCalls: 0, usageReportedCalls: 0 };
  const body = JSON.stringify(request(text, image));
  await inMobileStaging(context, async () => {
    await fetchGemini('PRIVATE_USER', 'image', state, 'offline', { body });
    logAIRequest(state, new Response());
  });
  const attempt = events[0].providerAttempts[0];
  assert.equal(attempt.modality, 'image');
  assert.deepEqual(attempt.inputEvidence, gemini(onlyText, { request: body }).inputEvidence);
  assert.deepEqual(attempt.inputEvidence.sent, ['text', 'image']);
  assert.equal(attempt.inputEvidence.usage.text, 100);
  assert.equal(attempt.estimatedCostNanoUsd, null);
  assert.doesNotMatch(JSON.stringify([state, events]), /PRIVATE_|jpeg/);
});

test('IA.2A.3C · the API records the original attachment independently of the outgoing body and provider usage', async t => {
  const { default: chat } = await import('../api/ai/chat.ts');
  const { authorizedAIHandler } = await import('./fixtures/ai-auth-mock.mjs');
  const events = [];
  const old = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'PRIVATE_TEST';
  t.after(() => { if (old === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = old; });
  t.mock.method(console, 'info', event => events.push(JSON.parse(event)));
  t.mock.method(globalThis, 'fetch', async () => {
    const result = response(onlyText);
    result.candidates[0].content.parts = [{ text: JSON.stringify({ error: 'Información insuficiente' }) }];
    return Response.json(result);
  });
  const body = { mode: 'estimate', estimateType: 'meal', text: 'PRIVATE_MEAL',
    attachment: { kind: 'image', mimeType: 'image/jpeg', data: 'YWJj' } };
  const result = await authorizedAIHandler(chat).fetch(new Request('http://localhost/api/ai/chat', {
    method: 'POST', body: JSON.stringify(body) }));
  assert.equal(result.status, 200);
  const attempt = events.at(-1).providerAttempts[0];
  assert.equal(attempt.modality, 'image');
  assert.deepEqual(attempt.inputEvidence.attachments, ['image']);
  assert.deepEqual(attempt.inputEvidence.sent, ['text', 'image']);
  assert.equal(attempt.inputEvidence.usage.text, 100);
  assert.equal(attempt.inputEvidence.usage.image, null);
  assert.doesNotMatch(JSON.stringify(events), /PRIVATE_|jpeg|YWJj/);
});
