import assert from 'node:assert/strict';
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
  for (const invalid of [
    { CALORI_MOBILE_LAB_ACK: undefined }, { VERCEL: '1' }, { VERCEL_ENV: 'preview' },
    { CALORI_MOBILE_LAB_SUPABASE_URL: 'https://example.supabase.co' },
    { CALORI_MOBILE_LAB_SUPABASE_URL: 'http://user:password@127.0.0.1:54321' },
    { CALORI_MOBILE_LAB_SUPABASE_URL: 'http://127.0.0.1:54321/extra' },
    { CALORI_MOBILE_LAB_PUBLISHABLE_KEY: 'sb_secret_never_public' },
    { CALORI_MOBILE_LAB_PORT: '80' },
  ]) assert.throws(() => readMobileLabConfiguration({ ...settings, ...invalid }));
});

test('mobile gateway executes the real authenticated status handler against isolated Auth', async t => {
  const originalFetch = globalThis.fetch;
  const priorAck = process.env.CALORI_MOBILE_LAB_ACK;
  process.env.CALORI_MOBILE_LAB_ACK = 'synthetic-only';
  t.after(() => {
    if (priorAck === undefined) delete process.env.CALORI_MOBILE_LAB_ACK; else process.env.CALORI_MOBILE_LAB_ACK = priorAck;
  });
  const owner = '10000000-0000-4000-8000-000000000001';
  let acceptedToken, authCalls = 0;
  const auth = createServer((request, response) => {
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
    exp: Math.floor(Date.now() / 1000) + 60,
  })).toString('base64url'), 'synthetic_signature'].join('.');
  const lab = await startMobileLab({ supabaseUrl: authUrl, publishableKey, port: 8787 }, { ephemeralPort: true });
  t.after(() => lab.close());
  const health = await originalFetch(lab.url + '/healthz');
  assert.deepEqual(await health.json(), { laboratory: 'mobile', provider: 'synthetic', salesEnabled: false });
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
  assert.equal((await originalFetch(lab.url + '/api/commercial/checkout', { method: 'POST' })).status, 404);
  await assert.rejects(fetch('https://example.com/private'), /outside the mobile laboratory/);
  await lab.close();
  assert.equal(globalThis.fetch, originalFetch);
});
