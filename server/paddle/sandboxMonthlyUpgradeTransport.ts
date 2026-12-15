import {
  isPaddleSandboxLaboratory, paddleEntityId, paddleObject, paddleRequest, paddleSandboxAPIKey, PaddleRequestError,
} from './client.ts';
import type { PaddleQuotePreviewRequest, PaddleQuoteProvider } from './quote.ts';

type UpgradeScope = { subscriptionId: string; targetPriceId: string };
type SandboxKey = { apiKey: string };
type PreviewScope = UpgradeScope & SandboxKey & { customerId: string };
type RecoveryScope = SandboxKey & { subscriptionId: string; transactionId: string | null };

interface ClaimedUpgradeGrant extends UpgradeScope {
  status: 'claimed';
  intentId: string;
}

type DispatchOptions = UpgradeScope & SandboxKey & { grant: ClaimedUpgradeGrant };

export type PaddleSandboxUpgradeDispatch =
  | { status: 'acknowledged' }
  | { status: 'rejected' | 'ambiguous'; httpStatus: number };

const writeTimeoutMs = 25_000;
const intentIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const dispatchedIntents = new Set<string>();

export class PaddleSandboxUpgradeScopeError extends Error {
  constructor() { super('Paddle Sandbox upgrade operation is outside its approved scope'); }
}

function checkTransport(apiKey: string) {
  const sales = process.env.CALORI_PADDLE_SANDBOX_SALES;
  if (!isPaddleSandboxLaboratory() || !paddleSandboxAPIKey(apiKey) || sales !== 'false') {
    throw new PaddleSandboxUpgradeScopeError();
  }
}

export function preparePaddleSandboxMonthlyUpdate({ subscriptionId, targetPriceId }: UpgradeScope) {
  if (!paddleEntityId(subscriptionId, 'sub') || !paddleEntityId(targetPriceId, 'pri')) {
    throw new PaddleSandboxUpgradeScopeError();
  }
  const body: PaddleQuotePreviewRequest['body'] = {
    items: [{ price_id: targetPriceId, quantity: 1 }],
    proration_billing_mode: 'prorated_immediately',
    on_payment_failure: 'prevent_change',
  };
  return { method: 'PATCH', path: `/subscriptions/${subscriptionId}`, body } as const;
}

function samePreviewBody(value: unknown, expectedPrice: string) {
  const body = paddleObject(value);
  if (Object.keys(body).length !== 3 || body.proration_billing_mode !== 'prorated_immediately' ||
      body.on_payment_failure !== 'prevent_change' || !Array.isArray(body.items) || body.items.length !== 1) return false;
  const item = paddleObject(body.items[0]);
  return Object.keys(item).length === 2 && item.price_id === expectedPrice && item.quantity === 1;
}

export function createPaddleSandboxMonthlyPreview({ apiKey, subscriptionId, customerId, targetPriceId }: PreviewScope): PaddleQuoteProvider {
  const expected = preparePaddleSandboxMonthlyUpdate({ subscriptionId, targetPriceId });
  if (!paddleEntityId(customerId, 'ctm')) throw new PaddleSandboxUpgradeScopeError();
  const previewPath = `${expected.path}/preview` as const;
  let readStarted = false;
  let canonicalVerified = false;
  let previewStarted = false;
  return {
    source: 'paddle_preview',
    async readSubscription(id) {
      checkTransport(apiKey);
      if (id !== subscriptionId || readStarted) throw new PaddleSandboxUpgradeScopeError();
      readStarted = true;
      const data = await paddleRequest({ apiKey }, expected.path, { method: 'GET' });
      if (data.id !== subscriptionId || data.customer_id !== customerId) throw new PaddleRequestError(0);
      canonicalVerified = true;
      return data;
    },
    async previewSubscription(id, request) {
      checkTransport(apiKey);
      if (id !== subscriptionId || !canonicalVerified || previewStarted || request.method !== expected.method ||
          request.path !== previewPath || !samePreviewBody(request.body, targetPriceId)) throw new PaddleSandboxUpgradeScopeError();
      previewStarted = true;
      const data = await paddleRequest({ apiKey }, previewPath, { method: expected.method, body: JSON.stringify(expected.body) });
      if (data.customer_id !== customerId || (Object.hasOwn(data, 'id') && data.id !== subscriptionId)) {
        throw new PaddleRequestError(0);
      }
      return { environment: 'sandbox', method: expected.method, path: previewPath, data };
    },
  };
}

export async function dispatchPaddleSandboxMonthlyUpdate({ apiKey, subscriptionId, targetPriceId, grant }: DispatchOptions): Promise<PaddleSandboxUpgradeDispatch> {
  checkTransport(apiKey);
  const expected = preparePaddleSandboxMonthlyUpdate({ subscriptionId, targetPriceId });
  if (grant?.status !== 'claimed' || typeof grant.intentId !== 'string' || !intentIdPattern.test(grant.intentId) ||
      grant.subscriptionId !== subscriptionId || grant.targetPriceId !== targetPriceId || dispatchedIntents.has(grant.intentId)) {
    throw new PaddleSandboxUpgradeScopeError();
  }
  // The durable grant is claimed by the operator workflow before this call. This
  // guard also prevents resubmission of the same grant within this process.
  dispatchedIntents.add(grant.intentId);
  try {
    const data = await paddleRequest({ apiKey }, expected.path, {
      method: expected.method, body: JSON.stringify(expected.body),
    }, writeTimeoutMs);
    const [item] = Array.isArray(data.items) && data.items.length === 1 ? data.items : [];
    if (data.id === subscriptionId && paddleObject(item).quantity === 1 &&
        paddleObject(paddleObject(item).price).id === targetPriceId) return { status: 'acknowledged' };
    return { status: 'ambiguous', httpStatus: 0 };
  } catch (error) {
    const httpStatus = error instanceof PaddleRequestError ? error.status : 0;
    return { status: error instanceof PaddleRequestError && error.definiteProviderRejection ? 'rejected' : 'ambiguous', httpStatus };
  }
}

export function createPaddleSandboxMonthlyRecovery({ apiKey, subscriptionId, transactionId }: RecoveryScope) {
  if (!paddleEntityId(subscriptionId, 'sub') || (transactionId !== null && !paddleEntityId(transactionId, 'txn'))) {
    throw new PaddleSandboxUpgradeScopeError();
  }
  let subscriptionRead = false;
  let transactionRead = false;
  return {
    async readSubscription() {
      checkTransport(apiKey);
      if (subscriptionRead) throw new PaddleSandboxUpgradeScopeError();
      subscriptionRead = true;
      const data = await paddleRequest({ apiKey }, `/subscriptions/${subscriptionId}`, { method: 'GET' });
      if (data.id !== subscriptionId) throw new PaddleRequestError(0);
      return data;
    },
    async readTransaction() {
      checkTransport(apiKey);
      if (transactionRead || transactionId === null) throw new PaddleSandboxUpgradeScopeError();
      transactionRead = true;
      const data = await paddleRequest({ apiKey }, `/transactions/${transactionId}?include=adjustments`, { method: 'GET' });
      if (data.id !== transactionId || data.subscription_id !== subscriptionId) throw new PaddleRequestError(0);
      return data;
    },
  };
}
