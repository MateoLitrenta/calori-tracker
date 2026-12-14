import { authenticateAIRequest } from '../../server/aiSecurity.ts';
import { paddleError, paddleErrorResponse, paddleReply, readPaddleSelectionBody } from '../../server/paddle/client.ts';
import { paddleQuoteLaboratoryEnabled, paddleQuoteOrigin } from '../../server/paddle/quoteLaboratory.ts';
import {
  generatePaddleLaboratoryQuote, laboratoryQuoteDependencies, type LaboratoryQuoteDependencies,
} from '../../server/paddle/quoteService.ts';
import type { CommercialQuoteSelection } from '../../src/types/commercialQuote.ts';

const disabled = () => paddleError('paddle_quote_unavailable', 503);

async function readSelection(request: Request): Promise<CommercialQuoteSelection> {
  const { plan, interval } = await readPaddleSelectionBody(request);
  if (plan === 'free' && interval === null) return { plan, interval };
  if ((plan === 'pro' || plan === 'ultra') && (interval === 'month' || interval === 'year')) return { plan, interval };
  throw paddleError('invalid_request', 400);
}

interface QuoteDependencies extends LaboratoryQuoteDependencies {
  enabled: () => boolean;
  authenticate: typeof authenticateAIRequest;
}

export function createPaddleQuoteHandler(dependencies: QuoteDependencies = {
  ...laboratoryQuoteDependencies, enabled: paddleQuoteLaboratoryEnabled, authenticate: authenticateAIRequest,
}) {
  return {
    async fetch(request: Request): Promise<Response> {
      try {
        if (request.method !== 'POST') throw paddleError('method_not_allowed', 405);
        if (!dependencies.enabled()) throw disabled();
        const url = new URL(request.url);
        if (request.headers.get('Origin') !== paddleQuoteOrigin || url.origin !== paddleQuoteOrigin) {
          throw paddleError('invalid_request', 403);
        }
        if (url.pathname !== '/api/commercial/quote' ||
          [...url.searchParams.keys()].some(key => key !== 'lang') || url.searchParams.getAll('lang').length > 1) {
          throw paddleError('invalid_request', 400);
        }
        const ownerId = await dependencies.authenticate(request);
        const selection = await readSelection(request);
        const language = url.searchParams.get('lang') === 'en' ? 'en' : 'es';
        const { quote } = await generatePaddleLaboratoryQuote(ownerId, selection, language, dependencies);
        return paddleReply(quote);
      } catch (error) {
        return paddleErrorResponse(request, error, 'paddle_quote_unavailable');
      }
    },
  };
}

export default createPaddleQuoteHandler();
