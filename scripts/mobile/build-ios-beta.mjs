import { execFileSync } from 'node:child_process';
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { build } from 'vite';
import {
  betaDistributionDestination, distributionContract, distributionProfiles, mobileAuthReturnPaths,
  readDistributionConfiguration,
} from '../../build/mobileDistribution.ts';
import { mobileViteConfig } from '../../vite.config.ts';
import { projectRoot, run, runNode } from './environment.mjs';
import { prepareIosBetaProject, verifyIosBetaProject } from './ios-beta-project.mjs';
import { pinCapacitorSwiftPackage } from './pin-capacitor-swift.mjs';
import { smokeIos } from './smoke-ios.mjs';

const { appId, name, outDir } = distributionProfiles.beta;
const { apiOrigin, supabaseProjectRef } = betaDistributionDestination;
const supabaseUrl = 'https://' + supabaseProjectRef + '.supabase.co';
const authCallback = apiOrigin + mobileAuthReturnPaths.callback;
const recoveryCallback = apiOrigin + mobileAuthReturnPaths.recovery;
const nativeProject = 'ios/App/App.xcodeproj';
const webConfig = {
  appId, appName: name, webDir: outDir, loggingBehavior: 'none',
  server: { hostname: 'localhost', iosScheme: 'capacitor', cleartext: false },
  ios: { contentInset: 'never' },
};
const offlineCsp = `<meta http-equiv="Content-Security-Policy" content="connect-src 'none'">`;
const fixtureMarker = '<meta name="calori-ios-beta-fixture" content="offline-simulator-only">';

export function iosBetaConfiguration(root, offlineSimulator = false) {
  if (offlineSimulator) return {
    channel: 'beta', apiOrigin: 'https://calori-ios-smoke.invalid',
    supabaseUrl: 'https://calori-ios-auth-smoke.invalid',
    supabasePublishableKey: 'sb_publishable_calori_ios_offline_simulator_only',
    authCallback, recoveryCallback,
  };

  const configuration = readDistributionConfiguration('beta', root);
  if (configuration.apiOrigin !== apiOrigin || configuration.supabaseUrl !== supabaseUrl ||
      configuration.authCallback !== authCallback || configuration.recoveryCallback !== recoveryCallback) {
    throw new Error('The iOS Beta build requires the exact Calori Beta and Staging destinations');
  }
  return configuration;
}

export async function stageIosBeta(root) {
  const stage = await mkdtemp(join(tmpdir(), 'calori-ios-beta-'));
  try {
    const tracked = execFileSync('git', ['ls-files', '-z', '--', 'ios'], { cwd: root, encoding: 'utf8' });
    for (const path of tracked.split('\0').filter(Boolean)) {
      if (path === 'ios/.gitignore' || path === 'ios/App/CapApp-SPM/.gitignore') continue;
      // Copy native sources and project metadata. Generated WebView assets, profiles
      // and private inputs must stay outside this list even if added to the index.
      if (!/^ios\/(?:App\/|debug\.xcconfig$)/.test(path) ||
          /(?:^|\/)(?:\.[^/]+|public|xcuserdata|_CodeSignature)(?:\/|$)|\.(?:p12|p8|pem|key|cer|mobileprovision)$/i.test(path) ||
          !/\.(?:swift|pbxproj|plist|xcconfig|storyboard|json|png|md|xcprivacy|xcworkspacedata|xcscheme|entitlements)$/i.test(path) ||
          !(await lstat(join(root, path))).isFile()) {
        throw new Error('Unexpected input in the tracked iOS project');
      }
      const target = join(stage, path);
      await mkdir(dirname(target), { recursive: true });
      await cp(join(root, path), target, { errorOnExist: true, force: false });
    }
    await prepareIosBetaProject(stage);
    const { dependencies } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
    const nativeDependencies = Object.fromEntries(['app', 'camera', 'core', 'ios'].map(plugin => {
      const id = '@capacitor/' + plugin;
      const version = dependencies[id];
      if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('iOS Beta requires pinned Capacitor packages');
      return [id, version];
    }));
    await writeFile(join(stage, 'package.json'), JSON.stringify({ name: 'calori-ios-beta', private: true, dependencies: nativeDependencies }));
    await writeFile(join(stage, 'capacitor.config.json'), JSON.stringify(webConfig));
    return stage;
  } catch (error) {
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
}

export async function buildIosBetaWeb(root, stage, configuration, offlineSimulator) {
  const config = mobileViteConfig(configuration);
  // Vite copies publicDir verbatim. Limit it to versioned public assets so that
  // local test data and credentials cannot enter the app through that directory.
  const trackedPublic = execFileSync('git', ['ls-files', '-z', '--', 'public'], { cwd: root, encoding: 'utf8' });
  const publicDir = join(stage, 'public');
  for (const path of trackedPublic.split('\0').filter(Boolean)) {
    if (/(?:^|\/)\./.test(path) || !/\.(?:css|html|jpe?g|png|svg|txt|webp|woff2)$/i.test(path) ||
        !(await lstat(join(root, path))).isFile()) throw new Error('Unexpected tracked asset in the iOS Beta website');
    const target = join(stage, path);
    await mkdir(dirname(target), { recursive: true });
    await cp(join(root, path), target, { errorOnExist: true, force: false });
  }
  const offlinePlugin = {
    name: 'calori-ios-offline-simulator',
    transformIndexHtml(html) {
      return html.replace('<head>', '<head>\n    ' + offlineCsp + '\n    ' + fixtureMarker);
    },
  };
  await build({
    ...config, root, publicDir, configFile: false, mode: 'mobile-beta',
    build: { ...config.build, outDir: join(stage, outDir), emptyOutDir: false },
    plugins: offlineSimulator ? [...config.plugins, offlinePlugin] : config.plugins,
  });
  await verifyWebAssets(stage, join(stage, outDir), configuration, offlineSimulator);
}

async function verifyWebAssets(stage, assets, configuration, offlineSimulator) {
  const index = await readFile(join(assets, 'index.html'), 'utf8');
  const marker = JSON.parse(await readFile(join(assets, 'calori-distribution.json'), 'utf8'));
  if (!isDeepStrictEqual(marker, distributionContract(configuration)) ||
      !index.includes('<title>Calori Beta</title>') || index.includes(fixtureMarker) !== offlineSimulator ||
      index.includes(offlineCsp) !== offlineSimulator || await exists(join(assets, 'calori-lab.json'))) {
    throw new Error('The embedded web assets do not match the prepared iOS Beta build');
  }
  const webRoot = join(stage, outDir);
  if (assets === webRoot) return;
  const entries = await readdir(join(webRoot, 'assets'), { withFileTypes: true });
  const code = entries.filter(entry => entry.isFile() && /\.(?:js|css)$/.test(entry.name));
  for (const path of ['index.html', ...code.map(entry => join('assets', entry.name))]) {
    const [embedded, source] = await Promise.all([readFile(join(assets, path)), readFile(join(webRoot, path))]);
    if (!embedded.equals(source)) throw new Error('The embedded iOS Beta code differs from the freshly built assets');
  }
}

async function exists(path) {
  try { await lstat(path); return true; } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function checkXcode(stage, args, sdk) {
  const json = execFileSync('xcodebuild', [...args, '-showBuildSettings', '-json'], { cwd: stage, encoding: 'utf8' });
  const settings = JSON.parse(json).filter(entry => entry.target === 'App');
  const effective = settings[0]?.buildSettings;
  if (settings.length !== 1 || effective.PRODUCT_BUNDLE_IDENTIFIER !== appId ||
      effective.CONFIGURATION !== 'Release' || effective.PLATFORM_NAME !== sdk ||
      effective.INFOPLIST_FILE !== 'App/Info.plist' || effective.CODE_SIGN_ENTITLEMENTS !== 'App/Beta.entitlements' ||
      effective.CODE_SIGNING_ALLOWED !== 'NO') {
    throw new Error('Xcode resolved unexpected identity, network inputs or signing settings for Calori Beta');
  }
  console.info('Xcode Release settings verified for ' + appId + ' (' + sdk + '), signing disabled.');
}

async function verifyCapacitorConfiguration(directory) {
  const capacitor = JSON.parse(await readFile(join(directory, 'capacitor.config.json'), 'utf8'));
  if (capacitor.appId !== appId || capacitor.appName !== name || capacitor.loggingBehavior !== 'none' ||
      !isDeepStrictEqual(capacitor.server, webConfig.server) || !isDeepStrictEqual(capacitor.ios, webConfig.ios) ||
      !Array.isArray(capacitor.packageClassList) ||
      !['AppPlugin', 'CAPCameraPlugin'].every(plugin => capacitor.packageClassList.includes(plugin))) {
    throw new Error('The iOS Beta copy is missing its network policy, Auth bridge or camera plugin');
  }
}

async function verifyBuiltApp(stage, app, configuration, offlineSimulator) {
  const info = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', join(app, 'Info.plist')], { encoding: 'utf8' }));
  if (info.CFBundleIdentifier !== appId || info.CFBundleDisplayName !== name || info.CAPACITOR_DEBUG !== 'false' ||
      ['CFBundleURLTypes', 'NSAppTransportSecurity', 'NSLocalNetworkUsageDescription', 'NSBonjourServices'].some(key => key in info) ||
      await exists(join(app, 'embedded.mobileprovision')) || await exists(join(app, '_CodeSignature'))) {
    throw new Error('The built app does not match the unsigned iOS Beta identity or network policy');
  }
  await verifyCapacitorConfiguration(app);
  await verifyWebAssets(stage, join(app, 'public'), configuration, offlineSimulator);
  console.info('Built app identity, ATS, Capacitor configuration and embedded Beta web assets verified.');
}

async function main() {
  const [mode, ...extra] = process.argv.slice(2);
  if (extra.length || (mode !== undefined && !['--prepare-only', '--verify-simulator'].includes(mode))) {
    throw new Error('Usage: npm run mobile:ios:beta -- [--prepare-only | --verify-simulator]');
  }
  if (process.platform !== 'darwin') throw new Error('iOS Beta packaging requires macOS with Xcode 26 or later');
  if (process.env.XCODE_XCCONFIG_FILE) throw new Error('Clear the external Xcode build settings override before preparing iOS Beta');
  const version = execFileSync('xcodebuild', ['-version'], { encoding: 'utf8' }).trim();
  if (Number(version.match(/^Xcode (\d+)/)?.[1] ?? 0) < 26) throw new Error('iOS Beta packaging requires Xcode 26 or later');
  console.info(version);

  const offlineSimulator = mode === '--verify-simulator';
  const configuration = iosBetaConfiguration(projectRoot, offlineSimulator);
  await runNode('node_modules/typescript/bin/tsc', ['-b']);
  const stage = await stageIosBeta(projectRoot);
  let retainStage = false;
  try {
    await symlink(join(projectRoot, 'node_modules'), join(stage, 'node_modules'), 'dir');
    await buildIosBetaWeb(projectRoot, stage, configuration, offlineSimulator);
    await runNode('node_modules/@capacitor/cli/bin/capacitor', ['sync', 'ios'], { cwd: stage });
    await pinCapacitorSwiftPackage(stage);
    await verifyIosBetaProject(stage);
    await verifyCapacitorConfiguration(join(stage, 'ios/App/App'));
    await verifyWebAssets(stage, join(stage, 'ios/App/App/public'), configuration, offlineSimulator);
    await run('plutil', ['-lint', join(stage, 'ios/App/App/Info.plist'), join(stage, 'ios/App/App/Beta.entitlements')]);
    if (mode === '--prepare-only') {
      retainStage = true;
      console.info('Prepared iOS Beta project: ' + join(stage, nativeProject));
      return;
    }

    const sdk = offlineSimulator ? 'iphonesimulator' : 'iphoneos';
    const platform = offlineSimulator ? 'iOS Simulator' : 'iOS';
    const args = [
      '-project', nativeProject, '-scheme', 'App', '-configuration', 'Release', '-sdk', sdk,
      '-destination', 'generic/platform=' + platform, '-derivedDataPath', join(stage, 'build'),
      'CODE_SIGNING_ALLOWED=NO', 'CODE_SIGNING_REQUIRED=NO',
    ];
    checkXcode(stage, args, sdk);
    await run('xcodebuild', [...args, 'build'], { cwd: stage });
    const app = join(stage, 'build/Build/Products/Release-' + sdk, 'App.app');
    await verifyBuiltApp(stage, app, configuration, offlineSimulator);
    if (offlineSimulator) {
      await smokeIos({ appPath: app, bundleId: appId, forceDisposable: true,
        artifactsDirectory: resolve(projectRoot, 'mobile-artifacts/ios-beta') });
    } else {
      retainStage = true;
      console.info('Unsigned iOS Beta app: ' + app);
    }
  } finally {
    if (!retainStage) await rm(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { await main(); } catch (error) {
    console.error(error instanceof Error ? error.message : 'iOS Beta packaging failed');
    process.exitCode = 1;
  }
}
