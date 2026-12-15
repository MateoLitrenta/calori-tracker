import { randomBytes } from 'node:crypto';
import type { Language } from '../../src/i18n/language.ts';
import type { CommercialQuoteSelection } from '../../src/types/commercialQuote.ts';
import { getCommercialStatus } from '../commercial.ts';
import { paddleError, paddleRpc } from './client.ts';
import {
  buildPaddleQuote, readPaddleQuoteBinding, verifiedPaddleQuoteExpiry, verifyPaddleQuoteToken,
  type PaddleQuoteBinding, type PaddleQuoteProvider,
} from './quote.ts';
import { sandboxQuoteKey } from './quoteLaboratory.ts';
import { sandboxPaddleQuoteProvider } from './quoteSandbox.ts';
import { simulatedPaddleQuoteProvider } from './quoteSimulation.ts';

const quoteSecret = randomBytes(32).toString('hex');

export interface LaboratoryQuoteDependencies {
  status: typeof getCommercialStatus;
  rpc: typeof paddleRpc;
  provider: (binding: PaddleQuoteBinding | null, now: number) => PaddleQuoteProvider;
  now: () => number;
}

export const laboratoryQuoteDependencies: LaboratoryQuoteDependencies = {
  status: getCommercialStatus, rpc: paddleRpc, now: Date.now,
  provider(binding, now) {
    if (process.env.CALORI_PADDLE_QUOTE_MODE === 'simulated') return simulatedPaddleQuoteProvider(binding, now);
    return sandboxPaddleQuoteProvider(binding);
  },
};

export async function generatePaddleLaboratoryQuote(ownerId: string, selection: CommercialQuoteSelection,
  language: Language, dependencies: LaboratoryQuoteDependencies) {
  const [status, rawBinding] = await Promise.all([
    dependencies.status(ownerId, language),
    dependencies.rpc('read_paddle_quote_context', {
      p_user_id: ownerId, p_plan: selection.plan, p_interval: selection.interval,
    }),
  ]);
  const binding = readPaddleQuoteBinding(rawBinding);
  const now = dependencies.now();
  const provider = dependencies.provider(binding, now);
  if (provider.source !== (sandboxQuoteKey() ? 'paddle_preview' : 'paddle_simulated')) throw paddleError('paddle_quote_unavailable', 503);
  // Keep verified line amounts and provider metadata server-side.
  let evidence: { split: { newSubtotalCents: number; newTaxCents: number; oldSubtotalCents: number; oldTaxCents: number };
    metadata: unknown } | undefined;
  const quote = await buildPaddleQuote({ ownerId, selection, status, binding, now, secret: quoteSecret, provider,
    onVerifiedPreview(split, metadata) { evidence = { split, metadata }; },
  });
  return { quote, binding, now, evidence };
}

export const laboratoryQuoteExpiry = (token: string) => verifiedPaddleQuoteExpiry(token, quoteSecret);

export const compareLaboratoryQuote = (token: string, currentToken: string, now: number) =>
  verifyPaddleQuoteToken(token, currentToken, quoteSecret, now);
