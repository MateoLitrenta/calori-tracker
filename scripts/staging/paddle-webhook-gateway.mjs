import { createServer, request } from 'node:http';
import { performance } from 'node:perf_hooks';

const host = '127.0.0.1';
const gatewayPort = 4231;
const webhookPort = 4230;
const webhookPath = '/api/commercial/paddle/webhook';
const maxBodyBytes = 128 * 1024;
const burst = 100;
const requestsPerSecond = 4;
const maxInFlight = 16;

let tokens = burst;
let lastRefill = performance.now();
let inFlight = 0;

const publicCodes = new Map([
  [200, 'accepted'],
  [400, 'invalid_notification'],
  [401, 'invalid_signature'],
  [404, 'not_available'],
  [405, 'method_not_allowed'],
  [413, 'notification_too_large'],
  [417, 'unsupported_expectation'],
  [429, 'rate_limited'],
  [503, 'try_again'],
]);

function reply(response, status) {
  if (response.destroyed || response.writableEnded) return;
  const body = JSON.stringify({ code: publicCodes.get(status) });
  const headers = {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
    Connection: 'close',
  };
  if (status === 405) headers.Allow = 'POST';
  if (status === 429) headers['Retry-After'] = '1';
  if (status === 503) headers['Retry-After'] = '30';
  response.writeHead(status, headers).end(body);
}

function takeRequestSlot() {
  const now = performance.now();
  tokens = Math.min(burst, tokens + (now - lastRefill) * requestsPerSecond / 1000);
  lastRefill = now;
  if (tokens < 1 || inFlight >= maxInFlight) return false;
  tokens -= 1;
  inFlight += 1;
  return true;
}

async function readBody(incoming) {
  const chunks = [];
  let size = 0;
  for await (const chunk of incoming.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBodyBytes) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

function forward(body, signature, signal) {
  return new Promise((resolve) => {
    const upstream = request({
      hostname: host,
      port: webhookPort,
      path: webhookPath,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': body.length,
        'Paddle-Signature': signature,
      },
      signal,
    }, (response) => {
      response.on('error', () => {});
      response.destroy();
      const status = response.statusCode;
      resolve([200, 400, 401, 404, 413, 503].includes(status) ? status : 503);
    });
    upstream.once('error', () => resolve(503));
    upstream.end(body);
  });
}

async function handle(incoming, outgoing, expectContinue = false) {
  if (incoming.url !== webhookPath) return reply(outgoing, 404);
  if (incoming.method !== 'POST') return reply(outgoing, 405);
  if (Number(incoming.headers['content-length']) > maxBodyBytes) return reply(outgoing, 413);

  const signatures = incoming.headersDistinct['paddle-signature'] ?? [];
  const [signature] = signatures;
  if (signatures.length !== 1 || !signature || signature.length > 1024) return reply(outgoing, 401);
  if (!takeRequestSlot()) return reply(outgoing, 429);

  const clientLifetime = new AbortController();
  outgoing.once('close', () => clientLifetime.abort());
  incoming.setTimeout(6000, () => incoming.destroy());

  try {
    if (expectContinue) outgoing.writeContinue();
    const body = await readBody(incoming);
    if (!body) return reply(outgoing, 413);
    if (body.length === 0) return reply(outgoing, 400);
    const signal = AbortSignal.any([clientLifetime.signal, AbortSignal.timeout(14000)]);
    reply(outgoing, await forward(body, signature, signal));
  } catch {
    reply(outgoing, 503);
  } finally {
    inFlight -= 1;
  }
}

const server = createServer({
  maxHeaderSize: 8192,
  headersTimeout: 5000,
  requestTimeout: 10000,
  connectionsCheckingInterval: 1000,
}, (incoming, outgoing) => void handle(incoming, outgoing));

server.maxConnections = 64;
server.on('checkContinue', (incoming, outgoing) => void handle(incoming, outgoing, true));
server.on('checkExpectation', (_incoming, outgoing) => reply(outgoing, 417));
server.on('connect', (_incoming, socket) => socket.destroy());
server.on('clientError', (_error, socket) => socket.destroy());
server.on('error', () => {
  console.error('No se pudo iniciar el gateway de Paddle Sandbox.');
  process.exitCode = 1;
});
server.listen(gatewayPort, host, () => console.log(`Gateway de Paddle Sandbox en http://${host}:${gatewayPort}${webhookPath}`));
