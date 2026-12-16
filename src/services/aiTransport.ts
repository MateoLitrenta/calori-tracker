import type { Language } from '../i18n/language.ts';
import { aiMessages } from '../i18n/aiMessages.ts';
import { commercialCopy, isCommercialError } from '../i18n/commercial.ts';
import { supabase } from '../lib/supabase.ts';
import { notifyCommercialStatusChanged } from '../lib/commercialStatusStore.ts';
import { requestCaloriApi, throwIfAborted } from '../lib/caloriApi.ts';

export class AIRequestError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;
  constructor(message: string, status: number, code: string, retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const failure = (language: Language, status: number, retryAfterSeconds?: number) => {
  const copy = aiMessages[language];
  const message = status === 401 ? copy.session
    : status === 429 ? copy.quota
      : status === 400 ? copy.invalid
        : copy.offline;
  return new AIRequestError(message, status, status === 401 ? 'unauthorized'
    : status === 429 ? 'quota_exceeded' : 'service_unavailable', retryAfterSeconds);
};

export interface AIRequestContext { expectedOwner?: string; signal?: AbortSignal; onDictation?: (id: string) => void }

export async function requestAI(body: Record<string, unknown>, operationId = crypto.randomUUID(),
  { expectedOwner, signal, onDictation }: AIRequestContext = {}): Promise<any> {
  const language = body.language === 'en' ? 'en' : 'es';
  throwIfAborted(signal);
  let token: string | undefined;
  let ownerId: string | undefined;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw failure(language, error.status === 400 || error.status === 401 || error.status === 403 ? 401 : 503);
    token = data.session?.access_token;
    ownerId = data.session?.user?.id;
  } catch (error) {
    if (error instanceof AIRequestError) throw error;
    throw failure(language, 503);
  }
  throwIfAborted(signal);
  if (!token || (expectedOwner !== undefined && expectedOwner !== ownerId)) throw failure(language, 401);
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await requestCaloriApi('/api/ai/chat', { method: 'POST', signal: controller.signal, timeoutMs: 60_000,
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': operationId, Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    const usageChanged = response.headers.get('X-Calori-Usage-Changed') === '1';
    if (ownerId && usageChanged) notifyCommercialStatusChanged(ownerId);
    const payload = await response.json().catch(() => undefined);
    throwIfAborted(signal);
    if (!response.ok) {
      const seconds = Number(response.headers.get('Retry-After'));
      const retryAfter = Number.isInteger(seconds) && seconds > 0 ? seconds : undefined;
      const code: unknown = payload?.code;
      if (code === 'provider_invalid_response' && response.status === 502) {
        throw new AIRequestError(aiMessages[language].format, 502, code);
      }
      if (isCommercialError(code)) {
        if (ownerId && !usageChanged) notifyCommercialStatusChanged(ownerId);
        throw new AIRequestError(commercialCopy[language].errors[code], response.status, code, retryAfter);
      }
      throw failure(language, response.status, retryAfter);
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw failure(language, 502);
    if (usageChanged && body.mode === 'transcribe' && typeof payload.transcript === 'string' && payload.transcript.trim()) {
      onDictation?.(operationId);
    }
    return payload;
  } catch (error) {
    if (error instanceof AIRequestError) throw error;
    throw failure(language, 503);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
