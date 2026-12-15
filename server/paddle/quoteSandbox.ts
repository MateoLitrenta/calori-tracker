import { isDeepStrictEqual } from 'node:util';
import { paddleEntityId, paddleError, paddleRequest } from './client.ts';
import type { PaddleQuoteBinding, PaddleQuoteProvider } from './quote.ts';
import { sandboxQuoteKey, sandboxUpgradePermit } from './quoteLaboratory.ts';

export function sandboxPaddleQuoteProvider(binding: PaddleQuoteBinding | null): PaddleQuoteProvider {
  function subscription(id: string) {
    const apiKey = sandboxQuoteKey();
    if ((process.env.CALORI_PADDLE_UPGRADE_MODE === 'sandbox_once' && sandboxUpgradePermit()?.subscription !== id) ||
      !apiKey || binding?.environment !== 'sandbox' || !paddleEntityId(id, 'sub') || id !== binding.subscriptionId) {
      throw paddleError('paddle_quote_unavailable', 503);
    }
    return { config: { apiKey }, path: `/subscriptions/${id}` as const };
  }

  return {
    source: 'paddle_preview',
    readSubscription(id) {
      const { config, path } = subscription(id);
      return paddleRequest(config, path, { method: 'GET' });
    },
    async previewSubscription(id, request) {
      const { config, path } = subscription(id);
      const target = binding?.target;
      if (binding?.source?.plan !== 'pro' || target?.plan !== 'ultra' ||
        binding.source.interval !== target.interval || !paddleEntityId(target.priceId, 'pri')) {
        throw paddleError('paddle_quote_unavailable', 503);
      }
      // Derive the operation locally. Never forward a caller's URL, method or extra fields.
      const previewPath = `${path}/preview` as const;
      const body = {
        items: [{ price_id: target.priceId, quantity: 1 }],
        proration_billing_mode: 'prorated_immediately', on_payment_failure: 'prevent_change',
      };
      if (request.method !== 'PATCH' || request.path !== previewPath || !isDeepStrictEqual(request.body, body)) {
        throw paddleError('paddle_quote_unavailable', 503);
      }
      const data = await paddleRequest(config, previewPath, { method: 'PATCH', body: JSON.stringify(body) });
      return { environment: 'sandbox', method: 'PATCH', path: previewPath, data };
    },
  };
}
