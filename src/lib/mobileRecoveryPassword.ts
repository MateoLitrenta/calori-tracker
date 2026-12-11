import type { MobileEnvironment } from './mobileEnvironment.ts';

export type PasswordUpdateResult = { error: { status?: number; code?: string } | null };
export type RecoveryPasswordWriter = (owner: string, accessToken: string, password: string,
  signal: AbortSignal) => Promise<PasswordUpdateResult>;

// The shared SDK's updateUser reads the active session again before sending.
// Pin this one Auth request to the verified bearer instead. Never copy the
// refresh token, touch PKCE storage or replace the current account on return.
export function createRecoveryPasswordWriter(
  { supabaseUrl, supabasePublishableKey }: Pick<MobileEnvironment, 'supabaseUrl' | 'supabasePublishableKey'>,
  request: typeof fetch,
): RecoveryPasswordWriter {
  return async (owner, accessToken, password, signal) => {
    const response = await request(supabaseUrl + '/auth/v1/user', {
      method: 'PUT', signal, redirect: 'error', credentials: 'omit',
      headers: {
        apikey: supabasePublishableKey, Authorization: 'Bearer ' + accessToken,
        'Content-Type': 'application/json', 'X-Supabase-Api-Version': '2024-01-01',
      },
      body: JSON.stringify({ password }),
    });
    const body = await response.json();
    if (response.status === 200 && body?.id === owner) return { error: null };
    const code = body?.code ?? body?.error_code;
    const known = code === 'weak_password' || code === 'same_password' || code === 'session_not_found';
    return { error: { status: response.status, code: known ? code : 'update_failed' } };
  };
}
