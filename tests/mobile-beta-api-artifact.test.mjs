import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { betaNodeHandler, betaOrigin, betaProject, stagingRef } from '../beta-api/handler.ts';
import { createBetaLinkResponder } from '../beta-api/authLinks.ts';
import { createMobileBetaStaging } from '../server/mobileBetaStaging.ts';

const expectedRoutes = ['/api/ai/chat', '/api/coach/goals', '/api/commercial/status', '/api/foods/barcode'];
const stableOrigin = 'https://api-beta.caloritracker.app';
const host = new URL(stableOrigin).host;
const candidate = 'calori-mobile-beta-api-abc12def3-mateolitrenta-gmailcoms-projects.vercel.app';
const truncatedCandidate = 'calori-mobile-beta-7vhqcyl4x-mateolitrenta-gmailcoms-projects.vercel.app';
const runtime = { VERCEL: '1', VERCEL_ENV: 'production', VERCEL_PROJECT_ID: betaProject, VERCEL_URL: candidate };

async function invoke(handler, { url, method = 'GET', headers = { host, 'x-forwarded-proto': 'https' }, payload }) {
  const request = Object.assign(Readable.from(payload ? [Buffer.from(payload)] : []), { url, method, headers });
  const response = {
    writeHead(status, headers) { Object.assign(this, { status, headers, headersSent: true }); },
    end(body) { this.body = body.toString(); },
    destroy() { assert.fail('Incomplete response'); },
  };
  await handler(request, response);
  return response;
}

test('Beta adapter only forwards approved host and paths, preserves request payload and response headers', async () => {
  let calls = 0;
  const handler = betaNodeHandler({ async fetch(request) {
    calls++;
    assert.equal(request.url, betaOrigin + '/api/ai/chat?sample=1');
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.get('Authorization'), 'Bearer fixture');
    assert.deepEqual(await request.json(), { sample: true });
    return Response.json({ code: 'quota_exceeded' }, { status: 429, headers: { 'Retry-After': '60' } });
  } });
  for (const url of ['/', '/api/account/deletion', '/api/commercial/checkout', '/api/ai/chat/', '/api/%61i/chat',
    '//caloritracker.app/api/ai/chat', 'https://caloritracker.app/api/ai/chat']) {
    assert.equal((await invoke(handler, { url })).status, 404);
  }
  assert.equal((await invoke(handler, { url: '/api/ai/chat', headers: { host: 'caloritracker.app' } })).status, 404);
  assert.equal(calls, 0);
  const result = await invoke(handler, { url: '/api/ai/chat?sample=1', method: 'POST',
    headers: { host, authorization: 'Bearer fixture', 'content-type': 'application/json' }, payload: '{"sample":true}' });
  assert.equal(result.status, 429);
  assert.equal(result.headers['retry-after'], '60');
  assert.equal(calls, 1);
});

test('Beta forwards HTTPS from the exact canonical hostname and closes on an insecure forwarded scheme', async () => {
  assert.equal(betaOrigin, stableOrigin);
  let calls = 0;
  const dispatcher = { async fetch(request) {
    calls++;
    assert.equal(request.url, stableOrigin + '/api/commercial/status');
    return Response.json({ code: 'unauthorized' }, { status: 401 });
  } };
  const handler = betaNodeHandler(dispatcher, runtime);
  const url = '/api/commercial/status';
  for (const scheme of ['http', 'https,http']) {
    const result = await invoke(handler, { url, headers: { host, 'x-forwarded-proto': scheme } });
    assert.equal(result.status, 400);
    assert.deepEqual(JSON.parse(result.body), { code: 'https_required' });
    assert.equal(result.headers['Cache-Control'], 'no-store');
  }
  assert.equal(calls, 0);
  const allowed = await invoke(handler, { url, headers: { host, 'x-forwarded-proto': 'https' } });
  assert.equal(allowed.status, 401);
  assert.equal(calls, 1);
});

test('Beta admits only the exact deployment hostname bound to the approved Vercel runtime', async () => {
  const dispatcher = { async fetch(request) {
    assert.equal(request.url, betaOrigin + '/api/commercial/status');
    assert.equal(request.headers.get('Origin'), 'capacitor://localhost');
    return Response.json({ code: 'unauthorized' }, { status: 401 });
  } };
  const run = (env, name, forwarded) => invoke(betaNodeHandler(dispatcher, env), {
    url: '/api/commercial/status',
    headers: { host: name, origin: 'capacitor://localhost', 'x-forwarded-host': forwarded },
  });
  const truncatedRuntime = { ...runtime, VERCEL_URL: truncatedCandidate };
  assert.equal((await run(runtime, candidate)).status, 401);
  assert.equal((await run(truncatedRuntime, truncatedCandidate)).status, 401);
  assert.equal((await run(runtime, host)).status, 401);
  // A valid-looking hostname must still match the exact Vercel deployment.
  assert.equal((await run(runtime, truncatedCandidate, candidate)).status, 404);
  assert.equal((await run(truncatedRuntime, candidate, truncatedCandidate)).status, 404);
  for (const foreign of ['calori-mobile-beta-api-old12hash-mateolitrenta-gmailcoms-projects.vercel.app',
    'calori-mobile-beta-api-mateolitrenta-gmailcoms-projects.vercel.app', 'calori-mobile-beta-api.vercel.app',
    'caloritracker.app', 'www.caloritracker.app', 'other.caloritracker.app',
    host + '.example.com', host + ':443', candidate + '.example.com', candidate + ':443', undefined]) {
    assert.equal((await run(runtime, foreign, candidate)).status, 404);
  }
  for (const identity of [{ VERCEL: undefined }, { VERCEL_ENV: undefined }, { VERCEL_ENV: 'preview' },
    { VERCEL_PROJECT_ID: undefined }, { VERCEL_PROJECT_ID: 'prj_uS28Bgl4CSeONLL3K7wrnLEHVxwj' }, { VERCEL_URL: undefined },
    { VERCEL_URL: 'https://' + truncatedCandidate }, { VERCEL_URL: truncatedCandidate + '/path' }]) {
    assert.equal((await run({ ...truncatedRuntime, ...identity }, truncatedCandidate, truncatedCandidate)).status, 404);
  }
  for (const invalidDeploymentHost of [
    'unrelated.vercel.app',
    'caloritracker.app',
    'calori-mobile-beta-api-mateolitrenta-gmailcoms-projects.vercel.app',
    'calori-mobile-beta-7vhqcyl4x-other-team.vercel.app',
    'calori-mobile-beta-7vhqcyl4xy-mateolitrenta-gmailcoms-projects.vercel.app',
    truncatedCandidate + '.example.com',
    truncatedCandidate + ':443',
  ]) {
    assert.equal((await run({ ...runtime, VERCEL_URL: invalidDeploymentHost }, invalidDeploymentHost)).status, 404);
  }
});

test('the canonical Beta domain and candidates enforce the same online Staging JWT verification', async () => {
  const origin = `https://${stagingRef}.supabase.co`;
  const owner = '36035abf-e8ec-4e08-96ba-399620608a21';
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const jwt = issuer => encode({ alg: 'ES256' }) + '.' + encode({
    iss: issuer, sub: owner, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600,
  }) + '.testsignature';
  const token = jwt(origin + '/auth/v1');
  const publicFixture = 'sb_publishable_' + 'BetaCandidateFixture';
  const serviceFixture = 'sb_secret_' + 'BetaCandidateFixture';
  const hash = key => createHash('sha256').update(key).digest('hex');
  const environment = { ...runtime, CALORI_MOBILE_STAGING_ACK: 'synthetic-only', CALORI_MOBILE_STAGING_SUPABASE_URL: origin,
    CALORI_MOBILE_STAGING_PUBLISHABLE_KEY: publicFixture, CALORI_MOBILE_STAGING_SERVICE_KEY: serviceFixture };
  let calls = 0;
  const dispatcher = createMobileBetaStaging({
    approved: { apiOrigin: betaOrigin, vercelProjectId: betaProject, supabaseProjectRef: stagingRef,
      publishableKeySha256: hash(publicFixture), serviceKeySha256: hash(serviceFixture) },
    environment,
    outbound: async (url, options) => {
      calls++;
      assert.equal(url, origin + '/auth/v1/user');
      assert.equal(options.redirect, 'error');
      assert.equal(new Headers(options.headers).get('apikey'), publicFixture);
      assert.equal(new Headers(options.headers).get('authorization'), 'Bearer ' + token);
      return Response.json({ id: owner });
    },
  });
  const links = createBetaLinkResponder();
  const handler = betaNodeHandler(dispatcher, environment, links);
  const truncated = betaNodeHandler(dispatcher, { ...environment, VERCEL_URL: truncatedCandidate }, links);
  const url = '/api/commercial/status';
  const foreignJwt = jwt('https://ziclplqhbrpvcqjjqoau.supabase.co/auth/v1');
  const listeners = [[handler, candidate], [handler, host], [truncated, truncatedCandidate]];
  for (const [listener, name] of listeners) {
    const noToken = await invoke(listener, { url, headers: { host: name } });
    assert.equal(noToken.status, 401);
    assert.equal(JSON.parse(noToken.body).code, 'unauthorized');
    const unauthorized = await invoke(listener, { url, headers: { host: name, authorization: 'Bearer ' + foreignJwt } });
    assert.equal(unauthorized.status, 401);
    assert.equal(JSON.parse(unauthorized.body).code, 'unauthorized');
    assert.ok(!unauthorized.body.includes(foreignJwt));
  }
  assert.equal((await invoke(truncated, { url, headers: { host: 'caloritracker.app', authorization: 'Bearer ' + token } })).status, 404);
  assert.equal(calls, 0);
  for (const [listener, name] of listeners) {
    const result = await invoke(listener, { url, headers: { host: name, authorization: 'Bearer ' + token } });
    assert.equal(result.status, 200);
    assert.deepEqual(JSON.parse(result.body), { enabled: false });
  }
  assert.equal(calls, 3);
});

const androidAssociation = '/.well-known/assetlinks.json';
const appleAssociation = '/.well-known/apple-app-site-association';
const returnRoutes = ['/mobile/auth/callback', '/mobile/auth/recovery'];
const linkRoutes = [androidAssociation, ...returnRoutes];
const reviewedAssetLinks = [{
  relation: ['delegate_permission/common.handle_all_urls'],
  target: {
    namespace: 'android_app',
    package_name: 'app.caloritracker.beta',
    sha256_cert_fingerprints: ['A4:84:6A:6A:4C:FB:5E:A7:DA:08:62:1D:3C:93:8C:19:B2:6E:81:32:B6:8F:E8:2C:3C:DD:ED:AB:5F:42:DF:E6'],
  },
}];

test('Android association and returns require the reviewed Beta host and HTTPS', async () => {
  const dispatcher = { fetch: () => assert.fail('Public routes must stay outside the authenticated API') };
  const links = createBetaLinkResponder();
  const handler = betaNodeHandler(dispatcher, runtime, links);
  assert.equal((await invoke(handler, { url: appleAssociation })).status, 404);
  for (const url of linkRoutes) {
    assert.equal((await invoke(betaNodeHandler(dispatcher, runtime), { url })).status, 404);
    for (const name of [candidate, 'caloritracker.app', 'www.caloritracker.app', 'localhost', host + '.example.com']) {
      assert.equal((await invoke(handler, { url, headers: { host: name, 'x-forwarded-host': host, 'x-forwarded-proto': 'https' } })).status, 404);
    }
    for (const override of [{ VERCEL_ENV: 'preview' }, { VERCEL_PROJECT_ID: undefined },
      { VERCEL_PROJECT_ID: 'prj_uS28Bgl4CSeONLL3K7wrnLEHVxwj' }, { VERCEL: undefined }]) {
      const wrongProject = betaNodeHandler(dispatcher, { ...runtime, ...override }, links);
      assert.equal((await invoke(wrongProject, { url })).status, 404);
    }
    for (const proto of [undefined, 'http', 'https,http']) {
      assert.equal((await invoke(handler, { url, headers: { host, 'x-forwarded-proto': proto } })).status, 400);
    }
    assert.equal((await invoke(handler, { url: url + '/' })).status, 404);
    assert.equal((await invoke(handler, { url: '/a/..' + url })).status, 404);
    const post = await invoke(handler, { url, method: 'POST' });
    assert.equal(post.status, 405);
    assert.equal(post.headers.allow, 'GET, HEAD');
    const head = await invoke(handler, { url, method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.body, '');
  }
  const result = await invoke(handler, { url: androidAssociation });
  assert.equal(result.status, 200);
  assert.equal(result.headers['content-type'], 'application/json');
  assert.equal(result.headers.location, undefined);
  assert.equal(result.headers['set-cookie'], undefined);
  assert.deepEqual(JSON.parse(result.body), reviewedAssetLinks);
  const query = await invoke(handler, { url: androidAssociation + '?code=fixture' });
  assert.equal(query.status, 400);
  assert.equal(query.body, '');
});

test('local review package keeps the API inactive and never reflects PKCE codes or provider errors', async t => {
  const script = fileURLToPath(new URL('../scripts/staging/build-mobile-beta-api.mjs', import.meta.url));
  for (const args of [['--prepare-auth-links', '--service-fingerprint-file', 'file'],
    ['--service-fingerprint-file', 'file', '--prepare-auth-links'], ['--prepare-auth-links', 'file'],
    ['--with-android-auth-links'], ['--with-android-auth-links', '--prepare-auth-links']]) {
    assert.throws(() => execFileSync(process.execPath, [script, ...args], { stdio: 'pipe' }), /para revisión local/);
  }
  const output = execFileSync(process.execPath, [script, '--prepare-auth-links'], { encoding: 'utf8' });
  const directory = output.match(/^Sólo revisión local: (.+)$/m)?.[1].trim();
  assert.match(directory, /[\\/]calori-beta-api-[^\\/]+$/);
  t.after(() => rm(directory, { recursive: true, force: true }));
  const functions = join(directory, '.vercel', 'output', 'functions');
  const files = await readdir(functions, { recursive: true, withFileTypes: true });
  assert.equal(files.filter(entry => entry.isFile()).length, 14);
  assert.ok(!files.some(entry => entry.name.includes('apple-app-site-association')));
  const previous = process.env;
  process.env = { ...previous, ...runtime };
  t.after(() => { process.env = previous; });
  for (const url of [...expectedRoutes, ...linkRoutes]) {
    const index = join(functions, url.slice(1) + '.func', 'index.mjs');
    const { default: handler } = await import(pathToFileURL(index));
    const clean = await invoke(handler, { url });
    if (expectedRoutes.includes(url)) {
      assert.equal(clean.status, 503);
      continue;
    }
    if (url === androidAssociation) {
      assert.equal(clean.status, 200);
      assert.deepEqual(JSON.parse(clean.body), reviewedAssetLinks);
      continue;
    }
    assert.equal(clean.status, 200);
    assert.doesNotMatch(clean.body, /<script|<form|<iframe|href=|src=/i);
    assert.match(clean.body, url.endsWith('recovery') ? /enlace nuevo/ : /iniciá sesión/);
    for (const query of ['?code=private-code', '?error=access_denied&error_description=private-error',
      '?code=a&code=b', '?access_token=private-token&next=https://other.invalid']) {
      const response = await invoke(handler, { url: url + query });
      assert.equal(response.status, 400);
      assert.equal(response.body, clean.body);
      assert.deepEqual(response.headers, clean.headers);
      assert.equal(response.headers['cache-control'], 'no-store');
      assert.equal(response.headers['referrer-policy'], 'no-referrer');
      assert.match(response.headers['content-security-policy'], /default-src 'none'/);
      assert.equal(response.headers['set-cookie'], undefined);
      assert.equal(response.headers.location, undefined);
    }
  }
});

test('isolated Vercel artifact reads identity at runtime and fails closed without a verified fingerprint', async t => {
  const script = fileURLToPath(new URL('../scripts/staging/build-mobile-beta-api.mjs', import.meta.url));
  const output = execFileSync(process.execPath, [script], { encoding: 'utf8' });
  const directory = output.match(/^Directorio de publicación independiente: (.+)$/m)?.[1].trim();
  assert.ok(directory);
  t.after(() => rm(directory, { recursive: true, force: true }));
  const artifact = join(directory, '.vercel', 'output');
  assert.deepEqual(JSON.parse(await readFile(join(artifact, 'config.json'), 'utf8')), { version: 3 });
  assert.deepEqual((await readdir(artifact)).sort(), ['config.json', 'functions']);
  const files = (await readdir(join(artifact, 'functions'), { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile());
  assert.equal(files.length, 8);
  const saved = Object.fromEntries(Object.keys(runtime).map(name => [name, process.env[name]]));
  const applyRuntime = environment => {
    for (const [name, value] of Object.entries(environment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
  t.after(() => applyRuntime(saved));
  for (const route of expectedRoutes) {
    const fn = join(artifact, 'functions', route.slice(1) + '.func');
    const index = join(fn, 'index.mjs');
    assert.deepEqual(JSON.parse(await readFile(join(fn, '.vc-config.json'), 'utf8')),
      { runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs' });
    assert.doesNotMatch(await readFile(index, 'utf8'), /ziclplqhbrpvcqjjqoau|sb_secret_[A-Za-z0-9_-]{10,}/);
    applyRuntime({ ...runtime, VERCEL_URL: truncatedCandidate });
    const moduleUrl = pathToFileURL(index);
    const { default: handler } = await import(moduleUrl);
    assert.equal((await invoke(handler, { url: route })).status, 503);
    const unavailable = await invoke(handler, { url: route, headers: { host: truncatedCandidate } });
    assert.equal(unavailable.status, 503);
    assert.deepEqual(JSON.parse(unavailable.body), { code: 'mobile_staging_unavailable' });
    assert.equal((await invoke(handler, { url: '/api/commercial/checkout' })).status, 404);
    applyRuntime({ VERCEL_PROJECT_ID: undefined });
    moduleUrl.search = '?missing-vercel-project-id';
    const { default: incomplete } = await import(moduleUrl);
    assert.equal((await invoke(incomplete, { url: route, headers: { host: truncatedCandidate } })).status, 404);
    assert.equal((await invoke(incomplete, { url: route })).status, 503);
  }
});

test('the Android-only deployment candidate contains the authenticated API and exact three public routes', async t => {
  const script = fileURLToPath(new URL('../scripts/staging/build-mobile-beta-api.mjs', import.meta.url));
  const fixture = await mkdtemp(join(tmpdir(), 'calori-beta-fingerprint-fixture-'));
  const fingerprint = join(fixture, 'fingerprint');
  await writeFile(fingerprint, '9'.repeat(64), { mode: 0o600 });
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const output = execFileSync(process.execPath, [script, '--with-android-auth-links', '--service-fingerprint-file', fingerprint],
    { encoding: 'utf8' });
  const directory = output.match(/^Directorio de publicación independiente: (.+)$/m)?.[1].trim();
  assert.ok(directory);
  t.after(() => rm(directory, { recursive: true, force: true }));
  const functions = join(directory, '.vercel', 'output', 'functions');
  const files = await readdir(functions, { recursive: true, withFileTypes: true });
  const names = files.filter(entry => entry.isDirectory() && entry.name.endsWith('.func'))
    .map(entry => '/' + join(entry.parentPath.slice(functions.length), entry.name.slice(0, -5)).replaceAll('\\', '/').replace(/^\//, ''));
  assert.deepEqual(names.sort(), [...expectedRoutes, ...linkRoutes].sort());

  const original = process.env;
  process.env = { ...original, ...runtime };
  t.after(() => { process.env = original; });
  for (const url of [...expectedRoutes, ...linkRoutes]) {
    const index = join(functions, url.slice(1) + '.func', 'index.mjs');
    const bundle = await readFile(index, 'utf8');
    assert.doesNotMatch(bundle, /ziclplqhbrpvcqjjqoau|sb_secret_[A-Za-z0-9_-]{10,}/);
    assert.match(bundle, /9{64}/);
    const { default: handler } = await import(pathToFileURL(index));
    const canonical = await invoke(handler, { url });
    const temporary = await invoke(handler, { url, headers: { host: candidate, 'x-forwarded-proto': 'https' } });
    assert.equal(canonical.status, linkRoutes.includes(url) ? 200 : 503);
    assert.equal(temporary.status, linkRoutes.includes(url) ? 404 : 503);
    assert.equal((await invoke(handler, { url: appleAssociation })).status, 404);
  }
});
