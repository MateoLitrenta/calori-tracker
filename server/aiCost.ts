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

// Retain the difference between an absent counter and an impossible numeric
// value even after normalizing both to null. Never keep raw input values.
export function invalidCounters(...values: unknown[]) {
  return values.some(value => typeof value === 'number' && tokenCount(value) === null);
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

// Bound this reference card to the reviewed period. This is not a forecast
// of rates after December. Revalidation requires an explicit tariff review.
const geminiReferenceWindow = { from: '2026-12-04', through: '2026-12-31' };

export function validUsageDate(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function modelIdentifier(value: unknown): string | null {
  return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value) ? value : null;
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

// Retain only allowlisted kinds and token counts. A client attachment can be
// available without being sent, and sent media need not appear in usage.
type InputKind = 'text' | 'image' | 'audio' | 'other';

export function mediaKind(mime: unknown): InputKind {
  // Same normalization as parseMediaAttachment. Parameters and outer spaces
  // don't change a media type. Never retain a MIME string or a data URI.
  const type = typeof mime === 'string' ? mime.split(';', 1)[0].trim().toLowerCase() : '';
  const kind = /^(image|audio)\/[a-z0-9!#$&^_.+-]+$/.exec(type)?.[1];
  return kind === 'image' || kind === 'audio' ? kind : 'other';
}

export function attachmentKinds({ attachment, attachments }: { attachment?: unknown; attachments?: unknown }) {
  if (attachment === undefined && attachments === undefined) return null;
  const kinds = new Set<InputKind>();
  for (const item of [attachment, ...(Array.isArray(attachments) ? attachments : [])]) {
    const { kind, mimeType, mime_type } = typeof item === 'string' ? { kind: item } : record(item);
    if (kind === 'image' || kind === 'audio' || kind === 'other') kinds.add(kind);
    for (const mime of [mimeType, mime_type]) if (typeof mime === 'string') kinds.add(mediaKind(mime));
  }
  return [...kinds];
}

export function requestBody(request: unknown) {
  if (typeof request !== 'string') return record(request);
  try { return record(JSON.parse(request)); } catch { return {}; }
}

function sentGeminiKinds(request: unknown) {
  const { contents } = requestBody(request);
  // A photo in an earlier turn does not establish what the current turn sent.
  const { role, parts } = record(Array.isArray(contents) ? contents.at(-1) : contents);
  if ((role !== undefined && role !== 'user') || !Array.isArray(parts)) return null;
  const kinds = new Set<InputKind>();
  for (const part of parts) {
    const p = record(part);
    if (typeof p.text === 'string' && p.text.trim()) kinds.add('text');
    const media = record(p.inlineData ?? p.inline_data ?? p.fileData ?? p.file_data);
    const data = media.data ?? media.fileUri ?? media.file_uri;
    if (typeof data === 'string' && data.trim()) kinds.add(mediaKind(media.mimeType ?? media.mime_type));
  }
  return [...kinds];
}

// Only a reconciled prompt breakdown can establish absence by omission.
// Cache and candidate details describe different subsets of the exchange.
export function promptBreakdown(details: unknown, promptTokens: number | null) {
  if (!Array.isArray(details) || !details.length) return null;
  const tokens: Record<InputKind, number | null> = { text: null, image: null, audio: null, other: null };
  let subtotal = 0;
  let valid = true;
  let contradictory = false;
  for (const row of details) {
    const { modality, tokenCount: raw } = record(row);
    const n = tokenCount(raw);
    if (n === null) {
      // Missing or unreadable data cannot prove a class was absent. An
      // explicit negative, fractional or unsafe count cannot be a token count.
      if (typeof raw === 'number') contradictory = true;
      valid = false;
      continue;
    }
    // Even unclassified rows consume part of the same prompt budget.
    subtotal += n;
    if (!Number.isSafeInteger(subtotal) || (promptTokens !== null && subtotal > promptTokens)) contradictory = true;
    if (typeof modality !== 'string' || !['TEXT', 'IMAGE', 'AUDIO', 'VIDEO', 'DOCUMENT'].includes(modality)) {
      valid = false;
      continue;
    }
    const kind = modality === 'TEXT' ? 'text' : modality === 'IMAGE' ? 'image' : modality === 'AUDIO' ? 'audio' : 'other';
    const combined = (tokens[kind] ?? 0) + n;
    if (Number.isSafeInteger(combined)) tokens[kind] = combined;
  }
  return { ...tokens, complete: valid && !contradictory && subtotal === promptTokens,
    ...(contradictory ? { contradictory: true } : {}) };
}

function toolUse(response: Record<string, unknown>, usage: Record<string, unknown>) {
  if ((usage.toolUsePromptTokenCount !== undefined && usage.toolUsePromptTokenCount !== 0)
      || (Array.isArray(usage.toolUsePromptTokensDetails) && usage.toolUsePromptTokensDetails.length)
      || response.toolUse || response.toolConfig || (response.tools && !(Array.isArray(response.tools) && !response.tools.length))
      || response.groundingMetadata) return true;
  return Array.isArray(response.candidates) && response.candidates.some(item => {
    const c = record(item);
    const parts = record(c.content).parts;
    return c.groundingMetadata || c.urlContextMetadata || c.toolUse || (Array.isArray(parts) && parts.some(part =>
      ['functionCall', 'functionResponse', 'executableCode', 'codeExecutionResult', 'toolCall', 'toolResponse']
        .some(key => Object.hasOwn(record(part), key))));
  });
}

// When present, modality breakdowns must reconcile with the reported totals.
// An audio substream cannot be billed as text, even if a caller labels it text.
function coveredBreakdown(details: unknown, total: number | null, image: boolean) {
  if (details === undefined) return true;
  if (!Array.isArray(details)) return false;
  let subtotal = 0;
  for (const row of details) {
    const { modality, tokenCount: raw } = record(row);
    const n = tokenCount(raw);
    if (n === null || !(modality === 'TEXT' || (image && modality === 'IMAGE'))) return false;
    subtotal += n;
  }
  return subtotal === total;
}

// measureGeminiUsage performs token arithmetic only. Both telemetry and the
// offline comparator must pass the entire envelope through this pricing gate.
export function measureGeminiAttempt(input: {
  model: string; date: unknown; modality: string; response: unknown; source: 'captured' | 'synthetic';
  request?: unknown; attachment?: unknown; attachments?: unknown;
}) {
  const { model, date, modality, source } = input;
  const response = record(input.response);
  const usage = record(response.usageMetadata);
  const effectiveModel = modelIdentifier(response.modelVersion);
  const measurement = measureGeminiUsage(model, usage);
  const { promptTokens, cachedPromptTokens, outputTokens, totalTokens, thoughtsTokens } = measurement;
  const toolPromptTokens = usage.toolUsePromptTokenCount === undefined ? 0 : tokenCount(usage.toolUsePromptTokenCount);
  // Totals can reconcile even when the cache split required for pricing is absent.
  const tokensReconciled = promptTokens !== null && outputTokens !== null && totalTokens !== null
    && toolPromptTokens !== null && (usage.thoughtsTokenCount === undefined || thoughtsTokens !== null)
    && (usage.cachedContentTokenCount === undefined || (cachedPromptTokens !== null && cachedPromptTokens <= promptTokens))
    && totalTokens === promptTokens + outputTokens + (thoughtsTokens ?? 0) + toolPromptTokens;
  const image = modality === 'image';
  const tools = toolUse(response, usage);
  const validTier = (tier: unknown) => tier === undefined || (typeof tier === 'string' && tier.toLowerCase() === 'standard');
  function unavailable() {
    if (source !== 'captured') return 'synthetic';
    if (!effectiveModel) return 'missing_model';
    if (effectiveModel !== model) return 'model_mismatch';
    if (model !== geminiStandardRates.model) return 'missing_rate';
    if (!validUsageDate(date)) return 'invalid_date';
    if (date < geminiReferenceWindow.from || date > geminiReferenceWindow.through) return 'outside_rate_window';
    if (!image && modality !== 'text') return 'unsupported_modality';
    if (tools) return 'unsupported_tools';
    if (!validTier(response.serviceTier) || !validTier(usage.serviceTier)) return 'unsupported_tier';
    if (!tokensReconciled || measurement.estimatedCostNanoUsd === null || cachedPromptTokens === null
        || !coveredBreakdown(usage.promptTokensDetails, promptTokens, image)
        || !coveredBreakdown(usage.cacheTokensDetails, cachedPromptTokens, image)
        || !coveredBreakdown(usage.candidatesTokensDetails, outputTokens, false)) return 'incomplete_usage';
    return null;
  }
  const costUnavailable = unavailable();
  // Cache and candidate subtotals must fit their own budgets. Their presence
  // cannot establish that a particular input modality was actually processed.
  const invalid = invalidCounters(usage.promptTokenCount, usage.cachedContentTokenCount, usage.candidatesTokenCount,
    usage.thoughtsTokenCount, usage.totalTokenCount, usage.toolUsePromptTokenCount)
    || promptBreakdown(usage.cacheTokensDetails, cachedPromptTokens)?.contradictory
    || promptBreakdown(usage.candidatesTokensDetails, outputTokens)?.contradictory;
  return { ...measurement, requestedModel: modelIdentifier(model), effectiveModel, tools, tokensReconciled,
    inputEvidence: { sent: sentGeminiKinds(input.request), attachments: attachmentKinds(input),
      ...(invalid ? { invalidCounters: true } : {}),
      usage: promptBreakdown(usage.promptTokensDetails, promptTokens) },
    date: validUsageDate(date) ? date : null, modality, costUnavailable,
    ...(costUnavailable ? { estimatedCostNanoUsd: null, costVersion: null } : {}) };
}

export function partialAttemptCost(attempts: readonly { estimatedCostNanoUsd: number | null }[]) {
  const priced = attempts.filter(attempt => attempt.estimatedCostNanoUsd !== null);
  return priced.length ? totalAttemptCost(priced.length, priced) : null;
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
