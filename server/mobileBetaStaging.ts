import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import chat from '../api/ai/chat.ts';
import goals from '../api/coach/goals.ts';
import { createBarcodeHandler } from '../api/foods/barcode.ts';
import { supabasePublishableKey as productionPublicKey, supabaseUrl as productionSupabase } from '../src/lib/supabaseConfig.ts';
import { authenticateAIRequest, aiErrorResponse, aiServiceHeaders, timedJSON } from './aiSecurity.ts';
import { apiFetch, inMobileStaging, mobileStagingContext, type MobileStagingContext } from './mobileStagingContext.ts';
import { lookupOpenFoodFacts } from './openFoodFacts.ts';
import { syntheticGeminiResponse, syntheticOpenFoodFactsResponse } from './syntheticMobileProviders.ts';

export const mobileBetaDeployment = {
  origin: 'https://api-beta.caloritracker.app',
  projectId: 'prj_RiSAhVeACi39ND2d3NQTLrUKQz4w',
  stagingRef: 'lydxhwudfbfpcgftvrkp',
} as const;

export interface ApprovedMobileBetaStaging {
  apiOrigin: string;
  vercelProjectId: string;
  supabaseProjectRef: string;
  publishableKeySha256: string;
  serviceKeySha256: string;
}

// Keep this independent of runtime env and of the app client policy. 8D.2
// requires review of the dedicated project and fingerprints on both sides.
const approvedStaging: ApprovedMobileBetaStaging | null = null;
const productionVercelProject = 'prj_uS28Bgl4CSeONLL3K7wrnLEHVxwj';
const origins = new Set(['capacitor://localhost', 'https://localhost']);
const digest = (key: string) => createHash('sha256').update(key, 'utf8').digest('hex');
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function availableConfiguration(environment: NodeJS.ProcessEnv, approved: ApprovedMobileBetaStaging | null) {
  if (!approved || environment.CALORI_MOBILE_STAGING_ACK !== 'synthetic-only' ||
      environment.VERCEL !== '1' || environment.VERCEL_ENV !== 'production' ||
      !/^prj_[A-Za-z0-9]+$/.test(approved.vercelProjectId) ||
      approved.vercelProjectId === productionVercelProject || environment.VERCEL_PROJECT_ID !== approved.vercelProjectId) return null;

  // The only exception under caloritracker.app belongs to the dedicated Beta project and Staging.
  const betaDomain = approved.apiOrigin === mobileBetaDeployment.origin;
  const betaProject = approved.vercelProjectId === mobileBetaDeployment.projectId;
  if (betaDomain !== betaProject ||
      (betaProject && approved.supabaseProjectRef !== mobileBetaDeployment.stagingRef)) return null;

  const url = URL.parse(approved.apiOrigin);
  if (!url || url.protocol !== 'https:' || approved.apiOrigin !== url.origin || url.port ||
      isIP(url.hostname.replace(/^\[|\]$/g, '')) ||
      !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(url.hostname) ||
      /(?:^|\.)(?:localhost|local|internal|test|invalid|example|lan|home|onion|supabase\.co)$/.test(url.hostname) ||
      (!betaDomain && /(?:^|\.)caloritracker\.app$/.test(url.hostname)) ||
      /(?:^|\.)example\.(?:com|net|org)$/.test(url.hostname) ||
      /^calori-tracker(?:-tan|-.*-mateolitrenta-gmailcoms-projects)\.vercel\.app$/.test(url.hostname)) return null;

  const { CALORI_MOBILE_STAGING_SUPABASE_URL: supabaseUrl,
    CALORI_MOBILE_STAGING_PUBLISHABLE_KEY: publishableKey, CALORI_MOBILE_STAGING_SERVICE_KEY: serviceKey } = environment;
  if (!/^[a-z0-9]{20}$/.test(approved.supabaseProjectRef) || supabaseUrl !== 'https://' + approved.supabaseProjectRef + '.supabase.co' ||
      supabaseUrl === productionSupabase || !publishableKey || !/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(publishableKey) ||
      publishableKey === productionPublicKey || digest(publishableKey) !== approved.publishableKeySha256 ||
      !serviceKey || !/^sb_secret_[A-Za-z0-9_-]{10,}$/.test(serviceKey) || digest(serviceKey) !== approved.serviceKeySha256) return null;
  return { apiOrigin: url.origin, supabaseUrl, publishableKey, serviceKey };
}

const aiQuotaPath = '/rest/v1/rpc/reserve_ai_quota';
const barcodeQuotaPath = '/rest/v1/rpc/reserve_beta_barcode_quota';

async function reserveBetaBarcodeQuota(userId: string): Promise<number | null> {
  const staging = mobileStagingContext();
  if (!staging) throw new Error('Mobile Staging context required');
  const { response, data } = await timedJSON(staging.supabaseUrl + barcodeQuotaPath, {
    method: 'POST',
    headers: aiServiceHeaders(),
    body: JSON.stringify({ p_user_id: userId }),
  }, 5000, 'barcode_quota');

  const retry = data?.retry_after_seconds;
  if (!response.ok || typeof data?.allowed !== 'boolean' || !Number.isInteger(retry) ||
      (data.allowed ? retry !== 0 : retry < 1 || retry > 60)) {
    throw new Error('Beta barcode quota unavailable');
  }
  return data.allowed ? null : retry;
}
const supabaseMethods: ReadonlyMap<string, readonly string[]> = new Map([
  ['/auth/v1/user', ['GET']],
  [aiQuotaPath, ['POST']],
  [barcodeQuotaPath, ['POST']],
  ['/rest/v1/rpc/regularize_coach_goals', ['POST']],
  ['/rest/v1/coach_goals', ['GET', 'POST', 'PATCH']],
  ['/rest/v1/daily_logs', ['GET']],
  ['/rest/v1/workouts', ['GET']],
]);

function isolatedFetch(config: NonNullable<ReturnType<typeof availableConfiguration>>, outbound: typeof fetch): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (url.username || url.password || url.hash) throw new Error('Mobile staging egress refused');
    if (method === 'POST' && url.origin === 'https://generativelanguage.googleapis.com' &&
        /^\/v1beta\/models\/[^/]+:generateContent$/.test(url.pathname)) return syntheticGeminiResponse(init, 'beta');
    if (method === 'GET' && url.origin === 'https://world.openfoodfacts.org' &&
        /^\/api\/v3\.6\/product\/[0-9]{8,14}\.json$/.test(url.pathname)) return syntheticOpenFoodFactsResponse(url, 'beta');
    if (url.origin !== config.supabaseUrl || !supabaseMethods.get(url.pathname)?.includes(method)) {
      throw new Error('Mobile staging egress refused');
    }
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const quota = url.pathname === aiQuotaPath || url.pathname === barcodeQuotaPath;
    if (headers.get('apikey') !== (quota ? config.serviceKey : config.publishableKey) ||
        (quota ? headers.has('Authorization') : !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(headers.get('Authorization') ?? ''))) {
      throw new Error('Mobile staging egress credentials refused');
    }
    return outbound(input, { ...init, redirect: 'error' });
  };
}

// Invoke only from the dedicated API project's adapter. This module is
// intentionally outside /api and adds no public route to the existing web app.
export function createMobileBetaStaging({
  approved = approvedStaging,
  environment = process.env,
  outbound = fetch,
}: {
  approved?: ApprovedMobileBetaStaging | null;
  environment?: NodeJS.ProcessEnv;
  outbound?: typeof fetch;
} = {}) {
  const barcode = createBarcodeHandler({
    lookup: value => lookupOpenFoodFacts(value, apiFetch),
    reserveQuota: reserveBetaBarcodeQuota,
  });
  const routes = new Map([
    ['/api/ai/chat', { methods: ['POST'], execute: chat.fetch }],
    ['/api/coach/goals', { methods: ['GET', 'POST'], execute: goals.fetch }],
    ['/api/foods/barcode', { methods: ['POST'], execute: barcode.fetch }],
    ['/api/commercial/status', { methods: ['GET'], execute: async (request: Request) => {
      try {
        await authenticateAIRequest(request);
        return json({ enabled: false });
      } catch (error) { return aiErrorResponse(error); }
    } }],
  ]);
  const config = availableConfiguration(environment, approved);
  const scope: MobileStagingContext | null = config ? {
    ...config, dailyLimits: { text: 10, image: 3, audio: 3 }, fetch: isolatedFetch(config, outbound),
  } : null;

  return { async fetch(request: Request): Promise<Response> {
    if (!config || !scope) return json({ code: 'mobile_staging_unavailable' }, 503);
    const url = new URL(request.url);
    const route = routes.get(url.pathname);
    if (url.origin !== config.apiOrigin || !route) return json({ code: 'not_found' }, 404);

    const origin = request.headers.get('Origin');
    if (origin && !origins.has(origin)) return json({ code: 'origin_not_allowed' }, 403);
    const method = request.method;
    const cors: Record<string, string> = origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin',
      'Access-Control-Expose-Headers': 'Retry-After, X-Calori-Usage-Changed' } : {};
    if (method === 'OPTIONS' && origin && route.methods.includes(request.headers.get('Access-Control-Request-Method') ?? '')) {
      return new Response(null, { status: 204, headers: { ...cors, 'Cache-Control': 'no-store',
        'Access-Control-Allow-Methods': route.methods.join(', '),
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key' } });
    }
    if (!route.methods.includes(method)) return json({ code: 'method_not_allowed' }, 405);
    const result = await inMobileStaging(scope, () => route.execute(request));
    const headers = new Headers(result.headers);
    for (const [key, value] of Object.entries(cors)) headers.set(key, value);
    return new Response(result.body, { status: result.status, headers });
  } };
}

export default createMobileBetaStaging();
