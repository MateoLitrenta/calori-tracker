import { requestCaloriApi, throwIfAborted } from '../lib/caloriApi.ts';
import { parseGtin, type BarcodeLookupResponse } from '../lib/foodBarcode.ts';
import { supabase } from '../lib/supabase.ts';

export type BarcodeSearchResult = BarcodeLookupResponse | { status: 'offline' };

export async function lookupBarcode(barcode: string, owner: string, signal: AbortSignal): Promise<BarcodeSearchResult> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 9_000);
  const cancel = () => controller.abort();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    throwIfAborted(signal);
    const { data, error } = await supabase.auth.getSession();
    throwIfAborted(controller.signal);
    const session = data.session;
    if (error) return { status: [400, 401, 403].includes(error.status ?? 0) ? 'unauthorized' : 'offline' };
    if (!session?.access_token || session.user.id !== owner) return { status: 'unauthorized' };
    const response = await requestCaloriApi('/api/foods/barcode', {
      method: 'POST', signal: controller.signal, timeoutMs: 8_000, cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
      body: JSON.stringify({ barcode }),
    });
    if (response.status === 401 || response.status === 403) return { status: 'unauthorized' };
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('Retry-After'));
      return { status: 'rate_limited', retryAfterSeconds: retryAfter > 0 ? retryAfter : undefined };
    }
    const payload = await response.json().catch(() => null) as BarcodeLookupResponse | null;
    if (response.status === 404 && payload?.status === 'not_found') return payload;
    if (response.status === 400 && payload?.status === 'invalid_barcode') return payload;
    if (!response.ok) return { status: 'provider_unavailable' };
    if (payload?.status !== 'found' || parseGtin(payload.product?.barcode) !== payload.product?.barcode
      || payload.product.source !== 'open_food_facts') return { status: 'provider_unavailable' };
    return payload;
  } catch {
    return { status: 'offline' };
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}
