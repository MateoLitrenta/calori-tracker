import { execFileSync } from 'node:child_process';
import { access, cp, mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { distributionProfiles, readDistributionConfiguration } from '../../build/mobileDistribution.ts';
import { writeNativePlan } from './beta-native-plan.mjs';
import { projectRoot, run, runNode } from './environment.mjs';

export async function stageAndroidBeta(root, plan) {
  const { appId, name, outDir: webDir } = distributionProfiles.beta;
  const stage = await mkdtemp(join(tmpdir(), 'calori-android-beta-'));
  const tracked = execFileSync('git', ['ls-files', '-z', '--', 'android'], { cwd: root, encoding: 'utf8' });
  for (const path of tracked.split('\0').filter(Boolean)) {
    if (path.startsWith('android/app/src/debug/') || path.startsWith('android/app/src/main/assets/')) continue;
    const target = join(stage, path);
    await mkdir(dirname(target), { recursive: true });
    await cp(join(root, path), target, { errorOnExist: true, force: false });
  }

  for (const [file, destination] of [
    ['build.gradle', 'app/build.gradle'],
    ['AndroidManifest.xml', 'app/src/main/AndroidManifest.xml'],
    ['strings.xml', 'app/src/main/res/values/strings.xml'],
  ]) {
    await cp(join(plan, 'android', file), join(stage, 'android', destination));
  }

  const { dependencies, devDependencies } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  await writeFile(join(stage, 'package.json'), JSON.stringify({ name: 'calori-beta', private: true, dependencies, devDependencies }));
  await writeFile(join(stage, 'capacitor.config.json'), JSON.stringify({
    appId, appName: name, webDir, loggingBehavior: 'none',
    server: { hostname: 'localhost', androidScheme: 'https', cleartext: false },
    android: { allowMixedContent: false },
  }));
  // A directory junction works on Windows without elevated symlink privileges.
  await symlink(join(root, 'node_modules'), join(stage, 'node_modules'),
    process.platform === 'win32' ? 'junction' : 'dir');
  return stage;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (process.argv.length !== 2) throw new Error('The Android Beta build does not accept arguments');
    readDistributionConfiguration('beta', projectRoot);
    await runNode('scripts/mobile/build.mjs', ['beta']);
    const stage = await stageAndroidBeta(projectRoot, await writeNativePlan());
    await cp(join(projectRoot, distributionProfiles.beta.outDir), join(stage, distributionProfiles.beta.outDir), { recursive: true });
    await runNode('node_modules/@capacitor/cli/bin/capacitor', ['sync', 'android'], { cwd: stage });
    const android = join(stage, 'android');
    const gradleArguments = ['--no-daemon', ':app:assembleRelease'];
    if (process.platform === 'win32') {
      await run('cmd.exe', ['/d', '/c', 'gradlew.bat', ...gradleArguments], { cwd: android });
    } else {
      await run('./gradlew', gradleArguments, { cwd: android });
    }
    const apk = join(android, 'app/build/outputs/apk/release/app-release-unsigned.apk');
    await access(apk);
    console.info(apk);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Android Beta build failed');
    process.exitCode = 1;
  }
}
