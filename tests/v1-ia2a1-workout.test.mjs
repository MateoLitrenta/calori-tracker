import { test } from 'node:test';
import assert from 'node:assert/strict';
import chat from '../api/ai/chat.ts';
import { authorizedAIHandler } from './fixtures/ai-auth-mock.mjs';
import { AIRequestError } from '../src/services/aiTransport.ts';
import { estimateWorkout } from '../src/services/aiService.ts';
import { recordsCopy } from '../src/i18n/records.ts';

const input = { activity: 'Actividad', duration: 30, details: '', profile: { age: 30, sex: 'f', height: 170, weight: 75 } };
const insufficient = { error: 'Información insuficiente' };
const valid = { activity: 'Caminata', estimated: true, calories: 130, assumptions: [] };

function fixture(t) {
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'synthetic';
  t.after(() => {
    if (key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = key;
  });
  const api = authorizedAIHandler(chat);
  const trace = { results: [], logs: [], prompts: [], answer: insufficient };
  t.mock.method(console, 'info', line => trace.logs.push(JSON.parse(line)));
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === '/api/ai/chat') {
      const response = await api.fetch(new Request('http://localhost' + url, init));
      trace.results.push({ status: response.status, body: await response.clone().json() });
      return response;
    }
    assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com');
    trace.prompts.push(JSON.parse(init.body));
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(trace.answer) }] } }] });
  });
  return trace;
}

for (const language of ['es', 'en']) {
  test('IA.2A.1 · insufficient workout is a recoverable form state · ' + language, async t => {
    const trace = fixture(t);
    await assert.rejects(estimateWorkout(input, language),
      error => error instanceof AIRequestError && error.code === 'insufficient_activity' && error.status === 422);
    assert.deepEqual(trace.results, [{ status: 200, body: { status: 'insufficient_activity' } }]);
    assert.equal(trace.logs[0].category, 'insufficient_activity');
    assert.match(recordsCopy[language].estimate.insufficientActivity, language === 'es' ? /ejercicio.*intensidad/ : /exercise.*intensity/);
    const branches = trace.prompts[0].generationConfig.responseJsonSchema.anyOf;
    assert.deepEqual(branches.find(branch => branch.required.includes('error')).properties.error.enum, [insufficient.error]);
    assert.ok(branches.some(branch => branch.required.includes('activity') && branch.required.includes('calories')));
    trace.answer = valid;
    assert.deepEqual(await estimateWorkout({ ...input, activity: 'Caminata', details: 'Suave' }, language), valid);
    assert.equal(trace.prompts.length, 2);
  });
}

test('IA.2A.1 · mixed success, unrelated error and malformed abstention are never estimates', async t => {
  const trace = fixture(t);
  for (trace.answer of [{ ...insufficient, ...valid }, { ...insufficient, actions: [] }, { error: 'unknown' }, {}]) {
    await assert.rejects(estimateWorkout(input));
    assert.equal(trace.results.at(-1).status, 502);
    assert.equal(trace.results.at(-1).body.calories, undefined);
    assert.notEqual(trace.logs.at(-1).category, 'insufficient_activity');
  }
});
