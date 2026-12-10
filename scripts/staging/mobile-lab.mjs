import { createServer } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { createServer as createViteServer } from 'vite';
import { validateMobileEnvironment } from '../../src/lib/mobileEnvironment.ts';

const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url));
const maximumBodyBytes = 8 * 1024 * 1024;
const browserOrigins = new Set([
  'capacitor://localhost', 'https://localhost', 'http://localhost',
  'http://127.0.0.1:4173', 'http://localhost:4173',
]);
const routeModules = new Map([
  ['/api/ai/chat', '/api/ai/chat.ts'],
  ['/api/account/deletion', '/api/account/deletion.ts'],
  ['/api/coach/goals', '/api/coach/goals.ts'],
  ['/api/commercial/status', '/api/commercial/status.ts'],
  ['/api/foods/barcode', '/api/foods/barcode.ts'],
]);

export function readMobileLabConfiguration(environment = process.env) {
  if (environment.CALORI_MOBILE_LAB_ACK !== 'synthetic-only' || environment.VERCEL || environment.VERCEL_ENV) {
    throw new Error('The mobile gateway requires an explicitly acknowledged local laboratory');
  }
  const url = URL.parse(environment.CALORI_MOBILE_LAB_SUPABASE_URL ?? '');
  if (!url || !['http:', 'https:'].includes(url.protocol) ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) {
    throw new Error('The mobile gateway requires a loopback Supabase URL');
  }
  const key = environment.CALORI_MOBILE_LAB_PUBLISHABLE_KEY;
  if (typeof key !== 'string' || !key.trim() || key.trim() !== key || key.startsWith('sb_secret_')) {
    throw new Error('The mobile gateway requires the local public Supabase key');
  }
  const port = Number(environment.CALORI_MOBILE_LAB_PORT ?? '8787');
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid mobile gateway port');
  const quotaMode = environment.CALORI_MOBILE_LAB_QUOTA_MODE ?? 'technical';
  if (quotaMode !== 'technical' && quotaMode !== 'commercial') throw new Error('Invalid mobile laboratory quota mode');
  validateMobileEnvironment({
    VITE_CALORI_MOBILE: 'true', VITE_CALORI_MOBILE_LAB_ACK: 'synthetic-only',
    VITE_CALORI_API_ORIGIN: 'http://127.0.0.1:' + port,
    VITE_CALORI_SUPABASE_URL: url.origin, VITE_CALORI_SUPABASE_PUBLISHABLE_KEY: key,
  });
  return { supabaseUrl: url.origin, publishableKey: key, port, quotaMode };
}

function syntheticGeminiResponse(init) {
  let request;
  try {
    if (typeof init?.body === 'string') request = JSON.parse(init.body);
  } catch {
    // Requests without a recognizable prompt use the chat fixture.
  }
  const systemInstruction = request?.systemInstruction?.parts?.[0]?.text;
  const parts = request?.contents?.[0]?.parts;
  const [prompt, audio] = Array.isArray(parts) ? parts : [];
  const transcribe = systemInstruction === undefined
    && typeof prompt?.text === 'string' && prompt.text.startsWith('Transcribí fielmente el audio en el idioma en que se habla')
    && typeof audio?.inlineData?.mimeType === 'string' && audio.inlineData.mimeType.startsWith('audio/');
  const estimateMeal = typeof systemInstruction === 'string'
    && systemInstruction.startsWith('Estimá las calorías y los macronutrientes de la comida descrita o visible.');
  let result;
  if (transcribe) {
    result = { transcript: 'Hoy caminé veinte minutos. This is a Calori Lab dictation test.' };
  } else if (estimateMeal) {
    result = {
      calories: 320, description: 'Comida sintética del laboratorio',
      assumptions: ['Resultado simulado del laboratorio.'], estimated: true,
      proteinG: 14, carbsG: 39, fatG: 12,
    };
  } else {
    result = {
      reply: 'El laboratorio móvil está conectado. Esta respuesta es una simulación de prueba.',
      actions: [], presentation: 'none',
    };
  }
  return Response.json({
    candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }],
    usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
  });
}

function syntheticOpenFoodFactsResponse(url) {
  const code = /^\/api\/v3\.6\/product\/([0-9]{8,14})\.json$/.exec(url.pathname)?.[1];
  const fixtures = {
    '2000000000015': { name: 'Cereal de laboratorio', unit: 'g', serving: 35, calories: 381, proteins: 9, carbohydrates: 78, fat: 4 },
    '2000000000022': { name: 'Bebida de laboratorio', unit: 'ml', serving: 250, calories: 39, proteins: 0, carbohydrates: 9.8 },
    '2000000000039': { name: 'Etiqueta sin datos' },
  };
  const fixture = Object.hasOwn(fixtures, code ?? '') ? fixtures[code] : undefined;
  if (!fixture) return Response.json({ status: 'failure', result: { id: 'product_not_found' } }, { status: 404 });
  const product = { code, product_name: fixture.name, brands: 'Calori Lab' };
  if (fixture.unit) {
    const nutrient = (value, unit) => ({ value, unit, source: 'packaging' });
    Object.assign(product, {
      product_quantity_unit: fixture.unit, serving_quantity: fixture.serving, serving_quantity_unit: fixture.unit,
      nutrition: { aggregated_set: { preparation: 'as_sold', per: '100' + fixture.unit, nutrients: {
        'energy-kcal': nutrient(fixture.calories, 'kcal'), proteins: nutrient(fixture.proteins, 'g'),
        carbohydrates: nutrient(fixture.carbohydrates, 'g'), ...(fixture.fat !== undefined && { fat: nutrient(fixture.fat, 'g') }),
      } } },
    });
  }
  return Response.json({ status: 'success', result: { id: 'product_found' }, code, product });
}

/** The gateway owns this Node process; it never modifies the remote project or its schema. */
export async function startMobileLab(configuration, options = {}) {
  // Validate callers as well as the CLI; an exported helper must not bypass the local boundary.
  const config = readMobileLabConfiguration({
    ...process.env,
    CALORI_MOBILE_LAB_SUPABASE_URL: configuration.supabaseUrl,
    CALORI_MOBILE_LAB_PUBLISHABLE_KEY: configuration.publishableKey,
    CALORI_MOBILE_LAB_PORT: String(configuration.port),
    CALORI_MOBILE_LAB_QUOTA_MODE: configuration.quotaMode,
  });
  const originalFetch = globalThis.fetch;
  const overrides = {
    CALORI_PADDLE_SANDBOX_SALES: 'false',
    CALORI_COMMERCIAL_REQUIRE_SCHEMA: String(config.quotaMode === 'commercial'),
    GEMINI_API_KEY: 'synthetic-mobile-laboratory',
    AI_TEXT_DAILY_LIMIT: '30', AI_IMAGE_DAILY_LIMIT: '10', AI_AUDIO_DAILY_LIMIT: '10',
  };
  const previous = Object.fromEntries(Object.keys(overrides).map(name => [name, process.env[name]]));
  Object.assign(process.env, overrides);
  let vite, server;
  const restore = () => {
    globalThis.fetch = originalFetch;
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  };
  try {
    vite = await createViteServer({
      root: repositoryRoot, configFile: false, envFile: false, logLevel: 'error',
      server: { middlewareMode: true, hmr: false, ws: false },
      plugins: [{
        name: 'calori-mobile-local-supabase', enforce: 'pre',
        transform(_source, id) {
          if (!id.replaceAll('\\', '/').endsWith('/src/lib/supabaseConfig.ts')) return;
          return 'export const supabaseUrl = ' + JSON.stringify(config.supabaseUrl) + ';\n'
            + 'export const supabasePublishableKey = ' + JSON.stringify(config.publishableKey) + ';\n';
        },
      }],
    });
    const handlers = new Map();
    for (const [route, module] of routeModules) handlers.set(route, (await vite.ssrLoadModule(module)).default);
    // Permit only the configured local Auth/PostgREST and in-memory provider replies.
    // Redirects are rejected so the local destination cannot forward credentials elsewhere.
    globalThis.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.origin === 'https://generativelanguage.googleapis.com') return Promise.resolve(syntheticGeminiResponse(init));
      if (url.origin === 'https://world.openfoodfacts.org') return Promise.resolve(syntheticOpenFoodFactsResponse(url));
      if (url.origin !== config.supabaseUrl) return Promise.reject(new Error('Network destination outside the mobile laboratory'));
      const response = originalFetch(input, { ...init, redirect: 'error' });
      if (config.quotaMode !== 'commercial' || url.pathname !== '/rest/v1/rpc/get_commercial_entitlements') return response;
      // An explicit commercial rehearsal must not fall back to the technical counter.
      return response.then(async result => {
        if (!result.ok || (await result.clone().json()).enabled === true) return result;
        return Response.json({ error: 'Commercial quotas are disabled in the local project' }, { status: 503 });
      });
    };
    server = createServer(async (incoming, outgoing) => {
      try {
        const origin = incoming.headers.origin;
        if (origin && !browserOrigins.has(origin)) {
          outgoing.writeHead(403, { 'Cache-Control': 'no-store' }).end();
          return;
        }
        if (origin) {
          outgoing.setHeader('Access-Control-Allow-Origin', origin);
          outgoing.setHeader('Vary', 'Origin');
          outgoing.setHeader('Access-Control-Expose-Headers', 'Retry-After, X-Calori-Usage-Changed');
        }
        const url = new URL(incoming.url ?? '/', 'http://127.0.0.1:' + config.port);
        const handler = handlers.get(url.pathname);
        if (incoming.method === 'GET' && url.pathname === '/healthz') {
          outgoing.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
          outgoing.end(JSON.stringify({ laboratory: 'mobile', provider: 'synthetic', salesEnabled: false }));
          return;
        }
        if (!handler) { outgoing.writeHead(404).end(); return; }
        if (incoming.method === 'OPTIONS') {
          outgoing.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
          outgoing.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key');
          outgoing.writeHead(204).end();
          return;
        }
        let length = 0;
        const chunks = [];
        for await (const chunk of incoming) {
          length += chunk.length;
          if (length > maximumBodyBytes) { outgoing.writeHead(413).end(); return; }
          chunks.push(chunk);
        }
        const headers = new Headers();
        for (const [name, value] of Object.entries(incoming.headers)) {
          if (typeof value === 'string' && !['host', 'connection', 'content-length'].includes(name)) headers.set(name, value);
        }
        const response = await handler.fetch(new Request(url, {
          method: incoming.method, headers,
          ...(!['GET', 'HEAD'].includes(incoming.method) && { body: Buffer.concat(chunks) }),
        }));
        for (const [name, value] of response.headers) {
          if (!['content-length', 'transfer-encoding', 'content-encoding'].includes(name)) outgoing.setHeader(name, value);
        }
        outgoing.writeHead(response.status);
        outgoing.end(Buffer.from(await response.arrayBuffer()));
      } catch {
        if (!outgoing.headersSent) outgoing.writeHead(502, { 'Content-Type': 'application/json' });
        outgoing.end(JSON.stringify({ error: 'Mobile laboratory request failed' }));
      }
    });
    await new Promise((done, reject) => {
      server.once('error', reject);
      server.listen(options.ephemeralPort ? 0 : config.port, '127.0.0.1', done);
    });
    const address = server.address();
    let closed = false;
    return {
      url: 'http://127.0.0.1:' + address.port,
      async close() {
        if (closed) return;
        closed = true;
        try {
          server.closeAllConnections();
          await new Promise(done => server.close(done));
          await vite.close();
        } finally { restore(); }
      },
    };
  } catch (error) {
    if (server?.listening) { server.closeAllConnections(); await new Promise(done => server.close(done)); }
    await vite?.close();
    restore();
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const lab = await startMobileLab(readMobileLabConfiguration());
    console.log('Calori mobile laboratory: ' + lab.url);
    console.log('Local Supabase only. Gemini and Open Food Facts simulated. Sales disabled. Press Ctrl+C to stop.');
    const stop = () => { void lab.close().then(() => process.exit(0)); };
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
  } catch {
    console.error('Could not start the mobile laboratory. Check the private local environment and port.');
    process.exitCode = 1;
  }
}
