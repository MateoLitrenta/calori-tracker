import { createHash } from 'node:crypto';
import { AIError, authenticateAIRequest } from '../../server/aiSecurity.ts';
import { supabasePublishableKey, supabaseUrl } from '../../src/lib/supabaseConfig.ts';

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const buckets = ['avatars', 'meal-photos'] as const;
const bodyLimit = 4096;
const batchLimit = 3;

function response(value: object, status = 200): Response {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
}

function configuration() {
  if (process.env.CALORI_ACCOUNT_DELETION_LAB !== 'synthetic-only' || process.env.VERCEL ||
      process.env.VERCEL_ENV || process.env.NODE_ENV === 'production') return null;
  const origin = URL.parse(supabaseUrl);
  // The flag alone cannot enable a destructive remote request or follow redirects.
  if (!origin || origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' ||
      !origin.port || origin.origin !== supabaseUrl) return null;
  const key = process.env.CALORI_ACCOUNT_DELETION_SERVICE_KEY;
  if (!key || (!key.startsWith('sb_secret_') && key.split('.').length !== 3)) return null;
  return { origin: origin.origin, key };
}

type Configuration = NonNullable<ReturnType<typeof configuration>>;
type Procedure = 'begin' | 'read' | 'list' | 'prepare' | 'finish';
const procedures = {
  begin: 'calori_begin_account_deletion',
  read: 'calori_read_account_deletion',
  list: 'calori_list_account_deletion_objects',
  prepare: 'calori_prepare_account_deletion',
  finish: 'calori_finish_account_deletion',
} satisfies Record<Procedure, string>;

interface Operation {
  p_operation_id: string;
  p_proof_hash: string;
}

interface ProcedureResult {
  status: string;
  userId?: string;
  objects?: { bucket: typeof buckets[number]; path: string }[];
}

function localFetch(config: Configuration, path: string, init: RequestInit) {
  return fetch(config.origin + path, {
    ...init, redirect: 'error', signal: AbortSignal.timeout(4_000),
  });
}

function administrativeHeaders(key: string) {
  return { apikey: key, ...(key.startsWith('sb_secret_') ? {} : { Authorization: 'Bearer ' + key }),
    'Content-Type': 'application/json' };
}

async function rpc(config: Configuration, name: Procedure, operation: Operation & { p_user_id?: string; p_session_id?: string }): Promise<ProcedureResult> {
  const result = await localFetch(config, '/rest/v1/rpc/' + procedures[name], {
    method: 'POST', headers: administrativeHeaders(config.key), body: JSON.stringify(operation),
  });
  if (!result.ok) throw new Error('Account deletion RPC failed');
  return result.json();
}

async function readInput(request: Request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? '') || !request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > bodyLimit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  try {
    const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        typeof input.operationId !== 'string' || !uuid.test(input.operationId) ||
        typeof input.recoverySecret !== 'string' || !/^[a-f0-9]{64}$/.test(input.recoverySecret)) return null;
    const operation: Operation = {
      p_operation_id: input.operationId,
      p_proof_hash: createHash('sha256').update(input.recoverySecret, 'hex').digest('hex'),
    };
    const keys = Object.keys(input).sort().join(',');
    if (input.action === 'resume' && keys === 'action,operationId,recoverySecret') return { operation };
    if (input.action === 'start' && keys === 'action,operationId,password,recoverySecret' &&
        typeof input.password === 'string' && input.password.length > 0 && input.password.length <= 1024) {
      return { operation, password: input.password as string };
    }
    return null;
  } catch { return null; }
}

async function verifyPassword(config: Configuration, request: Request, userId: string, password: string) {
  const bearer = request.headers.get('Authorization')!;
  const profile = await localFetch(config, '/auth/v1/user', {
    headers: { apikey: supabasePublishableKey, Authorization: bearer },
  });
  if (profile.status === 401 || profile.status === 403) return false;
  if (!profile.ok) throw new Error('Auth unavailable');
  const user = await profile.json();
  if (user.id !== userId || typeof user.email !== 'string' || !user.email) return false;
  const fresh = await localFetch(config, '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { apikey: supabasePublishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: user.email, password }),
  });
  if ([400, 401, 403].includes(fresh.status)) return false;
  if (!fresh.ok) throw new Error('Auth unavailable');
  const verified = await fresh.json();
  if (typeof verified.access_token !== 'string') throw new Error('Invalid verification session');
  // This password grant exists only to prove identity. Revoke just its session.
  const revoke = await localFetch(config, '/auth/v1/logout?scope=local', {
    method: 'POST', headers: { apikey: supabasePublishableKey, Authorization: 'Bearer ' + verified.access_token },
  });
  if (!revoke.ok) throw new Error('Could not close verification session');
  return verified.user?.id === userId;
}

const pending = () => response({ status: 'pending' }, 202);
const completed = () => response({ status: 'completed' });

async function removeObjects(config: Configuration, operation: Operation, userId: string) {
  for (let batch = 0; batch < batchLimit; batch += 1) {
    const list = await rpc(config, 'list', operation);
    if (list.status === 'completed') return true;
    if (list.status !== 'pending' || !Array.isArray(list.objects) || list.objects.length > 100 ||
        list.objects.some(({ bucket, path }) => !buckets.includes(bucket) || typeof path !== 'string' ||
          !path.startsWith(userId + '/') || path.split('/').some(part => !part || part === '.' || part === '..'))) return false;
    if (list.objects.length === 0) return true;
    for (const bucket of buckets) {
      const prefixes = list.objects.filter(object => object.bucket === bucket).map(object => object.path);
      if (prefixes.length === 0) continue;
      const removed = await localFetch(config, '/storage/v1/object/' + bucket, {
        method: 'DELETE', headers: administrativeHeaders(config.key), body: JSON.stringify({ prefixes }),
      });
      if (!removed.ok) return false;
    }
  }
  return false;
}

async function processDeletion(config: Configuration, operation: Operation): Promise<Response> {
  const status = await rpc(config, 'read', operation);
  if (status.status === 'completed') return completed();
  if (status.status === 'missing') return response({ code: 'not_found' }, 404);
  if (status.status !== 'pending' || !status.userId || !uuid.test(status.userId)) return pending();

  try {
    if (!await removeObjects(config, operation, status.userId)) return pending();
    const prepared = await rpc(config, 'prepare', operation);
    if (prepared.status === 'completed') return completed();
    if (prepared.status !== 'ready') return pending();
    const deleted = await localFetch(config, '/auth/v1/admin/users/' + status.userId, {
      method: 'DELETE', headers: administrativeHeaders(config.key),
      body: JSON.stringify({ should_soft_delete: false }),
    });
    if (!deleted.ok && deleted.status !== 404) return pending();
    // A 404 after an interrupted or concurrent request means nothing on its own.
    // The database verifies Auth is gone before issuing a completion receipt.
    return (await rpc(config, 'finish', operation)).status === 'completed' ? completed() : pending();
  } catch { return pending(); }
}

export default {
  async fetch(request: Request): Promise<Response> {
    const config = configuration();
    if (request.method === 'GET') return response({ enabled: config !== null });
    if (request.method !== 'POST') return response({ code: 'method_not_allowed' }, 405);
    if (!config) return response({ code: 'unavailable' }, 503);

    try {
      const input = await readInput(request);
      if (!input) return response({ code: 'invalid_request' }, 400);
      if (input.password !== undefined) {
        const userId = await authenticateAIRequest(request);
        const payload = request.headers.get('Authorization')!.split('.')[1];
        const sessionId = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).session_id;
        if (typeof sessionId !== 'string' || !uuid.test(sessionId)) return response({ code: 'unauthorized' }, 401);
        if (!await verifyPassword(config, request, userId, input.password)) {
          return response({ code: 'verification_failed' }, 403);
        }
        const result = await rpc(config, 'begin', {
          ...input.operation, p_user_id: userId, p_session_id: sessionId,
        });
        if (result.status === 'unauthorized') return response({ code: 'unauthorized' }, 401);
        if (result.status === 'blocked') return response({ code: 'commercial_blocked' }, 409);
        if (result.status === 'manual_review') return response({ code: 'manual_review' }, 409);
        if (result.status === 'conflict') return response({ code: 'confirmation_conflict' }, 409);
        if (result.status === 'completed') return completed();
        if (result.status !== 'pending') return response({ code: 'unavailable' }, 503);
      }
      return await processDeletion(config, input.operation);
    } catch (error) {
      if (error instanceof AIError && error.status === 401) return response({ code: 'unauthorized' }, 401);
      return response({ code: 'unavailable' }, 503);
    }
  },
};
