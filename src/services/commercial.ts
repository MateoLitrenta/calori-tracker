import { supabase } from '../lib/supabase.ts';
import { commercialCopy, isCommercialError } from '../i18n/commercial.ts';
import { aiMessages } from '../i18n/aiMessages.ts';
import type { Language } from '../i18n/language.ts';
import type { CommercialStatus } from '../types/commercialUsage.ts';
import { requestCaloriApi, throwIfAborted } from '../lib/caloriApi.ts';

export class CommercialStatusLoadError extends Error {
  readonly availableContext: boolean;

  constructor(message: string, availableContext = false) {
    super(message);
    this.name = 'CommercialStatusLoadError';
    this.availableContext = availableContext;
  }
}

export async function fetchCommercialStatus(expectedUserId: string, language: Language, signal?: AbortSignal): Promise<CommercialStatus> {
  const { data, error } = await supabase.auth.getSession();
  const session = data.session;
  throwIfAborted(signal);
  if (error || !session || session.user.id !== expectedUserId) throw new CommercialStatusLoadError(aiMessages[language].session);
  const response = await requestCaloriApi('/api/commercial/status?lang=' + language, {
    headers: { Authorization: 'Bearer ' + session.access_token }, cache: 'no-store', signal, timeoutMs: 10_000,
  });
  const result = await response.json().catch(() => null);
  throwIfAborted(signal);
  const current = await supabase.auth.getSession();
  throwIfAborted(signal);
  if (current.error || current.data.session?.user.id !== expectedUserId) throw new CommercialStatusLoadError(aiMessages[language].session);
  if (!response.ok || typeof result?.enabled !== 'boolean') {
    const code: unknown = result?.code;
    throw new CommercialStatusLoadError(commercialCopy[language].errors[isCommercialError(code) ? code : 'commercial_unavailable'],
      response.status === 503 && code === 'commercial_unavailable');
  }
  return result;
}
