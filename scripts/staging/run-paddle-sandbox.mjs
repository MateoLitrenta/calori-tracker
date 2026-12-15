import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createServer } from 'vite';
import identity, { identityLaboratoryEnabled } from '../../api/commercial/identity.ts';
import checkout from '../../api/commercial/checkout.ts';
import portal from '../../api/commercial/portal.ts';
import quote from '../../api/commercial/quote.ts';
import status from '../../api/commercial/status.ts';
import upgrade from '../../api/commercial/upgrade.ts';
import webhook from '../../api/commercial/paddle/webhook.ts';
import { getPaddleSandboxConfig } from '../../server/paddle/client.ts';
import { inPaddleLaboratory, sandboxUpgradePermit, paddleQuoteLaboratoryEnabled, paddleQuoteOrigin, paddleUpgradeLaboratoryEnabled } from '../../server/paddle/quoteLaboratory.ts';

const identityMode = identityLaboratoryEnabled();
const quoteMode = paddleQuoteLaboratoryEnabled();
const sandboxUpgrade = inPaddleLaboratory(sandboxUpgradePermit);
const upgradeMode = paddleUpgradeLaboratoryEnabled() || !!sandboxUpgrade;
const origin = identityMode || quoteMode ? paddleQuoteOrigin : getPaddleSandboxConfig()?.checkoutOrigin;
if ((process.env.CALORI_COMMERCIAL_IDENTITY_MODE !== undefined && !identityMode) ||
  (identityMode && (quoteMode || upgradeMode || process.env.CALORI_PADDLE_SANDBOX_SALES === 'true')) ||
  !origin || !process.env.SUPABASE_AI_SECRET_KEY || (process.env.CALORI_PADDLE_QUOTE_MODE !== undefined && !quoteMode) ||
  (process.env.CALORI_PADDLE_UPGRADE_MODE !== undefined && !upgradeMode)) {
  process.exitCode = 1;
  console.error('Falta la configuración local de Paddle Sandbox o el checkout apunta a otro Supabase.');
} else {
  const routes = identityMode ? new Map([['/api/commercial/identity', identity]]) : quoteMode ? new Map([
    ['/api/commercial/status', status],
    ['/api/commercial/quote', quote],
  ]) : new Map([
    ['/api/commercial/status', status],
    ['/api/commercial/checkout', checkout],
    ['/api/commercial/portal', portal],
    ['/api/commercial/paddle/webhook', webhook],
  ]);
  if (sandboxUpgrade) {
    const { openUpgradeInbox } = await import('./paddle-upgrade-inbox.mjs');
    const { upgradeInboxHandlers } = await import('../../server/paddle/webhooks.ts');
    const inbox = openUpgradeInbox(sandboxUpgrade);
    const receiver = upgradeInboxHandlers(sandboxUpgrade, inbox.persist);
    routes.set('/api/commercial/paddle/webhook', receiver);
    inbox.start(receiver.process);
  }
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
            if ((!identityMode && !quoteMode) || !url.pathname.startsWith('/api/commercial/')) return next();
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
            const emptyIdentity = handler === identity && !headers.has('transfer-encoding') && !Number(headers.get('content-length'));
            const body = method === 'GET' || method === 'HEAD' || emptyIdentity ? undefined : Readable.toWeb(incoming);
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
  console.log(identityMode ? 'Calori 7D.1 · ' + origin : 'Calori Paddle Sandbox · ' + (sandboxUpgrade ? 'sandbox_once' : process.env.CALORI_PADDLE_QUOTE_MODE ?? 'checkout') + ' · ' + origin + '/app');
}
