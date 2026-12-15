import { PaddleRequestError, paddleEntityId, paddleObject, paddleRequest, type paddleRpc } from './client.ts';
import { sandboxUpgradePermit } from './quoteLaboratory.ts';
import type { generatePaddleLaboratoryQuote } from './quoteService.ts';
import { upgradeTerms } from './upgradeSimulation.ts';

type Quote = Awaited<ReturnType<typeof generatePaddleLaboratoryQuote>>;

export async function dispatchSandboxUpgrade(owner: string, intent: string, fingerprint: string, expires: number,
  { quote, binding, evidence }: Quote, rpc: typeof paddleRpc, now: () => number) {
  const permit = sandboxUpgradePermit();
  const apiKey = process.env.CALORI_PADDLE_UPGRADE_WRITE_KEY;
  const unavailable: Record<string, unknown> = { status: 'unavailable' };
  if (!permit || permit.intent !== intent || !apiKey || !/^pdl_sdbx_[A-Za-z0-9_]+$/.test(apiKey) ||
      apiKey === permit.apiKey || binding?.environment !== 'sandbox' || binding.ownerId !== owner ||
      binding.subscriptionId !== permit.subscription || binding.source?.plan !== 'pro' ||
      binding.target?.plan !== 'ultra' || binding.source.interval !== binding.target.interval ||
      !paddleEntityId(binding.target.priceId, 'pri') || !evidence || quote.status !== 'preview' ||
      quote.source !== 'paddle_preview' || quote.transition !== 'upgrade' || expires <= now()) return unavailable;

  // Paddle replaces custom_data. Preserve the known checkout reference or stop.
  const metadata = paddleObject(evidence.metadata);
  if (evidence.metadata !== null && (Object.keys(metadata).length !== 1 ||
    typeof metadata.calori_checkout_id !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(metadata.calori_checkout_id))) {
    return unavailable;
  }
  const terms = upgradeTerms(quote, binding, expires, evidence.split);
  const identity = { p_user_id: owner, p_intent_id: intent };
  const claim = paddleObject(await rpc('claim_paddle_sandbox_upgrade', {
    ...identity, p_quote_fingerprint: fingerprint, p_interval: binding.target.interval, p_terms: terms,
  }));
  // Only the inserting transaction returns dispatch. A lost RPC response
  // leaves the operation blocked, even if the provider never saw the PATCH.
  if (claim.dispatch !== true || claim.intentId !== intent || claim.quoteFingerprint !== fingerprint ||
    claim.status !== 'processing') return claim;

  let outcome = 'unknown';
  if (now() >= expires) outcome = 'unsent';
  else {
    try {
      const result = await paddleRequest({ apiKey }, `/subscriptions/${permit.subscription}`, {
        method: 'PATCH', body: JSON.stringify({
          items: [{ price_id: binding.target.priceId, quantity: 1 }],
          proration_billing_mode: 'prorated_immediately', on_payment_failure: 'prevent_change',
          custom_data: { ...metadata, calori_upgrade_intent_id: intent },
        }),
      });
      if (result.id === permit.subscription && result.customer_id === binding.customerId &&
        paddleObject(result.custom_data).calori_upgrade_intent_id === intent) outcome = 'acknowledged';
    } catch (error) {
      // Even a rejection needs independent evidence before releasing the lock.
      if (error instanceof PaddleRequestError && error.status >= 400 && error.status < 500) outcome = 'rejected';
    }
  }
  return paddleObject(await rpc('record_paddle_sandbox_response', { ...identity, p_outcome: outcome }));
}
