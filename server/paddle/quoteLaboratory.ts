import { mobileStagingContext } from '../mobileStagingContext.ts';
import { isPaddleSandboxLaboratory } from './client.ts';

export const paddleQuoteOrigin = 'http://127.0.0.1:4230';

export function paddleQuoteLaboratoryEnabled() {
  return !mobileStagingContext() && isPaddleSandboxLaboratory() && !!process.env.SUPABASE_AI_SECRET_KEY &&
    process.env.CALORI_PADDLE_QUOTE_MODE === 'simulated' && process.env.CALORI_PADDLE_SANDBOX_SALES === 'false';
}
