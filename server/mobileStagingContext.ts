import { AsyncLocalStorage } from 'node:async_hooks';
import { supabaseUrl, supabasePublishableKey } from '../src/lib/supabaseConfig.ts';

export interface MobileStagingContext {
  supabaseUrl: string;
  publishableKey: string;
  serviceKey: string;
  dailyLimits: Record<'text' | 'image' | 'audio', number>;
  fetch: typeof fetch;
}

// Only the isolated dispatcher sets this scope. Existing web and Lab entry
// points preserve their own defaults, including while Beta requests overlap.
const active = new AsyncLocalStorage<MobileStagingContext>();
export const mobileStagingContext = () => active.getStore();
export const inMobileStaging = <T>(context: MobileStagingContext, work: () => T) => active.run(context, work);

// Server-owned transport metadata. No request body, bearer or browser flag can select it.
export function simulatedAIEnvironment() {
  if (mobileStagingContext()) return 'mobile_staging';
  if (process.env.CALORI_MOBILE_LAB_ACK === 'synthetic-only' && !process.env.VERCEL && !process.env.VERCEL_ENV) return 'mobile_lab';
  return undefined;
}

export function apiSupabase() {
  const staging = mobileStagingContext();
  return staging ?? { supabaseUrl, publishableKey: supabasePublishableKey };
}

export const apiServiceKey = () => mobileStagingContext()?.serviceKey ?? process.env.SUPABASE_AI_SECRET_KEY;

export const apiFetch: typeof fetch = (input, init) =>
  (mobileStagingContext()?.fetch ?? fetch)(input, init);
