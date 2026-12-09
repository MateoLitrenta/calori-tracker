import { Capacitor } from '@capacitor/core';
import { createClient } from '@supabase/supabase-js';
import { supabaseUrl, supabasePublishableKey } from './supabaseConfig.ts';
import { getMobileEnvironment, isNativePlatform } from './mobileEnvironment.ts';
import { createNativeSupabaseFetch } from './caloriApi.ts';
import { createAndroidAuthStorage } from './androidAuthStorage.ts';

const mobile = getMobileEnvironment();
const native = isNativePlatform();
const web = import.meta.env?.VITE_CALORI_MOBILE === 'true' ? undefined : { supabaseUrl, supabasePublishableKey };
const configuration = mobile ?? web;
if (!configuration || (native && !mobile)) throw new Error('Missing Calori mobile configuration');
if ((mobile?.channel === 'beta' || mobile?.channel === 'production') && !native) {
  throw new Error('Calori mobile distribution requires a native host');
}
const androidStorage = native && mobile && Capacitor.getPlatform() === 'android'
  ? createAndroidAuthStorage(mobile.supabaseUrl)
  : undefined;
export const supabase = createClient(
  configuration.supabaseUrl,
  configuration.supabasePublishableKey,
  mobile ? {
    auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true, ...androidStorage },
    ...(native ? { global: { fetch: createNativeSupabaseFetch(mobile) } } : {}),
  } : undefined,
);
