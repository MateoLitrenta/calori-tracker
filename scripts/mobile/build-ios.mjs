import { resolve } from 'node:path';
import { projectRoot, run, runNode } from './environment.mjs';

try {
  if (process.argv.length !== 2) throw new Error('This command builds only the Calori Lab simulator app');
  if (process.platform !== 'darwin') throw new Error('An iOS simulator build requires macOS and Xcode 26 or later');
  await runNode('scripts/mobile/sync.mjs', ['ios']);
  await run('xcodebuild', [
    '-project', 'ios/App/App.xcodeproj', '-scheme', 'App',
    '-configuration', 'Debug', '-sdk', 'iphonesimulator',
    '-destination', 'generic/platform=iOS Simulator',
    '-derivedDataPath', resolve(projectRoot, 'ios/build/simulator'),
    'CODE_SIGNING_ALLOWED=NO', 'build',
  ]);
  console.info('iOS simulator app: ios/build/simulator/Build/Products/Debug-iphonesimulator/App.app');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Calori Lab iOS build failed');
  process.exitCode = 1;
}
