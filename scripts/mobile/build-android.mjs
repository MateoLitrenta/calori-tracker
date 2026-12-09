import { resolve } from 'node:path';
import { projectRoot, run, runNode } from './environment.mjs';

try {
  if (process.argv.length !== 2) throw new Error('This command builds only the Calori Lab Debug APK');
  await runNode('scripts/mobile/sync.mjs', ['android']);
  const options = { cwd: resolve(projectRoot, 'android') };
  if (process.platform === 'win32') {
    await run('cmd.exe', ['/d', '/c', 'gradlew.bat', '--no-daemon', ':app:assembleDebug'], options);
  } else {
    await run('./gradlew', ['--no-daemon', ':app:assembleDebug'], options);
  }
  console.info('Android debug APK: android/app/build/outputs/apk/debug/app-debug.apk');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Calori Lab Android build failed');
  process.exitCode = 1;
}
