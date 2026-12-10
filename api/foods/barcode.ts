import { AIError, authenticateAIRequest, readAIRequest } from '../../server/aiSecurity.ts';
import { lookupOpenFoodFacts } from '../../server/openFoodFacts.ts';
import { parseGtin, type BarcodeLookupResponse } from '../../src/lib/foodBarcode.ts';

const minute = 60_000;
const perUserLimit = 5;
const perInstanceLimit = 12;
const statuses = {
  found: 200, invalid_barcode: 400, unauthorized: 401, not_found: 404, rate_limited: 429, provider_unavailable: 503,
};
const lookupBodyLimits = { maxBytes: 512, timeoutMs: 3000 };

function reply(result: BarcodeLookupResponse, status = statuses[result.status]): Response {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
  if (status === 405) headers.Allow = 'POST';
  if (result.status !== 'found' && result.retryAfterSeconds) headers['Retry-After'] = String(result.retryAfterSeconds);
  return Response.json(result, { status, headers });
}

interface BarcodeHandlerOptions {
  authenticate?: typeof authenticateAIRequest;
  lookup?: typeof lookupOpenFoodFacts;
  clock?: () => number;
  reserveQuota?: (owner: string) => Promise<number | null>;
}

export function createBarcodeHandler({
  authenticate = authenticateAIRequest,
  lookup = lookupOpenFoodFacts,
  clock = Date.now,
  reserveQuota,
}: BarcodeHandlerOptions = {}) {
  // Each warm instance limits a rolling minute independently. Open Food Facts
  // enforces the egress-IP limit across instances and can send Retry-After.
  let requestTimes: number[] = [];
  let pausedUntil = 0;
  const userTimes = new Map<string, number[]>();
  const pendingLookups = new Map<string, Promise<BarcodeLookupResponse>>();

  function reserve(owner: string, now: number): number | null {
    const remaining = (until: number) => Math.max(1, Math.ceil((until - now) / 1000));
    if (pausedUntil > now) return remaining(pausedUntil);
    requestTimes = requestTimes.filter(time => time > now - minute);
    for (const [owner, times] of userTimes) {
      const recent = times.filter(time => time > now - minute);
      if (recent.length) userTimes.set(owner, recent);
      else userTimes.delete(owner);
    }
    const calls = userTimes.get(owner) ?? [];
    if (calls.length >= perUserLimit) return remaining(calls[0] + minute);
    if (requestTimes.length >= perInstanceLimit) return remaining(requestTimes[0] + minute);
    requestTimes.push(now);
    calls.push(now);
    userTimes.set(owner, calls);
    return null;
  }

  return { async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') return reply({ status: 'invalid_barcode' }, 405);
    let owner: string;
    try {
      owner = await authenticate(request);
    } catch (error) {
      return reply({ status: error instanceof AIError && error.status === 401 ? 'unauthorized' : 'provider_unavailable' });
    }

    let barcode: string | null = null;
    try {
      if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        return reply({ status: 'invalid_barcode' });
      }
      const input = await readAIRequest(request, lookupBodyLimits);
      if (typeof input === 'object' && input !== null && Object.keys(input).length === 1 && 'barcode' in input) {
        barcode = parseGtin(input.barcode);
      }
    } catch { /* Invalid content never reaches the provider. */ }
    if (!barcode) return reply({ status: 'invalid_barcode' });

    let retryAfterSeconds: number | null;
    try {
      retryAfterSeconds = reserveQuota ? await reserveQuota(owner) : reserve(owner, clock());
    } catch {
      return reply({ status: 'provider_unavailable' });
    }
    if (retryAfterSeconds !== null) return reply({ status: 'rate_limited', retryAfterSeconds });
    let pending = pendingLookups.get(barcode);
    if (!pending) {
      const code = barcode;
      pending = Promise.resolve().then(() => lookup(code)).then(result => {
        if (result.status === 'rate_limited') {
          pausedUntil = Math.max(pausedUntil, clock() + (result.retryAfterSeconds ?? 60) * 1000);
        }
        return result;
      }, (): BarcodeLookupResponse => ({ status: 'provider_unavailable' }))
        .finally(() => pendingLookups.delete(code));
      pendingLookups.set(code, pending);
    }
    return reply(await pending);
  } };
}

export default createBarcodeHandler();
