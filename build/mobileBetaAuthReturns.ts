import { betaDistributionDestination, mobileAuthReturnPaths } from './mobileDistribution.ts';

function fallbackPage(recovery: boolean) {
  const instruction = recovery
    ? 'Pedí un enlace nuevo para cambiar tu contraseña y abrilo en el dispositivo donde lo solicitaste.'
    : 'Si ya confirmaste tu correo, iniciá sesión con la contraseña que elegiste al registrarte.';
  return `<!doctype html>
<html lang="es">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Abrí Calori Beta</title>
<main>
  <h1>Abrí Calori Beta</h1>
  <p>${instruction}</p>
</main>
</html>`;
}

const headers = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Content-Type': 'text/html; charset=utf-8',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
};

// This response contract is intentionally unmounted. Rejecting a query here does
// not keep it out of upstream logs. Auth must omit sensitive query data at source.
export function renderBetaAuthReturn(request: Request): Response | null {
  const { origin, pathname, search } = new URL(request.url);
  if (origin !== betaDistributionDestination.apiOrigin ||
      (pathname !== mobileAuthReturnPaths.callback && pathname !== mobileAuthReturnPaths.recovery)) return null;

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } });
  }
  const recovery = pathname === mobileAuthReturnPaths.recovery;
  return new Response(request.method === 'HEAD' ? null : fallbackPage(recovery), {
    status: search ? 400 : 200,
    headers,
  });
}
