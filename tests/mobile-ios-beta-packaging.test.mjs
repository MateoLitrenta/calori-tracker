import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildIosBetaWeb, iosBetaConfiguration, stageIosBeta } from '../scripts/mobile/build-ios-beta.mjs';
import { renderBetaAppleAssociation, readDistributionConfiguration } from '../build/mobileDistribution.ts';
import { supabasePublishableKey, supabaseUrl } from '../src/lib/supabaseConfig.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'https://api-beta.caloritracker.app';
const staging = 'https://lydxhwudfbfpcgftvrkp.supabase.co';
const endpoint = '/.well-known/apple-app-site-association';
const returns = ['/mobile/auth/callback', '/mobile/auth/recovery'];

test('the standalone Apple association requires a supplied prefix and contains only the Beta paths', () => {
  // Fixed fixture for the renderer only. No Apple ID is shipped or published.
  const prefix = 'TESTPREFIX';
  assert.deepEqual(renderBetaAppleAssociation(prefix), {
    host: 'api-beta.caloritracker.app', files: { [endpoint]: {
      applinks: { details: [{
        appIDs: [prefix + '.app.caloritracker.beta'], components: returns.map(path => ({ '/': path })),
      }] },
    } },
  });
  for (const prefix of [undefined, '', 'TEAM.*', 'invalidbad']) {
    assert.throws(() => renderBetaAppleAssociation(prefix), /association signing identifiers/);
  }
  const result = spawnSync(process.execPath, ['scripts/mobile/association-contract.mjs', '--prepare-ios'], {
    cwd: root, encoding: 'utf8', env: { ...process.env, CALORI_BETA_APPLE_APP_ID_PREFIX: '' },
  });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
});

test('iOS preparation rejects missing, private, foreign and simulator input; Production stays blocked', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'calori-ios-configuration-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  assert.throws(() => iosBetaConfiguration(directory), /Missing or invalid mobile-beta[.]local/);
  const profile = {
    channel: 'beta', apiOrigin: origin, authOrigin: origin, supabaseUrl: staging,
    supabasePublishableKey: 'sb_publishable_wrong_staging_key',
  };
  for (const input of [
    profile, { ...profile, supabasePublishableKey }, { ...profile, supabasePublishableKey: 'sb_secret_private_fixture' },
    { ...profile, supabaseUrl }, { ...profile, apiOrigin: 'https://caloritracker.app' },
    { ...profile, authOrigin: 'https://foreign.calori.invalid' }, { ...profile, channel: 'lab' },
    { ...profile, ...iosBetaConfiguration(directory, true) },
  ]) {
    await writeFile(join(directory, 'mobile-beta.local'), JSON.stringify(input));
    assert.throws(() => iosBetaConfiguration(directory), /^Error: Invalid Calori mobile distribution configuration$/);
  }
  assert.throws(() => readDistributionConfiguration('production', directory), /no approved destinations/);
});

test('iOS stages only native inputs and builds an offline Beta WebView bundle in the copy', async t => {
  const stage = await stageIosBeta(root);
  t.after(() => rm(stage, { recursive: true, force: true }));
  const native = join(stage, 'ios/App/App');
  const read = file => readFile(join(stage, file), 'utf8');
  const config = JSON.parse(await read('capacitor.config.json'));
  assert.deepEqual(config, {
    appId: 'app.caloritracker.beta', appName: 'Calori Beta', webDir: 'dist-mobile-beta', loggingBehavior: 'none',
    server: { hostname: 'localhost', iosScheme: 'capacitor', cleartext: false }, ios: { contentInset: 'never' },
  });
  assert.equal(JSON.parse(await read('package.json')).scripts, undefined);
  const entries = await readdir(native);
  for (const name of ['public', 'Info-Debug.generated.plist', 'capacitor.config.json', 'embedded.mobileprovision']) {
    assert.ok(!entries.includes(name));
  }
  assert.doesNotMatch(await read('ios/App/App/Info.plist'), /Calori Lab|calorilab|NSAppTransportSecurity/);
  assert.match(await readFile(join(root, 'ios/App/App/Info.plist'), 'utf8'), /Calori Lab|calorilab/);

  const secrets = {
    VITE_CALORI_API_ORIGIN: 'http://10.0.2.2:8787',
    VITE_CALORI_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_ci_never_expose',
    VITE_IOS_PRIVATE: 'private-candidate-ci-value-never-bundle',
  };
  const previous = Object.entries(secrets).map(([key, value]) => {
    const pair = [key, process.env[key]];
    process.env[key] = value;
    return pair;
  });
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const fixture = iosBetaConfiguration(root, true);
  await buildIosBetaWeb(root, stage, fixture, true);
  const web = 'dist-mobile-beta/';
  const contract = JSON.parse(await read(web + 'calori-distribution.json'));
  assert.equal(contract.salesEnabled, false);
  assert.equal(contract.cleartext, false);
  assert.deepEqual(contract.ios.associatedDomains, ['applinks:api-beta.caloritracker.app']);
  assert.deepEqual(contract.authCallbacks, returns.map(path => origin + path));
  const html = await read(web + 'index.html');
  assert.match(html, /calori-ios-beta-fixture" content="offline-simulator-only"/);
  assert.match(html, /Content-Security-Policy" content="connect-src 'none'"/);
  const scripts = (await readdir(join(stage, web, 'assets'))).filter(name => name.endsWith('.js'));
  const contents = html + (await Promise.all(scripts.map(name => read(web + 'assets/' + name)))).join('');
  for (const expected of [fixture.apiOrigin, fixture.supabaseUrl, fixture.supabasePublishableKey, ...contract.authCallbacks]) {
    assert.ok(contents.includes(expected), 'missing fixture endpoint or key');
  }
  for (const forbidden of [supabaseUrl, supabasePublishableKey, staging, ...Object.values(secrets)]) {
    assert.ok(!contents.includes(forbidden), 'foreign environment or private input present');
  }
});
