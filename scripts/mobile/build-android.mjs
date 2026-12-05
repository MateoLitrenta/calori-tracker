import { resolve } from 'node:path';
import { projectRoot, run, runNode } from './environment.mjs';

try {
  await runNode('scripts/mobile/sync.mjs', ['android']);
  await run(process.platform === 'win32' ? 'gradlew.bat' : './gradlew',
    ['--no-daemon', ':app:assembleDebug'], { cwd: resolve(projectRoot, 'android') });
  console.info('Android debug APK: android/app/build/outputs/apk/debug/app-debug.apk');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Calori Lab Android build failed');
  process.exitCode = 1;
}
