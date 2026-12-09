import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { resolve } from 'node:path';
import { supabaseUrl as webSupabaseUrl, supabasePublishableKey as webPublishableKey } from '../src/lib/supabaseConfig.ts';
import { publicSupabaseKey, type DistributionChannel, type MobileEnvironment } from '../src/lib/mobileEnvironment.ts';

const originKeys = ['apiOrigin', 'supabaseUrl', 'authOrigin'] as const;
type Origins = Record<typeof originKeys[number], string>;
type ApprovedOrigins = Readonly<Record<DistributionChannel, Origins | null>>;

// Activate a channel only after reviewing its hosting, backend and link domains.
// Keep this policy independent from the per-build input file.
const approvedOrigins: ApprovedOrigins = { beta: null, production: null };

export const distributionProfiles = {
  beta: { appId: 'app.caloritracker.beta', name: 'Calori Beta', outDir: 'dist-mobile-beta' },
  production: { appId: 'app.caloritracker', name: 'Calori', outDir: 'dist-mobile-production' },
} as const;

const invalid = () => new Error('Invalid Calori mobile distribution configuration');
const productionWebHosts = ['caloritracker.app', new URL(webSupabaseUrl).hostname];

function httpsOrigin(value: unknown): URL {
  if (typeof value !== 'string') throw invalid();
  let url: URL;
  try { url = new URL(value); } catch { throw invalid(); }
  if (url.protocol !== 'https:' || url.origin !== value || url.port ||
      isIP(url.hostname.replace(/^\[|\]$/g, '')) ||
      !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(url.hostname) ||
      /(?:^|\.)(?:localhost|local|internal|test|invalid|example|lan|home|onion)$/.test(url.hostname) ||
      /(?:^|\.)example\.(?:com|net|org)$/.test(url.hostname)) throw invalid();
  return url;
}

export function validateDistributionConfiguration(channel: DistributionChannel, input: unknown,
  policy: ApprovedOrigins = approvedOrigins): MobileEnvironment & { channel: DistributionChannel } {
  const approved = policy[channel];
  if (!approved) throw new Error(`Calori mobile ${channel} has no approved destinations`);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid();
  const values = input as Record<string, unknown>;
  const fields: string[] = ['channel', ...originKeys, 'supabasePublishableKey'];
  if (values.channel !== channel || Object.keys(values).length !== fields.length ||
      Object.keys(values).some(key => !fields.includes(key))) throw invalid();

  const production = policy.production;
  const productionHosts = [
    ...productionWebHosts,
    ...(production ? originKeys.map(key => httpsOrigin(production[key]).hostname) : []),
  ];
  const origins = originKeys.map(key => {
    const url = httpsOrigin(values[key]);
    if (url.origin !== approved[key] || (channel === 'beta' && productionHosts.some(host =>
      url.hostname === host || url.hostname.endsWith('.' + host)))) throw invalid();
    return url.origin;
  });
  const beta = policy.beta;
  if (channel === 'production' && beta) {
    const betaHosts = new Set(originKeys.map(key => httpsOrigin(beta[key]).hostname));
    if (origins.some(origin => betaHosts.has(new URL(origin).hostname))) throw invalid();
  }
  let publishable: string;
  try { publishable = publicSupabaseKey(values.supabasePublishableKey, false); } catch { throw invalid(); }
  if ((channel === 'beta' && publishable === webPublishableKey) ||
      /compile_only|placeholder|synthetic|fictional/i.test(publishable)) throw invalid();

  const [apiOrigin, supabaseUrl, authOrigin] = origins;
  return {
    channel, apiOrigin, supabaseUrl, supabasePublishableKey: publishable,
    authCallback: authOrigin + '/mobile/auth/callback',
    recoveryCallback: authOrigin + '/mobile/auth/recovery',
  };
}

export function readDistributionConfiguration(channel: DistributionChannel, root: string) {
  if (!approvedOrigins[channel]) throw new Error(`Calori mobile ${channel} has no approved destinations`);
  let input: unknown;
  try {
    input = JSON.parse(readFileSync(resolve(root, `mobile-${channel}.local`), 'utf8'));
  } catch {
    throw new Error(`Missing or invalid mobile-${channel}.local configuration`);
  }
  return validateDistributionConfiguration(channel, input);
}

export function distributionContract(configuration: MobileEnvironment & { channel: DistributionChannel }) {
  const { channel, authCallback, recoveryCallback } = configuration;
  const { appId, name } = distributionProfiles[channel];
  const host = new URL(authCallback).hostname;
  return {
    channel, appId, name,
    salesEnabled: false,
    cleartext: false,
    allowMixedContent: false,
    authCallbacks: [authCallback, recoveryCallback],
    android: { appLinks: { host, autoVerify: true, paths: [authCallback, recoveryCallback].map(url => new URL(url).pathname) } },
    ios: { associatedDomains: ['applinks:' + host] },
  };
}
