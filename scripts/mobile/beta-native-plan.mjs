import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  betaDistributionDestination, distributionProfiles, mobileAuthReturnPaths,
} from '../../build/mobileDistribution.ts';

const origin = betaDistributionDestination.apiOrigin;
const host = new URL(origin).hostname;
const { appId, name, outDir } = distributionProfiles.beta;
const paths = Object.values(mobileAuthReturnPaths);

function replaceOnce(source, pattern, replacement) {
  if (Array.from(source.matchAll(pattern)).length !== 1) {
    throw new Error('The Calori Lab template changed. Review the Beta native inputs.');
  }
  return source.replace(pattern, replacement);
}

function renderAndroidManifest(manifest) {
  // App Links verification expects both schemes in the filter. The existing
  // distribution auth parser accepts only HTTPS, and the application disallows cleartext.
  const filters = paths.map(path => [
    '            <intent-filter android:autoVerify="true">',
    '                <action android:name="android.intent.action.VIEW" />',
    '                <category android:name="android.intent.category.DEFAULT" />',
    '                <category android:name="android.intent.category.BROWSABLE" />',
    '                <data android:scheme="http" />',
    '                <data android:scheme="https" />',
    '                <data android:host="' + host + '" android:path="' + path + '" />',
    '            </intent-filter>',
  ].join('\n')).join('\n\n');
  const customSchemeFilter = /^ +<intent-filter>(?:(?!<\/intent-filter>)[\s\S])*?<data android:scheme="calorilab" android:host="auth" \/>\s*<\/intent-filter>/gm;
  if (!manifest.includes('android:allowBackup="false"') || /android:(?:debuggable|testOnly)\s*=/.test(manifest)) {
    throw new Error('The Beta manifest must disable backups and omit debug and test overrides.');
  }
  if (!manifest.includes('android:usesCleartextTraffic="false"') ||
      manifest.includes('android:networkSecurityConfig=') || manifest.includes('android:usesCleartextTraffic="true"')) {
    throw new Error('The Android release template must disable cleartext and omit lab networking.');
  }
  if (manifest.split('android.intent.action.VIEW').length !== 2) {
    throw new Error('The Android template must contain only the Lab callback before preparation.');
  }
  return replaceOnce(manifest, customSchemeFilter, filters);
}

function renderUnsignedAndroidGradle(gradle) {
  // Review inputs must not inherit a signing configuration from the Lab template.
  const unsafe = /\b(?:initWith|productFlavors|setApplicationId|(?:set)?(?:signingConfigs?|storeFile|storePassword|keyAlias|keyPassword|applicationIdSuffix|(?:is)?debuggable))\b/i;
  if (unsafe.test(gradle) ||
      (gradle.match(/\bapplicationId\b/g) ?? []).length !== 1) {
    throw new Error('The Android template changed. Review signing, package and debug settings before preparing Beta.');
  }
  // Keep the namespace of the Java sources. Only the installed package ID changes.
  return replaceOnce(gradle, /applicationId "app\.caloritracker\.lab"/g, 'applicationId "' + appId + '"');
}

function renderAndroidStrings(strings) {
  let values = replaceOnce(strings, /(<string name="app_name">)Calori Lab(<\/string>)/g, '$1' + name + '$2');
  values = replaceOnce(values, /(<string name="title_activity_main">)Calori Lab(<\/string>)/g, '$1' + name + '$2');
  values = replaceOnce(values, /(<string name="package_name">)app\.caloritracker\.lab(<\/string>)/g, '$1' + appId + '$2');
  return replaceOnce(values, /^[ \t]+<string name="custom_url_scheme">app\.caloritracker\.lab<\/string>\r?\n/gm, '');
}

function renderIosInfo(info) {
  if (/<key>NS(?:AppTransportSecurity|LocalNetworkUsageDescription)<\/key>/.test(info)) {
    throw new Error('The iOS release template must omit lab networking.');
  }
  const renamed = replaceOnce(info, /(<key>CFBundleDisplayName<\/key>\s*<string>)Calori Lab(<\/string>)/g, '$1' + name + '$2');
  const noDebug = replaceOnce(renamed, /(<key>CAPACITOR_DEBUG<\/key>\s*<string>)\$\(CAPACITOR_DEBUG\)(<\/string>)/g, '$1false$2');
  return replaceOnce(noDebug, /^[ \t]+<key>CFBundleURLTypes<\/key>\s*<array>[\s\S]*?<\/dict>\s*<\/array>\r?\n/gm, '');
}

export function renderIosBetaInputs(iosInfo) {
  return {
    info: renderIosInfo(iosInfo),
    entitlements: [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0">',
      '<dict>',
      '    <key>com.apple.developer.associated-domains</key>',
      '    <array><string>applinks:' + host + '</string></array>',
      '</dict>',
      '</plist>',
      '',
    ].join('\n'),
  };
}

export function renderBetaNativePlan({ androidManifest, androidStrings, androidGradle, iosInfo }) {
  const ios = renderIosBetaInputs(iosInfo);
  const files = {
    'android/AndroidManifest.xml': renderAndroidManifest(androidManifest),
    'android/strings.xml': renderAndroidStrings(androidStrings),
    'android/build.gradle': renderUnsignedAndroidGradle(androidGradle),
    'ios/CaloriBeta/Info.plist': ios.info,
    'ios/CaloriBeta/Beta.entitlements': ios.entitlements,
    'ios/CaloriBeta/Beta.xcconfig': [
      'PRODUCT_BUNDLE_IDENTIFIER = ' + appId,
      'INFOPLIST_FILE = App/CaloriBeta/Info.plist',
      'CODE_SIGN_ENTITLEMENTS = App/CaloriBeta/Beta.entitlements',
      '',
    ].join('\n'),
  };
  return {
    metadata: {
      purpose: 'native-input-review',
      channel: 'beta',
      distributionEnabled: false,
      signed: false,
      appId,
      name,
      webAssets: outDir,
      salesEnabled: false,
      authCallbacks: paths.map(path => origin + path),
      android: { applicationId: appId, buildType: 'release', cleartext: false, allowMixedContent: false },
      ios: { bundleIdentifier: appId, configuration: 'Release', appTransportSecurity: 'default' },
    },
    files,
  };
}

export async function writeNativePlan() {
  const [androidManifest, androidStrings, androidGradle, iosInfo] = await Promise.all([
    readFile(new URL('../../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8'),
    readFile(new URL('../../android/app/src/main/res/values/strings.xml', import.meta.url), 'utf8'),
    readFile(new URL('../../android/app/build.gradle', import.meta.url), 'utf8'),
    readFile(new URL('../../ios/App/App/Info.plist', import.meta.url), 'utf8'),
  ]);
  const { metadata, files } = renderBetaNativePlan({ androidManifest, androidStrings, androidGradle, iosInfo });
  const directory = await mkdtemp(join(tmpdir(), 'calori-beta-native-plan-'));
  for (const [name, content] of Object.entries({ ...files, 'native-plan.json': JSON.stringify(metadata, null, 2) + '\n' })) {
    const file = join(directory, name);
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    await writeFile(file, content, { mode: 0o600, flag: 'wx' });
  }
  return directory;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    console.info(await writeNativePlan());
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'The Calori Beta native review could not be generated.');
    process.exitCode = 1;
  }
}
