import { getMobileEnvironment, isNativePlatform, type MobileEnvironment } from './mobileEnvironment.ts';
import { nativeStorageDownload, prepareNativeStorageRequest, type NativeStorageDownload } from './mobileStorageTransport.ts';

export interface CaloriRequestInit extends RequestInit { timeoutMs?: number }

interface NativeHttpOptions {
  url: string;
  method: string;
  headers: Record<string, string>;
  data?: unknown;
  connectTimeout: number;
  readTimeout: number;
  responseType: 'text' | 'arraybuffer';
  dataType?: 'formData';
  disableRedirects: boolean;
}

interface NativeHttpResponse {
  status: number;
  headers: Record<string, string>;
  data: unknown;
  url: string;
}

type NativeRequest = (options: NativeHttpOptions) => Promise<NativeHttpResponse>;

interface ApiDependencies {
  environment: () => MobileEnvironment | null;
  native: () => boolean;
  webRequest: typeof fetch;
  nativeRequest: NativeRequest;
}

export const accountDeletionPath = '/api/account/deletion';
const nativePaths = new Set([accountDeletionPath, '/api/ai/chat', '/api/coach/goals', '/api/commercial/status', '/api/foods/barcode']);
const transportError = () => new Error('Calori API request failed');
const abortReason = (signal?: AbortSignal | null) => signal?.reason ?? new DOMException('The request was aborted', 'AbortError');

// AbortSignal.throwIfAborted is unavailable in the oldest supported iOS WebViews.
export function throwIfAborted(signal?: AbortSignal | null): void {
  if (signal?.aborted) throw abortReason(signal);
}

function targetUrl(path: string, environment: MobileEnvironment): string {
  if (!path.startsWith('/api/') || path.includes('\\')) throw transportError();
  const url = new URL(path, environment.apiOrigin);
  if (url.origin !== environment.apiOrigin || !nativePaths.has(url.pathname) || url.hash) throw transportError();
  return url.href;
}

// The native bridge cannot cancel an already issued request. Aborting rejects
// this consumer immediately and discards any late response. Server idempotency
// and the callers' session checks continue to protect writes and account changes.
function waitForNativeResponse<T>(request: Promise<T>, signal: AbortSignal | null | undefined, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (rejected: boolean, value: unknown) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', aborted);
      if (rejected) reject(value); else resolve(value as T);
    };
    const aborted = () => finish(true, abortReason(signal));
    request.then(value => finish(false, value), () => finish(true, transportError()));
    signal?.addEventListener('abort', aborted, { once: true });
    if (signal?.aborted) { aborted(); return; }
    timer = setTimeout(() => finish(true, new DOMException('The request timed out', 'TimeoutError')), timeoutMs);
  });
}

const nativeHttpRequest: NativeRequest = async options => {
  const { CapacitorHttp } = await import('@capacitor/core');
  return CapacitorHttp.request(options);
};

async function sendNativeRequest(options: NativeHttpOptions, signal: AbortSignal | null | undefined,
  nativeRequest: NativeRequest, download?: NativeStorageDownload): Promise<Response> {
  const response = await waitForNativeResponse(Promise.resolve().then(() => {
    throwIfAborted(signal);
    return nativeRequest(options);
  }), signal, options.readTimeout);
  throwIfAborted(signal);
  let responseUrl: URL | undefined;
  try { if (typeof response?.url === 'string') responseUrl = new URL(response.url); } catch { /* Invalid bridge response. */ }
  if (!Number.isInteger(response.status) || response.status < 200 || response.status > 599 ||
      (response.status >= 300 && response.status < 400) ||
      responseUrl?.origin !== new URL(options.url).origin) throw transportError();
  const headers = new Headers(response.headers);
  if (download && response.status >= 200 && response.status < 300) {
    if (response.status !== 200) throw transportError();
    return new Response(nativeStorageDownload(response.data, headers, download), { status: response.status, headers });
  }
  const text = response.data == null ? null : typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
  return new Response(options.method === 'HEAD' || [204, 205].includes(response.status) ? null : text, {
    status: response.status, headers,
  });
}

/** The factory allows protocol tests without contacting a device or a provider. */
export function createCaloriApiRequest(dependencies: ApiDependencies) {
  return async (path: string, options: CaloriRequestInit = {}): Promise<Response> => {
    const { timeoutMs = 60_000, ...init } = options;
    const environment = dependencies.environment();
    const native = dependencies.native();
    throwIfAborted(init.signal);
    if (!environment) {
      if (native) throw transportError(); // A native build never falls back to the production web configuration.
      return dependencies.webRequest(path, init);
    }
    const url = targetUrl(path, environment);
    const deletionRoute = new URL(url).pathname === accountDeletionPath;
    if (deletionRoute && (environment.channel !== 'lab' || path !== accountDeletionPath)) throw transportError();
    if (!native) {
      if (environment.channel !== 'lab') throw transportError();
      return dependencies.webRequest(url, init);
    }
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) throw transportError();
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    if (!['GET', 'POST'].includes(method)) throw transportError();
    let data: unknown;
    if (init.body !== undefined && init.body !== null) {
      if (method !== 'POST' || typeof init.body !== 'string' || headers.get('Content-Type') !== 'application/json') throw transportError();
      try { data = JSON.parse(init.body); } catch { throw transportError(); }
    }
    const publicDeletionRequest = deletionRoute && ((method === 'GET' && data === undefined) ||
      (method === 'POST' && data !== null && typeof data === 'object' && 'action' in data && data.action === 'resume'));
    if (!publicDeletionRequest && !headers.get('Authorization')?.startsWith('Bearer ')) throw transportError();
    const nativeHeaders: Record<string, string> = {};
    headers.forEach((value, name) => { nativeHeaders[name] = value; });
    return sendNativeRequest({
      url, method, headers: nativeHeaders, data,
      connectTimeout: Math.min(10_000, timeoutMs), readTimeout: timeoutMs,
      responseType: 'text', disableRedirects: true,
    }, init.signal, dependencies.nativeRequest);
  };
}

/**
 * Inject only into the native Supabase client's global.fetch option. Auth and
 * PostgREST JSON use the native HTTP bridge, including when Android's WebView
 * has an HTTPS origin and local Supabase serves HTTP. This never patches fetch
 * globally or falls back to WebView requests. Native photo uploads and downloads
 * use the same pinned origin, with an explicit allowlist for the private buckets.
 */
export function createNativeSupabaseFetch(environment: MobileEnvironment, nativeRequest: NativeRequest = nativeHttpRequest): typeof fetch {
  // This snapshot comes from the validated, channel-specific build configuration.
  const { supabaseUrl, supabasePublishableKey } = environment;
  return async (input, init) => {
    let request: Request;
    try { request = new Request(input, init); } catch { throw transportError(); }
    throwIfAborted(request.signal);
    const url = new URL(request.url);
    if (url.origin !== supabaseUrl || url.username || url.password || url.hash ||
        request.headers.get('apikey') !== supabasePublishableKey) throw transportError();
    if (url.pathname.startsWith('/storage/')) {
      const { download, ...storage } = await prepareNativeStorageRequest(request, url, init?.body);
      return sendNativeRequest({
        ...storage, method: request.method,
        connectTimeout: 10_000, readTimeout: 30_000, responseType: download ? 'arraybuffer' : 'text', disableRedirects: true,
      }, request.signal, nativeRequest, download);
    }
    if (!['/auth/v1/', '/rest/v1/'].some(prefix => url.pathname.startsWith(prefix)) ||
        !['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) throw transportError();
    if (init?.body != null && typeof init.body !== 'string') {
      throw new Error('Only JSON requests are supported by the native Supabase laboratory');
    }
    let data: unknown;
    if (request.body) {
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') ?? '')) {
        throw new Error('Only JSON requests are supported by the native Supabase laboratory');
      }
      try { data = JSON.parse(await request.text()); } catch { throw transportError(); }
    }
    const headers: Record<string, string> = {};
    request.headers.forEach((value, name) => { headers[name] = value; });
    return sendNativeRequest({
      url: url.href, method: request.method, headers, data,
      connectTimeout: 10_000, readTimeout: 30_000, responseType: 'text', disableRedirects: true,
    }, request.signal, nativeRequest);
  };
}

export const requestCaloriApi = createCaloriApiRequest({
  environment: getMobileEnvironment,
  native: isNativePlatform,
  webRequest: (input, init) => fetch(input, init),
  nativeRequest: nativeHttpRequest,
});
