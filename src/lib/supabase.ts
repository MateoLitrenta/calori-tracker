import { Capacitor } from '@capacitor/core';
import { createClient } from '@supabase/supabase-js';
import { supabaseUrl, supabasePublishableKey } from './supabaseConfig.ts';
import { getMobileEnvironment, isNativePlatform } from './mobileEnvironment.ts';
import { createNativeSupabaseFetch } from './caloriApi.ts';
import { createAndroidAuthStorage } from './androidAuthStorage.ts';

const privatePreview = import.meta.env?.MODE === 'int2';
if (privatePreview && (typeof __INT2_WEB_ORIGIN__ === 'undefined' ||
    location.origin !== __INT2_WEB_ORIGIN__ || String(supabaseUrl) !== 'https://lydxhwudfbfpcgftvrkp.supabase.co')) {
  throw new Error('Invalid preview binding');
}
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
  } : privatePreview ? {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    global: { fetch: async (input, init) => {
      const { previewFetch } = await import('../../scripts/int2/browser.mjs');
      return previewFetch(input, init);
    } },
  } : undefined,
);
