import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import {
  approvedOrigins, betaDistributionDestination, distributionContract, mobileAuthReturnPaths,
  readDistributionConfiguration, renderBetaAssociations,
  validateDistributionConfiguration,
} from '../build/mobileDistribution.ts';
import { renderBetaAuthReturn } from '../build/mobileBetaAuthReturns.ts';
import { mobileViteConfig } from '../vite.config.ts';
import { renderBetaNativePlan, writeNativePlan } from '../scripts/mobile/beta-native-plan.mjs';
import { stageAndroidBeta } from '../scripts/mobile/build-android-beta.mjs';

test('Beta rejects missing and mismatched local input before building', () => {
  const directory = mkdtempSync(join(tmpdir(), 'calori-distribution-input-'));
  try {
    assert.throws(() => readDistributionConfiguration('beta', directory), /Missing or invalid mobile-beta[.]local/);
    writeFileSync(join(directory, 'mobile-beta.local'), JSON.stringify({
      channel: 'beta',
      apiOrigin: 'https://api-beta.caloritracker.app',
      authOrigin: 'https://api-beta.caloritracker.app',
      supabaseUrl: 'https://lydxhwudfbfpcgftvrkp.supabase.co',
      supabasePublishableKey: 'sb_publishable_other_project_build_check',
    }));
    assert.throws(() => readDistributionConfiguration('beta', directory), /Invalid Calori mobile distribution configuration/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the disposable Android Release project uses Beta Capacitor inputs without Lab sync hooks', async () => {
  const plan = await writeNativePlan();
  let stage;
  try {
    stage = await stageAndroidBeta(root, plan);
    const read = file => readFileSync(join(stage, file), 'utf8');
    const config = JSON.parse(read('capacitor.config.json'));
    assert.equal(config.appId, 'app.caloritracker.beta');
    assert.equal(config.webDir, 'dist-mobile-beta');
    assert.deepEqual(config.server, { hostname: 'localhost', androidScheme: 'https', cleartext: false });
    assert.equal(config.android.allowMixedContent, false);
    assert.equal(JSON.parse(read('package.json')).scripts, undefined);
    assert.match(read('android/app/build.gradle'), /applicationId "app[.]caloritracker[.]beta"/);
    assert.doesNotMatch(read('android/app/src/main/AndroidManifest.xml'), /calorilab|networkSecurityConfig/);
    assert.throws(() => read('android/app/src/debug/AndroidManifest.xml'), { code: 'ENOENT' });
    assert.throws(() => read('android/app/src/main/assets/capacitor.config.json'), { code: 'ENOENT' });
  } finally {
    if (stage) rmSync(stage, { recursive: true, force: true });
    rmSync(plan, { recursive: true, force: true });
  }
});
import { createMobileAuthController, parseMobileAuthCallback } from '../src/lib/mobileAuth.ts';
import { createCaloriApiRequest, createNativeSupabaseFetch } from '../src/lib/caloriApi.ts';
import { supabasePublishableKey, supabaseUrl } from '../src/lib/supabaseConfig.ts';

// Only unit tests can pass this policy. The real CLI reads the checked-in policy.
const betaRef = 'betasupabaseproj2026';
const beta = {
  apiOrigin: 'https://api.beta.calori-ci.net',
  supabaseUrl: 'https://' + betaRef + '.supabase.co',
  authOrigin: 'https://auth.beta.calori-ci.net',
};
const production = {
  apiOrigin: 'https://api.calori-ci.net',
  supabaseUrl: 'https://data.calori-ci.net',
  authOrigin: 'https://auth.calori-ci.net',
};
const betaValues = { channel: 'beta', ...beta, supabasePublishableKey: 'sb_publishable_calori_beta_build_check' };
const policy = {
  beta: { ...beta, supabaseProjectRef: betaRef,
    publishableKeySha256: createHash('sha256').update(betaValues.supabasePublishableKey).digest('hex') },
  production,
};
const productionValues = {
  channel: 'production', ...production, supabasePublishableKey: 'sb_publishable_calori_production_build_check',
};
const validate = (values = betaValues, approved = policy) => validateDistributionConfiguration('beta', values, approved);
const root = fileURLToPath(new URL('../', import.meta.url));

test('distribution presets have independent identities, callbacks and release network settings', () => {
  const staging = validate();
  const release = validateDistributionConfiguration('production', productionValues, policy);
  const betaContract = distributionContract(staging);
  const releaseContract = distributionContract(release);
  assert.equal(betaContract.appId, 'app.caloritracker.beta');
  assert.equal(releaseContract.appId, 'app.caloritracker');
  assert.equal(mobileViteConfig(staging).build.outDir, 'dist-mobile-beta');
  assert.equal(mobileViteConfig(release).build.outDir, 'dist-mobile-production');
  assert.equal(betaContract.cleartext, false);
  assert.equal(releaseContract.allowMixedContent, false);
  assert.equal(betaContract.salesEnabled, false);
  assert.equal(releaseContract.salesEnabled, false);
  assert.deepEqual(betaContract.android.appLinks, {
    host: 'auth.beta.calori-ci.net', autoVerify: true, paths: ['/mobile/auth/callback', '/mobile/auth/recovery'],
  });
  assert.deepEqual(releaseContract.ios.associatedDomains, ['applinks:auth.calori-ci.net']);
  assert.ok(!JSON.stringify(betaContract).includes(betaValues.supabasePublishableKey));
  assert.notEqual(staging.authCallback, release.authCallback);
});

test('distribution rejects incomplete inputs, cross-channel values and non-public credentials', () => {
  const privateJwt = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from('{"role":"service_role"}').toString('base64url'), 'signature'].join('.');
  for (const input of [
    null, {}, { ...betaValues, ...production }, { ...betaValues, channel: 'production' },
    { ...betaValues, apiOrigin: undefined }, { ...betaValues, extraSecret: 'do-not-log' },
    { ...betaValues, supabasePublishableKey }, { ...betaValues, supabasePublishableKey: privateJwt },
    { ...betaValues, supabasePublishableKey: 'sb_secret_do_not_log' },
    { ...betaValues, supabasePublishableKey: 'sb_publishable_calori_compile_only_no_backend' },
    { ...betaValues, supabasePublishableKey: 'sb_publishable_valid_format_but_different_project' },
  ]) assert.throws(() => validate(input), error => !error.message.includes('do-not-log') && !error.message.includes('do_not_log'));
});

test('reviewed destinations cannot make beta connect to a production host or a local service', () => {
  for (const apiOrigin of [
    production.supabaseUrl, supabaseUrl, 'https://www.caloritracker.app', 'https://calori-tracker-tan.vercel.app',
    'https://calori-tracker-build-check-mateolitrenta-gmailcoms-projects.vercel.app', beta.supabaseUrl,
    'http://api.beta.calori-ci.net', 'https://127.0.0.1', 'https://10.0.2.2', 'https://[::1]',
    'https://api.localhost', 'https://api.internal', 'https://example.org', 'https://api.beta.calori-ci.net:443',
    'https://secret@api.beta.calori-ci.net', 'https://api.beta.calori-ci.net/path',
  ]) {
    assert.throws(() => validate({ ...betaValues, apiOrigin }, { ...policy, beta: { ...policy.beta, apiOrigin } }));
  }
  assert.throws(() => validateDistributionConfiguration('production', { ...productionValues, authOrigin: beta.apiOrigin },
    { ...policy, production: { ...production, authOrigin: beta.apiOrigin } }));
});

test('beta approval locks the canonical managed project and exact reviewed public key', () => {
  const supplied = 'https://override.beta.calori-ci.net';
  for (const [values, approval] of [
    [betaValues, { ...policy.beta, supabaseProjectRef: undefined }],
    [betaValues, { ...policy.beta, supabaseProjectRef: 'prodsupabaseproj2026' }],
    [betaValues, { ...policy.beta, publishableKeySha256: undefined }],
    [betaValues, { ...policy.beta, publishableKeySha256: '0'.repeat(64) }],
    [{ ...betaValues, supabaseUrl: supplied }, { ...policy.beta, supabaseUrl: supplied }],
    [{ ...betaValues, authOrigin: beta.supabaseUrl }, { ...policy.beta, authOrigin: beta.supabaseUrl }],
  ]) assert.throws(() => validate(values, { ...policy, beta: approval }), /Invalid Calori mobile distribution configuration/);

  // The separate API deployment may host the links on its own origin.
  assert.equal(validate({ ...betaValues, authOrigin: beta.apiOrigin },
    { ...policy, beta: { ...policy.beta, authOrigin: beta.apiOrigin } }).authCallback,
  beta.apiOrigin + '/mobile/auth/callback');
});

test('the exact Beta hostname is available only with the reviewed Staging project', () => {
  const { apiOrigin, supabaseProjectRef } = betaDistributionDestination;
  const values = { ...betaValues, apiOrigin, authOrigin: apiOrigin,
    supabaseUrl: 'https://' + supabaseProjectRef + '.supabase.co' };
  const reviewed = { ...policy, beta: { ...policy.beta, apiOrigin, authOrigin: apiOrigin,
    supabaseUrl: values.supabaseUrl, supabaseProjectRef } };
  const environment = validate(values, reviewed);
  assert.equal(environment.authCallback, apiOrigin + mobileAuthReturnPaths.callback);
  assert.equal(environment.recoveryCallback, apiOrigin + mobileAuthReturnPaths.recovery);
  assert.equal(environment.supabaseUrl, values.supabaseUrl);
  assert.throws(() => validate({ ...values, supabaseUrl: beta.supabaseUrl },
    { ...reviewed, beta: { ...reviewed.beta, supabaseUrl: beta.supabaseUrl, supabaseProjectRef: betaRef } }));
  assert.throws(() => validate({ ...values, apiOrigin: beta.apiOrigin },
    { ...reviewed, beta: { ...reviewed.beta, apiOrigin: beta.apiOrigin } }));
  for (const authOrigin of ['https://caloritracker.app', 'https://other-beta.caloritracker.app', 'https://x.api-beta.caloritracker.app']) {
    assert.throws(() => validate({ ...values, authOrigin }, { ...reviewed, beta: { ...reviewed.beta, authOrigin } }));
  }
  for (const destination of [{ apiOrigin }, { supabaseUrl: values.supabaseUrl }]) {
    assert.throws(() => validateDistributionConfiguration('production', { ...productionValues, ...destination },
      { beta: null, production: { ...production, ...destination } }));
  }
});

test('the association renderer declares only the Beta binary and exact native callback paths', () => {
  const environment = validate();
  const certificate = Array.from({ length: 32 }, () => 'a1').join(':');
  const associations = renderBetaAssociations(environment, 'TESTTEAM01', certificate);
  assert.deepEqual(associations, {
    host: 'auth.beta.calori-ci.net',
    native: {
      android: { appLinks: { host: 'auth.beta.calori-ci.net', autoVerify: true, paths: ['/mobile/auth/callback', '/mobile/auth/recovery'] } },
      ios: { associatedDomains: ['applinks:auth.beta.calori-ci.net'] },
    },
    files: {
      '/.well-known/apple-app-site-association': { applinks: { details: [{
        appIDs: ['TESTTEAM01.app.caloritracker.beta'],
        components: [{ '/': '/mobile/auth/callback' }, { '/': '/mobile/auth/recovery' }],
      }] } },
      '/.well-known/assetlinks.json': [{
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: 'app.caloritracker.beta',
          sha256_cert_fingerprints: [certificate.toUpperCase()] },
      }],
    },
  });
  assert.ok(!JSON.stringify(associations).includes(betaValues.supabasePublishableKey));
  assert.throws(() => renderBetaAssociations(environment, 'APP_SECRET_DO_NOT_LOG', certificate),
    error => !error.message.includes('DO_NOT_LOG'));
  assert.throws(() => renderBetaAssociations(environment, 'TESTTEAM01', 'wrong-format'));
  assert.throws(() => renderBetaAssociations({ ...environment, channel: 'production' }, 'TESTTEAM01', certificate));
});

test('association payloads reject loose paths, cross-origin returns and Production', () => {
  const origin = betaDistributionDestination.apiOrigin;
  const environment = {
    channel: 'beta',
    authCallback: origin + mobileAuthReturnPaths.callback,
    recoveryCallback: origin + mobileAuthReturnPaths.recovery,
  };
  const certificate = Array.from({ length: 32 }, () => 'a1').join(':');
  const render = configuration => renderBetaAssociations(configuration, 'TESTTEAM01', certificate);
  assert.equal(render(environment).host, new URL(origin).hostname);
  for (const input of [
    { ...environment, authCallback: origin + '/mobile/auth/*' },
    { ...environment, authCallback: environment.authCallback + '?code=unreturned-value' },
    { ...environment, recoveryCallback: environment.authCallback },
    { ...environment, recoveryCallback: environment.recoveryCallback + '/' },
    { ...environment, recoveryCallback: environment.recoveryCallback.replace(origin, beta.authOrigin) },
    ...['http://api-beta.caloritracker.app', 'https://api-beta.caloritracker.app:443',
      'https://caloritracker.app', 'https://other-beta.caloritracker.app', beta.supabaseUrl].map(wrongOrigin => ({
      ...environment,
      authCallback: wrongOrigin + mobileAuthReturnPaths.callback,
      recoveryCallback: wrongOrigin + mobileAuthReturnPaths.recovery,
    })),
  ]) assert.throws(() => render(input));
});

test('the Beta return page has no token handling, redirection or third-party content', async () => {
  const origin = betaDistributionDestination.apiOrigin;
  const invalid = '?code=unreturned-code&access_token=unreturned-token&next=https://elsewhere.invalid/';
  for (const path of Object.values(mobileAuthReturnPaths)) {
    const normal = renderBetaAuthReturn(new Request(origin + path));
    const query = renderBetaAuthReturn(new Request(origin + path + invalid));
    const head = renderBetaAuthReturn(new Request(origin + path, { method: 'HEAD' }));
    assert.equal(normal.status, 200);
    assert.equal(query.status, 400);
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    const safePage = await normal.text();
    assert.equal(await query.text(), safePage);
    assert.match(safePage, /Calori Beta/);
    assert.match(safePage, path === mobileAuthReturnPaths.recovery ? /enlace nuevo/ : /iniciá sesión/);
    assert.doesNotMatch(safePage, /unreturned|<script|<iframe|<form|\bsrc=|\bhref=/i);
    for (const response of [normal, query, head]) {
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
      assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
      assert.match(response.headers.get('x-robots-tag'), /noindex/);
      assert.equal(response.headers.get('location'), null);
      assert.equal(response.headers.get('set-cookie'), null);
    }
  }
  const badMethod = renderBetaAuthReturn(new Request(origin + mobileAuthReturnPaths.callback, { method: 'POST' }));
  assert.equal(badMethod.status, 405);
  assert.equal(badMethod.headers.get('allow'), 'GET, HEAD');
  assert.equal(renderBetaAuthReturn(new Request('https://caloritracker.app' + mobileAuthReturnPaths.callback)), null);
  assert.equal(renderBetaAuthReturn(new Request(origin + mobileAuthReturnPaths.callback + '/')), null);
  assert.equal(renderBetaAuthReturn(new Request(origin + '/api/ai/chat')), null);
});

test('the internal Beta policy pins Staging and keeps Production disabled', () => {
  assert.deepEqual(approvedOrigins, {
    beta: {
      apiOrigin: 'https://api-beta.caloritracker.app',
      authOrigin: 'https://api-beta.caloritracker.app',
      supabaseUrl: 'https://lydxhwudfbfpcgftvrkp.supabase.co',
      supabaseProjectRef: 'lydxhwudfbfpcgftvrkp',
      publishableKeySha256: '989262f7ad736f6e0de5443fd56b53af408589bd173a1c5830b9d25cf07f66c9',
    },
    production: null,
  });
  const { apiOrigin, authOrigin, supabaseUrl } = approvedOrigins.beta;
  const destinations = { apiOrigin, authOrigin, supabaseUrl };
  const fixture = { ...betaValues, ...destinations };
  const fixturePolicy = {
    beta: { ...approvedOrigins.beta, publishableKeySha256: policy.beta.publishableKeySha256 },
    production: null,
  };
  assert.deepEqual(distributionContract(validate(fixture, fixturePolicy)).authCallbacks, [
    apiOrigin + '/mobile/auth/callback', apiOrigin + '/mobile/auth/recovery',
  ]);
  for (const override of [
    { apiOrigin: 'http://10.0.2.2:8787' }, { authOrigin: 'https://caloritracker.app' },
    { supabaseUrl: 'http://127.0.0.1:54321' }, { supabaseUrl: productionValues.supabaseUrl },
    { supabasePublishableKey }, { channel: 'lab' },
  ]) assert.throws(() => validate({ ...fixture, ...override }, fixturePolicy));
});

test('the CLI keeps Production off and does not sync Beta into Calori Lab', () => {
  const productionBuild = spawnSync(process.execPath, ['scripts/mobile/build.mjs', 'production'], { cwd: root, encoding: 'utf8' });
  assert.ifError(productionBuild.error);
  assert.equal(productionBuild.status, 1, productionBuild.stderr);
  assert.match(productionBuild.stderr, /no approved destinations/);
  const result = spawnSync(process.execPath, ['scripts/mobile/sync.mjs', 'android', 'beta'], { cwd: root, encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Calori Lab sync accepts only/);
});

test('association review emits only the public Beta files', () => {
  const certificate = Array.from({ length: 32 }, () => 'a1').join(':');
  const prefix = 'TESTAPP001';
  const publicIdentity = {
    CALORI_BETA_APPLE_APP_ID_PREFIX: prefix,
    CALORI_BETA_ANDROID_CERT_SHA256: certificate,
  };
  const command = (args, env) => spawnSync(process.execPath,
    ['scripts/mobile/association-contract.mjs', ...args], { cwd: root, encoding: 'utf8', env });

  const result = command(['--prepare'], publicIdentity);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const draft = JSON.parse(result.stdout);
  const origin = betaDistributionDestination.apiOrigin;
  assert.deepEqual(draft, renderBetaAssociations({
    channel: 'beta',
    authCallback: origin + mobileAuthReturnPaths.callback,
    recoveryCallback: origin + mobileAuthReturnPaths.recovery,
  }, prefix, certificate));
  assert.doesNotMatch(result.stdout, /supabase|sb_publishable_|sb_secret_/i);
  const withoutPrefix = command(['--prepare'], {
    CALORI_BETA_APPLE_TEAM_ID: 'TESTTEAM01',
    CALORI_BETA_ANDROID_CERT_SHA256: certificate,
  });
  assert.equal(withoutPrefix.status, 1);
  assert.match(withoutPrefix.stderr, /Invalid Calori Beta association signing identifiers/);
  assert.equal(withoutPrefix.stdout, '');
});

test('Android-only association review requires a public SHA-256 and cannot change host or package', () => {
  const fingerprint = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0')).join(':');
  const review = (value, ...extra) => spawnSync(process.execPath,
    ['scripts/mobile/association-contract.mjs', '--prepare-android', ...extra], {
      cwd: root, encoding: 'utf8',
      env: { CALORI_BETA_ANDROID_CERT_SHA256: value, VITE_CALORI_API_ORIGIN: 'https://caloritracker.app' },
    });
  const result = review(fingerprint);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    host: 'api-beta.caloritracker.app',
    files: {
      '/.well-known/assetlinks.json': [{
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: 'app.caloritracker.beta',
          sha256_cert_fingerprints: [fingerprint.toUpperCase()] },
      }],
    },
  });
  for (const invalid of [undefined, 'DO_NOT_LOG.p12', fingerprint.slice(0, 59),
    fingerprint.replaceAll(':', ''), fingerprint + ',' + fingerprint]) {
    const rejected = review(invalid);
    assert.equal(rejected.status, 1);
    assert.equal(rejected.stdout, '');
    assert.doesNotMatch(rejected.stderr, /DO_NOT_LOG/);
  }
  assert.equal(review(fingerprint, '--prepare').status, 1);
});

test('HTTPS callbacks are exact, deduplicated and tied to the configured channel', async () => {
  const environment = validate();
  const code = 'abcdefgh-1234';
  const query = '?code=' + code;
  const result = { flow: 'access', code };
  assert.deepEqual(parseMobileAuthCallback(environment.authCallback + query, environment), result);
  assert.deepEqual(parseMobileAuthCallback(environment.recoveryCallback + '?error=access_denied&error_code=otp_expired',
    environment), { flow: 'recovery', error: true });
  for (const target of [
    environment.authCallback.replace('https:', 'http:'),
    environment.authCallback.replace('/mobile/', '/a/../mobile/'),
    environment.authCallback.replace('/mobile/', ':443/mobile/'),
    environment.authCallback.replace(beta.authOrigin, production.authOrigin),
    'calorilab://auth/callback',
  ]) assert.equal(parseMobileAuthCallback(target + query, environment), null);
  assert.equal(parseMobileAuthCallback(environment.authCallback + query + '#access_token=private', environment), null);
  let exchanges = 0;
  const controller = createMobileAuthController({ exchangeCodeForSession: async () => {
    exchanges++;
    return { data: { session: { user: { id: 'fixture' } } }, error: null };
  } }, () => {}, environment);
  assert.equal(await controller.handleUrl(environment.authCallback + query), 'handled');
  assert.equal(await controller.handleUrl(environment.authCallback + query), 'duplicate');
  assert.equal(exchanges, 1);
});

test('the native distribution transport rejects checkout, portal and browser fallback', async () => {
  const environment = validate();
  let native = true;
  const unexpectedRequest = () => assert.fail('request should have been blocked before transport');
  const request = createCaloriApiRequest({
    environment: () => environment,
    native: () => native,
    webRequest: unexpectedRequest,
    nativeRequest: unexpectedRequest,
  });
  const headers = { Authorization: 'Bearer mobile-fixture' };
  for (const path of ['/api/commercial/checkout', '/api/commercial/portal', '/api/account/deletion']) {
    await assert.rejects(request(path, { headers }), /Calori API request failed/);
  }
  native = false;
  await assert.rejects(request('/api/commercial/status', { headers }), /Calori API request failed/);
});

test('beta routes native API, Auth and private Storage to the selected staging projects', async () => {
  const environment = validate();
  const owner = '10000000-0000-4000-8000-000000000001';
  const other = '10000000-0000-4000-8000-000000000002';
  const token = 'fixture.' + Buffer.from(JSON.stringify({ sub: owner, role: 'authenticated' })).toString('base64url') + '.signature';
  const headers = { authorization: 'Bearer ' + token, apikey: environment.supabasePublishableKey };
  const calls = [];
  const bridge = async options => {
    calls.push(options);
    return { url: options.url, status: 200, headers: { 'Content-Type': 'image/webp' }, data: 'AQI=' };
  };
  const nativeSupabase = createNativeSupabaseFetch(environment, bridge);
  const nativeAPI = createCaloriApiRequest({
    environment: () => environment, native: () => true,
    webRequest: () => assert.fail('beta must not fall back to web fetch'), nativeRequest: bridge,
  });

  await nativeAPI('/api/commercial/status', { headers: { authorization: headers.authorization } });
  await nativeSupabase(environment.supabaseUrl + '/auth/v1/user', { headers });
  const photo = await nativeSupabase(environment.supabaseUrl + '/storage/v1/object/avatars/' + owner + '/profile.webp', { headers });
  assert.deepEqual([...new Uint8Array(await photo.arrayBuffer())], [1, 2]);
  await assert.rejects(nativeSupabase(supabaseUrl + '/auth/v1/user', { headers }));
  await assert.rejects(nativeSupabase(environment.supabaseUrl + '/auth/v1/user', {
    headers: { ...headers, apikey: supabasePublishableKey },
  }));
  await assert.rejects(nativeSupabase(environment.supabaseUrl + '/storage/v1/object/avatars/' + other + '/profile.webp', { headers }));
  assert.deepEqual(calls.map(({ url, disableRedirects }) => [url, disableRedirects]), [
    [environment.apiOrigin + '/api/commercial/status', true],
    [environment.supabaseUrl + '/auth/v1/user', true],
    [environment.supabaseUrl + '/storage/v1/object/authenticated/avatars/' + owner + '/profile.webp', true],
  ]);
});

test('a beta bundle built in memory contains only its selected client settings', async t => {
  const environment = validate();
  const secret = 'calori-fixture-private-value-never-bundle';
  const restore = Object.fromEntries(['VITE_CALORI_API_ORIGIN', 'VITE_CALORI_SUPABASE_PUBLISHABLE_KEY', 'VITE_PRIVATE'].map(
    key => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(restore)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.VITE_CALORI_API_ORIGIN = 'http://10.0.2.2:8787';
  process.env.VITE_CALORI_SUPABASE_PUBLISHABLE_KEY = secret;
  process.env.VITE_PRIVATE = secret;
  const config = mobileViteConfig(environment);
  const output = await build({
    ...config, root, configFile: false, publicDir: false, logLevel: 'silent',
    build: { ...config.build, write: false },
  });
  const files = new Map(output.output.map(asset => [asset.fileName, asset.type === 'asset' ? asset.source : asset.code]));
  const contents = [...files.values()].join('\n');
  assert.match(files.get('index.html'), /<title>Calori Beta<\/title>/);
  assert.doesNotMatch(files.get('index.html'), /https:\/\/caloritracker[.]app/);
  assert.ok([...files].some(([name, code]) => name.endsWith('.js') && code.includes('Calori Beta')));
  assert.deepEqual(JSON.parse(files.get('calori-distribution.json')), distributionContract(environment));
  assert.ok(contents.includes(betaValues.supabasePublishableKey));
  for (const forbidden of [secret, supabasePublishableKey, supabaseUrl, productionValues.apiOrigin, 'http://10.0.2.2:8787']) {
    assert.ok(!contents.includes(forbidden), 'foreign configuration was present in the beta bundle');
  }
});

test('native cleartext overrides stay in Debug sources', () => {
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  assert.match(read('android/app/src/main/AndroidManifest.xml'), /android:usesCleartextTraffic="false"/);
  assert.doesNotMatch(read('android/app/src/main/AndroidManifest.xml'), /calori_lab_network_security_config/);
  assert.match(read('android/app/src/debug/AndroidManifest.xml'), /calori_lab_network_security_config/);
  assert.doesNotMatch(read('ios/App/App/Info.plist'), /NSAppTransportSecurity|NSAllowsLocalNetworking/);
  assert.equal(read('ios/App/App.xcodeproj/project.pbxproj').match(/INFOPLIST_FILE = App\/Info-Debug\.generated\.plist;/g)?.length, 1);
});

const templateFiles = {
  androidGradle: 'android/app/build.gradle',
  androidManifest: 'android/app/src/main/AndroidManifest.xml',
  androidStrings: 'android/app/src/main/res/values/strings.xml',
  iosInfo: 'ios/App/App/Info.plist',
};
const loadTemplates = () => Object.fromEntries(Object.entries(templateFiles)
  .map(([key, path]) => [key, readFileSync(join(root, path), 'utf8')]));
const origin = 'https://api-beta.caloritracker.app';
const returnPaths = ['/mobile/auth/callback', '/mobile/auth/recovery'];

test('the inert Beta plan narrows App Links to the exact two callback paths', () => {
  const { metadata, files } = renderBetaNativePlan(loadTemplates());
  assert.equal(metadata.appId, 'app.caloritracker.beta');
  assert.deepEqual(metadata.authCallbacks, returnPaths.map(path => origin + path));
  assert.equal(metadata.distributionEnabled, false);
  assert.equal(metadata.signed, false);
  assert.equal(metadata.salesEnabled, false);
  assert.deepEqual(metadata.android, {
    applicationId: metadata.appId, buildType: 'release', cleartext: false, allowMixedContent: false,
  });

  const manifest = files['android/AndroidManifest.xml'];
  assert.match(files['android/build.gradle'], /applicationId "app\.caloritracker\.beta"/);
  assert.doesNotMatch(files['android/build.gradle'], /applicationId "app\.caloritracker\.lab"/);
  assert.match(files['android/build.gradle'], /namespace = "app\.caloritracker\.lab"/);
  const filters = [...manifest.matchAll(/<intent-filter android:autoVerify="true">([\s\S]*?)<\/intent-filter>/g)];
  assert.equal(filters.length, 2);
  filters.forEach(([, filter], index) => {
    assert.match(filter, /android.intent.action.VIEW/);
    assert.match(filter, /android:scheme="https"/);
    assert.match(filter, /android:scheme="http"/);
    assert.ok(filter.includes('android:host="api-beta.caloritracker.app" android:path="' + returnPaths[index] + '"'));
    assert.doesNotMatch(filter, /android:path(?:Prefix|Pattern)|android:host="\*/);
  });
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /android:authorities="\$\{applicationId\}\.fileprovider"/);
  assert.match(manifest, /android\.permission\.CAMERA/);
  assert.match(manifest, /android\.permission\.RECORD_AUDIO/);
  assert.doesNotMatch(manifest, /calorilab|android:networkSecurityConfig|usesCleartextTraffic="true"/);
  assert.match(files['android/strings.xml'], />Calori Beta</);
  assert.doesNotMatch(files['android/strings.xml'], /caloritracker\.lab|custom_url_scheme/);
});

test('the inert iOS inputs keep release network defaults without importing lab URL schemes', () => {
  const { metadata, files } = renderBetaNativePlan(loadTemplates());
  const info = files['ios/CaloriBeta/Info.plist'];
  assert.match(info, />Calori Beta</);
  assert.match(info, /NSCameraUsageDescription/);
  assert.match(info, /NSMicrophoneUsageDescription/);
  assert.match(info, /NSPhotoLibraryUsageDescription/);
  assert.doesNotMatch(info, /calorilab|CFBundleURLTypes|NSAppTransportSecurity|NSLocalNetworkUsageDescription/);
  assert.deepEqual(metadata.ios, {
    bundleIdentifier: metadata.appId, configuration: 'Release', appTransportSecurity: 'default',
  });
  assert.match(files['ios/CaloriBeta/Beta.xcconfig'], /PRODUCT_BUNDLE_IDENTIFIER = app\.caloritracker\.beta/);
  assert.match(files['ios/CaloriBeta/Beta.xcconfig'], /CODE_SIGN_ENTITLEMENTS = App\/CaloriBeta\/Beta\.entitlements/);
  assert.doesNotMatch(files['ios/CaloriBeta/Beta.xcconfig'], /DEVELOPMENT_TEAM|PROVISIONING_PROFILE/);
  assert.match(files['ios/CaloriBeta/Beta.entitlements'], /applinks:api-beta\.caloritracker\.app/);
  assert.doesNotMatch(JSON.stringify(files), /sb_(?:secret|publishable)_|BEGIN PRIVATE KEY|localhost/);
});

test('the Beta plan rejects signing, identity, backup and debug overrides inherited from Lab', () => {
  const templates = loadTemplates();
  for (const override of ['signingConfig signingConfigs.debug', 'signingConfigs { release {} }',
    'keyPassword "DO_NOT_LOG"', 'storeFile file("DO_NOT_LOG")', 'applicationIdSuffix ".test"',
    'applicationId "app.caloritracker"', 'debuggable true', 'isDebuggable = true', 'productFlavors {}',
    'initWith(buildTypes.debug)', 'setSigningConfig(other)', 'setDebuggable(true)', 'setApplicationId("other")']) {
    assert.throws(() => renderBetaNativePlan({ ...templates, androidGradle: templates.androidGradle + '\n' + override }),
      error => /template changed/.test(error.message) && !error.message.includes('DO_NOT_LOG'));
  }
  for (const override of ['android:allowBackup="true"', 'android:allowBackup="false" android:debuggable="true"',
    'android:allowBackup="false" android:testOnly="true"']) {
    assert.throws(() => renderBetaNativePlan({
      ...templates, androidManifest: templates.androidManifest.replace('android:allowBackup="false"', override),
    }), /disable backups/);
  }
});

test('the review fails closed if a lab template is moved or contains debug networking', () => {
  const templates = loadTemplates();
  assert.throws(() => renderBetaNativePlan({
    ...templates, androidGradle: templates.androidGradle.replace('applicationId ', 'otherId '),
  }), /template changed/);
  assert.throws(() => renderBetaNativePlan({
    ...templates, androidManifest: templates.androidManifest.replace('calorilab', 'unreviewed'),
  }), /template changed/);
  assert.throws(() => renderBetaNativePlan({
    ...templates, androidManifest: templates.androidManifest.replace('android:usesCleartextTraffic="false"', 'android:usesCleartextTraffic="true"'),
  }), /disable cleartext/);
  assert.throws(() => renderBetaNativePlan({
    ...templates, iosInfo: templates.iosInfo.replace('<dict>', '<dict><key>NSAppTransportSecurity</key><dict/>'),
  }), /omit lab networking/);
});

test('the CLI generates review files outside the repository without changing the Lab sources', t => {
  const before = loadTemplates();
  const result = spawnSync(process.execPath, ['scripts/mobile/beta-native-plan.mjs'], { cwd: root, encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const directory = result.stdout.trim();
  assert.match(directory, /[\\/]calori-beta-native-plan-[^\\/]+$/);
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  assert.ok(!directory.startsWith(root));
  assert.deepEqual(readdirSync(directory).sort(), ['android', 'ios', 'native-plan.json']);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, 'native-plan.json'), 'utf8')), renderBetaNativePlan(before).metadata);
  assert.deepEqual(loadTemplates(), before);
});
