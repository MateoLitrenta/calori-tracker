import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getMobileEnvironment, validateMobileEnvironment } from '../src/lib/mobileEnvironment.ts';
import { createCaloriApiRequest } from '../src/lib/caloriApi.ts';

const values = {
  VITE_CALORI_MOBILE: 'true',
  VITE_CALORI_MOBILE_LAB_ACK: 'synthetic-only',
  VITE_CALORI_API_ORIGIN: 'http://10.0.2.2:8787',
  VITE_CALORI_SUPABASE_URL: 'http://10.0.2.2:54321',
  VITE_CALORI_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_lab_key',
};
const lab = validateMobileEnvironment(values);
const headers = { Authorization: 'Bearer synthetic-access-token', 'Content-Type': 'application/json' };
const anonJwt = role => [
  Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
  Buffer.from(JSON.stringify({ role, iss: 'synthetic-local-test' })).toString('base64url'),
  'synthetic-signature',
].join('.');

function client(overrides = {}) {
  const calls = { web: [], native: [] };
  const request = createCaloriApiRequest({
    environment: () => lab,
    native: () => true,
    webRequest: async (...args) => { calls.web.push(args); return Response.json({ web: true }); },
    nativeRequest: async options => {
      calls.native.push(options);
      return { url: options.url, status: 200, headers: { 'Content-Type': 'application/json' }, data: { native: true } };
    },
    ...overrides,
  });
  return { request, calls };
}

test('web configuration keeps its existing defaults and mobile configuration requires an explicit local lab', () => {
  assert.equal(getMobileEnvironment({}), null);
  assert.equal(getMobileEnvironment({ ...values, VITE_CALORI_MOBILE: 'false' }), null);
  assert.deepEqual(getMobileEnvironment(values), lab);
  assert.equal(lab.authCallback, 'calorilab://auth/callback');
  assert.equal(lab.recoveryCallback, 'calorilab://auth/recovery');
  for (const origin of ['http://localhost:8787', 'http://127.0.0.1:8787', 'http://10.0.2.2:8787',
    'http://192.168.1.30:8787', 'https://172.16.0.10:8787', 'http://[::1]:8787', 'http://[fd00::12]:8787']) {
    assert.equal(validateMobileEnvironment({ ...values, VITE_CALORI_API_ORIGIN: origin }).apiOrigin, origin);
  }
  assert.equal(validateMobileEnvironment({ ...values, VITE_CALORI_SUPABASE_PUBLISHABLE_KEY: anonJwt('anon') }).supabasePublishableKey,
    anonJwt('anon'));
});

test('public hosts, credentials in URLs and private Supabase credentials fail without echoing their values', () => {
  for (const [name, value] of [
    ['VITE_CALORI_MOBILE', 'false'], ['VITE_CALORI_MOBILE_LAB_ACK', ''],
    ['VITE_CALORI_API_ORIGIN', 'https://www.caloritracker.app'],
    ['VITE_CALORI_API_ORIGIN', 'https://localhost.example.invalid'],
    ['VITE_CALORI_API_ORIGIN', 'http://172.32.0.1:8787'],
    ['VITE_CALORI_API_ORIGIN', 'http://localhost:8787/api'],
    ['VITE_CALORI_API_ORIGIN', 'http://user:synthetic-password@localhost:8787'],
    ['VITE_CALORI_API_ORIGIN', 'http://localhost:8787?credential=synthetic-secret'],
    ['VITE_CALORI_API_ORIGIN', 'http://localhost:8787#synthetic-secret'],
    ['VITE_CALORI_API_ORIGIN', 'ftp://127.0.0.1'],
    ['VITE_CALORI_SUPABASE_URL', 'https://synthetic.supabase.co'],
    ['VITE_CALORI_SUPABASE_PUBLISHABLE_KEY', 'sb_secret_synthetic_private_key'],
    ['VITE_CALORI_SUPABASE_PUBLISHABLE_KEY', anonJwt('service_role')],
    ['VITE_CALORI_SUPABASE_PUBLISHABLE_KEY', 'not-a-key'],
  ]) {
    assert.throws(() => validateMobileEnvironment({ ...values, [name]: value }), {
      message: 'Invalid Calori mobile laboratory configuration',
    });
  }
});

test('a web API request retains its relative path, body, bearer, headers and abort signal', async () => {
  const { request, calls } = client({ environment: () => null, native: () => false });
  const signal = new AbortController().signal;
  const options = { method: 'POST', headers: { ...headers, 'Idempotency-Key': 'synthetic-operation' },
    signal, cache: 'no-store', body: JSON.stringify({ text: 'Synthetic test' }), timeoutMs: 10_000 };
  const response = await request('/api/ai/chat', options);
  const { timeoutMs: _timeout, ...webOptions } = options;
  assert.deepEqual(calls.web, [['/api/ai/chat', webOptions]]);
  assert.equal(calls.native.length, 0);
  assert.deepEqual(await response.json(), { web: true });
});

test('native requests use the pinned lab API while retaining authentication, operation identity and JSON', async () => {
  const { request, calls } = client();
  const response = await request('/api/ai/chat', {
    method: 'POST', headers: { ...headers, 'Idempotency-Key': 'synthetic-operation' },
    body: JSON.stringify({ text: 'Synthetic meal', language: 'en' }), timeoutMs: 30_000,
  });
  assert.equal(calls.web.length, 0);
  assert.deepEqual(calls.native, [{
    url: 'http://10.0.2.2:8787/api/ai/chat', method: 'POST',
    headers: { authorization: 'Bearer synthetic-access-token', 'content-type': 'application/json',
      'idempotency-key': 'synthetic-operation' },
    data: { text: 'Synthetic meal', language: 'en' },
    connectTimeout: 10_000, readTimeout: 30_000, responseType: 'text', disableRedirects: true,
  }]);
  assert.deepEqual(await response.json(), { native: true });
});

test('native HTTP failures preserve their status, safe response body and quota headers for existing clients', async () => {
  for (const status of [400, 401, 429, 503]) {
    const { request } = client({ nativeRequest: async options => ({
      url: options.url, status, data: JSON.stringify({ code: 'synthetic-error' }),
      headers: { 'Retry-After': '30', 'X-Calori-Usage-Changed': '1', 'Content-Type': 'application/json' },
    }) });
    const response = await request('/api/commercial/status?lang=es', { headers });
    assert.equal(response.status, status);
    assert.equal(response.ok, false);
    assert.equal(response.headers.get('retry-after'), '30');
    assert.equal(response.headers.get('x-calori-usage-changed'), '1');
    assert.deepEqual(await response.json(), { code: 'synthetic-error' });
  }
});

test('native builds cannot silently use web defaults, public destinations, purchases or unauthenticated API calls', async () => {
  for (const overrides of [{ environment: () => null }, {
    environment: () => validateMobileEnvironment({ ...values, VITE_CALORI_API_ORIGIN: 'https://www.caloritracker.app' }),
  }]) {
    const { request, calls } = client(overrides);
    await assert.rejects(request('/api/ai/chat', { headers }));
    assert.equal(calls.web.length + calls.native.length, 0);
  }
  for (const path of ['https://example.invalid/api/ai/chat', '//example.invalid/api/ai/chat',
    '/api/\\example.invalid', '/api/commercial/checkout', '/api/commercial/portal', '/api/unknown']) {
    const { request, calls } = client();
    await assert.rejects(request(path, { headers }));
    assert.equal(calls.web.length + calls.native.length, 0);
  }
  const { request, calls } = client();
  await assert.rejects(request('/api/ai/chat', { method: 'POST' }));
  assert.equal(calls.native.length, 0);
});

test('a browser preview of the explicit mobile build uses only its configured local API', async () => {
  const { request, calls } = client({ native: () => false });
  await request('/api/coach/goals?view=history&offset=0', { headers });
  assert.equal(calls.web[0][0], 'http://10.0.2.2:8787/api/coach/goals?view=history&offset=0');
  assert.equal(calls.native.length, 0);
});

test('native redirects and a response from a different origin are rejected', async () => {
  for (const change of [{ status: 302 }, { url: 'https://example.invalid/api/ai/chat' }, { url: 'invalid-url' }]) {
    const { request } = client({ nativeRequest: async options => ({
      url: options.url, status: 200, headers: {}, data: '{}', ...change,
    }) });
    await assert.rejects(request('/api/ai/chat', { headers }), { message: 'Calori API request failed' });
  }
});

test('an already aborted request never reaches the native bridge', async () => {
  const { request, calls } = client();
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(request('/api/ai/chat', { headers, signal: controller.signal }), { name: 'AbortError' });
  assert.equal(calls.native.length + calls.web.length, 0);
});

test('older WebViews can request and abort without AbortSignal.throwIfAborted', async () => {
  const { request, calls } = client();
  const controller = new AbortController();
  Object.defineProperty(controller.signal, 'throwIfAborted', { value: undefined });
  Object.defineProperty(controller.signal, 'reason', { value: undefined });
  assert.equal((await request('/api/commercial/status', { headers, signal: controller.signal })).status, 200);
  controller.abort();
  await assert.rejects(request('/api/commercial/status', { headers, signal: controller.signal }), { name: 'AbortError' });
  assert.equal(calls.native.length, 1);
});

test('abort rejects the consumer once and ignores a late native success', async () => {
  let complete;
  let issued = 0;
  const { request } = client({ nativeRequest: options => {
    issued++;
    return new Promise(resolve => { complete = () => resolve({ url: options.url, status: 200, headers: {}, data: '{}' }); });
  } });
  const controller = new AbortController();
  let consumed = 0;
  const response = request('/api/ai/chat', { headers, signal: controller.signal }).then(value => { consumed++; return value; });
  await Promise.resolve();
  controller.abort();
  await assert.rejects(response, { name: 'AbortError' });
  complete();
  await Promise.resolve();
  assert.equal(issued, 1);
  assert.equal(consumed, 0);
});

test('native timeout and bridge rejection are bounded and do not expose external error details', async () => {
  const slow = client({ nativeRequest: () => new Promise(() => {}) });
  await assert.rejects(slow.request('/api/ai/chat', { headers, timeoutMs: 10 }), { name: 'TimeoutError' });
  const failed = client({ nativeRequest: async () => { throw new Error('private provider response and synthetic-token'); } });
  await assert.rejects(failed.request('/api/ai/chat', { headers }), { message: 'Calori API request failed' });
});

test('account deletion transport only permits unauthenticated discovery and capability recovery in Calori Lab', async () => {
  const path = '/api/account/deletion';
  const { request, calls } = client();
  const content = { 'Content-Type': 'application/json' };
  const resume = { action: 'resume', operationId: 'synthetic', recoverySecret: 'synthetic-secret' };
  await request(path);
  await request(path, { method: 'POST', headers: content, body: JSON.stringify(resume) });
  await request(path, { method: 'POST', headers, body: JSON.stringify({ ...resume, action: 'start', password: 'synthetic' }) });
  assert.deepEqual(calls.native.map(call => [call.method, call.data?.action, !!call.headers.authorization]),
    [['GET', undefined, false], ['POST', 'resume', false], ['POST', 'start', true]]);
  await assert.rejects(() => request(path, { method: 'POST', headers: content, body: JSON.stringify({ action: 'start' }) }));
  await assert.rejects(() => request('/api/coach/goals'));
  await assert.rejects(() => request(path + '?proof=synthetic'));
  const distribution = client({ environment: () => ({ ...lab, channel: 'production' }) });
  await assert.rejects(() => distribution.request(path));
  assert.equal(distribution.calls.native.length, 0);
});
