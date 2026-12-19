import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { projectRoot } from '../scripts/mobile/environment.mjs';
import { prepareIosBetaProject, verifyIosBetaProject } from '../scripts/mobile/ios-beta-project.mjs';

const projectFile = 'ios/App/App.xcodeproj/project.pbxproj';
const infoFile = 'ios/App/App/Info.plist';
const debugFile = 'ios/debug.xcconfig';
const entitlementsFile = 'ios/App/App/Beta.entitlements';

async function copyProject(t) {
  const stage = await mkdtemp(join(tmpdir(), 'calori-ios-beta-project-test-'));
  t.after(() => rm(stage, { recursive: true, force: true }));
  for (const file of [projectFile, infoFile, debugFile]) {
    await cp(join(projectRoot, file), join(stage, file));
  }
  return stage;
}

async function substitute(path, original, replacement) {
  const content = await readFile(path, 'utf8');
  assert.ok(content.includes(original));
  await writeFile(path, content.replace(original, replacement));
}

test('iOS Beta preparation changes only the isolated project and keeps Lab debug resources out', async t => {
  const files = [projectFile, infoFile, debugFile];
  const source = await Promise.all(files.map(file => readFile(join(projectRoot, file), 'utf8')));
  const stage = await copyProject(t);
  await prepareIosBetaProject(stage);
  await verifyIosBetaProject(stage);

  const project = await readFile(join(stage, projectFile), 'utf8');
  assert.match(project, /PRODUCT_BUNDLE_IDENTIFIER = app\.caloritracker\.beta;/);
  assert.match(project, /CODE_SIGN_ENTITLEMENTS = App\/Beta\.entitlements;/);
  assert.match(project, /name = Release;/);
  assert.match(project, /CaloriPhotoGalleryPlugin\.swift in Sources/);
  assert.match(project, /SceneDelegate\.swift in Sources/);
  assert.doesNotMatch(project, /name = Debug;|app\.caloritracker\.lab|Info-Debug|debug\.xcconfig|DEVELOPMENT_TEAM|PROVISIONING_PROFILE/);
  await assert.rejects(stat(join(stage, debugFile)), { code: 'ENOENT' });

  const info = await readFile(join(stage, infoFile), 'utf8');
  assert.match(info, /<key>CAPACITOR_DEBUG<\/key>\s*<string>false<\/string>/);
  assert.match(info, /<key>CFBundleDisplayName<\/key>\s*<string>Calori Beta<\/string>/);
  assert.match(info, /<key>NSCameraUsageDescription<\/key>/);
  assert.match(info, /<key>NSMicrophoneUsageDescription<\/key>/);
  assert.match(info, /<key>NSPhotoLibraryUsageDescription<\/key>/);
  assert.doesNotMatch(info, /CFBundleURLTypes|NSAppTransportSecurity|NSLocalNetworkUsageDescription/);
  assert.match(await readFile(join(stage, entitlementsFile), 'utf8'), /applinks:api-beta\.caloritracker\.app</);

  await assert.rejects(prepareIosBetaProject(projectRoot), /isolated copy/);
  assert.deepEqual(await Promise.all(files.map(file => readFile(join(projectRoot, file), 'utf8'))), source);
});

test('iOS Beta preparation rejects production identity and inherited signing settings', async t => {
  const otherApp = await copyProject(t);
  const stagedProject = join(otherApp, projectFile);
  await substitute(stagedProject, 'PRODUCT_BUNDLE_IDENTIFIER = app.caloritracker.lab;',
    'PRODUCT_BUNDLE_IDENTIFIER = app.caloritracker;');
  await substitute(stagedProject, 'PRODUCT_BUNDLE_IDENTIFIER = app.caloritracker.lab;',
    'PRODUCT_BUNDLE_IDENTIFIER = app.caloritracker;');
  await assert.rejects(prepareIosBetaProject(otherApp), /reviewed Calori Lab release template/);

  const inherited = await copyProject(t);
  await substitute(join(inherited, projectFile), 'VALIDATE_PRODUCT = YES;',
    'VALIDATE_PRODUCT = YES;\n\t\t\t\t"DEVELOPMENT_TEAM[sdk=iphoneos*]" = REDACT_TEST;');
  await assert.rejects(prepareIosBetaProject(inherited), error =>
    /unexpected identity, runtime or provisioning/.test(error.message) && !error.message.includes('REDACT_TEST'));
});

test('iOS Beta verification rejects ATS exceptions, other domains and conflicting effective IDs', async t => {
  const stage = await copyProject(t);
  await prepareIosBetaProject(stage);
  const infoPath = join(stage, infoFile);
  const projectPath = join(stage, projectFile);
  const entitlementsPath = join(stage, entitlementsFile);
  const info = await readFile(infoPath, 'utf8');
  const entitlements = await readFile(entitlementsPath, 'utf8');
  await substitute(infoPath, '<key>CFBundleDisplayName</key>',
    '<key>NSAppTransport&#83;ecurity</key><dict><key>NSAllowsArbitraryLoads</key><true/></dict><key>CFBundleDisplayName</key>');
  await assert.rejects(verifyIosBetaProject(stage), /default ATS/);
  await writeFile(infoPath, info);

  await substitute(entitlementsPath, 'applinks:api-beta.caloritracker.app', 'applinks:caloritracker.app');
  await assert.rejects(verifyIosBetaProject(stage), /approved Associated Domain/);
  await writeFile(entitlementsPath, entitlements);

  await substitute(projectPath, 'PRODUCT_BUNDLE_IDENTIFIER = app.caloritracker.beta;',
    'PRODUCT_BUNDLE_IDENTIFIER = app.caloritracker.beta;\n\t\t\t\t"PRODUCT_BUNDLE_IDENTIFIER[sdk=iphoneos*]" = app.caloritracker;');
  await assert.rejects(verifyIosBetaProject(stage), /unexpected identity, runtime or provisioning/);
});
