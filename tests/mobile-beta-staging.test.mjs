import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import disabled, { createMobileBetaStaging } from '../server/mobileBetaStaging.ts';
import { authenticateAIRequest } from '../server/aiSecurity.ts';
import { supabaseUrl, supabasePublishableKey } from '../src/lib/supabaseConfig.ts';

const ownerA = '36035abf-e8ec-4e08-96ba-399620608a21';
const ownerB = '36f8342f-6cbd-4712-b64e-db697ebd1880';
const digest = value => createHash('sha256').update(value, 'utf8').digest('hex');
const label = 'https://beta-calori-fixture.example.dev';
const reviewedApiOrigin = 'https://api-beta.caloritracker.app';
const reviewedVercelProject = 'prj_RiSAhVeACi39ND2d3NQTLrUKQz4w';
const reviewedStagingRef = 'lydxhwudfbfpcgftvrkp';
const barcodeQuotaRpc = '/rest/v1/rpc/reserve_beta_barcode_quota';

function syntheticConfig(project = 'aaaaaaaaaaaaaaaaaaaa', ownerLabel = 'alpha') {
  const publishableKey = 'sb_publishable_' + ownerLabel + 'PublicFixture';
  const serviceKey = 'sb_secret_' + ownerLabel + 'ServiceFixture';
  const apiOrigin = label.replace('beta-', ownerLabel + '-beta-');
  const projectUrl = 'https://' + project + '.supabase.co';
  const approved = {
    apiOrigin, vercelProjectId: 'prj_' + ownerLabel + 'Fixture', supabaseProjectRef: project,
    publishableKeySha256: digest(publishableKey), serviceKeySha256: digest(serviceKey),
  };
  return { approved, publishableKey, serviceKey, projectUrl, environment: {
    VERCEL: '1', VERCEL_ENV: 'production', VERCEL_PROJECT_ID: approved.vercelProjectId,
    CALORI_MOBILE_STAGING_ACK: 'synthetic-only',
    CALORI_MOBILE_STAGING_SUPABASE_URL: projectUrl,
    CALORI_MOBILE_STAGING_PUBLISHABLE_KEY: publishableKey,
    CALORI_MOBILE_STAGING_SERVICE_KEY: serviceKey,
    CALORI_COMMERCIAL_REQUIRE_SCHEMA: 'true',
  } };
}

function canonicalConfig() {
  const fixture = syntheticConfig(reviewedStagingRef);
  return {
    ...fixture,
    approved: { ...fixture.approved, apiOrigin: reviewedApiOrigin, vercelProjectId: reviewedVercelProject },
    environment: { ...fixture.environment, VERCEL_PROJECT_ID: reviewedVercelProject },
  };
}

function jwt(project, owner, claims = {}) {
  const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  return [
    encode({ alg: 'HS256' }),
    encode({ iss: project + '/auth/v1', aud: 'authenticated', role: 'authenticated',
      sub: owner, exp: Math.floor(Date.now() / 1000) + 60, ...claims }),
    'syntheticSignature',
  ].join('.');
}

function request(config, path, { token = jwt(config.projectUrl, ownerA), method = 'GET', origin, data, headers } = {}) {
  return new Request(config.approved.apiOrigin + path, {
    method, headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(origin ? { Origin: origin } : {}),
      ...(data ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
}

test('unapproved or incomplete deployment fails closed without touching Production', async () => {
  const fixture = syntheticConfig();
  let outboundCalls = 0;
  const outbound = async () => { outboundCalls++; throw new Error('No outbound request was authorized'); };
  const valid = request(fixture, '/api/commercial/status');
  assert.equal((await disabled.fetch(valid)).status, 503);
  for (const environment of [
    { VERCEL_ENV: 'preview' }, { VERCEL: undefined }, { VERCEL_PROJECT_ID: undefined },
    { VERCEL_PROJECT_ID: 'prj_uS28Bgl4CSeONLL3K7wrnLEHVxwj' }, { CALORI_MOBILE_STAGING_ACK: undefined },
    { CALORI_MOBILE_STAGING_SUPABASE_URL: supabaseUrl }, { CALORI_MOBILE_STAGING_SUPABASE_URL: undefined },
    { CALORI_MOBILE_STAGING_SUPABASE_URL: fixture.projectUrl + '/' },
    { CALORI_MOBILE_STAGING_PUBLISHABLE_KEY: supabasePublishableKey },
    { CALORI_MOBILE_STAGING_PUBLISHABLE_KEY: undefined },
    { CALORI_MOBILE_STAGING_SERVICE_KEY: fixture.publishableKey },
    { CALORI_MOBILE_STAGING_SERVICE_KEY: 'sb_secret_foreignProjectFixture' },
    { CALORI_MOBILE_STAGING_SERVICE_KEY: undefined },
  ]) {
    const handler = createMobileBetaStaging({ ...fixture, outbound, environment: { ...fixture.environment, ...environment } });
    assert.equal((await handler.fetch(valid)).status, 503);
  }

  for (const apiOrigin of ['http://calori-stage.net', 'https://caloritracker.app', 'https://www.caloritracker.app',
    'https://calori-tracker-tan.vercel.app', 'https://calori-tracker-git-branch-mateolitrenta-gmailcoms-projects.vercel.app']) {
    const approved = { ...fixture.approved, apiOrigin };
    const handler = createMobileBetaStaging({ ...fixture, approved, outbound });
    assert.equal((await handler.fetch(request({ ...fixture, approved }, '/api/commercial/status'))).status, 503);
  }
  for (const approved of [
    { ...fixture.approved, vercelProjectId: 'prj_uS28Bgl4CSeONLL3K7wrnLEHVxwj' },
    { ...fixture.approved, supabaseProjectRef: new URL(supabaseUrl).hostname.split('.')[0] },
  ]) {
    const handler = createMobileBetaStaging({ ...fixture, approved, outbound,
      environment: { ...fixture.environment, VERCEL_PROJECT_ID: approved.vercelProjectId,
        CALORI_MOBILE_STAGING_SUPABASE_URL: 'https://' + approved.supabaseProjectRef + '.supabase.co' } });
    assert.equal((await handler.fetch(valid)).status, 503);
  }
  assert.equal(outboundCalls, 0);
});

test('the canonical domain is bound to the exact HTTPS origin, Vercel project and Staging ref', async () => {
  const fixture = canonicalConfig();
  let calls = 0;
  const outbound = async () => { calls++; throw new Error('unexpected outbound'); };
  const handler = createMobileBetaStaging({ ...fixture, outbound });
  const noToken = await handler.fetch(request(fixture, '/api/commercial/status', { token: null }));
  assert.equal(noToken.status, 401);
  for (const change of [
    { apiOrigin: 'http://api-beta.caloritracker.app' },
    { apiOrigin: reviewedApiOrigin + ':443' },
    { apiOrigin: reviewedApiOrigin + '.example.com' },
    { apiOrigin: 'https://caloritracker.app' },
    { apiOrigin: 'https://www.caloritracker.app' },
    { apiOrigin: 'https://other.caloritracker.app' },
    { apiOrigin: 'https://calori-mobile-beta-api.vercel.app' },
    { apiOrigin: fixture.approved.apiOrigin.replace('caloritracker.app', 'other-staging.net') },
    { vercelProjectId: 'prj_OtherBetaFixture' },
    { supabaseProjectRef: 'bbbbbbbbbbbbbbbbbbbb' },
  ]) {
    const approved = { ...fixture.approved, ...change };
    const environment = {
      ...fixture.environment,
      VERCEL_PROJECT_ID: approved.vercelProjectId,
      CALORI_MOBILE_STAGING_SUPABASE_URL: 'https://' + approved.supabaseProjectRef + '.supabase.co',
    };
    const rejected = createMobileBetaStaging({ ...fixture, approved, environment, outbound });
    const response = await rejected.fetch(request({ ...fixture, approved }, '/api/commercial/status', { token: null }));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { code: 'mobile_staging_unavailable' });
  }
  assert.equal(calls, 0);
});

test('the canonical domain limits CORS, methods and private routes before outbound access', async () => {
  const fixture = canonicalConfig();
  let calls = 0;
  const handler = createMobileBetaStaging({ ...fixture, outbound: async () => {
    calls++; throw new Error('unexpected outbound');
  } });
  const check = (path, options) => handler.fetch(request(fixture, path, options));
  for (const path of ['/api/account/deletion', '/api/commercial/checkout', '/api/commercial/portal',
    '/api/commercial/paddle/webhook', '/api/commercial/revenuecat/webhook', '/auth/v1/user', '/rest/v1/profiles', barcodeQuotaRpc]) {
    assert.equal((await check(path, { method: 'POST', data: {} })).status, 404);
  }
  assert.equal((await handler.fetch(new Request('https://caloritracker.app/api/commercial/status'))).status, 404);
  const methodRejected = await check('/api/coach/goals', { method: 'DELETE' });
  assert.equal(methodRejected.status, 405);
  assert.deepEqual(await methodRejected.json(), { code: 'method_not_allowed' });
  const routes = [
    ['/api/ai/chat', 'POST', 'POST'],
    ['/api/coach/goals', 'POST', 'GET, POST'],
    ['/api/foods/barcode', 'POST', 'POST'],
    ['/api/commercial/status', 'GET', 'GET'],
  ];
  for (const [path, method, allowedMethods] of routes) {
    for (const origin of ['capacitor://localhost', 'https://localhost']) {
      const preflight = await check(path, { token: null, method: 'OPTIONS', origin,
        headers: { 'Access-Control-Request-Method': method } });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), origin);
      assert.equal(preflight.headers.get('Access-Control-Allow-Methods'), allowedMethods);
      assert.equal(preflight.headers.get('Access-Control-Allow-Headers'), 'Authorization, Content-Type, Idempotency-Key');
      assert.equal(preflight.headers.get('Access-Control-Allow-Credentials'), null);
    }
    for (const token of [null, jwt(supabaseUrl, ownerA)]) {
      const response = await check(path, { token, method, origin: 'https://localhost' });
      assert.equal(response.status, 401);
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://localhost');
      const payload = await response.json();
      assert.equal(payload.code ?? payload.status, 'unauthorized');
    }
  }
  for (const origin of ['https://caloritracker.app', reviewedApiOrigin, 'https://localhost:443', 'null']) {
    const preflight = await check('/api/coach/goals', { token: null, method: 'OPTIONS', origin,
      headers: { 'Access-Control-Request-Method': 'POST' } });
    assert.equal(preflight.status, 403);
    assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), null);
    assert.deepEqual(await preflight.json(), { code: 'origin_not_allowed' });
  }
  assert.equal(calls, 0);
});

test('canonical Beta Auth failures only expose the public error contract', async () => {
  const fixture = canonicalConfig();
  const diagnostic = 'DO_NOT_EXPOSE_PROVIDER_ERROR';
  const handler = createMobileBetaStaging({ ...fixture, outbound: async () =>
    Response.json({ code: diagnostic, message: diagnostic, key: fixture.serviceKey }, { status: 502 }) });
  const response = await handler.fetch(request(fixture, '/api/commercial/status', { origin: 'https://localhost' }));
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://localhost');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const payload = await response.text();
  assert.equal(JSON.parse(payload).code, 'auth_unavailable');
  assert.ok(!payload.includes(diagnostic));
  assert.ok(!payload.includes(fixture.serviceKey));
});

test('verified Beta sessions use only their Auth project and isolated quotas, goals and synthetic providers', async () => {
  const fixture = syntheticConfig();
  const token = jwt(fixture.projectUrl, ownerA);
  const otherToken = jwt(fixture.projectUrl, ownerB);
  const forged = jwt(fixture.projectUrl, ownerA, { role: 'service_role' });
  const calls = [];
  let simulateCrossAccountGoal = false;
  let quotaAllowed = true;
  const outbound = async (input, init) => {
    const url = new URL(input);
    const headers = new Headers(init.headers);
    const bearer = headers.get('Authorization');
    calls.push({ route: url.pathname, bearer });
    assert.equal(url.origin, fixture.projectUrl);
    assert.equal(init.redirect, 'error');
    switch (url.pathname) {
      case '/auth/v1/user':
        assert.equal(headers.get('apikey'), fixture.publishableKey);
        if (bearer === 'Bearer ' + token) return Response.json({ id: ownerA });
        if (bearer === 'Bearer ' + otherToken) return Response.json({ id: ownerB });
        if (bearer === 'Bearer ' + forged) return Response.json({ id: ownerA });
        return Response.json({}, { status: 401 });
      case barcodeQuotaRpc:
        assert.equal(init.method, 'POST');
        assert.equal(headers.get('apikey'), fixture.serviceKey);
        assert.equal(bearer, null);
        assert.deepEqual(JSON.parse(init.body), { p_user_id: ownerA });
        return Response.json({ allowed: true, retry_after_seconds: 0 });
      case '/rest/v1/rpc/reserve_ai_quota':
        assert.equal(headers.get('apikey'), fixture.serviceKey);
        assert.equal(bearer, null);
        const reservation = JSON.parse(init.body);
        assert.ok(['text', 'audio'].includes(reservation.p_category));
        assert.deepEqual(reservation, { p_user_id: ownerA, p_category: reservation.p_category,
          p_limit: reservation.p_category === 'audio' ? 3 : 10 });
        return Response.json({ allowed: quotaAllowed, retry_after_seconds: 60 });
      case '/rest/v1/rpc/regularize_coach_goals':
      case '/rest/v1/coach_goals':
        assert.equal(headers.get('apikey'), fixture.publishableKey);
        assert.equal(bearer, 'Bearer ' + otherToken);
        if (url.pathname === '/rest/v1/rpc/regularize_coach_goals') return Response.json(0);
        assert.equal(url.searchParams.get('user_id'), 'eq.' + ownerB);
        return Response.json(simulateCrossAccountGoal ? [{ id: ownerA, user_id: ownerA }] : []);
      default: assert.fail('unexpected staging egress');
    }
  };

  const handler = createMobileBetaStaging({ ...fixture, outbound });
  const run = (path, options) => handler.fetch(request(fixture, path, { token, ...options }));
  for (const foreign of [jwt(supabaseUrl, ownerA), jwt(syntheticConfig('bbbbbbbbbbbbbbbbbbbb').projectUrl, ownerA), null]) {
    assert.equal((await run('/api/commercial/status', { token: foreign })).status, 401);
  }
  assert.deepEqual(calls, []);
  assert.equal((await run('/api/commercial/status', { token: fixture.serviceKey })).status, 401);
  assert.deepEqual(calls, []);
  assert.equal((await run('/api/commercial/status', { token: forged })).status, 401);
  assert.equal((await run('/api/commercial/status', { token: jwt(fixture.projectUrl, ownerA, { role: 'anon' }) })).status, 401);
  const [estimate, goals, barcode, status] = await Promise.all([
    run('/api/ai/chat', { method: 'POST', data: { mode: 'estimate', estimateType: 'meal', text: 'Arroz' } }),
    run('/api/coach/goals', { token: otherToken }),
    run('/api/foods/barcode', { method: 'POST', data: { barcode: '2000000000015' }, origin: 'https://localhost' }),
    run('/api/commercial/status'),
  ]);
  assert.equal(estimate.status, 200);
  assert.equal((await estimate.json()).calories, 320);
  assert.deepEqual(await goals.json(), { goals: [], hasMore: false });
  assert.equal(barcode.headers.get('Access-Control-Allow-Origin'), 'https://localhost');
  assert.equal((await barcode.json()).status, 'found');
  assert.deepEqual(await status.json(), { enabled: false });
  assert.equal(calls.filter(e => e.route === barcodeQuotaRpc).length, 1);
  assert.equal(calls.filter(e => e.route === '/rest/v1/rpc/reserve_ai_quota').length, 1);
  const today = new Date().toISOString().slice(0, 10);
  const coach = await run('/api/ai/chat', { method: 'POST', data: { mode: 'chat', today,
    messages: [{ role: 'user', text: 'Hola' }] } });
  assert.equal(coach.status, 200);
  assert.match((await coach.json()).reply, /Calori Beta/);
  const workout = await run('/api/ai/chat', { method: 'POST',
    data: { mode: 'estimate', estimateType: 'workout', text: 'Caminata', duration: 30, profile: { weight: 70 } } });
  assert.equal(workout.status, 200);
  assert.equal((await workout.json()).calories, 180);
  const audio = { mode: 'transcribe', attachment: { kind: 'audio', mimeType: 'audio/mp4', data: 'YWJj' } };
  const dictation = await run('/api/ai/chat', { method: 'POST', data: audio });
  assert.equal(dictation.status, 200);
  assert.match((await dictation.json()).transcript, /Calori Beta/);
  quotaAllowed = false;
  const limited = await run('/api/ai/chat', { method: 'POST', data: audio });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('Retry-After'), '60');
  simulateCrossAccountGoal = true;
  assert.equal((await run('/api/coach/goals', { token: otherToken })).status, 503);
  assert.equal(calls.some(e => e.route.includes('commercial') || e.route.includes('paddle')), false);
});

test('Beta barcode reserves using only the verified owner and fails closed if the distributed quota is unavailable', async () => {
  const fixture = canonicalConfig();
  const token = jwt(fixture.projectUrl, ownerB);
  const calls = [];
  let decision = () => Response.json({ allowed: true, retry_after_seconds: 0 });
  const outbound = async (input, init) => {
    const url = new URL(input);
    const headers = new Headers(init.headers);
    assert.equal(url.origin, fixture.projectUrl);
    assert.equal(init.redirect, 'error');
    calls.push(url.pathname);
    if (url.pathname === '/auth/v1/user') {
      assert.equal(headers.get('apikey'), fixture.publishableKey);
      assert.equal(headers.get('Authorization'), 'Bearer ' + token);
      return Response.json({ id: ownerB });
    }
    assert.equal(url.pathname, barcodeQuotaRpc);
    assert.equal(init.method, 'POST');
    assert.equal(headers.get('apikey'), fixture.serviceKey);
    assert.equal(headers.has('Authorization'), false);
    assert.deepEqual(JSON.parse(init.body), { p_user_id: ownerB });
    return decision();
  };
  const handler = createMobileBetaStaging({ ...fixture, outbound });
  const barcode = (overrides = {}) => handler.fetch(request(fixture, '/api/foods/barcode', {
    method: 'POST', token, origin: 'https://localhost', data: { barcode: '2000000000015' }, ...overrides,
  }));

  assert.equal((await barcode({ token: null })).status, 401);
  assert.deepEqual(calls, []);
  assert.equal((await barcode({ data: { barcode: '000' } })).status, 400);
  assert.equal((await barcode({ data: { barcode: '2000000000015', userId: ownerA } })).status, 400);
  assert.deepEqual(calls, ['/auth/v1/user', '/auth/v1/user']);

  // The former process-local cap would have denied the sixth request.
  for (let index = 0; index < 6; index++) {
    const result = await barcode();
    assert.equal(result.status, 200);
    assert.equal((await result.json()).status, 'found');
  }

  decision = () => Response.json({ allowed: false, retry_after_seconds: 23 });
  const limited = await barcode();
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('Retry-After'), '23');
  assert.match(limited.headers.get('Access-Control-Expose-Headers'), /Retry-After/);
  assert.deepEqual(await limited.json(), { status: 'rate_limited', retryAfterSeconds: 23 });

  const failures = [
    () => Response.json({ message: 'private db diagnosis' }, { status: 404 }),
    () => Response.json({ message: 'private db diagnosis' }, { status: 503 }),
    () => Response.json({ allowed: true, retry_after_seconds: 5 }),
    () => Response.json({ allowed: false, retry_after_seconds: 61 }),
    () => Response.json({ allowed: 'true', retry_after_seconds: 0 }),
    () => new Response('invalid JSON'),
    () => { throw new Error('connection closed'); },
  ];
  for (const fail of failures) {
    decision = fail;
    const unavailable = await barcode();
    assert.equal(unavailable.status, 503);
    assert.equal(unavailable.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await unavailable.json(), { status: 'provider_unavailable' });
  }
  assert.equal(calls.filter(path => path === barcodeQuotaRpc).length, 7 + failures.length);
});

test('overlapping Beta and existing web requests never share a selected Auth origin', async t => {
  const fixture = syntheticConfig();
  let markEntered, resume;
  const entered = new Promise(resolve => { markEntered = resolve; });
  const gate = new Promise(resolve => { resume = resolve; });
  const beta = createMobileBetaStaging({ ...fixture, outbound: async (url, init) => {
    assert.equal(url, fixture.projectUrl + '/auth/v1/user');
    assert.equal(new Headers(init.headers).get('apikey'), fixture.publishableKey);
    markEntered();
    await gate;
    return Response.json({ id: ownerA });
  } });
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; resume(); });
  globalThis.fetch = async (url, init) => {
    assert.equal(url, supabaseUrl + '/auth/v1/user');
    assert.equal(new Headers(init.headers).get('apikey'), supabasePublishableKey);
    return Response.json({ id: ownerB });
  };
  const betaResponse = beta.fetch(request(fixture, '/api/commercial/status'));
  await entered;
  const session = new Request('https://caloritracker.app/api/commercial/status', {
    headers: { Authorization: 'Bearer ' + jwt(supabaseUrl, ownerB) },
  });
  assert.equal(await authenticateAIRequest(session), ownerB);
  resume();
  assert.deepEqual(await (await betaResponse).json(), { enabled: false });
  assert.equal(await authenticateAIRequest(session), ownerB);
});
