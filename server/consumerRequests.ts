import { supabaseUrl } from '../src/lib/supabaseConfig.ts';
import { readAIRequest } from './aiSecurity.ts';

export type ConsumerRequestKind = 'withdrawal' | 'cancellation' | 'account_deletion';
type ValidatedSubmission = {
  requestId: string;
  category: ConsumerRequestKind;
  email: string;
  purchaseReference: string | null;
  challengeToken: string;
};
type StoredRequest = {
  request_id: string;
  case_ref: string;
  category: ConsumerRequestKind;
  contact_email: string;
  purchase_reference: string | null;
  ack_sent_at: string | null;
};
type Environment = Record<string, string | undefined>;
type Services = {
  verifyChallenge: (token: string, env: Environment) => Promise<boolean>;
  persist: (value: StoredRequest, env: Environment) => Promise<StoredRequest>;
  sendAcknowledgement: (value: StoredRequest, env: Environment) => Promise<boolean>;
  markAcknowledged: (value: StoredRequest, env: Environment) => Promise<void>;
};

const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const emailPattern = /^[^\s@\u0000-\u001f<>]{1,64}@[^\s@\u0000-\u001f<>]{1,189}\.[A-Za-z]{2,}$/;
const referencePattern = /^[A-Za-z0-9][A-Za-z0-9_ .:/-]{0,99}$/;
const categories = new Set(['withdrawal', 'cancellation', 'account_deletion']);

export function validateConsumerRequest(input: unknown): ValidatedSubmission | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const data = input as Record<string, unknown>;
  if (Object.keys(data).sort().join(',') !==
    ['category', 'challengeToken', 'email', 'purchaseReference', 'requestId', 'website'].sort().join(',')) return null;
  if (data.website !== '' || typeof data.requestId !== 'string' || !idPattern.test(data.requestId) ||
    typeof data.category !== 'string' || !categories.has(data.category) ||
    typeof data.email !== 'string' || data.email.length > 254 || !emailPattern.test(data.email) ||
    typeof data.challengeToken !== 'string' || data.challengeToken.length < 10 || data.challengeToken.length > 4096) {
    return null;
  }
  const purchaseReference = data.purchaseReference;
  if (purchaseReference !== null && typeof purchaseReference !== 'string') return null;
  if (purchaseReference && !referencePattern.test(purchaseReference)) return null;
  return {
    requestId: data.requestId.toLowerCase(),
    category: data.category as ConsumerRequestKind,
    email: data.email.trim().toLowerCase(),
    purchaseReference: purchaseReference || null,
    challengeToken: data.challengeToken,
  };
}
export function caseReference(requestId: string): string {
  return 'CAL-' + requestId.replace(/-/g, '').slice(0, 16).toUpperCase();
}

function configured(env: Environment): boolean {
  return env.CALORI_CONSUMER_REQUESTS_ENABLED === 'true' &&
    Boolean(env.CALORI_TURNSTILE_SITE_KEY && env.CALORI_TURNSTILE_SECRET_KEY &&
      env.CALORI_TURNSTILE_ALLOWED_HOSTS && env.SUPABASE_SUPPORT_SECRET_KEY &&
      env.CALORI_SUPPORT_FROM_EMAIL && env.RESEND_API_KEY);
}
function apiHeaders(secret: string, prefer?: string): HeadersInit {
  const headers: Record<string, string> = { apikey: secret, 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  if (!secret.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + secret;
  return headers;
}
async function verifyTurnstile(token: string, env: Environment): Promise<boolean> {
  const body = new URLSearchParams({ secret: env.CALORI_TURNSTILE_SECRET_KEY!, response: token });
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body, signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return false;
  const result: unknown = await response.json();
  if (!result || typeof result !== 'object') return false;
  const verified = result as { success?: boolean; hostname?: string };
  const hosts = (env.CALORI_TURNSTILE_ALLOWED_HOSTS ?? '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
  return verified.success === true && typeof verified.hostname === 'string' &&
    hosts.includes(verified.hostname.toLowerCase());
}

async function persistRequest(value: StoredRequest, env: Environment): Promise<StoredRequest> {
  const key = env.SUPABASE_SUPPORT_SECRET_KEY!;
  // Only the server-side service role can see public.consumer_requests; RLS denies end users.
  const response = await fetch(supabaseUrl + '/rest/v1/consumer_requests?on_conflict=request_id', {
    method: 'POST',
    headers: apiHeaders(key, 'resolution=ignore-duplicates,return=representation'),
    body: JSON.stringify({
      request_id: value.request_id, case_ref: value.case_ref, category: value.category,
      contact_email: value.contact_email, purchase_reference: value.purchase_reference,
    }), signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('persistence_failed');
  const rows: unknown = await response.json();
  if (Array.isArray(rows) && rows.length === 1) return rows[0] as StoredRequest;
  if (!Array.isArray(rows) || rows.length !== 0) throw new Error('unexpected_persistence_response');
  // A repeated requestId must map back to the same email, category and reference.
  const read = new URL(supabaseUrl + '/rest/v1/consumer_requests');
  read.searchParams.set('request_id', 'eq.' + value.request_id);
  read.searchParams.set('select', 'request_id,case_ref,category,contact_email,purchase_reference,ack_sent_at');
  const previous = await fetch(read, { headers: apiHeaders(key), signal: AbortSignal.timeout(8000) });
  if (!previous.ok) throw new Error('duplicate_lookup_failed');
  const found: unknown = await previous.json();
  if (!Array.isArray(found) || found.length !== 1) throw new Error('duplicate_lookup_failed');
  const row = found[0] as StoredRequest;
  if (row.category !== value.category || row.contact_email !== value.contact_email ||
    row.purchase_reference !== value.purchase_reference || row.case_ref !== value.case_ref) {
    throw new Error('idempotency_key_reused');
  }
  return row;
}

const label: Record<ConsumerRequestKind, { es: string; en: string }> = {
  withdrawal: { es: 'arrepentimiento', en: 'withdrawal' },
  cancellation: { es: 'baja del servicio', en: 'service cancellation' },
  account_deletion: { es: 'eliminación de cuenta', en: 'account deletion' },
};
async function postResend(env: Environment, to: string, subject: string, text: string) {
  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.CALORI_SUPPORT_FROM_EMAIL, to: [to], subject, text }),
    signal: AbortSignal.timeout(8000),
  });
  return resp.ok;
}
async function acknowledge(value: StoredRequest, env: Environment): Promise<boolean> {
  const userEmail = await postResend(env, value.contact_email,
    'Calori: solicitud recibida · ' + value.case_ref,
    'Recibimos tu solicitud de ' + label[value.category].es + '.\nNúmero de gestión: ' + value.case_ref +
    '\nEsta constancia no significa que la cancelación, el reembolso o la eliminación ya se hayan realizado. ' +
    'Para consultas podés responder a este mensaje. No envíes datos de tarjeta ni información de salud.').catch(() => false);
  // Notify support independently. A failure is monitored and blocks go-live readiness.
  const support = env.CALORI_SUPPORT_NOTIFY_EMAIL;
  if (support) {
    await postResend(env, support,
      'Calori: nueva solicitud ' + label[value.category].es + ' · ' + value.case_ref,
      'Nueva solicitud. Caso: ' + value.case_ref + '\nTipo: ' + label[value.category].en +
      '\nCorreo: ' + value.contact_email +
      '\nReferencia informada: ' + (value.purchase_reference ?? '(sin referencia)') +
      '\nConsultar el registro privado para tramitar. No responder con información sensible.').catch(() => false);
  }
  return userEmail;
}
async function markAcknowledged(value: StoredRequest, env: Environment) {
  const key = env.SUPABASE_SUPPORT_SECRET_KEY!;
  const url = new URL(supabaseUrl + '/rest/v1/consumer_requests');
  url.searchParams.set('request_id', 'eq.' + value.request_id);
  const response = await fetch(url, {
    method: 'PATCH', headers: apiHeaders(key),
    body: JSON.stringify({ ack_sent_at: new Date().toISOString() }), signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('ack_status_failed');
}
const defaultServices: Services = {
  verifyChallenge: verifyTurnstile,
  persist: persistRequest,
  sendAcknowledgement: acknowledge,
  markAcknowledged,
};

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
export function createConsumerRequestHandler({
  env = process.env as Environment,
  services = defaultServices,
}: { env?: Environment; services?: Services } = {}) {
  return {
    async fetch(request: Request): Promise<Response> {
      if (request.method === 'GET') {
        return json({ enabled: configured(env), siteKey: configured(env) ? env.CALORI_TURNSTILE_SITE_KEY : null });
      }
      if (request.method !== 'POST') return json({ code: 'method_not_allowed' }, 405);
      if (!configured(env)) return json({ code: 'temporarily_unavailable' }, 503);
      const origin = request.headers.get('Origin');
      if (origin) {
        try { if (new URL(origin).origin !== new URL(request.url).origin) return json({ code: 'forbidden' }, 403); }
        catch { return json({ code: 'forbidden' }, 403); }
      }
      if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        return json({ code: 'invalid_request' }, 400);
      }
      let submission: ValidatedSubmission | null;
      try { submission = validateConsumerRequest(await readAIRequest(request, { maxBytes: 8_192, timeoutMs: 4_000 })); }
      catch { return json({ code: 'invalid_request' }, 400); }
      if (!submission) return json({ code: 'invalid_request' }, 400);
      try {
        if (!await services.verifyChallenge(submission.challengeToken, env)) {
          return json({ code: 'verification_failed' }, 400);
        }
      } catch { return json({ code: 'verification_unavailable' }, 503); }
      const draft: StoredRequest = {
        request_id: submission.requestId,
        case_ref: caseReference(submission.requestId),
        category: submission.category,
        contact_email: submission.email,
        purchase_reference: submission.purchaseReference,
        ack_sent_at: null,
      };
      let stored: StoredRequest;
      try { stored = await services.persist(draft, env); }
      catch { return json({ code: 'request_unavailable' }, 503); }
      // A case is acknowledged only after the database committed it. Repeated requests reuse the same case.
      let emailSent = Boolean(stored.ack_sent_at);
      if (!emailSent) {
        try { emailSent = await services.sendAcknowledgement(stored, env); }
        catch { emailSent = false; }
        if (emailSent) {
          try { await services.markAcknowledged(stored, env); }
          catch { /* Registered request remains recoverable; re-attempt is idempotent. */ }
        }
      }
      return json({ accepted: true, caseNumber: stored.case_ref, emailSent });
    },
  };
}
