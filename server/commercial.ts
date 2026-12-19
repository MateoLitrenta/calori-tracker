import { createHmac, randomUUID } from 'node:crypto';
import { AIError, aiServiceHeaders, timedJSON, type AIModality, type AIRequestState } from './aiSecurity.ts';
import { commercialCopy, type CommercialErrorCode } from '../src/i18n/commercial.ts';
import type { Language } from '../src/i18n/language.ts';
import { commercialPlanOrder, type CommercialEntitlements, type CommercialPlanSummary } from '../src/types/commercial.ts';
import type { CommercialStatus, CommercialUsage } from '../src/types/commercialUsage.ts';
import { apiSupabase, mobileStagingContext } from './mobileStagingContext.ts';

type CommercialOperation = 'coach' | 'meal_estimate' | 'workout_estimate' | 'transcribe';
type EnabledEntitlements = CommercialEntitlements & { enabled: true };

// Turn on schema discovery only once all environments serving requests have the
// proposed RPCs. The database setting remains the authoritative activation gate.
export const commercialSchemaReady = () => !mobileStagingContext() && process.env.CALORI_COMMERCIAL_REQUIRE_SCHEMA === 'true';
const natural = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value)
  ? value as Record<string, unknown> : {};
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));

export function commercialError(code: CommercialErrorCode, status: number, language: Language, retryAfter?: number) {
  return new AIError(code, status, commercialCopy[language].errors[code], retryAfter);
}
const unavailable = (language: Language) => commercialError('commercial_unavailable', 503, language, 30);

async function rpc(name: string, parameters: Record<string, unknown>, language: Language) {
  try {
    const { response, data } = await timedJSON(apiSupabase().supabaseUrl + '/rest/v1/rpc/' + name, {
      method: 'POST', headers: aiServiceHeaders(), body: JSON.stringify(parameters), redirect: 'error',
    }, 3000, 'commercial');
    if (!response.ok) throw unavailable(language);
    return object(data);
  } catch { throw unavailable(language); }
}

// Called only after session verification. Keep the identifier out of status,
// entitlement decisions, quota requests and provider-specific checkout input.
export async function resolveCommercialIdentity(ownerId: string) {
  if (!commercialSchemaReady()) throw unavailable('es');
  const { appUserId } = await rpc('resolve_commercial_identity', { p_user_id: ownerId }, 'es');
  if (typeof appUserId !== 'string' || !uuid.test(appUserId) || appUserId.toLowerCase() === ownerId.toLowerCase() ||
    appUserId === '00000000-0000-0000-0000-000000000000') throw unavailable('es');
  return { appUserId };
}

const limitKeys = ['daily','monthly','photoDaily','audioDaily','activeGoals'] as const;
const capabilityKeys = ['coach','mealEstimate','workoutEstimate','dictation','goals'] as const;
function validPlanShape(entry: Record<string, unknown>) {
  const caps = object(entry.capabilities), limits = object(entry.limits);
  return commercialPlanOrder.some(plan => plan === entry.plan) &&
    limitKeys.every(key => natural(limits[key])) && capabilityKeys.every(key => typeof caps[key] === 'boolean') &&
    ['none','basic','advanced'].some(planning => planning === caps.planning) &&
    Array.isArray(caps.analysisDays) && caps.analysisDays.every(period => period === 7 || period === 14 || period === 30);
}

function parseEntitlements(value: Record<string, unknown>, language: Language): EnabledEntitlements | null {
  if (value.enabled === false) return null;
  const subscription = object(value.subscription);
  const billingPeriod = (period: unknown) => period === 'month' || period === 'year';
  const validSubscription = value.subscription === null ||
    typeof subscription.id === 'string' && typeof subscription.priceId === 'string' &&
    (subscription.plan === 'pro' || subscription.plan === 'ultra') && billingPeriod(subscription.billingPeriod) &&
    ['pending','active','past_due','cancelled','expired','refunded'].some(status => status === subscription.status) &&
    ['manual','web','apple','google'].some(source => source === subscription.source) &&
    date(subscription.periodStartsAt) && date(subscription.periodEndsAt) &&
    typeof subscription.autoRenew === 'boolean' && typeof subscription.cancelAtPeriodEnd === 'boolean';
  const validPrices = Array.isArray(value.prices) && value.prices.every(entry => {
    const price = object(entry);
    return typeof price.id === 'string' && commercialPlanOrder.some(plan => plan === price.plan) &&
      billingPeriod(price.billingPeriod) && typeof price.currency === 'string' && typeof price.market === 'string' &&
      natural(price.amountCents) && natural(price.version) && date(price.effectiveFrom);
  });
  if (value.enabled !== true || !validPlanShape(value) || !validSubscription || !validPrices) {
    throw unavailable(language);
  }
  return value as unknown as EnabledEntitlements;
}

export async function readCommercialEntitlements(userId: string, language: Language): Promise<EnabledEntitlements | null> {
  if (!commercialSchemaReady()) return null;
  return parseEntitlements(await rpc('get_commercial_entitlements', { p_user_id: userId }, language), language);
}

export async function getCommercialStatus(userId: string, language: Language): Promise<CommercialStatus> {
  if (!commercialSchemaReady()) return { enabled: false };
  const status = await rpc('get_commercial_status', { p_user_id: userId }, language);
  if (status.enabled === false) return { enabled: false };
  const value = object(status.entitlements), usage = object(status.usage);
  const entitlements = parseEntitlements(value, language);
  const plans = Array.isArray(value.catalog) ? value.catalog.map(object) : [];
  if (status.enabled !== true || !entitlements || plans.length !== commercialPlanOrder.length ||
    plans.some((plan, index) => plan.plan !== commercialPlanOrder[index] || !validPlanShape(plan))) throw unavailable(language);
  const catalog = plans as unknown as CommercialPlanSummary[];
  const current = catalog.find(plan => plan.plan === entitlements.plan);
  if (!current || limitKeys.some(key => current.limits[key] !== entitlements.limits[key]) ||
    capabilityKeys.some(key => current.capabilities[key] !== entitlements.capabilities[key]) ||
    current.capabilities.planning !== entitlements.capabilities.planning ||
    current.capabilities.analysisDays.join(',') !== entitlements.capabilities.analysisDays.join(',')) throw unavailable(language);
  const bucketKeys = ['daily','monthly','photoDaily','audioDaily'] as const;
  if (!date(usage.nextDailyReset) || !date(usage.nextMonthlyReset) || !bucketKeys.every(key => {
    const bucket = object(usage[key]);
    return natural(bucket.limit) && natural(bucket.used) && natural(bucket.remaining) &&
      bucket.limit === entitlements.limits[key] && bucket.remaining === Math.max(0, Number(bucket.limit) - Number(bucket.used));
  })) throw unavailable(language);
  return { enabled: true, entitlements: { ...entitlements, catalog }, usage: usage as unknown as CommercialUsage };
}

export interface CommercialCharge {
  userId: string;
  operationId: string;
  language: Language;
}

export async function reserveCommercialOperation(
  request: Request, userId: string, body: unknown, operation: CommercialOperation, modality: AIModality,
  language: Language, analysisDays?: number, requiresGoals = false,
): Promise<CommercialCharge> {
  const operationId = request.headers.get('Idempotency-Key') ?? randomUUID();
  if (!uuid.test(operationId)) throw commercialError('commercial_invalid_operation', 400, language);
  // A keyed fingerprint detects ID reuse without storing any part of the input.
  const key = process.env.SUPABASE_AI_SECRET_KEY;
  if (!key) throw unavailable(language);
  const fingerprint = createHmac('sha256', key).update(JSON.stringify(body)).digest('hex');
  const value = await rpc('reserve_commercial_ai', {
    p_user_id: userId, p_operation_id: operationId, p_operation: operation, p_modality: modality,
    p_fingerprint: fingerprint, p_analysis_days: analysisDays ?? null, p_requires_goals: requiresGoals,
  }, language);
  if (value.outcome === 'reserved') return { userId, operationId, language };
  switch (value.outcome) {
    case 'feature_unavailable': throw commercialError('commercial_feature_unavailable', 403, language);
    case 'duplicate': throw commercialError('commercial_duplicate', 409, language);
    case 'conflict': throw commercialError('commercial_idempotency_conflict', 409, language);
    case 'daily_limit':
    case 'monthly_limit':
    case 'modality_limit': {
      const seconds = Number(value.retryAfterSeconds);
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > 32 * 86400) throw unavailable(language);
      throw commercialError('commercial_' + value.outcome as CommercialErrorCode, 429, language, seconds);
    }
    default: throw unavailable(language);
  }
}

export async function settleCommercialOperation(charge: CommercialCharge, usable: boolean, state: AIRequestState) {
  const payload = { p_user_id: charge.userId, p_operation_id: charge.operationId, p_usable_result: usable };
  try {
    const value = await rpc('settle_commercial_ai', payload, charge.language)
      .catch(() => rpc('settle_commercial_ai', payload, charge.language));
    if (usable && value.outcome === 'consumed') state.commercial = 'consumed';
    else if (!usable && (value.outcome === 'released' || value.outcome === 'expired')) state.commercial = 'released';
    else throw unavailable(charge.language);
  } catch {
    state.commercial = 'uncertain';
    if (usable) throw unavailable(charge.language);
  }
}

// The transcript already consumed the audio operation. Never fall back to a
// second debit when its one-shot continuation is expired or raced another tab.
export async function claimDictationTurn(userId: string, id: unknown, language: Language, days?: number, goals = false) {
  if (typeof id !== 'string' || !uuid.test(id)) throw commercialError('commercial_invalid_operation', 400, language);
  const result = await rpc('claim_dictation_turn', { p_user_id: userId, p_operation_id: id,
    p_analysis_days: days ?? null, p_requires_goals: goals }, language);
  if (result.outcome === 'duplicate') throw commercialError('commercial_duplicate', 409, language);
  if (result.outcome === 'feature_unavailable') throw commercialError('commercial_feature_unavailable', 403, language);
  if (result.outcome !== 'claimed') throw unavailable(language);
}
