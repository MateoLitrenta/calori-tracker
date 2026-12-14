import { randomBytes } from 'node:crypto';
import { authenticateAIRequest } from '../../server/aiSecurity.ts';
import { getCommercialStatus } from '../../server/commercial.ts';
import { paddleError, paddleErrorResponse, paddleReply, paddleRpc, readPaddleSelectionBody } from '../../server/paddle/client.ts';
import { buildPaddleQuote, readPaddleQuoteBinding, type PaddleQuoteBinding, type PaddleQuoteProvider } from '../../server/paddle/quote.ts';
import { paddleQuoteLaboratoryEnabled, paddleQuoteOrigin } from '../../server/paddle/quoteLaboratory.ts';
import { simulatedPaddleQuoteProvider } from '../../server/paddle/quoteSimulation.ts';
import type { CommercialQuoteSelection } from '../../src/types/commercialQuote.ts';

const simulationSecret = randomBytes(32).toString('hex');
const disabled = () => paddleError('paddle_quote_unavailable', 503);

async function readSelection(request: Request): Promise<CommercialQuoteSelection> {
  const { plan, interval } = await readPaddleSelectionBody(request);
  if (plan === 'free' && interval === null) return { plan, interval };
  if ((plan === 'pro' || plan === 'ultra') && (interval === 'month' || interval === 'year')) return { plan, interval };
  throw paddleError('invalid_request', 400);
}

interface QuoteDependencies {
  enabled: () => boolean;
  authenticate: typeof authenticateAIRequest;
  status: typeof getCommercialStatus;
  rpc: typeof paddleRpc;
  provider: (binding: PaddleQuoteBinding | null, now: number) => PaddleQuoteProvider;
  now: () => number;
}

function readContext(ownerId: string, selection: CommercialQuoteSelection, rpc: typeof paddleRpc) {
  return rpc('read_paddle_quote_context', {
    p_user_id: ownerId, p_plan: selection.plan, p_interval: selection.interval,
  });
}

export function createPaddleQuoteHandler(dependencies: QuoteDependencies = {
  enabled: paddleQuoteLaboratoryEnabled, authenticate: authenticateAIRequest, status: getCommercialStatus,
  rpc: paddleRpc, provider: simulatedPaddleQuoteProvider, now: Date.now,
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
        const [status, rawBinding] = await Promise.all([
          dependencies.status(ownerId, language), readContext(ownerId, selection, dependencies.rpc),
        ]);
        const binding = readPaddleQuoteBinding(rawBinding);
        const now = dependencies.now();
        const provider = dependencies.provider(binding, now);
        if (provider.source !== 'paddle_simulated') throw disabled();
        return paddleReply(await buildPaddleQuote({
          ownerId, selection, status, binding, now, secret: simulationSecret, provider,
        }));
      } catch (error) {
        return paddleErrorResponse(request, error, 'paddle_quote_unavailable');
      }
    },
  };
}

export default createPaddleQuoteHandler();
