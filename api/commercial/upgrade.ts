import { createHash } from 'node:crypto';
import { authenticateAIRequest } from '../../server/aiSecurity.ts';
import { paddleError, paddleErrorResponse, paddleObject, paddleReply, readPaddleSelectionBody } from '../../server/paddle/client.ts';
import {
  sandboxUpgradePermit, paddleQuoteOrigin, paddleUpgradeLaboratoryEnabled, paddleUpgradeSimulationOutcome,
} from '../../server/paddle/quoteLaboratory.ts';
import {
  compareLaboratoryQuote, generatePaddleLaboratoryQuote, laboratoryQuoteDependencies, laboratoryQuoteExpiry,
  type LaboratoryQuoteDependencies,
} from '../../server/paddle/quoteService.ts';
import { dispatchSandboxUpgrade } from '../../server/paddle/upgradeSandbox.ts';
import { acceptedSimulatedUpgrade, deliverSimulatedUpgrade } from '../../server/paddle/upgradeSimulation.ts';
import type { Language } from '../../src/i18n/language.ts';
import type { BillingPeriod } from '../../src/types/commercial.ts';
import type { CommercialUpgradeStatus } from '../../src/types/commercialUpgrade.ts';

const endpoint = '/api/commercial/upgrade';
const reconcileEndpoint = endpoint + '/reconcile';
const ownerIntentId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const progressStates = ['requested', 'processing', 'pending', 'settled', 'failed', 'review_required'] as const;
const isProgress = (value: unknown): value is CommercialUpgradeStatus => progressStates.some(status => status === value);
const isIntentId = (value: unknown): value is string => typeof value === 'string' && ownerIntentId.test(value);

interface UpgradeDependencies extends LaboratoryQuoteDependencies {
  enabled: () => boolean;
  authenticate: typeof authenticateAIRequest;
  outcome: typeof paddleUpgradeSimulationOutcome;
  deliver: typeof deliverSimulatedUpgrade;
}

const defaults: UpgradeDependencies = {
  ...laboratoryQuoteDependencies, enabled: () => paddleUpgradeLaboratoryEnabled() || !!sandboxUpgradePermit(), authenticate: authenticateAIRequest,
  outcome: paddleUpgradeSimulationOutcome, deliver: deliverSimulatedUpgrade,
};

export function createPaddleUpgradeHandler(dependencies: UpgradeDependencies = defaults) {
  async function read(ownerId: string, intentId: string) {
    return paddleObject(await dependencies.rpc('read_paddle_upgrade', { p_user_id: ownerId, p_intent_id: intentId }));
  }

  function progress(row: Record<string, unknown>, intentId: string) {
    const expired = Date.parse(String(paddleObject(row.terms).quoteExpiresAt)) <= dependencies.now();
    if (expired && (row.status === 'requested' || (row.status === 'failed' && row.receipt === null))) {
      return paddleReply({ status: 'quote_expired' }, 410);
    }
    if (row.status === 'failed' && row.receipt === null) return paddleReply({ status: 'quote_changed' }, 409);
    return isProgress(row.status) ? paddleReply({ status: row.status, intentId }) : paddleReply({ status: 'not_found', intentId }, 404);
  }

  async function reconcileReceipt(ownerId: string, intentId: string, row: Record<string, unknown>) {
    if (sandboxUpgradePermit() || paddleObject(row.terms).source === 'paddle_preview') return row;
    if (row.status !== 'pending' || !['settled', 'failed', 'pending'].some(result => result === row.receipt)) return row;
    // Replaying an existing receipt can only redeliver the same signed event.
    try { await dependencies.deliver(row, dependencies.rpc, dependencies.now, dependencies.enabled); }
    catch { /* The durable state remains available for another explicit recovery. */ }
    return read(ownerId, intentId);
  }

  async function resume(ownerId: string, row: Record<string, unknown>) {
    const intentId = row.intentId;
    if (!isIntentId(intentId) || !isProgress(row.status)) {
      return row.status === 'conflict' ? paddleReply({ status: 'conflict' }, 409) : paddleReply({ status: 'unavailable' }, 409);
    }
    if (row.status === 'requested') {
      if (Date.parse(String(paddleObject(row.terms).quoteExpiresAt)) <= dependencies.now()) return progress(row, intentId);
      const outcome = dependencies.outcome();
      if (!outcome) throw paddleError('paddle_upgrade_unavailable', 503);
      // The simulator submission and receipt are one durable compare-and-set.
      row = paddleObject(await dependencies.rpc('claim_paddle_upgrade', {
        p_user_id: ownerId, p_intent_id: intentId, p_outcome: outcome,
      }));
    }
    return progress(await reconcileReceipt(ownerId, intentId, row), intentId);
  }

  async function confirm(ownerId: string, intentId: string, token: string, interval: BillingPeriod, language: Language) {
    const fingerprint = createHash('sha256').update(token).digest('hex');
    const previous = await read(ownerId, intentId);
    if (isProgress(previous.status)) {
      if (previous.quoteFingerprint !== fingerprint || previous.interval !== interval) {
        return paddleReply({ status: 'conflict' }, 409);
      }
      if (sandboxUpgradePermit()) return progress(previous, intentId);
      return resume(ownerId, previous);
    }

    const expiresAt = laboratoryQuoteExpiry(token);
    if (expiresAt === null) return paddleReply({ status: 'quote_changed' }, 409);
    if (expiresAt <= dependencies.now()) return paddleReply({ status: 'quote_expired' }, 410);
    const selection = { plan: 'ultra', interval } as const;
    const fresh = await generatePaddleLaboratoryQuote(ownerId, selection, language, dependencies);
    const { quote, binding, now } = fresh;
    if (expiresAt <= dependencies.now()) return paddleReply({ status: 'quote_expired' }, 410);
    if (quote.status !== 'preview' || compareLaboratoryQuote(token, quote.quoteToken, dependencies.now()) !== 'valid') {
      return paddleReply({ status: 'quote_changed' }, 409);
    }
    if (quote.source === 'paddle_preview') {
      const row = await dispatchSandboxUpgrade(ownerId, intentId, fingerprint, expiresAt, fresh, dependencies.rpc, dependencies.now);
      return row.intentId === intentId ? progress(row, intentId) : paddleReply({ status: 'conflict' }, 409);
    }
    const terms = acceptedSimulatedUpgrade(quote, binding, expiresAt, now);
    if (!terms) return paddleReply({ status: 'quote_changed' }, 409);
    const reserved = paddleObject(await dependencies.rpc('reserve_paddle_upgrade', {
      p_user_id: ownerId, p_intent_id: intentId, p_quote_fingerprint: fingerprint, p_interval: interval, p_terms: terms,
    }));
    return resume(ownerId, reserved);
  }

  return {
    async fetch(request: Request): Promise<Response> {
      try {
        const readOnly = request.method === 'GET';
        if (!readOnly && request.method !== 'POST') throw paddleError('method_not_allowed', 405);
        if (!dependencies.enabled()) throw paddleError('paddle_upgrade_unavailable', 503);
        const url = new URL(request.url), origin = request.headers.get('Origin');
        const recovering = !readOnly && url.pathname === reconcileEndpoint;
        if (url.origin !== paddleQuoteOrigin || ((!readOnly || origin !== null) && origin !== paddleQuoteOrigin)) {
          throw paddleError('invalid_request', 403);
        }
        if ((!recovering && url.pathname !== endpoint) || [...url.searchParams.keys()].some(key =>
          (key !== 'lang' && (!readOnly || key !== 'intentId')) || url.searchParams.getAll(key).length !== 1)) {
          throw paddleError('invalid_request', 400);
        }
        const ownerId = await dependencies.authenticate(request);
        if (recovering) {
          const { intentId } = await readPaddleSelectionBody(request, ['intentId']);
          if (!isIntentId(intentId)) throw paddleError('invalid_request', 400);
          return progress(await reconcileReceipt(ownerId, intentId, await read(ownerId, intentId)), intentId);
        }
        const intentId = readOnly ? url.searchParams.get('intentId') : request.headers.get('Idempotency-Key');
        if (!isIntentId(intentId)) throw paddleError('invalid_request', 400);
        if (readOnly) return progress(await read(ownerId, intentId), intentId);
        const { plan, interval, quoteToken } = await readPaddleSelectionBody(request, ['plan', 'interval', 'quoteToken']);
        if (plan !== 'ultra' || (interval !== 'year' && interval !== 'month') || typeof quoteToken !== 'string') {
          throw paddleError('invalid_request', 400);
        }
        return await confirm(ownerId, intentId, quoteToken, interval, url.searchParams.get('lang') === 'en' ? 'en' : 'es');
      } catch (error) {
        return paddleErrorResponse(request, error, 'paddle_upgrade_unavailable');
      }
    },
  };
}

export default createPaddleUpgradeHandler();
