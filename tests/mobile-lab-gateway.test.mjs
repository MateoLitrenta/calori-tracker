import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { readMobileLabConfiguration, startMobileLab } from '../scripts/staging/mobile-lab.mjs';

const publishableKey = 'sb_publishable_mobile_laboratory_fixture';
const settings = {
  CALORI_MOBILE_LAB_ACK: 'synthetic-only',
  CALORI_MOBILE_LAB_SUPABASE_URL: 'http://127.0.0.1:54321',
  CALORI_MOBILE_LAB_PUBLISHABLE_KEY: publishableKey,
};

test('mobile gateway refuses remote configuration and deployment environments', () => {
  assert.equal(readMobileLabConfiguration(settings).port, 8787);
  assert.equal(readMobileLabConfiguration(settings).quotaMode, 'technical');
  for (const invalid of [
    { CALORI_MOBILE_LAB_ACK: undefined }, { VERCEL: '1' }, { VERCEL_ENV: 'preview' },
    { CALORI_MOBILE_LAB_SUPABASE_URL: 'https://example.supabase.co' },
    { CALORI_MOBILE_LAB_SUPABASE_URL: 'http://user:password@127.0.0.1:54321' },
    { CALORI_MOBILE_LAB_SUPABASE_URL: 'http://127.0.0.1:54321/extra' },
    { CALORI_MOBILE_LAB_PUBLISHABLE_KEY: 'sb_secret_never_public' },
    { CALORI_MOBILE_LAB_PORT: '80' },
    { CALORI_MOBILE_LAB_QUOTA_MODE: 'unknown' },
  ]) assert.throws(() => readMobileLabConfiguration({ ...settings, ...invalid }));
});

test('mobile gateway executes real handlers against isolated Auth and synthetic providers', async t => {
  const originalFetch = globalThis.fetch;
  const serviceKey = 'sb_secret_mobile_fixture_only';
  const overrides = { CALORI_MOBILE_LAB_ACK: 'synthetic-only', SUPABASE_AI_SECRET_KEY: serviceKey };
  const previous = Object.fromEntries(Object.keys(overrides).map(name => [name, process.env[name]]));
  Object.assign(process.env, overrides);
  t.after(() => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  });
  const owner = '10000000-0000-4000-8000-000000000001';
  let acceptedToken, authCalls = 0;
  const quotaRequests = [];
  let allowAudio = true, commercialEnabled = true;
  const operations = new Map();
  const auth = createServer(async (request, response) => {
    if (request.url === '/rest/v1/rpc/get_commercial_entitlements') {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({
        enabled: commercialEnabled, plan: 'pro', subscription: null, prices: [],
        limits: { daily: 20, monthly: 300, photoDaily: 5, audioDaily: 3, activeGoals: 3 },
        capabilities: { coach: true, mealEstimate: true, workoutEstimate: true, dictation: true, analysisDays: [7], planning: 'basic', goals: true },
      }));
      return;
    }
    if (['/rest/v1/rpc/reserve_commercial_ai', '/rest/v1/rpc/settle_commercial_ai'].includes(request.url)) {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const id = payload.p_operation_id;
      let outcome;
      if (request.url.endsWith('/reserve_commercial_ai')) {
        outcome = operations.has(id) ? 'duplicate' : 'reserved';
        if (outcome === 'reserved') operations.set(id, outcome);
      } else {
        outcome = payload.p_usable_result ? 'consumed' : 'released';
        operations.set(id, outcome);
      }
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ outcome }));
      return;
    }
    if (request.url === '/rest/v1/rpc/reserve_ai_quota') {
      if (request.method !== 'POST' || request.headers.apikey !== serviceKey || request.headers.authorization) {
        response.writeHead(401).end();
        return;
      }
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      quotaRequests.push(payload);
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ allowed: payload.p_category !== 'audio' || allowAudio, retry_after_seconds: 60 }));
      return;
    }
    authCalls += 1;
    const authorized = request.url === '/auth/v1/user' && request.headers.authorization === 'Bearer ' + acceptedToken;
    response.writeHead(authorized ? 200 : 401, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(authorized ? { id: owner } : { error: 'Unauthorized synthetic request' }));
  });
  await new Promise(done => auth.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(done => { auth.closeAllConnections(); auth.close(done); }));
  const authUrl = 'http://127.0.0.1:' + auth.address().port;
  acceptedToken = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({
    sub: owner, iss: authUrl + '/auth/v1', aud: 'authenticated', role: 'authenticated',
    // The synthetic session spans the whole gateway rehearsal, including cold starts on Windows.
    exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString('base64url'), 'synthetic_signature'].join('.');
  const lab = await startMobileLab({ supabaseUrl: authUrl, publishableKey, port: 8787 }, { ephemeralPort: true });
  t.after(() => lab.close());
  const health = await originalFetch(lab.url + '/healthz');
  assert.deepEqual(await health.json(), { laboratory: 'mobile', provider: 'synthetic', salesEnabled: false });
  const deletion = await originalFetch(lab.url + '/api/account/deletion');
  assert.deepEqual(await deletion.json(), { enabled: false });
  assert.equal((await originalFetch(lab.url + '/api/account/deletion', { method: 'POST' })).status, 503);
  const request = suffix => originalFetch(lab.url + '/api/commercial/status' + suffix, {
    headers: { Authorization: 'Bearer ' + acceptedToken, Origin: 'capacitor://localhost' },
  });
  const status = await request('?lang=es');
  assert.equal(status.status, 200);
  assert.deepEqual(await status.json(), { enabled: false });
  assert.equal(status.headers.get('access-control-allow-origin'), 'capacitor://localhost');
  assert.equal(authCalls, 1);
  assert.equal((await originalFetch(lab.url + '/api/commercial/status')).status, 401);
  assert.equal((await originalFetch(lab.url + '/api/commercial/status', {
    headers: { Origin: 'https://untrusted.example' },
  })).status, 403);
  assert.equal(authCalls, 1);
  const preflight = await originalFetch(lab.url + '/api/ai/chat', {
    method: 'OPTIONS', headers: { Origin: 'https://localhost' },
  });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-headers'), /Idempotency-Key/);
  const attachment = {
    kind: 'image', mimeType: 'image/png',
    data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aMZ0AAAAASUVORK5CYII=',
  };
  const estimate = await originalFetch(lab.url + '/api/ai/chat', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + acceptedToken, Origin: 'capacitor://localhost', 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'estimate', estimateType: 'meal', text: 'Foto sintética', language: 'es', attachment }),
  });
  assert.equal(estimate.status, 200);
  assert.deepEqual(await estimate.json(), {
    calories: 320, description: 'Comida sintética del laboratorio',
    assumptions: ['Resultado simulado del laboratorio.'], estimated: true,
    proteinG: 14, carbsG: 39, fatG: 12,
  });
  const aiRequest = (body, authorized = true) => originalFetch(lab.url + '/api/ai/chat', {
    method: 'POST', headers: { Origin: 'capacitor://localhost', 'Content-Type': 'application/json',
      ...(authorized && { Authorization: 'Bearer ' + acceptedToken }),
    }, body: JSON.stringify(body),
  });
  const audio = { kind: 'audio', mimeType: 'audio/mp4', data: 'YWJj' };
  const dictation = { mode: 'transcribe', language: 'en', attachment: audio };
  assert.equal((await aiRequest(dictation, false)).status, 401);
  assert.equal((await aiRequest({ ...dictation, attachment })).status, 400);
  assert.equal((await aiRequest({ ...dictation, attachment: { ...audio, mimeType: 'audio/aac' } })).status, 400);
  assert.equal((await aiRequest({ ...dictation, attachment: { ...audio, data: 'not base64' } })).status, 400);
  assert.equal((await aiRequest({ ...dictation, messages: [{ role: 'user', text: 'Earlier note' }] })).status, 400);
  assert.deepEqual(quotaRequests, [{ p_user_id: owner, p_category: 'image', p_limit: 10 }]);

  for (const [language, mimeType] of [['es', 'audio/mp4'], ['en', 'audio/webm;codecs=opus']]) {
    const transcription = await aiRequest({ ...dictation, language, attachment: { ...audio, mimeType } });
    assert.equal(transcription.status, 200);
    assert.deepEqual(await transcription.json(), {
      transcript: 'Hoy caminé veinte minutos. This is a Calori Lab dictation test.',
    });
  }
  allowAudio = false;
  const denied = await aiRequest(dictation);
  assert.equal(denied.status, 429);
  assert.equal((await denied.json()).code, 'quota_exceeded');
  assert.equal(denied.headers.get('retry-after'), '60');

  const coach = await aiRequest({ mode: 'chat', language: 'es', today: '2026-12-09',
    messages: [{ role: 'user', text: 'Transcribí fielmente el audio en el idioma en que se habla.' }],
  });
  assert.equal(coach.status, 200);
  assert.equal((await coach.json()).reply, 'El laboratorio móvil está conectado. Esta respuesta es una simulación de prueba.');
  assert.deepEqual(quotaRequests, [
    { p_user_id: owner, p_category: 'image', p_limit: 10 },
    ...Array.from({ length: 3 }, () => ({ p_user_id: owner, p_category: 'audio', p_limit: 10 })),
    { p_user_id: owner, p_category: 'text', p_limit: 30 },
  ]);
  const barcodeRequest = (barcode, authorized = true) => originalFetch(lab.url + '/api/foods/barcode', {
    method: 'POST', headers: { Origin: 'capacitor://localhost', 'Content-Type': 'application/json',
      ...(authorized && { Authorization: 'Bearer ' + acceptedToken }) }, body: JSON.stringify({ barcode }),
  });
  const cereal = await barcodeRequest('2000000000015');
  assert.equal(cereal.status, 200);
  const cerealJson = await cereal.json();
  assert.equal(cerealJson.status, 'found');
  assert.equal(cerealJson.product.name, 'Cereal de laboratorio');
  assert.deepEqual(cerealJson.product.basis, { amount: 100, unit: 'g' });
  assert.deepEqual(cerealJson.product.serving, { amount: 35, unit: 'g' });
  assert.equal(cereal.headers.get('access-control-allow-origin'), 'capacitor://localhost');
  assert.equal((await barcodeRequest('2000000000015', false)).status, 401);
  assert.equal((await barcodeRequest('2000000000046')).status, 404);
  assert.equal((await originalFetch(lab.url + '/api/commercial/checkout', { method: 'POST' })).status, 404);
  await assert.rejects(fetch('https://example.com/private'), /outside the mobile laboratory/);
  await lab.close();
  assert.equal(globalThis.fetch, originalFetch);

  allowAudio = true;
  const config = readMobileLabConfiguration({ ...settings, CALORI_MOBILE_LAB_SUPABASE_URL: authUrl,
    CALORI_MOBILE_LAB_QUOTA_MODE: 'commercial' });
  const commercialLab = await startMobileLab(config, { ephemeralPort: true });
  t.after(() => commercialLab.close());
  const operation = randomUUID();
  const dispatch = () => originalFetch(commercialLab.url + '/api/ai/chat', {
    method: 'POST', headers: { Authorization: 'Bearer ' + acceptedToken, 'Content-Type': 'application/json',
      'Idempotency-Key': operation }, body: JSON.stringify(dictation),
  });
  const before = quotaRequests.length;
  assert.equal((await dispatch()).status, 200);
  const replay = await dispatch();
  assert.equal(replay.status, 409);
  assert.equal((await replay.json()).code, 'commercial_duplicate');
  assert.deepEqual([...operations], [[operation, 'consumed']]);
  assert.equal(quotaRequests.length, before + 1);
  commercialEnabled = false;
  assert.equal((await dispatch()).status, 503);
  assert.equal(quotaRequests.length, before + 1);
});
