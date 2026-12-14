import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import type { RecoveryAccess } from './passwordRecovery.ts';
import type { PasswordUpdateResult, RecoveryPasswordWriter } from './mobileRecoveryPassword.ts';
import { labCallbacks, type MobileCallbacks } from './mobileEnvironment.ts';

type CallbackFlow = 'access' | 'recovery';
export type MobileAuthCallback =
  | { flow: CallbackFlow; error: true }
  | { flow: CallbackFlow; code: string; flowId?: string };
export type MobileAuthState =
  | { screen: 'starting' | 'app' }
  | { screen: 'callback'; status: 'checking' | 'failed' | 'expired' }
  | { screen: 'recovery'; access: RecoveryAccess };

/** Match the selected channel's exact callback URLs before processing PKCE metadata. */
export function parseMobileAuthCallback(value: string, callbacks: MobileCallbacks = labCallbacks): MobileAuthCallback | null {
  // URL parsing silently strips tabs and newlines, even within a code or parameter name.
  if (value.length > 4096 || /[\r\n\t]/.test(value) || value.trim() !== value) return null;
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.username || url.password) return null;
  const target = value.split(/[?#]/, 1)[0];
  const flow = target === callbacks.authCallback ? 'access' : target === callbacks.recoveryCallback ? 'recovery' : null;
  if (!flow) return null;
  const errorKeys = ['error', 'error_code', 'error_description'];
  const allowed = new Set(['code', 'sb_flow_id', ...errorKeys]);
  for (const key of url.searchParams.keys()) {
    if (!allowed.has(key) || url.searchParams.getAll(key).length !== 1) return null;
  }
  const flowId = url.searchParams.get('sb_flow_id');
  if (flowId !== null && !/^[a-zA-Z0-9_-]{8,64}$/.test(flowId)) return null;
  if (url.hash) {
    // GoTrue can duplicate PKCE errors in both parts and add an empty sb marker.
    // Accept only matching error metadata here and discard it without exchanging a code.
    const fragment = new URLSearchParams(url.hash.slice(1));
    const allowedFragment = new Set([...errorKeys, 'sb']);
    if (!fragment.has('error') || url.searchParams.has('code') ||
        [...fragment.keys()].some(key => !allowedFragment.has(key) || fragment.getAll(key).length !== 1) ||
        (fragment.has('sb') && fragment.get('sb') !== '') ||
        errorKeys.some(key => url.searchParams.has(key) && url.searchParams.get(key) !== fragment.get(key))) return null;
    return { flow, error: true };
  }
  if (url.searchParams.has('error')) {
    return url.searchParams.has('code') ? null : { flow, error: true };
  }
  const code = url.searchParams.get('code');
  if (!code || !/^[a-zA-Z0-9_-]{8,2048}$/.test(code) || url.searchParams.has('error_code') || url.searchParams.has('error_description')) return null;
  return { flow, code, ...(flowId ? { flowId } : {}) };
}

interface AuthExchange {
  getSession(): Promise<{ data: { session: Session | null }; error: unknown }>;
  exchangeCodeForSession(code: string, options?: { flowId?: string }): Promise<{
    data: { session: Session | null }; error: { code?: string } | null;
  }>;
}

// Only compare sessions returned by the SDK. This claim never authorizes a reset
// on its own. A refresh rotates the access token but preserves the session ID.
function recoverySessionKey(session: Session | null): string | undefined {
  const payload = session?.access_token?.split('.')[1];
  if (!payload || !session?.user.id) return;
  try {
    const { sub, session_id } = JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/')));
    if (sub === session.user.id && typeof session_id === 'string' && session_id) return `${sub}:${session_id}`;
  } catch { /* Missing or malformed session metadata cannot prove continuity. */ }
}

/** One coordinator handles both the cold launch and appUrlOpen without replaying a code. */
export function createMobileAuthController(auth: AuthExchange, onChange: (state: MobileAuthState) => void,
  callbacks: MobileCallbacks = labCallbacks) {
  let state: MobileAuthState = { screen: 'starting' };
  let alive = true;
  let generation = 0;
  let exchange: { generation: number; flow: CallbackFlow; invalidated: boolean } | undefined;
  let recoveryKey: string | undefined;
  let passwordWrite: AbortController | undefined;
  const seenCodes = new Set<string>();
  const publish = (next: MobileAuthState) => {
    if (!alive) return;
    passwordWrite?.abort();
    passwordWrite = undefined;
    if (next.screen !== 'recovery' || next.access.status !== 'ready') recoveryKey = undefined;
    state = next;
    onChange(next);
  };
  const failCallback = (flow: CallbackFlow, confirmationStatus: 'failed' | 'expired' = 'failed') => flow === 'recovery'
    ? publish({ screen: 'recovery', access: { status: 'expired' } })
    : publish({ screen: 'callback', status: confirmationStatus });

  return {
    getState: () => state,
    async updateRecoveryPassword(access: RecoveryAccess, password: string,
      write: RecoveryPasswordWriter): Promise<PasswordUpdateResult> {
      const denied = { error: { status: 401 } };
      if (!alive || passwordWrite || !recoveryKey || state.screen !== 'recovery' ||
          state.access !== access || access.status !== 'ready') return denied;
      const operation = new AbortController();
      passwordWrite = operation;
      try {
        const { data: { session }, error } = await auth.getSession();
        if (operation.signal.aborted) return denied;
        if (error || !session || session.user.id !== access.owner || recoverySessionKey(session) !== recoveryKey) {
          failCallback('recovery');
          return denied;
        }
        const result = await write(access.owner, session.access_token, password, operation.signal);
        if (operation.signal.aborted) return denied;
        if (result.error?.status === 401 || result.error?.code === 'session_not_found') failCallback('recovery');
        else if (result.error) passwordWrite = undefined;
        // A successful write consumes the grant until the next navigation.
        return result;
      } catch {
        if (operation.signal.aborted) return denied;
        passwordWrite = undefined;
        return { error: { code: 'update_failed' } };
      }
    },
    finishLaunch() { if (state.screen === 'starting') publish({ screen: 'app' }); },
    dismiss() {
      generation++;
      exchange = undefined;
      publish({ screen: 'app' });
    },
    onAuthStateChange(event: AuthChangeEvent, session: Session | null) {
      if (!alive) return;
      if (exchange && event === 'SIGNED_OUT') exchange.invalidated = true;
      if (exchange?.flow === 'recovery') {
        // PKCE emits exactly one recovery event. A competing login invalidates
        // the exchange even when it arrives before the recovery event.
        if (event === 'PASSWORD_RECOVERY') {
          if (recoveryKey) exchange.invalidated = true;
          else recoveryKey = recoverySessionKey(session);
          if (!recoveryKey) exchange.invalidated = true;
        } else if (event === 'SIGNED_IN' || (recoveryKey && recoverySessionKey(session) !== recoveryKey)) {
          exchange.invalidated = true;
        }
      }
      if (state.screen === 'recovery' && state.access.status === 'ready' &&
          (event === 'SIGNED_OUT' || event === 'PASSWORD_RECOVERY' || recoverySessionKey(session) !== recoveryKey)) {
        publish({ screen: 'recovery', access: { status: 'expired' } });
      }
    },
    async handleUrl(value: string): Promise<'ignored' | 'duplicate' | 'busy' | 'handled'> {
      const callback = parseMobileAuthCallback(value, callbacks);
      if (!alive || !callback) return 'ignored';
      if ('error' in callback) { if (!exchange) failCallback(callback.flow); return 'handled'; }
      if (seenCodes.has(callback.code)) return 'duplicate';
      if (exchange) return 'busy';
      seenCodes.add(callback.code);
      if (seenCodes.size > 16) seenCodes.delete(seenCodes.values().next().value!);
      const pending = { generation: ++generation, invalidated: false, flow: callback.flow };
      exchange = pending;
      publish(callback.flow === 'recovery'
        ? { screen: 'recovery', access: { status: 'checking' } }
        : { screen: 'callback', status: 'checking' });
      try {
        const result = await auth.exchangeCodeForSession(callback.code, callback.flowId ? { flowId: callback.flowId } : undefined);
        if (!alive || pending.generation !== generation) return 'handled';
        const owner = result.data.session?.user.id;
        if (result.error || !owner || pending.invalidated) {
          failCallback(callback.flow, result.error?.code === 'flow_state_expired' ? 'expired' : 'failed');
        } else if (callback.flow === 'recovery') {
          if (recoveryKey && recoverySessionKey(result.data.session) === recoveryKey) {
            publish({ screen: 'recovery', access: { status: 'ready', owner } });
          } else failCallback(callback.flow);
        } else publish({ screen: 'app' });
      } catch {
        if (alive && pending.generation === generation) failCallback(callback.flow);
      } finally {
        if (exchange === pending) exchange = undefined;
      }
      return 'handled';
    },
    dispose() {
      alive = false;
      generation++;
      exchange = undefined;
      recoveryKey = undefined;
      passwordWrite?.abort();
      seenCodes.clear();
    },
  };
}
