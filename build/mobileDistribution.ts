import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { resolve } from 'node:path';
import { supabaseUrl as webSupabaseUrl, supabasePublishableKey as webPublishableKey } from '../src/lib/supabaseConfig.ts';
import { publicSupabaseKey, type DistributionChannel, type MobileCallbacks, type MobileEnvironment } from '../src/lib/mobileEnvironment.ts';

const originKeys = ['apiOrigin', 'supabaseUrl', 'authOrigin'] as const;
type Origins = Record<typeof originKeys[number], string>;
type BetaApproval = Origins & { supabaseProjectRef: string; publishableKeySha256: string };
type ApprovedOrigins = Readonly<{ beta: BetaApproval | null; production: Origins | null }>;

// Activate a channel only after reviewing its hosting, backend and link domains.
// Keep this policy independent from the per-build input file.
export const distributionProfiles = {
  beta: { appId: 'app.caloritracker.beta', name: 'Calori Beta', outDir: 'dist-mobile-beta' },
  production: { appId: 'app.caloritracker', name: 'Calori', outDir: 'dist-mobile-production' },
} as const;

export const betaDistributionDestination = {
  apiOrigin: 'https://api-beta.caloritracker.app',
  supabaseProjectRef: 'lydxhwudfbfpcgftvrkp',
} as const;

export const approvedOrigins: ApprovedOrigins = {
  beta: {
    apiOrigin: betaDistributionDestination.apiOrigin,
    authOrigin: betaDistributionDestination.apiOrigin,
    supabaseProjectRef: betaDistributionDestination.supabaseProjectRef,
    supabaseUrl: 'https://' + betaDistributionDestination.supabaseProjectRef + '.supabase.co',
    publishableKeySha256: '989262f7ad736f6e0de5443fd56b53af408589bd173a1c5830b9d25cf07f66c9',
  },
  production: null,
};

export const mobileAuthReturnPaths = {
  callback: '/mobile/auth/callback',
  recovery: '/mobile/auth/recovery',
} as const;

export const betaAssociationPaths = {
  apple: '/.well-known/apple-app-site-association',
  android: '/.well-known/assetlinks.json',
} as const;

const invalid = () => new Error('Invalid Calori mobile distribution configuration');
const productionWebHosts = [
  'caloritracker.app', 'calori-tracker.vercel.app', 'calori-tracker-tan.vercel.app', new URL(webSupabaseUrl).hostname,
];

// The current web project's generated deployments share its production Supabase config.
const currentWebDeployment = /^calori-tracker-.+-mateolitrenta-gmailcoms-projects[.]vercel[.]app$/;

function matchesDomain(hostname: string, domains: string[]) {
  return domains.some(domain => hostname === domain || hostname.endsWith('.' + domain));
}

function validateBetaApproval(approved: BetaApproval, publishableKey: string) {
  const { supabaseProjectRef, publishableKeySha256, apiOrigin, supabaseUrl, authOrigin } = approved;
  if (typeof supabaseProjectRef !== 'string' || !/^[a-z0-9]{20}$/.test(supabaseProjectRef) ||
      supabaseUrl !== 'https://' + supabaseProjectRef + '.supabase.co' ||
      [apiOrigin, authOrigin].some(origin => new URL(origin).hostname.endsWith('.supabase.co')) ||
      typeof publishableKeySha256 !== 'string' || !/^[a-f0-9]{64}$/.test(publishableKeySha256) ||
      createHash('sha256').update(publishableKey, 'utf8').digest('hex') !== publishableKeySha256) throw invalid();
}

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
  const betaApproval = policy.beta;
  const usesReviewedBetaApi = betaApproval?.apiOrigin === betaDistributionDestination.apiOrigin &&
    betaApproval.supabaseProjectRef === betaDistributionDestination.supabaseProjectRef;
  const origins = originKeys.map(key => {
    const url = httpsOrigin(values[key]);
    // Only the verified Beta project may use this exact hostname under the public domain.
    const betaDomain = key !== 'supabaseUrl' && usesReviewedBetaApi && url.origin === betaDistributionDestination.apiOrigin;
    if (url.origin !== approved[key] || (channel === 'beta' &&
      (currentWebDeployment.test(url.hostname) || (!betaDomain && matchesDomain(url.hostname, productionHosts))))) throw invalid();
    return url.origin;
  });
  if (channel === 'production') {
    const betaHosts = new Set([
      new URL(betaDistributionDestination.apiOrigin).hostname,
      betaDistributionDestination.supabaseProjectRef + '.supabase.co',
      ...(betaApproval ? originKeys.map(key => httpsOrigin(betaApproval[key]).hostname) : []),
    ]);
    if (origins.some(origin => betaHosts.has(new URL(origin).hostname))) throw invalid();
  }
  let publishable: string;
  try { publishable = publicSupabaseKey(values.supabasePublishableKey, false); } catch { throw invalid(); }
  if ((channel === 'beta' && publishable === webPublishableKey) ||
      /compile_only|placeholder|synthetic|fictional/i.test(publishable)) throw invalid();

  if (channel === 'beta' && policy.beta) validateBetaApproval(policy.beta, publishable);

  const [apiOrigin, supabaseUrl, authOrigin] = origins;
  return {
    channel, apiOrigin, supabaseUrl, supabasePublishableKey: publishable,
    authCallback: authOrigin + mobileAuthReturnPaths.callback,
    recoveryCallback: authOrigin + mobileAuthReturnPaths.recovery,
  };
}

export function readDistributionConfiguration<Channel extends DistributionChannel>(channel: Channel, root: string) {
  if (!approvedOrigins[channel]) throw new Error(`Calori mobile ${channel} has no approved destinations`);
  let input: unknown;
  try {
    input = JSON.parse(readFileSync(resolve(root, `mobile-${channel}.local`), 'utf8'));
  } catch {
    throw new Error(`Missing or invalid mobile-${channel}.local configuration`);
  }
  return { ...validateDistributionConfiguration(channel, input), channel };
}

export function distributionContract(configuration: MobileCallbacks & { channel: DistributionChannel }) {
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

/** Only a public SHA-256 fingerprint is needed to review Digital Asset Links. */
export function renderBetaAssetLinks(androidCertificateSha256: unknown) {
  if (typeof androidCertificateSha256 !== 'string' || !/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/i.test(androidCertificateSha256)) {
    throw new Error('Invalid Calori Beta association signing identifiers');
  }
  return [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: distributionProfiles.beta.appId,
      sha256_cert_fingerprints: [androidCertificateSha256.toUpperCase()],
    },
  }];
}

function appleAssociation(appleAppIdPrefix: unknown, paths: string[]) {
  if (typeof appleAppIdPrefix !== 'string' || !/^[A-Z0-9]{10}$/.test(appleAppIdPrefix)) {
    throw new Error('Invalid Calori Beta association signing identifiers');
  }
  return {
    applinks: {
      details: [{
        appIDs: [appleAppIdPrefix + '.' + distributionProfiles.beta.appId],
        components: paths.map(path => ({ '/': path })),
      }],
    },
  };
}

/** iOS-only review payload for the fixed Beta hostname and return paths. */
export function renderBetaAppleAssociation(appleAppIdPrefix: unknown) {
  return {
    host: new URL(betaDistributionDestination.apiOrigin).hostname,
    files: { [betaAssociationPaths.apple]: appleAssociation(appleAppIdPrefix, Object.values(mobileAuthReturnPaths)) },
  };
}

/** Prepare public association payloads locally. The deployment and native signing stay separate. */
export function renderBetaAssociations(configuration: MobileCallbacks & { channel: 'beta' },
  appleAppIdPrefix: unknown, androidCertificateSha256: unknown) {
  if (configuration.channel !== 'beta') throw new Error('Invalid Calori Beta association signing identifiers');
  const authOrigin = httpsOrigin(URL.parse(configuration.authCallback)?.origin);
  if (configuration.authCallback !== authOrigin.origin + mobileAuthReturnPaths.callback ||
      configuration.recoveryCallback !== authOrigin.origin + mobileAuthReturnPaths.recovery ||
      authOrigin.hostname.endsWith('.supabase.co') || currentWebDeployment.test(authOrigin.hostname) ||
      (authOrigin.origin !== betaDistributionDestination.apiOrigin && matchesDomain(authOrigin.hostname, productionWebHosts))) {
    throw invalid();
  }
  const { android, ios } = distributionContract(configuration);
  return {
    host: android.appLinks.host,
    native: { android, ios },
    files: {
      [betaAssociationPaths.apple]: appleAssociation(appleAppIdPrefix, android.appLinks.paths),
      [betaAssociationPaths.android]: renderBetaAssetLinks(androidCertificateSha256),
    },
  };
}
