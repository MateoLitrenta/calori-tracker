import { authenticateAIRequest, aiErrorResponse, AIError } from '../../server/aiSecurity.ts';
import { getCommercialStatus } from '../../server/commercial.ts';
import { isPaddleSandboxCheckoutReady } from '../../server/paddle/checkout.ts';
import { getPaddleSandboxConfig, paddleEntityId } from '../../server/paddle/client.ts';
import { readPaddleCustomer } from '../../server/paddle/portal.ts';
import { paddleQuoteLaboratoryEnabled, paddleQuoteOrigin, paddleUpgradeLaboratoryEnabled } from '../../server/paddle/quoteLaboratory.ts';

export default {
  async fetch(request: Request): Promise<Response> {
    try {
      if (request.method !== 'GET') throw new AIError('method_not_allowed', 405, 'Método no permitido.');
      const userId = await authenticateAIRequest(request);
      const url = new URL(request.url);
      const language = url.searchParams.get('lang') === 'en' ? 'en' : 'es';
      const status = await getCommercialStatus(userId, language);
      const headers = { 'Cache-Control': 'no-store' };
      if (paddleQuoteLaboratoryEnabled()) {
        if (status.enabled && url.origin === paddleQuoteOrigin) {
          return Response.json({ ...status, paddleSandbox: {
            checkout: false, portal: false, quote: true, ...(paddleUpgradeLaboratoryEnabled() ? { upgrade: true } : {}),
          } }, { headers });
        }
        return Response.json(status, { headers });
      }
      const config = status.enabled && getPaddleSandboxConfig();
      if (!config) return Response.json(status, { headers });
      const [customer, checkout] = await Promise.all([
        readPaddleCustomer(userId).catch(() => ({ customerId: null })),
        isPaddleSandboxCheckoutReady(config),
      ]);
      return Response.json({
        ...status,
        paddleSandbox: { checkout, portal: paddleEntityId(customer.customerId, 'ctm') },
      }, { headers });
    } catch (error) { return aiErrorResponse(error); }
  },
};
