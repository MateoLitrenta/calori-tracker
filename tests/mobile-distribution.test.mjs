import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { distributionContract, renderBetaAssociations, validateDistributionConfiguration } from '../build/mobileDistribution.ts';
import { mobileViteConfig } from '../vite.config.ts';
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

test('the prepared API domain does not approve a native Beta destination', () => {
  const proposed = { ...betaValues, apiOrigin: 'https://api-beta.caloritracker.app' };
  assert.throws(() => validateDistributionConfiguration('beta', proposed), /no approved destinations/);
});

test('the CLI keeps unprovisioned channels off and does not sync them into Calori Lab', () => {
  for (const channel of ['beta', 'production']) {
    const result = spawnSync(process.execPath, ['scripts/mobile/build.mjs', channel], { cwd: root, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /no approved destinations/);
  }
  const result = spawnSync(process.execPath, ['scripts/mobile/sync.mjs', 'android', 'beta'], { cwd: root, encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Calori Lab sync accepts only/);
  const associations = spawnSync(process.execPath, ['scripts/mobile/association-contract.mjs'], { cwd: root, encoding: 'utf8' });
  assert.ifError(associations.error);
  assert.equal(associations.status, 1);
  assert.match(associations.stderr, /no approved destinations/);
  assert.equal(associations.stdout, '');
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
