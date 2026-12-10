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

export function apiSupabase() {
  const staging = mobileStagingContext();
  return staging ?? { supabaseUrl, publishableKey: supabasePublishableKey };
}

export const apiServiceKey = () => mobileStagingContext()?.serviceKey ?? process.env.SUPABASE_AI_SECRET_KEY;

export const apiFetch: typeof fetch = (input, init) =>
  (mobileStagingContext()?.fetch ?? fetch)(input, init);
