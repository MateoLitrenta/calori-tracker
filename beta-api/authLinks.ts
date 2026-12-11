import { betaFallbackResponse } from '../build/mobileBetaAuthReturns.ts';
import {
  betaAssociationPaths, betaDistributionDestination, mobileAuthReturnPaths, renderBetaAssociations,
} from '../build/mobileDistribution.ts';

const origin = betaDistributionDestination.apiOrigin;
export const authLinkPaths = [...Object.values(mobileAuthReturnPaths), ...Object.values(betaAssociationPaths)];

type SigningIdentity = { appleAppIdPrefix: string; androidCertificateSha256: string };
// Pin both public identifiers here only after comparing them with the signed binaries.
const reviewedIdentity: SigningIdentity | null = null;

export function createBetaLinkResponder(identity: SigningIdentity | null = reviewedIdentity) {
  const files = identity && renderBetaAssociations({
    channel: 'beta',
    authCallback: origin + mobileAuthReturnPaths.callback,
    recoveryCallback: origin + mobileAuthReturnPaths.recovery,
  }, identity.appleAppIdPrefix, identity.androidCertificateSha256).files;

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
    if (path !== betaAssociationPaths.apple && path !== betaAssociationPaths.android) {
      return new Response(null, { status: 404, headers });
    }
    if (hasQuery) return new Response(null, { status: 400, headers });
    if (!files) return new Response(null, { status: 503, headers });
    headers.set('Content-Type', 'application/json');
    return new Response(method === 'HEAD' ? null : JSON.stringify(files[path]), { headers });
  };
}
