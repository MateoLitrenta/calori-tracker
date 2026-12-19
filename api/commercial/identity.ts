import { authenticateAIRequest, AIError } from '../../server/aiSecurity.ts';
import { commercialSchemaReady, resolveCommercialIdentity } from '../../server/commercial.ts';
import { apiSupabase } from '../../server/mobileStagingContext.ts';

const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
const reject = (status: number) => Response.json({ code: 'identity_unavailable' }, { status, headers });

export function identityLaboratoryEnabled() {
  return commercialSchemaReady() && !process.env.VERCEL && !process.env.VERCEL_ENV &&
    process.env.CALORI_COMMERCIAL_IDENTITY_MODE === 'synthetic-only' &&
    apiSupabase().supabaseUrl === 'http://127.0.0.1:56321';
}

// Explicit enrollment in the isolated laboratory. No side effects on status GET.
export default {
  async fetch(request: Request): Promise<Response> {
    if (!identityLaboratoryEnabled()) return reject(404);
    if (request.method !== 'POST') return reject(405);
    const url = new URL(request.url);
    if (url.origin !== 'http://127.0.0.1:4230' || request.headers.get('Origin') !== url.origin ||
      url.pathname !== '/api/commercial/identity' || url.search || request.body !== null) return reject(400);
    try {
      const owner = await authenticateAIRequest(request);
      return Response.json(await resolveCommercialIdentity(owner), { headers });
    } catch (error) {
      return reject(error instanceof AIError && error.status === 401 ? 401 : 503);
    }
  },
};
