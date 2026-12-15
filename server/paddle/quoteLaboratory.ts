import { mobileStagingContext } from '../mobileStagingContext.ts';
import { isPaddleSandboxLaboratory } from './client.ts';

export const paddleQuoteOrigin = 'http://127.0.0.1:4230';

function quoteContextEnabled() {
  return !mobileStagingContext() && isPaddleSandboxLaboratory() && !!process.env.SUPABASE_AI_SECRET_KEY &&
    process.env.CALORI_PADDLE_SANDBOX_SALES === 'false';
}

export function sandboxQuoteKey() {
  const key = process.env.CALORI_PADDLE_QUOTE_API_KEY;
  return quoteContextEnabled() && process.env.CALORI_PADDLE_QUOTE_MODE === 'sandbox_preview' &&
    process.env.CALORI_PADDLE_UPGRADE_MODE === undefined && key && /^pdl_sdbx_[A-Za-z0-9_]+$/.test(key) ? key : null;
}

export function paddleQuoteLaboratoryEnabled() {
  return process.env.CALORI_PADDLE_QUOTE_MODE === 'simulated' ? quoteContextEnabled() : !!sandboxQuoteKey();
}

export function paddleUpgradeSimulationOutcome() {
  const value = process.env.CALORI_PADDLE_UPGRADE_OUTCOME ?? 'settled';
  return value === 'settled' || value === 'failed' || value === 'pending' || value === 'review' ? value : null;
}

export function paddleUpgradeLaboratoryEnabled() {
  return process.env.CALORI_PADDLE_QUOTE_MODE === 'simulated' && quoteContextEnabled() && process.env.CALORI_PADDLE_UPGRADE_MODE === 'simulated' &&
    paddleUpgradeSimulationOutcome() !== null;
}
