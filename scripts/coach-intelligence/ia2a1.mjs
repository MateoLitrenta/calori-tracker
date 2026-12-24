// Offline boundary for the IA.2A lab. No keys, network, model selection, prompts or write tools.
// Only the lab consumes this module. The private application continues to use its Gemini contract.
import { measureGeminiUsage, totalAttemptCost } from '../../server/aiCost.ts';

const count = n => Number.isSafeInteger(n) && n >= 0;
const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
  && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const unknown = { estimatedCostNanoUsd: null, costVersion: null };

// Responses totals include cached input and reasoning output, respectively.
// The calling lab must supply a dated price card for the actual model, tier and modality.
// Never infer a price from the requested alias, account credits or a different provider.
function responsesUsage({ model, date, modality, response }, rate) {
  const u = response?.usage;
  const prompt = u?.input_tokens, output = u?.output_tokens, cached = u?.input_tokens_details?.cached_tokens;
  const thoughts = u?.output_tokens_details?.reasoning_tokens;
  const metrics = {
    promptTokens: count(prompt) ? prompt : null, outputTokens: count(output) ? output : null,
    totalTokens: count(u?.total_tokens) ? u.total_tokens : null,
    cachedPromptTokens: count(cached) ? cached : null, thoughtsTokens: count(thoughts) ? thoughts : null, ...unknown,
  };
  if (!rate || !model || rate.provider !== 'openai' || rate.model !== model || response?.model !== model
      || response.service_tier !== 'default' || rate.tier !== response.service_tier
      || !['text', 'image'].includes(modality) || rate.modality !== modality
      || typeof rate.version !== 'string' || !rate.version.trim()
      || ![rate.from, date, rate.through].every(validDate) || date < rate.from || date > rate.through
      || ![prompt, output, cached, u?.total_tokens, rate.input, rate.cached, rate.output].every(count)
      || cached > prompt || prompt + output !== u.total_tokens
      || (thoughts !== undefined && (!count(thoughts) || thoughts > output))) return metrics;
  const value = (prompt - cached) * rate.input + cached * rate.cached + output * rate.output;
  return count(value) ? { ...metrics, costVersion: rate.version, estimatedCostNanoUsd: value } : metrics;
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
      || !['text', 'image', 'audio'].includes(modality) || typeof model !== 'string' || !model.trim()
      || !(status === null || Number.isInteger(status) && status >= 100 && status <= 599)) throw Error('Invalid attempt');
  const outcome = status === null ? 'transport_error' : status < 200 || status >= 300 ? 'http_error' : envelope(provider, response);
  const usage = provider === 'gemini'
    ? measureGeminiUsage(model, response?.usageMetadata)
    : responsesUsage(row, rate);
  // Gemini uses the repository's approved standard tariff. Unsupported scopes stay unpriced.
  const unpriced = source === 'synthetic' || outcome === 'transport_error'
    || (provider === 'gemini' && (modality === 'audio' || (response?.modelVersion && response.modelVersion !== model)));
  return { provider, source, model, modality, status, outcome, ...usage, ...(unpriced ? unknown : {}) };
}

function summarize(rows) {
  const attempts = rows.flatMap(r => r.attempts);
  const useful = rows.filter(r => r.usable).length;
  const total = totalAttemptCost(attempts.length, attempts);
  const latencies = rows.map(r => r.latencyMs).filter(count).sort((a,b) => a - b);
  const half = Math.floor(latencies.length / 2);
  return {
    tasks: rows.length, useful, attempts: attempts.length, retries: attempts.length - rows.length,
    pricedAttempts: attempts.filter(a => a.estimatedCostNanoUsd !== null).length,
    totalNanoUsd: total, nanoUsdPerUseful: total === null || !useful ? null : total / useful,
    measuredLatencies: latencies.length,
    p50Ms: !latencies.length ? null : latencies.length % 2 ? latencies[half] : (latencies[half-1]+latencies[half])/2,
    p95Ms: latencies[Math.ceil(0.95 * latencies.length) - 1] ?? null,
  };
}

// One pair per identical neutral input and repetition. Feed the verdict only after
// validation and independent review. Local decisions never enter the model denominator.
export function compareTasks(tasks) {
  const pairs = new Map(), models = new Map(), sources = new Set();
  const groups = { gemini: [], openai: [] };
  for (const row of tasks) {
    const { id, rep, input_sha256: hash, attempts, usable, latencyMs } = row;
    if (!/^[A-Z]\d+$/.test(id) || !count(rep) || !rep || !/^[a-f0-9]{64}$/.test(hash) ||
        typeof usable !== 'boolean' || !(latencyMs === null || count(latencyMs)) ||
        !Array.isArray(attempts) || !attempts.length) throw Error('Invalid task');
    const { provider, model, modality, source } = attempts[0];
    if (!Object.hasOwn(groups, provider) || !['captured', 'synthetic'].includes(source)
        || attempts.some(a => a.model !== model || a.provider !== provider || a.modality !== modality || a.source !== source
          || !(a.estimatedCostNanoUsd === null || count(a.estimatedCostNanoUsd))
          || (a.estimatedCostNanoUsd !== null && (!a.costVersion || source === 'synthetic')))
        || (usable && attempts.at(-1).outcome !== 'text')) throw Error('Invalid attempt sequence');
    if (models.has(provider) && models.get(provider) !== model) throw Error('Mixed models');
    models.set(provider, model);
    sources.add(source);
    const key = id + '/' + rep;
    const pair = pairs.get(key) ?? { hash, modality, seen: new Set() };
    if (pair.hash !== hash || pair.modality !== modality || pair.seen.has(provider)) throw Error('Unmatched or duplicate task');
    pair.seen.add(provider);
    pairs.set(key, pair);
    groups[provider].push(row);
  }
  if (sources.size !== 1 || [...pairs.values()].some(p => p.seen.size !== 2)) throw Error('Incomplete or mixed comparison');
  return { source: tasks[0].attempts[0].source, pairs: pairs.size,
    gemini: summarize(groups.gemini), openai: summarize(groups.openai) };
}
