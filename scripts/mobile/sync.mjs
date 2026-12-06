import { runNode } from './environment.mjs';

try {
  const platform = process.argv[2];
  if (platform && !['android', 'ios'].includes(platform)) throw new Error('Expected android or ios');
  // Always regenerate, so an old web or differently configured lab bundle cannot be copied.
  await runNode('scripts/mobile/build.mjs');
  await runNode('node_modules/@capacitor/cli/bin/capacitor', ['sync', ...(platform ? [platform] : [])]);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Calori Lab synchronization failed');
  process.exitCode = 1;
}
