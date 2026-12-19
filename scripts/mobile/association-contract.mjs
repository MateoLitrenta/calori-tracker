import {
  betaAssociationPaths, betaDistributionDestination, mobileAuthReturnPaths, readDistributionConfiguration,
  renderBetaAppleAssociation, renderBetaAssetLinks, renderBetaAssociations,
} from '../../build/mobileDistribution.ts';
import { projectRoot } from './environment.mjs';

try {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && !['--prepare', '--prepare-android', '--prepare-ios'].includes(args[0]))) {
    throw new Error('Usage: node scripts/mobile/association-contract.mjs [--prepare | --prepare-android | --prepare-ios]');
  }
  const prepare = args[0] === '--prepare';
  const origin = betaDistributionDestination.apiOrigin;
  const fingerprint = process.env.CALORI_BETA_ANDROID_CERT_SHA256;
  if (args[0] === '--prepare-ios') {
    console.log(JSON.stringify(renderBetaAppleAssociation(process.env.CALORI_BETA_APPLE_APP_ID_PREFIX), null, 2));
  } else if (args[0] === '--prepare-android') {
    console.log(JSON.stringify({
      host: new URL(origin).hostname,
      files: { [betaAssociationPaths.android]: renderBetaAssetLinks(fingerprint) },
    }, null, 2));
  } else {
    const beta = prepare ? {
      channel: 'beta',
      authCallback: origin + mobileAuthReturnPaths.callback,
      recoveryCallback: origin + mobileAuthReturnPaths.recovery,
    } : readDistributionConfiguration('beta', projectRoot);
    const associations = renderBetaAssociations(beta, process.env.CALORI_BETA_APPLE_APP_ID_PREFIX, fingerprint);
    console.log(JSON.stringify(associations, null, 2));
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not prepare Calori Beta associations');
  process.exitCode = 1;
}
