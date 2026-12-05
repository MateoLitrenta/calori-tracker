import { createClient } from '@supabase/supabase-js';
import { supabaseUrl, supabasePublishableKey } from './supabaseConfig.ts';
import { getMobileEnvironment, isNativePlatform } from './mobileEnvironment.ts';
import { createNativeSupabaseFetch } from './caloriApi.ts';

const mobile = getMobileEnvironment();
const native = isNativePlatform();
if (native && !mobile) throw new Error('Missing Calori mobile laboratory configuration');
export const supabase = createClient(
  mobile?.supabaseUrl ?? supabaseUrl,
  mobile?.supabasePublishableKey ?? supabasePublishableKey,
  mobile ? {
    auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true },
    ...(native ? { global: { fetch: createNativeSupabaseFetch(mobile) } } : {}),
  } : undefined,
);
