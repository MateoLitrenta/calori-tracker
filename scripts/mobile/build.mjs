import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { mobileEnvironment, projectRoot, runNode } from './environment.mjs';
import { readDistributionConfiguration } from '../../build/mobileDistribution.ts';

try {
  const [channel = 'lab', ...extra] = process.argv.slice(2);
  if (extra.length || !['lab', 'beta', 'production'].includes(channel)) throw new Error('Expected lab, beta or production');
  console.info('Building Calori mobile · ' + channel);
  if (channel !== 'lab') {
    readDistributionConfiguration(channel, projectRoot);
    await runNode('node_modules/typescript/bin/tsc', ['-b']);
    await runNode('node_modules/vite/bin/vite.js', ['build', '--mode', 'mobile-' + channel]);
  } else {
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
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Calori mobile build failed');
  process.exitCode = 1;
}
