import { Capacitor } from '@capacitor/core';
import { createClient } from '@supabase/supabase-js';
import { supabaseUrl, supabasePublishableKey } from './supabaseConfig.ts';
import { getMobileEnvironment, isNativePlatform } from './mobileEnvironment.ts';
import { createNativeSupabaseFetch } from './caloriApi.ts';
import { createAndroidAuthStorage } from './androidAuthStorage.ts';

const mobile = getMobileEnvironment();
const native = isNativePlatform();
if (native && !mobile) throw new Error('Missing Calori mobile laboratory configuration');
const androidStorage = native && mobile && Capacitor.getPlatform() === 'android'
  ? createAndroidAuthStorage(mobile.supabaseUrl)
  : undefined;
export const supabase = createClient(
  mobile?.supabaseUrl ?? supabaseUrl,
  mobile?.supabasePublishableKey ?? supabasePublishableKey,
  mobile ? {
    auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true, ...androidStorage },
    ...(native ? { global: { fetch: createNativeSupabaseFetch(mobile) } } : {}),
  } : undefined,
);
