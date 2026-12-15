import { AIError, aiServiceHeaders, authenticateAIRequest, timedJSON } from '../aiSecurity.ts';
import { supabaseUrl } from '../../src/lib/supabaseConfig.ts';

const sandboxAPI = 'https://sandbox-api.paddle.com';
function isLocalDatabase(url: string) {
  const configured = process.env.CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL;
  if (configured === undefined) return url === 'http://127.0.0.1:54321';
  // The retained mobile laboratory owns the default port. Keep the Paddle copy separate.
  return configured === 'http://127.0.0.1:56321' && url === configured;
}
export const sandboxPortalOrigin = 'https://sandbox-customer-portal.paddle.com';

export interface PaddleSandboxConfig {
  apiKey: string;
  clientToken: string;
  webhookSecret: string;
  market: string;
  checkoutOrigin: string;
  salesEnabled: boolean;
}

export function isPaddleSandboxLaboratory() {
  return !process.env.VERCEL && !process.env.VERCEL_ENV && isLocalDatabase(supabaseUrl) &&
    process.env.CALORI_COMMERCIAL_REQUIRE_SCHEMA === 'true' &&
    process.env.CALORI_PADDLE_ENVIRONMENT === 'sandbox' &&
    process.env.CALORI_PADDLE_LAB_ACK === 'synthetic-only';
}

export function getPaddleSandboxConfig(): PaddleSandboxConfig | null {
  if (!isPaddleSandboxLaboratory()) return null;
  const apiKey = process.env.CALORI_PADDLE_API_KEY;
  const clientToken = process.env.CALORI_PADDLE_CLIENT_TOKEN;
  const webhookSecret = process.env.CALORI_PADDLE_WEBHOOK_SECRET;
  // The destination secret is an opaque HMAC key. Keep its punctuation and bytes intact.
  if (!paddleSandboxAPIKey(apiKey) ||
    !clientToken || !/^test_[A-Za-z0-9_]+$/.test(clientToken) ||
    !webhookSecret || !/^pdl_ntfset_[!-~]+$/.test(webhookSecret)) return null;
  return {
    apiKey, clientToken, webhookSecret, market: 'GLOBAL', checkoutOrigin: 'http://127.0.0.1:4230',
    salesEnabled: process.env.CALORI_PADDLE_SANDBOX_SALES === 'true',
  };
}

export function paddleSandboxAPIKey(value: unknown): value is string {
  return typeof value === 'string' && /^pdl_sdbx_[A-Za-z0-9_]+$/.test(value);
}

export function paddleEntityId(value: unknown, prefix: string): value is string {
  return typeof value === 'string' && value.startsWith(prefix + '_') &&
    /^[a-z0-9]{26}$/.test(value.slice(prefix.length + 1));
}

export function paddleObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

export class PaddleRequestError extends Error {
  readonly status: number;
  readonly retryAfter?: string;
  constructor(status: number, retryAfter?: string) {
    super('Paddle request failed');
    this.status = status;
    this.retryAfter = retryAfter;
  }

  get definiteProviderRejection() {
    // Timeouts, conflicts, rate limiting and provider faults may hide a write.
    return [400, 401, 403, 404, 422].includes(this.status);
  }
}

async function paddleEnvelope(config: Pick<PaddleSandboxConfig, 'apiKey'>, path: string, init: RequestInit = {}, timeoutMs = 3500) {
  // The API key is only sent to the pinned Sandbox origin, without redirects.
  if (!path.startsWith('/') || new URL(path, sandboxAPI).origin !== sandboxAPI) throw new PaddleRequestError(0);
  try {
    const { response, data } = await timedJSON(sandboxAPI + path, {
      ...init,
      headers: { Authorization: 'Bearer ' + config.apiKey, 'Content-Type': 'application/json', 'Paddle-Version': '1' },
      cache: 'no-store', redirect: 'error',
    }, timeoutMs, 'paddle');
    if (!response.ok) {
      throw new PaddleRequestError(response.status, response.status === 429 ? response.headers.get('Retry-After') ?? undefined : undefined);
    }
    return paddleObject(data);
  } catch (error) {
    if (error instanceof PaddleRequestError) throw error;
    throw new PaddleRequestError(0);
  }
}

export async function paddleReadEnvelope(config: Pick<PaddleSandboxConfig, 'apiKey'>, path: string) {
  return paddleEnvelope(config, path, { method: 'GET' });
}

async function paddleData(config: Pick<PaddleSandboxConfig, 'apiKey'>, path: string, init?: RequestInit, timeoutMs?: number) {
  return (await paddleEnvelope(config, path, init, timeoutMs)).data;
}

export async function paddleRequest(config: Pick<PaddleSandboxConfig, 'apiKey'>, path: string, init?: RequestInit, timeoutMs?: number) {
  const value = paddleObject(await paddleData(config, path, init, timeoutMs));
  if (!Object.keys(value).length) throw new PaddleRequestError(0);
  return value;
}

export async function paddleList(config: PaddleSandboxConfig, path: string) {
  const value = await paddleData(config, path);
  if (!Array.isArray(value)) throw new PaddleRequestError(0);
  return value.map(paddleObject);
}

export async function paddleRpc(name: string, parameters: Record<string, unknown>): Promise<unknown> {
  if (!isLocalDatabase(supabaseUrl) || !/^[a-z_]+$/.test(name)) throw new PaddleRequestError(0);
  const { response, data } = await timedJSON(supabaseUrl + '/rest/v1/rpc/' + name, {
    method: 'POST', headers: aiServiceHeaders(), body: JSON.stringify(parameters), redirect: 'error', cache: 'no-store',
  }, 2500, 'paddle_store');
  if (!response.ok) throw new PaddleRequestError(0);
  return data;
}

export function paddleReply(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
}

const errors = {
  invalid_request: ['Solicitud inválida.', 'Invalid request.'],
  method_not_allowed: ['Método no permitido.', 'Method not allowed.'],
  unauthorized: ['Volvé a iniciar sesión.', 'Sign in again.'],
  paddle_unavailable: ['El checkout de prueba no está disponible.', 'Test checkout is unavailable.'],
  paddle_checkout_pending: ['Hay un checkout pendiente para tu cuenta.', 'Your account has a pending checkout.'],
  paddle_subscription_exists: ['Ya tenés una suscripción vigente.', 'You already have a current subscription.'],
  paddle_portal_unavailable: ['El portal de prueba no está disponible para tu cuenta.', 'The test portal is unavailable for your account.'],
  paddle_quote_unavailable: ['La cotización de prueba no está disponible.', 'The test quote is unavailable.'],
  paddle_upgrade_unavailable: ['El cambio de prueba no está disponible.', 'The test upgrade is unavailable.'],
} as const;

type PaddleErrorCode = keyof typeof errors;

export function paddleError(code: PaddleErrorCode, status: number) {
  return new AIError(code, status, errors[code][0]);
}

export function paddleErrorResponse(request: Request, error: unknown, fallback: PaddleErrorCode) {
  const code = error instanceof AIError && Object.hasOwn(errors, error.code)
    ? error.code as PaddleErrorCode : fallback;
  const status = error instanceof AIError && code === error.code ? error.status : 503;
  const language = new URL(request.url).searchParams.get('lang');
  return paddleReply({ error: errors[code][language === 'en' ? 1 : 0], code }, status);
}

export async function authorizePaddleRequest(request: Request) {
  if (request.method !== 'POST') throw paddleError('method_not_allowed', 405);
  const config = getPaddleSandboxConfig();
  if (!config) throw paddleError('paddle_unavailable', 503);
  if (request.headers.get('Origin') !== config.checkoutOrigin ||
    new URL(request.url).origin !== config.checkoutOrigin) throw paddleError('invalid_request', 403);
  return { config, userId: await authenticateAIRequest(request) };
}

export async function readPaddleSelectionBody(request: Request, fields: readonly string[] = ['plan', 'interval']) {
  if (request.headers.get('Content-Type')?.split(';', 1)[0].trim() !== 'application/json' ||
    !request.body) throw paddleError('invalid_request', 400);
  const reader = request.body.getReader();
  try {
    const input = new Uint8Array(512);
    let offset = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (offset + chunk.value.byteLength > input.byteLength) {
        await reader.cancel();
        throw paddleError('invalid_request', 400);
      }
      input.set(chunk.value, offset);
      offset += chunk.value.byteLength;
    }
    const value = paddleObject(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(input.subarray(0, offset))));
    if (Object.keys(value).length !== fields.length || !fields.every(field => Object.hasOwn(value, field))) {
      throw paddleError('invalid_request', 400);
    }
    return value;
  } catch { throw paddleError('invalid_request', 400); }
  finally { reader.releaseLock(); }
}

export async function readCheckoutSelection(request: Request) {
  const { plan, interval } = await readPaddleSelectionBody(request);
  if ((plan !== 'pro' && plan !== 'ultra') || (interval !== 'month' && interval !== 'year')) {
    throw paddleError('invalid_request', 400);
  }
  return { plan, interval } as const;
}
