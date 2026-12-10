import { readDistributionConfiguration, renderBetaAssociations } from '../../build/mobileDistribution.ts';
import { projectRoot } from './environment.mjs';

try {
  const beta = readDistributionConfiguration('beta', projectRoot);
  const associations = renderBetaAssociations(beta,
    process.env.CALORI_BETA_APPLE_TEAM_ID, process.env.CALORI_BETA_ANDROID_CERT_SHA256);
  console.log(JSON.stringify(associations, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not prepare Calori Beta associations');
  process.exitCode = 1;
}
