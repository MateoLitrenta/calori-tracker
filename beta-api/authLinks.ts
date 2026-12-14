import { betaFallbackResponse } from '../build/mobileBetaAuthReturns.ts';
import {
  betaAssociationPaths, mobileAuthReturnPaths, renderBetaAssetLinks,
} from '../build/mobileDistribution.ts';

export const authLinkPaths = [...Object.values(mobileAuthReturnPaths), betaAssociationPaths.android];

// Public certificate re-verified against the signed Android Beta APK from 8D.6A.
const androidCertificateSha256 = 'A4:84:6A:6A:4C:FB:5E:A7:DA:08:62:1D:3C:93:8C:19:B2:6E:81:32:B6:8F:E8:2C:3C:DD:ED:AB:5F:42:DF:E6';

export function createBetaLinkResponder() {
  const assetLinks = JSON.stringify(renderBetaAssetLinks(androidCertificateSha256));

  return (path: string, method: string, hasQuery: boolean): Response => {
    if (path === mobileAuthReturnPaths.callback || path === mobileAuthReturnPaths.recovery) {
      return betaFallbackResponse(path, method, hasQuery);
    }
    const headers = new Headers({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
    if (method !== 'GET' && method !== 'HEAD') {
      headers.set('Allow', 'GET, HEAD');
      return new Response(null, { status: 405, headers });
    }
    if (path !== betaAssociationPaths.android) {
      return new Response(null, { status: 404, headers });
    }
    if (hasQuery) return new Response(null, { status: 400, headers });
    headers.set('Content-Type', 'application/json');
    return new Response(method === 'HEAD' ? null : assetLinks, { headers });
  };
}
