import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createServer } from 'vite';
import checkout from '../../api/commercial/checkout.ts';
import portal from '../../api/commercial/portal.ts';
import quote from '../../api/commercial/quote.ts';
import status from '../../api/commercial/status.ts';
import upgrade from '../../api/commercial/upgrade.ts';
import webhook from '../../api/commercial/paddle/webhook.ts';
import { getPaddleSandboxConfig } from '../../server/paddle/client.ts';
import { inPaddleLaboratory, sandboxUpgradePermit, paddleQuoteLaboratoryEnabled, paddleQuoteOrigin, paddleUpgradeLaboratoryEnabled } from '../../server/paddle/quoteLaboratory.ts';

const quoteMode = paddleQuoteLaboratoryEnabled();
const sandboxUpgrade = inPaddleLaboratory(sandboxUpgradePermit);
const upgradeMode = paddleUpgradeLaboratoryEnabled() || !!sandboxUpgrade;
const origin = quoteMode ? paddleQuoteOrigin : getPaddleSandboxConfig()?.checkoutOrigin;
if (!origin || !process.env.SUPABASE_AI_SECRET_KEY || (process.env.CALORI_PADDLE_QUOTE_MODE !== undefined && !quoteMode) ||
  (process.env.CALORI_PADDLE_UPGRADE_MODE !== undefined && !upgradeMode)) {
  process.exitCode = 1;
  console.error('Falta la configuración local de Paddle Sandbox o el checkout apunta a otro Supabase.');
} else {
  const routes = quoteMode ? new Map([
    ['/api/commercial/status', status],
    ['/api/commercial/quote', quote],
  ]) : new Map([
    ['/api/commercial/status', status],
    ['/api/commercial/checkout', checkout],
    ['/api/commercial/portal', portal],
    ['/api/commercial/paddle/webhook', webhook],
  ]);
  if (sandboxUpgrade) routes.set('/api/commercial/paddle/webhook', webhook);
  if (upgradeMode) {
    routes.set('/api/commercial/upgrade', upgrade);
    routes.set('/api/commercial/upgrade/reconcile', upgrade);
  }
  const server = await createServer({
    server: { host: '127.0.0.1', port: 4230, strictPort: true },
    plugins: [{
      name: 'calori-paddle-sandbox-api',
      configureServer(vite) {
        vite.middlewares.use(async (incoming, outgoing, next) => {
          const url = new URL(incoming.url, origin);
          const handler = routes.get(url.pathname);
          if (!handler) {
            if (!quoteMode || !url.pathname.startsWith('/api/commercial/')) return next();
            outgoing.writeHead(404, { 'Cache-Control': 'no-store' }).end();
            return;
          }
          try {
            const method = incoming.method;
            const headers = new Headers();
            for (const [name, value] of Object.entries(incoming.headers)) {
              if (typeof value === 'string') headers.set(name, value);
              else for (const entry of value ?? []) headers.append(name, entry);
            }
            // Preserve the original bytes so webhook signature verification happens before parsing.
            const body = method === 'GET' || method === 'HEAD' ? undefined : Readable.toWeb(incoming);
            const request = new Request(url, { method, headers, body, duplex: 'half' });
            const response = await inPaddleLaboratory(() => handler.fetch(request));
            outgoing.writeHead(response.status, Object.fromEntries(response.headers));
            if (response.body) await pipeline(Readable.fromWeb(response.body), outgoing);
            else outgoing.end();
          } catch {
            if (!outgoing.headersSent) outgoing.writeHead(503, { 'Cache-Control': 'no-store' });
            if (!outgoing.writableEnded) outgoing.end();
          }
        });
      },
    }],
  });
  await server.listen();
  console.log('Calori Paddle Sandbox · ' + (sandboxUpgrade ? 'sandbox_once' : process.env.CALORI_PADDLE_QUOTE_MODE ?? 'checkout') + ' · ' + origin + '/app');
}
