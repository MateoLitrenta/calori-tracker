import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { mobileEnvironment, projectRoot, runNode } from './environment.mjs';

try {
  // Validate before invoking the compiler, without printing credential values.
  const { values, configuration } = mobileEnvironment();
  await runNode('node_modules/typescript/bin/tsc', ['-b'], { env: values });
  await runNode('node_modules/vite/bin/vite.js', ['build', '--mode', 'mobile'], { env: values });
  await writeFile(resolve(projectRoot, 'dist-mobile/calori-lab.json'), JSON.stringify({
    kind: 'calori-mobile-lab',
    version: 1,
    apiOrigin: configuration.apiOrigin,
    supabaseUrl: configuration.supabaseUrl,
    salesEnabled: false,
  }, null, 2) + '\n');
  console.info('Calori Lab bundle ready; only local synthetic services are configured.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Calori Lab build failed');
  process.exitCode = 1;
}
