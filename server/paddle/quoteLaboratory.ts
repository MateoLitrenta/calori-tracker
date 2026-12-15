import { AsyncLocalStorage } from 'node:async_hooks';
import { mobileStagingContext } from '../mobileStagingContext.ts';
import { isPaddleSandboxLaboratory, paddleEntityId } from './client.ts';

export const paddleQuoteOrigin = 'http://127.0.0.1:4230';

function quoteContextEnabled() {
  return !mobileStagingContext() && isPaddleSandboxLaboratory() && !!process.env.SUPABASE_AI_SECRET_KEY &&
    process.env.CALORI_PADDLE_SANDBOX_SALES === 'false';
}

export function sandboxQuoteKey() {
  const key = process.env.CALORI_PADDLE_QUOTE_API_KEY;
  return quoteContextEnabled() && process.env.CALORI_PADDLE_QUOTE_MODE === 'sandbox_preview' &&
    (process.env.CALORI_PADDLE_UPGRADE_MODE === undefined || process.env.CALORI_PADDLE_UPGRADE_MODE === 'sandbox_once') &&
    key && /^pdl_sdbx_[A-Za-z0-9_]+$/.test(key) ? key : null;
}

export function paddleQuoteLaboratoryEnabled() {
  return process.env.CALORI_PADDLE_QUOTE_MODE === 'simulated' ? quoteContextEnabled() : !!sandboxQuoteKey();
}

// Only the loopback runner enters this context. Deployed API handlers never do.
const localRunner = new AsyncLocalStorage<boolean>();
export function inPaddleLaboratory<T>(action: () => T) {
  return localRunner.run(true, action);
}

// A server-side permit scopes a single operator-approved intent. Recovery
// continues with the write key removed. Never enable the simulator UI here.
export function sandboxUpgradePermit() {
  const apiKey = sandboxQuoteKey();
  const { CALORI_PADDLE_UPGRADE_INTENT: intent, CALORI_PADDLE_UPGRADE_SUBSCRIPTION: subscription,
    CALORI_PADDLE_UPGRADE_WEBHOOK_SECRET: webhookSecret } = process.env;
  if (!localRunner.getStore() || !apiKey || process.env.CALORI_PADDLE_UPGRADE_MODE !== 'sandbox_once' ||
    process.env.CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL !== 'http://127.0.0.1:56321' ||
    !intent || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(intent) ||
    !paddleEntityId(subscription, 'sub') || !webhookSecret || !/^pdl_ntfset_[!-~]{24,}$/.test(webhookSecret)) return null;
  return { apiKey, intent, subscription, webhookSecret };
}

export function paddleUpgradeSimulationOutcome() {
  const value = process.env.CALORI_PADDLE_UPGRADE_OUTCOME ?? 'settled';
  return value === 'settled' || value === 'failed' || value === 'pending' || value === 'review' ? value : null;
}

export function paddleUpgradeLaboratoryEnabled() {
  return process.env.CALORI_PADDLE_QUOTE_MODE === 'simulated' && quoteContextEnabled() && process.env.CALORI_PADDLE_UPGRADE_MODE === 'simulated' &&
    paddleUpgradeSimulationOutcome() !== null;
}
