// Offline boundary for the IA.2A lab. No keys, network, model selection, prompts or write tools.
// Only the lab consumes this module. The private application continues to use its Gemini contract.
import { measureGeminiAttempt, modelIdentifier, partialAttemptCost, totalAttemptCost, validUsageDate } from '../../server/aiCost.ts';

const count = n => Number.isSafeInteger(n) && n >= 0;
const validModality = s => ['text', 'image', 'audio'].includes(s);
const validStatus = s => s === null || Number.isInteger(s) && s >= 100 && s <= 599;
const unknown = { estimatedCostNanoUsd: null, costVersion: null };

// Responses totals already include cache and reasoning. Tool services and
// secondary streams can add charges outside the supplied rate card.
function responsesUsage({ model, date, modality, response, source }, rate) {
  const u = response?.usage;
  const prompt = u?.input_tokens, output = u?.output_tokens, cached = u?.input_tokens_details?.cached_tokens;
  const thoughts = u?.output_tokens_details?.reasoning_tokens;
  const effectiveModel = modelIdentifier(response?.model);
  const tools = Boolean(response?.tool_usage || response?.tools?.length ||
    (Array.isArray(response?.output) && response.output.some(item =>
      !['reasoning', 'message'].includes(item?.type) || (Array.isArray(item?.content)
        && item.content.some(p => !['output_text', 'refusal', 'reasoning_text'].includes(p?.type))))));
  const metrics = {
    promptTokens: count(prompt) ? prompt : null, outputTokens: count(output) ? output : null,
    totalTokens: count(u?.total_tokens) ? u.total_tokens : null,
    cachedPromptTokens: count(cached) ? cached : null, thoughtsTokens: count(thoughts) ? thoughts : null,
    requestedModel: model, effectiveModel, tools, date: validUsageDate(date) ? date : null, modality, ...unknown,
  };
  const unavailable = reason => ({ ...metrics, costUnavailable: reason });
  if (source !== 'captured') return unavailable('synthetic');
  if (!effectiveModel) return unavailable('missing_model');
  if (effectiveModel !== model) return unavailable('model_mismatch');
  if (!validUsageDate(date)) return unavailable('invalid_date');
  if (tools) return unavailable('unsupported_tools');
  if (!['text', 'image'].includes(modality) || [u?.input_tokens_details, u?.output_tokens_details]
    .some(details => details?.audio_tokens !== undefined && details.audio_tokens !== 0)) return unavailable('unsupported_modality');
  if (response.service_tier !== 'default') return unavailable('unsupported_tier');
  if (!rate || rate.provider !== 'openai' || rate.model !== effectiveModel || rate.tier !== response.service_tier
      || rate.modality !== modality || typeof rate.version !== 'string' || !rate.version.trim()
      || ![rate.from, rate.through].every(validUsageDate) || ![rate.input, rate.cached, rate.output].every(count))
    return unavailable('missing_rate');
  if (date < rate.from || date > rate.through) return unavailable('outside_rate_window');
  if (![prompt, output, cached, u?.total_tokens].every(count) || cached > prompt || prompt + output !== u.total_tokens
      || (thoughts !== undefined && (!count(thoughts) || thoughts > output))) return unavailable('incomplete_usage');
  const value = (prompt - cached) * rate.input + cached * rate.cached + output * rate.output;
  return count(value) ? { ...metrics, costVersion: rate.version, estimatedCostNanoUsd: value, costUnavailable: null }
    : unavailable('overflow');
}

// The lab's contract.py checks unique JSON keys, domain fields and types separately.
// A complete text envelope is not a validated proposal or proof of persistence.
function envelope(provider, body) {
  if (!body || body.error) return 'invalid';
  if (provider === 'gemini') {
    if (body.promptFeedback?.blockReason) return 'refused';
    if (!Array.isArray(body.candidates) || body.candidates.length !== 1) return 'invalid';
    const c = body.candidates[0];
    if (c?.finishReason === 'MAX_TOKENS') return 'incomplete';
    if (['SAFETY', 'BLOCKLIST', 'PROHIBITED_CONTENT'].includes(c?.finishReason)) return 'refused';
    const parts = c?.content?.parts;
    if (c?.finishReason !== 'STOP' || !Array.isArray(parts) ||
        parts.some(p => typeof p?.text !== 'string' || p.functionCall || p.executableCode || p.inlineData)) return 'invalid';
    return parts.some(p => p.thought !== true && p.text.trim()) ? 'text' : 'invalid';
  }
  if (body.status === 'incomplete') return 'incomplete';
  if (body.status !== 'completed' || body.incomplete_details || !Array.isArray(body.output)) return 'invalid';
  const messages = body.output.filter(item => item?.type !== 'reasoning');
  const message = messages[0], parts = message?.content;
  if (messages.length !== 1 || message?.type !== 'message' || message.role !== 'assistant' ||
      message.status !== 'completed' || !Array.isArray(parts)) return 'invalid';
  if (parts.some(p => p?.type === 'refusal')) return 'refused';
  return parts.length && parts.every(p => p?.type === 'output_text' && typeof p.text === 'string') &&
    parts.some(p => p.text.trim()) ? 'text' : 'invalid';
}

export function measureAttempt(row, rate) {
  const { provider, source, model, response, status, modality } = row;
  if (!['openai', 'gemini'].includes(provider) || !['synthetic', 'captured'].includes(source)
      || !validModality(modality) || !modelIdentifier(model) || !validStatus(status)) throw Error('Invalid attempt');
  const usage = provider === 'gemini' ? measureGeminiAttempt(row) : responsesUsage(row, rate);
  let outcome = status === null ? 'transport_error' : status < 200 || status >= 300 ? 'http_error' : envelope(provider, response);
  if (outcome === 'text' && usage.tools) outcome = 'invalid';
  return { provider, source, model, status, outcome, ...usage,
    ...(status === null ? { ...unknown, costUnavailable: 'transport_error' } : {}) };
}

function summarize(rows) {
  const attempts = rows.flatMap(r => r.attempts);
  const useful = rows.filter(r => r.usable).length;
  const total = totalAttemptCost(attempts.length, attempts);
  const latencies = rows.map(r => r.latencyMs).filter(count).sort((a,b) => a - b);
  const half = Math.floor(latencies.length / 2);
  const outcomes = {}, commercial = {}, unpriced = {};
  const add = (counts, key) => { counts[key] = (counts[key] ?? 0) + 1; };
  for (const row of rows) add(commercial, row.commercialConsumption ?? 'unknown');
  for (const attempt of attempts) {
    add(outcomes, attempt.outcome);
    if (attempt.estimatedCostNanoUsd === null) add(unpriced, attempt.costUnavailable);
  }
  return {
    tasks: rows.length, useful, attempts: attempts.length, retries: attempts.length - rows.length,
    requestedModel: attempts[0].model, effectiveModels: [...new Set(attempts.map(a => a.effectiveModel))],
    outcomes, unpriced, commercial, partialCostNanoUsd: partialAttemptCost(attempts),
    pricedAttempts: attempts.filter(a => a.estimatedCostNanoUsd !== null).length,
    totalNanoUsd: total, nanoUsdPerUseful: total === null || !useful ? null : total / useful,
    measuredLatencies: latencies.length,
    p50Ms: !latencies.length ? null : latencies.length % 2 ? latencies[half] : (latencies[half-1]+latencies[half])/2,
    p95Ms: latencies[Math.ceil(0.95 * latencies.length) - 1] ?? null,
  };
}

const validId = id => typeof id === 'string' && /^[A-Z]\d+$/.test(id);
const validHash = hash => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash);
const settlements = new Set(['consumed','released','uncertain','reserved','continuation','legacy_or_local','unknown']);
const outcomes = new Set(['text','refused','invalid','incomplete','http_error','transport_error']);

const unavailableReasons = new Set(['synthetic', 'transport_error', 'missing_model', 'model_mismatch', 'missing_rate',
  'invalid_date', 'outside_rate_window', 'unsupported_modality', 'unsupported_tools', 'unsupported_tier',
  'incomplete_usage', 'overflow']);

function validAttempt(a) {
  if (!a || !validStatus(a.status) || !outcomes.has(a.outcome)
      || (a.effectiveModel !== null && !modelIdentifier(a.effectiveModel))
      || (a.status === null) !== (a.outcome === 'transport_error')
      || (a.status !== null && (a.status < 200 || a.status >= 300)) !== (a.outcome === 'http_error')) return false;
  if (a.estimatedCostNanoUsd === null) return unavailableReasons.has(a.costUnavailable) && a.costVersion === null;
  return count(a.estimatedCostNanoUsd) && typeof a.costVersion === 'string' && a.costVersion.trim().length > 0
    && a.costUnavailable === null && validUsageDate(a.date) && a.tools === false && a.source === 'captured'
    && a.effectiveModel === a.model && a.modality !== 'audio' && a.status !== null
    && [a.promptTokens, a.outputTokens, a.totalTokens, a.cachedPromptTokens].every(count)
    && a.cachedPromptTokens <= a.promptTokens && (a.thoughtsTokens === null || count(a.thoughtsTokens))
    && a.totalTokens === a.promptTokens + a.outputTokens + (a.provider === 'gemini' ? a.thoughtsTokens ?? 0 : 0);
}

function validateSequence(attempts, usable) {
  const { provider, model, modality, source } = attempts[0] ?? {};
  if (!['gemini', 'openai'].includes(provider) || !['captured', 'synthetic'].includes(source)
      || !modelIdentifier(model) || !validModality(modality)
      || Array.from(attempts).some(a => !validAttempt(a) || a.model !== model || a.requestedModel !== model
        || a.provider !== provider || a.modality !== modality || a.source !== source)
      || (usable && attempts.at(-1).outcome !== 'text')) throw Error('Invalid attempt sequence');
}

// The independent manifest contains only enabled IDs, neutral hashes and
// modalities. Without it an exploratory cost ledger cannot certify coverage.
function checkCoverage(cases, plan) {
  const reps = plan === undefined ? cases.values().next().value.rounds.size : plan?.repetitions;
  if (!count(reps) || !reps || [...cases.values()].some(c =>
    c.rounds.size !== reps || [...c.rounds].some(rep => rep > reps))) throw Error('Incomplete repetitions');
  if (plan === undefined) return;
  if (!Array.isArray(plan.cases) || plan.cases.length !== cases.size) throw Error('Incomplete enabled set');
  const seen = new Set();
  for (const { id, input_sha256, modality } of plan.cases) {
    const entry = cases.get(id);
    if (!entry || seen.has(id) || entry.hash !== input_sha256 || entry.modality !== modality)
      throw Error('Unexpected, duplicate or changed enabled case');
    seen.add(id);
  }
}

// Economic totals include failures and excluded pairs. A mismatch in either
// arm (including a retry) excludes BOTH arms of that round from quality.
export function compareTasks(tasks, plan) {
  if (!Array.isArray(tasks) || !tasks.length) throw Error('Empty comparison');
  const pairs = new Map(), cases = new Map(), models = new Map(), sources = new Set();
  const groups = { gemini: [], openai: [] };
  for (const row of tasks) {
    const { id, rep, input_sha256: hash, attempts, usable, latencyMs, commercialConsumption } = row;
    if (!validId(id) || !count(rep) || !rep || !validHash(hash) ||
        typeof usable !== 'boolean' || !(latencyMs === null || count(latencyMs)) ||
        (commercialConsumption !== undefined && !settlements.has(commercialConsumption)) ||
        !Array.isArray(attempts) || !attempts.length) throw Error('Invalid task');
    validateSequence(attempts, usable);
    const { provider, model, modality, source } = attempts[0];
    if (models.has(provider) && models.get(provider) !== model) throw Error('Mixed models');
    models.set(provider, model);
    sources.add(source);
    const entry = cases.get(id) ?? { hash, modality, rounds: new Set() };
    if (entry.hash !== hash || entry.modality !== modality) throw Error('Changed case input or modality');
    entry.rounds.add(rep);
    cases.set(id, entry);
    const key = id + '/' + rep;
    const pair = pairs.get(key) ?? {};
    if (pair[provider]) throw Error('Duplicate task');
    pair[provider] = row;
    pairs.set(key, pair);
    groups[provider].push(row);
  }
  if (sources.size !== 1 || [...pairs.values()].some(p => !p.gemini || !p.openai)) throw Error('Incomplete or mixed comparison');
  checkCoverage(cases, plan);
  const excluded = [], eligible = [];
  for (const [key, pair] of pairs) {
    const reasons = [];
    for (const [provider, row] of Object.entries(pair)) {
      row.attempts.forEach(({ model, effectiveModel }, index) => {
        if (effectiveModel !== model) reasons.push({ provider, attempt: index + 1, requestedModel: model, effectiveModel });
      });
    }
    if (reasons.length) excluded.push({ key, reasons });
    else eligible.push(pair);
  }
  return {
    source: tasks[0].attempts[0].source, pairs: pairs.size, manifestVerified: plan !== undefined, excluded,
    quality: plan === undefined ? null : { pairs: eligible.length,
      geminiUseful: eligible.filter(p => p.gemini.usable).length, openaiUseful: eligible.filter(p => p.openai.usable).length },
    gemini: summarize(groups.gemini), openai: summarize(groups.openai),
  };
}
