import { mobileStagingContext } from '../mobileStagingContext.ts';
import { isPaddleSandboxLaboratory } from './client.ts';

export const paddleQuoteOrigin = 'http://127.0.0.1:4230';

export function paddleQuoteLaboratoryEnabled() {
  return !mobileStagingContext() && isPaddleSandboxLaboratory() && !!process.env.SUPABASE_AI_SECRET_KEY &&
    process.env.CALORI_PADDLE_QUOTE_MODE === 'simulated' && process.env.CALORI_PADDLE_SANDBOX_SALES === 'false';
}

export function paddleUpgradeSimulationOutcome() {
  const value = process.env.CALORI_PADDLE_UPGRADE_OUTCOME ?? 'settled';
  return value === 'settled' || value === 'failed' || value === 'pending' || value === 'review' ? value : null;
}

export function paddleUpgradeLaboratoryEnabled() {
  return paddleQuoteLaboratoryEnabled() && process.env.CALORI_PADDLE_UPGRADE_MODE === 'simulated' &&
    paddleUpgradeSimulationOutcome() !== null;
}
