export interface MobileEnvironment {
  channel: 'lab' | 'beta' | 'production';
  apiOrigin: string;
  supabaseUrl: string;
  supabasePublishableKey: string;
  authCallback: string;
  recoveryCallback: string;
}

export type MobileCallbacks = Pick<MobileEnvironment, 'authCallback' | 'recoveryCallback'>;
export const labCallbacks: MobileCallbacks = {
  authCallback: 'calorilab://auth/callback',
  recoveryCallback: 'calorilab://auth/recovery',
};

declare const __CALORI_MOBILE_CONFIG__: MobileEnvironment;
export type DistributionChannel = Exclude<MobileEnvironment['channel'], 'lab'>;

type EnvironmentValues = Readonly<Record<string, unknown>>;
const invalidEnvironment = () => new Error('Invalid Calori mobile laboratory configuration');

/** This first native build can only connect to an explicitly configured local lab. */
function localOrigin(value: unknown): string {
  if (typeof value !== 'string' || value.trim() !== value) throw invalidEnvironment();
  let url: URL;
  try { url = new URL(value); } catch { throw invalidEnvironment(); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) throw invalidEnvironment();
  const host = url.hostname.toLowerCase();
  const ipv4 = host.split('.').map(Number);
  const isPrivateIPv4 = /^\d+\.\d+\.\d+\.\d+$/.test(host) && ipv4.every(part => part >= 0 && part <= 255) &&
    (ipv4[0] === 127 || ipv4[0] === 10 || (ipv4[0] === 192 && ipv4[1] === 168) ||
      (ipv4[0] === 172 && ipv4[1] >= 16 && ipv4[1] <= 31));
  const isPrivateIPv6 = host === '[::1]' || /^\[f[cd][\da-f]{2}:/i.test(host);
  if (host !== 'localhost' && !isPrivateIPv4 && !isPrivateIPv6) throw invalidEnvironment();
  return url.origin;
}

export function publicSupabaseKey(value: unknown, allowLegacyAnon = true): string {
  if (typeof value !== 'string' || value.trim() !== value) throw invalidEnvironment();
  if (/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(value)) return value;
  if (!allowLegacyAnon) throw invalidEnvironment();
  // The local Supabase CLI may still expose the legacy, public anon JWT.
  const parts = value.split('.');
  if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) throw invalidEnvironment();
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload?.role === 'anon') return value;
  } catch { /* Never return the invalid value or its decoded contents. */ }
  throw invalidEnvironment();
}

/** Pure validator, shared with the Vite build and the local native commands. */
export function validateMobileEnvironment(values: EnvironmentValues): MobileEnvironment {
  if (values.VITE_CALORI_MOBILE !== 'true' || values.VITE_CALORI_MOBILE_LAB_ACK !== 'synthetic-only') {
    throw invalidEnvironment();
  }
  return {
    channel: 'lab',
    apiOrigin: localOrigin(values.VITE_CALORI_API_ORIGIN),
    supabaseUrl: localOrigin(values.VITE_CALORI_SUPABASE_URL),
    supabasePublishableKey: publicSupabaseKey(values.VITE_CALORI_SUPABASE_PUBLISHABLE_KEY),
    ...labCallbacks,
  };
}

export function getMobileEnvironment(values?: EnvironmentValues): MobileEnvironment | null {
  if (values) return values.VITE_CALORI_MOBILE === 'true' ? validateMobileEnvironment(values) : null;
  return typeof __CALORI_MOBILE_CONFIG__ === 'undefined' ? null : __CALORI_MOBILE_CONFIG__;
}

export function isNativePlatform(): boolean {
  const runtime = (globalThis as typeof globalThis & {
    Capacitor?: { isNativePlatform?: () => boolean };
  }).Capacitor;
  return runtime?.isNativePlatform?.() === true;
}
