import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { createMobileBetaStaging, mobileBetaDeployment } from '../server/mobileBetaStaging.ts';

export const { origin: betaOrigin, projectId: betaProject, stagingRef } = mobileBetaDeployment;
export const paths = ['/api/ai/chat', '/api/coach/goals', '/api/foods/barcode', '/api/commercial/status'];
const hostname = new URL(betaOrigin).host;
// The generated DNS label can omit the final -api when Vercel truncates the project name.
const deploymentHost = /^calori-mobile-beta(?:-api)?-[a-z0-9]{9}-mateolitrenta-gmailcoms-projects\.vercel\.app$/;
const publishableKeySha256 = '989262f7ad736f6e0de5443fd56b53af408589bd173a1c5830b9d25cf07f66c9';
// Injected only into the isolated build, from an operator-verified fingerprint.
declare const __CALORI_BETA_SERVICE_HASH__: string | null;

function reject(response: ServerResponse, status: number, code: string) {
  response.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ code }));
}

export function betaNodeHandler(dispatcher: { fetch(request: Request): Promise<Response> }, environment = process.env) {
  const { VERCEL, VERCEL_ENV, VERCEL_PROJECT_ID, VERCEL_URL } = environment;
  // VERCEL_URL is the platform's per-deployment URL. Never select it from request headers.
  const candidate = VERCEL === '1' && VERCEL_ENV === 'production' && VERCEL_PROJECT_ID === betaProject &&
    VERCEL_URL && deploymentHost.test(VERCEL_URL) ? VERCEL_URL : undefined;
  return async (incoming: IncomingMessage, outgoing: ServerResponse) => {
    const path = incoming.url;
    const host = incoming.headers.host;
    if (!host || (host !== hostname && host !== candidate) || !path || !paths.includes(path.split('?', 1)[0])) {
      reject(outgoing, 404, 'not_found');
      return;
    }
    const protocol = incoming.headers['x-forwarded-proto'];
    if (protocol !== undefined && protocol !== 'https') {
      reject(outgoing, 400, 'https_required');
      return;
    }
    try {
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) {
        for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) headers.append(name, item);
      }
      const method = incoming.method ?? 'GET';
      const body = ['GET', 'HEAD', 'OPTIONS'].includes(method) ? undefined : Readable.toWeb(incoming);
      // Both approved hosts share the dispatcher's canonical origin. Leave Origin intact for CORS.
      const request = new Request(new URL(path, betaOrigin), {
        method, headers, body, ...(body ? { duplex: 'half' } : {}),
      } as RequestInit);
      const result = await dispatcher.fetch(request);
      outgoing.writeHead(result.status, Object.fromEntries(result.headers));
      outgoing.end(Buffer.from(await result.arrayBuffer()));
    } catch {
      if (!outgoing.headersSent) reject(outgoing, 500, 'internal_error');
      else outgoing.destroy();
    }
  };
}

const serviceKeySha256 = typeof __CALORI_BETA_SERVICE_HASH__ === 'undefined' ? null : __CALORI_BETA_SERVICE_HASH__;
export default betaNodeHandler(createMobileBetaStaging({
  approved: serviceKeySha256 ? {
    apiOrigin: betaOrigin, vercelProjectId: betaProject, supabaseProjectRef: stagingRef, publishableKeySha256, serviceKeySha256,
  } : null,
}));
