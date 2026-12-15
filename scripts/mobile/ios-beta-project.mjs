import { readFile, realpath, unlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { isAbsolute, join, relative, sep } from 'node:path';
import { betaDistributionDestination, distributionProfiles } from '../../build/mobileDistribution.ts';
import labConfig from '../../capacitor.config.ts';
import { renderIosBetaInputs } from './beta-native-plan.mjs';
import { projectRoot } from './environment.mjs';

// Use the Xcode and plist parsers already pinned by the Capacitor CLI lockfile.
const require = createRequire(import.meta.url);
const requireCapacitor = createRequire(require.resolve('@capacitor/cli/package.json'));
const xcode = requireCapacitor('xcode');
const plist = requireCapacitor('plist');

const { appId, name } = distributionProfiles.beta;
const domain = 'applinks:' + new URL(betaDistributionDestination.apiOrigin).hostname;
const associatedDomains = 'com.apple.developer.associated-domains';
const appInfo = 'App/Info.plist';
const appEntitlements = 'App/Beta.entitlements';

function isInside(parent, path) {
  const distance = relative(parent, path);
  return distance !== '..' && !distance.startsWith('..' + sep) && !isAbsolute(distance);
}

function readProject(stage) {
  try {
    return xcode.project(join(stage, 'ios/App/App.xcodeproj/project.pbxproj')).parseSync();
  } catch {
    throw new Error('Cannot parse the iOS Beta Xcode project.');
  }
}

function projectTargets(project) {
  const { rootObject, objects } = project.hash.project;
  const root = objects.PBXProject?.[rootObject];
  const [app] = root?.targets ?? [];
  const target = objects.PBXNativeTarget?.[app?.value];
  const attributes = root?.attributes?.TargetAttributes?.[app?.value];
  if (root?.targets?.length !== 1 || target?.name !== 'App' || !attributes) {
    throw new Error('The iOS template must have a single App target.');
  }
  return { root, target, attributes, objects };
}

function releaseConfiguration(objects, owner, removeDebug = false) {
  const configs = objects.XCBuildConfiguration;
  const list = objects.XCConfigurationList?.[owner.buildConfigurationList];
  const ids = list?.buildConfigurations ?? [];
  const release = ids.find(({ value }) => configs[value]?.name === 'Release');
  const debug = ids.find(({ value }) => configs[value]?.name === 'Debug');
  if (!release || list.defaultConfigurationName !== 'Release' ||
      (removeDebug ? ids.length !== 2 || !debug : ids.length !== 1)) {
    throw new Error('The iOS template configuration list changed. Review the Beta inputs.');
  }
  if (removeDebug) {
    list.buildConfigurations = [release];
    delete configs[debug.value];
    delete configs[debug.value + '_comment'];
  }
  const config = configs[release.value];
  if (config.baseConfigurationReference || config.baseConfigurationReferenceRelativePath || !config.buildSettings) {
    throw new Error('The iOS Beta Release must use only its checked build settings.');
  }
  return config.buildSettings;
}

function verifyProject(project) {
  const { root, target, attributes, objects } = projectTargets(project);
  const projectSettings = releaseConfiguration(objects, root);
  const targetSettings = releaseConfiguration(objects, target);
  const expected = {
    PRODUCT_BUNDLE_IDENTIFIER: appId,
    INFOPLIST_FILE: appInfo,
    GENERATE_INFOPLIST_FILE: 'NO',
    CODE_SIGN_ENTITLEMENTS: appEntitlements,
  };
  const constrained = /^(?:PRODUCT_BUNDLE_IDENTIFIER|INFOPLIST_FILE|GENERATE_INFOPLIST_FILE|CODE_SIGN_ENTITLEMENTS)(?:\[|$)/;
  const unsafe = /^(?:INFOPLIST_KEY_|CAPACITOR_DEBUG|DEVELOPMENT_TEAM|PROVISIONING_PROFILE|CODE_SIGN_IDENTITY)/;
  const unquote = key => key.replace(/^"(.*)"$/, '$1');
  const badSettings = Object.keys(projectSettings).map(unquote).some(key => unsafe.test(key) || constrained.test(key)) ||
    Object.keys(targetSettings).some(key => unsafe.test(unquote(key)) || (constrained.test(unquote(key)) && !Object.hasOwn(expected, key)));
  if (badSettings || Object.entries(expected).some(([key, value]) => targetSettings[key] !== value) ||
      Object.keys(attributes).some(key => /^(?:DevelopmentTeam|ProvisioningProfile)/i.test(key)) ||
      attributes.SystemCapabilities?.['com.apple.AssociatedDomains.iOS']?.enabled !== 1) {
    throw new Error('The iOS Beta project contains unexpected identity, runtime or provisioning settings.');
  }
}

function verifyPlists(infoText, entitlementsText) {
  let info, entitlements;
  try {
    info = plist.parse(infoText);
    entitlements = plist.parse(entitlementsText);
  } catch {
    throw new Error('Cannot parse the iOS Beta Info.plist or entitlements.');
  }
  if (info?.CFBundleDisplayName !== name || info.CFBundleIdentifier !== '$(PRODUCT_BUNDLE_IDENTIFIER)' ||
      info.CAPACITOR_DEBUG !== 'false' || ['NSAppTransportSecurity', 'NSLocalNetworkUsageDescription',
        'NSBonjourServices', 'CFBundleURLTypes'].some(key => Object.hasOwn(info, key))) {
    throw new Error('The iOS Beta Info.plist must retain default ATS and omit Lab links and networking.');
  }
  const domains = entitlements?.[associatedDomains];
  if (Object.keys(entitlements ?? {}).length !== 1 || !Array.isArray(domains) || domains.length !== 1 || domains[0] !== domain) {
    throw new Error('The iOS Beta entitlements must contain only the approved Associated Domain.');
  }
}

export async function verifyIosBetaProject(stage) {
  verifyProject(readProject(stage));
  const ios = join(stage, 'ios/App');
  const [info, entitlements] = await Promise.all([
    readFile(join(ios, appInfo), 'utf8'), readFile(join(ios, appEntitlements), 'utf8'),
  ]);
  verifyPlists(info, entitlements);
}

export async function prepareIosBetaProject(stage) {
  const stageIos = await realpath(join(stage, 'ios'));
  const inputs = await Promise.all(['App/App.xcodeproj/project.pbxproj', 'App/' + appInfo, 'debug.xcconfig']
    .map(path => realpath(join(stageIos, path))));
  if (isInside(await realpath(projectRoot), stageIos) || inputs.some(path => !isInside(stageIos, path))) {
    throw new Error('The iOS Beta project must be prepared in an isolated copy outside the source checkout.');
  }

  const project = readProject(stage);
  const { root, target, attributes, objects } = projectTargets(project);
  const targetSettings = releaseConfiguration(objects, target, true);
  if (targetSettings.PRODUCT_BUNDLE_IDENTIFIER !== labConfig.appId || targetSettings.INFOPLIST_FILE !== appInfo) {
    throw new Error('The staged iOS project must start from the reviewed Calori Lab release template.');
  }
  const projectSettings = releaseConfiguration(objects, root, true);
  if (projectSettings.CODE_SIGN_IDENTITY === '"iPhone Developer"') delete projectSettings.CODE_SIGN_IDENTITY;
  const group = objects.PBXGroup[root.mainGroup];
  const debugRef = group.children.find(({ value }) => objects.PBXFileReference[value]?.path === '../debug.xcconfig');
  if (!debugRef) throw new Error('The Lab debug configuration reference changed. Review the Beta inputs.');
  group.children = group.children.filter(({ value }) => value !== debugRef.value);
  delete objects.PBXFileReference[debugRef.value];
  delete objects.PBXFileReference[debugRef.value + '_comment'];

  Object.assign(targetSettings, {
    PRODUCT_BUNDLE_IDENTIFIER: appId,
    CODE_SIGN_ENTITLEMENTS: appEntitlements,
    GENERATE_INFOPLIST_FILE: 'NO',
  });
  if (attributes.SystemCapabilities) throw new Error('The Lab capabilities changed. Review the Beta inputs.');
  attributes.SystemCapabilities = { 'com.apple.AssociatedDomains.iOS': { enabled: 1 } };
  verifyProject(project);

  const ios = join(stage, 'ios/App');
  const infoPath = join(ios, appInfo);
  const { info, entitlements } = renderIosBetaInputs(await readFile(infoPath, 'utf8'));
  verifyPlists(info, entitlements);
  await writeFile(join(ios, appEntitlements), entitlements, { flag: 'wx' });
  await writeFile(infoPath, info);
  await writeFile(project.filepath, project.writeSync());
  await unlink(join(stageIos, 'debug.xcconfig'));
  await verifyIosBetaProject(stage);
}
