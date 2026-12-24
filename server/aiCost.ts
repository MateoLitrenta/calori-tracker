export const geminiCostVersion = 'gemini-developer-standard-2026-12-04-v1';

// USD per million tokens multiplied by 1,000 gives integer nanoUSD per token.
// https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite
export const geminiStandardRates = {
  model: 'gemini-3.5-flash-lite',
  promptNanoUsdPerToken: 300,
  cachedPromptNanoUsdPerToken: 30,
  outputNanoUsdPerToken: 2_500,
} as const;

export interface GeminiUsageMeasurement {
  promptTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  thoughtsTokens: number | null;
  cachedPromptTokens: number | null;
  estimatedCostNanoUsd: number | null;
  costVersion: typeof geminiCostVersion | null;
}

function tokenCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function measureGeminiUsage(model: string, usageMetadata: unknown): GeminiUsageMeasurement {
  const usage = usageMetadata && typeof usageMetadata === 'object' && !Array.isArray(usageMetadata)
    ? usageMetadata as Record<string, unknown> : {};
  const counts = [
    usage.promptTokenCount, usage.candidatesTokenCount, usage.totalTokenCount,
    usage.thoughtsTokenCount, usage.cachedContentTokenCount, usage.toolUsePromptTokenCount,
  ];
  const validated = counts.map(tokenCount);
  const [promptTokens, outputTokens, totalTokens, thoughtsTokens, cachedPromptTokens, toolPromptTokens] = validated;
  const standard = usage.serviceTier === undefined || (typeof usage.serviceTier === 'string'
    && ['standard', 'unspecified'].includes(usage.serviceTier.toLowerCase()));
  const result: GeminiUsageMeasurement = {
    promptTokens, outputTokens, totalTokens, thoughtsTokens, cachedPromptTokens,
    estimatedCostNanoUsd: null,
    costVersion: model === geminiStandardRates.model && standard ? geminiCostVersion : null,
  };
  if (!result.costVersion || promptTokens === null || counts.some((raw, index) => raw !== undefined && validated[index] === null)) return result;

  const cacheTokens = cachedPromptTokens ?? 0;
  if (cacheTokens > promptTokens) return result;

  const toolTokens = toolPromptTokens ?? 0;
  const knownOutput = (outputTokens ?? 0) + (thoughtsTokens ?? 0);
  const fullyReported = outputTokens !== null && thoughtsTokens !== null;
  // Gemini includes thoughts and tool-use input in its total. The difference
  // recovers billable output while preserving null for unreported subcounts.
  const billableOutput = totalTokens === null ? (fullyReported ? knownOutput : null)
    : totalTokens - promptTokens - toolTokens;
  if (billableOutput === null || billableOutput < knownOutput || (fullyReported && billableOutput !== knownOutput)) return result;

  const estimated = (promptTokens - cacheTokens + toolTokens) * geminiStandardRates.promptNanoUsdPerToken
    + cacheTokens * geminiStandardRates.cachedPromptNanoUsdPerToken
    + billableOutput * geminiStandardRates.outputNanoUsdPerToken;
  if (Number.isSafeInteger(estimated)) result.estimatedCostNanoUsd = estimated;
  return result;
}

// Count attempts, including failed ones. A missing price is never a free retry.
// Use integer nanoUSD until display. An entirely local turn has no provider cost.
export function totalAttemptCost(calls: number, attempts: readonly { estimatedCostNanoUsd: number | null }[]) {
  if (attempts.length !== calls) return null;
  let total = 0;
  for (const attempt of attempts) {
    const value = tokenCount(attempt.estimatedCostNanoUsd);
    if (value === null || !Number.isSafeInteger(total + value)) return null;
    total += value;
  }
  return total;
}
