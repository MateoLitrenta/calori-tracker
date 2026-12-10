import { accountDeletionPath, requestCaloriApi } from './caloriApi.ts';

const recoveryPrefix = 'calori:account-deletion:v1:';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const proof = /^[0-9a-f]{64}$/;

export interface AccountDeletionTicket {
  owner: string;
  operationId: string;
  recoverySecret: string;
}

export type AccountDeletionError = 'verification_failed' | 'commercial_blocked' | 'invalid_request' |
  'unauthorized' | 'unavailable' | 'not_found' | 'confirmation_conflict' | 'manual_review' | 'local_unavailable';

export type AccountDeletionResult = { status: 'pending' | 'completed' } | { status: 'error'; code: AccountDeletionError };

export function findAccountDeletionTicket(owner?: string | null, storage?: Storage): AccountDeletionTicket | null {
  try {
    const local = storage ?? window.localStorage;
    for (let index = 0; index < local.length; index++) {
      const key = local.key(index);
      if (!key?.startsWith(recoveryPrefix)) continue;
      const [candidate, operationId] = key.slice(recoveryPrefix.length).split(':');
      if (!uuid.test(candidate) || !uuid.test(operationId) || (owner && candidate !== owner)) continue;
      const recoverySecret = local.getItem(key);
      if (recoverySecret && proof.test(recoverySecret)) return { owner: candidate, operationId, recoverySecret };
    }
  } catch { /* An unavailable store must never start an unrecoverable operation. */ }
  return null;
}

export function createAccountDeletionTicket(owner: string, storage = window.localStorage): AccountDeletionTicket {
  if (!uuid.test(owner)) throw new Error('Invalid deletion owner');
  const saved = findAccountDeletionTicket(owner, storage);
  if (saved) return saved;
  const recoverySecret = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
  const operationId = crypto.randomUUID();
  // Separate keys let two tabs retain their own proof even if they start together.
  storage.setItem(recoveryPrefix + owner + ':' + operationId, recoverySecret);
  return { owner, recoverySecret, operationId };
}

export function discardAccountDeletionTicket(ticket: AccountDeletionTicket, storage = window.localStorage): void {
  const key = recoveryPrefix + ticket.owner + ':' + ticket.operationId;
  if (storage.getItem(key) === ticket.recoverySecret) storage.removeItem(key);
}

export function clearDeletedAccountStorage(owner: string, local = window.localStorage, session = window.sessionStorage): void {
  if (!uuid.test(owner)) return;
  const history = 'calori:assistant:messages:' + owner;
  for (let index = local.length - 1; index >= 0; index--) {
    const key = local.key(index);
    if (key === history || key?.startsWith(history + ':')) local.removeItem(key);
  }
  session.removeItem('calori:home:presentation:v1:' + owner);
}

export async function isAccountDeletionAvailable(signal: AbortSignal): Promise<boolean> {
  try {
    const result = await requestCaloriApi(accountDeletionPath, { signal, redirect: 'error', cache: 'no-store', timeoutMs: 5_000 });
    return result.ok && (await result.json()).enabled === true;
  } catch { return false; }
}

const preflightErrors = new Set(['verification_failed', 'commercial_blocked', 'invalid_request',
  'unauthorized', 'not_found', 'confirmation_conflict', 'manual_review']);

export async function requestAccountDeletion(ticket: AccountDeletionTicket,
  start?: { password: string; accessToken: string }): Promise<AccountDeletionResult> {
  const { operationId, recoverySecret } = ticket;
  try {
    const response = await requestCaloriApi(accountDeletionPath, {
      method: 'POST', redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...(start && { Authorization: 'Bearer ' + start.accessToken }) },
      body: JSON.stringify({ action: start ? 'start' : 'resume', operationId, recoverySecret,
        ...(start && { password: start.password }) }),
    });
    const payload = await response.json();
    if (response.status === 200 && payload?.status === 'completed') return { status: 'completed' };
    if (response.status === 202 && payload?.status === 'pending') return { status: 'pending' };
    const code = preflightErrors.has(payload?.code) ? payload.code as AccountDeletionError : 'unavailable';
    return { status: 'error', code };
  } catch { return { status: 'error', code: 'unavailable' }; }
}
