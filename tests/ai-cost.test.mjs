import assert from 'node:assert/strict';
import test from 'node:test';
import { geminiCostVersion, measureGeminiUsage } from '../server/aiCost.ts';

const model = 'gemini-3.5-flash-lite';
const complete = {
  promptTokenCount: 1000,
  cachedContentTokenCount: 200,
  candidatesTokenCount: 200,
  thoughtsTokenCount: 50,
  totalTokenCount: 1250,
};

test('charges cached input at its discounted rate and candidates and thoughts once', () => {
  assert.deepEqual(measureGeminiUsage(model, complete), {
    promptTokens: 1000,
    outputTokens: 200,
    thoughtsTokens: 50,
    totalTokens: 1250,
    cachedPromptTokens: 200,
    estimatedCostNanoUsd: 871_000,
    costVersion: geminiCostVersion,
  });
  assert.equal(measureGeminiUsage(model, {
    ...complete, toolUsePromptTokenCount: 20, totalTokenCount: 1270,
  }).estimatedCostNanoUsd, 877_000);
});

test('uses a coherent total to price output with an unreported subcount', () => {
  const unknownThoughts = measureGeminiUsage(model, { ...complete, thoughtsTokenCount: undefined });
  const unknownCandidates = measureGeminiUsage(model, { ...complete, candidatesTokenCount: undefined });
  assert.equal(unknownThoughts.thoughtsTokens, null);
  assert.equal(unknownCandidates.outputTokens, null);
  assert.equal(unknownThoughts.estimatedCostNanoUsd, 871_000);
  assert.equal(unknownCandidates.estimatedCostNanoUsd, 871_000);
});

test('uses both output subcounts without a total and prices unreported cache as uncached', () => {
  const measurement = measureGeminiUsage(model, {
    promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 5,
  });
  assert.equal(measurement.totalTokens, null);
  assert.equal(measurement.cachedPromptTokens, null);
  assert.equal(measurement.estimatedCostNanoUsd, 92_500);
  assert.equal(measureGeminiUsage(model, {
    promptTokenCount: 0, candidatesTokenCount: 0, thoughtsTokenCount: 0, totalTokenCount: 0,
  }).estimatedCostNanoUsd, 0);
});

test('leaves cost unavailable when counts are insufficient, malformed, inconsistent or unsafe to store', () => {
  for (const usage of [
    undefined, [], { totalTokenCount: 1250 }, { promptTokenCount: 100, candidatesTokenCount: 20 },
    { ...complete, cachedContentTokenCount: 1001 }, { ...complete, totalTokenCount: 1249 },
    { ...complete, totalTokenCount: 1251 }, { ...complete, thoughtsTokenCount: null },
    { ...complete, thoughtsTokenCount: -1 }, { ...complete, promptTokenCount: 2.5 },
    { ...complete, cachedContentTokenCount: '200' }, { ...complete, totalTokenCount: Infinity },
    { ...complete, promptTokenCount: Number.MAX_SAFE_INTEGER, totalTokenCount: undefined },
  ]) assert.equal(measureGeminiUsage(model, usage).estimatedCostNanoUsd, null);
});

test('preserves actual counts without inventing prices for another model or service tier', () => {
  for (const measurement of [
    measureGeminiUsage('gemini-2.5-flash', complete),
    measureGeminiUsage(model, { ...complete, serviceTier: 'flex' }),
    measureGeminiUsage(model, { ...complete, serviceTier: 'priority' }),
  ]) {
    assert.equal(measurement.thoughtsTokens, 50);
    assert.equal(measurement.costVersion, null);
    assert.equal(measurement.estimatedCostNanoUsd, null);
  }
  assert.equal(measureGeminiUsage(model, { ...complete, serviceTier: 'standard' }).estimatedCostNanoUsd, 871_000);
});
