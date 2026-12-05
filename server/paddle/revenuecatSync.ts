import { isPaddleSandboxLaboratory, paddleEntityId, paddleObject, paddleRpc } from './client.ts';

const receipts = 'https://api.revenuecat.com/v1/receipts';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
type ReceiptOutcome = 'synced' | 'temporary_error' | 'provider_rejected' | 'invalid_response';
type SyncStatus = 'empty' | 'synced' | 'retry' | 'stale';
interface PaddleReceipt {
  subscriptionId: string;
  appUserId: string;
  priceId: string;
}

function isRevenueCatPaddleKey(value: unknown): value is string {
  return typeof value === 'string' && /^pdl_[A-Za-z0-9_.-]+$/.test(value) && !/^pdl_(sdbx|live|ntfset)_/i.test(value);
}

export function getRevenueCatPaddleKey() {
  const key = process.env.CALORI_REVENUECAT_PADDLE_SDK_KEY;
  return isPaddleSandboxLaboratory() && process.env.CALORI_REVENUECAT_PADDLE_SANDBOX_ACK === 'synthetic-only' &&
    isRevenueCatPaddleKey(key) ? key : null;
}

async function postReceipt(key: string, receipt: PaddleReceipt, request: typeof fetch): Promise<ReceiptOutcome> {
  let response: Response;
  try {
    response = await request(receipts, {
      method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/json', 'X-Platform': 'paddle', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ app_user_id: receipt.appUserId, fetch_token: receipt.subscriptionId }),
    });
  } catch {
    return 'temporary_error';
  }

  if (response.status !== 200) {
    await response.body?.cancel().catch(() => undefined);
    return response.status === 408 || response.status === 429 || response.status >= 500
      ? 'temporary_error' : 'provider_rejected';
  }
  try {
    // Customer Info can include authenticated portal links. Only these fields are used.
    const subscriber = paddleObject(paddleObject(await response.json()).subscriber);
    const subscription = paddleObject(paddleObject(subscriber.subscriptions)[receipt.priceId]);
    return subscriber.original_app_user_id === receipt.appUserId && subscription.store === 'paddle' &&
      subscription.is_sandbox === true ? 'synced' : 'invalid_response';
  } catch {
    return 'invalid_response';
  }
}

export async function syncRevenueCatPaddleSubscription(
  key: string, subscriptionId?: string, rpc = paddleRpc, request = fetch,
): Promise<SyncStatus> {
  if (!isRevenueCatPaddleKey(key) || (subscriptionId !== undefined && !paddleEntityId(subscriptionId, 'sub'))) {
    throw new Error('Invalid RevenueCat Sandbox configuration');
  }
  const job = paddleObject(await rpc('claim_revenuecat_paddle_sync', { p_subscription_id: subscriptionId ?? null }));
  if (job.status === 'empty') return 'empty';
  if (job.status !== 'claimed' || job.environment !== 'sandbox' ||
    !paddleEntityId(job.subscriptionId, 'sub') || (subscriptionId && job.subscriptionId !== subscriptionId) ||
    !paddleEntityId(job.priceId, 'pri') || typeof job.appUserId !== 'string' || !uuid.test(job.appUserId) ||
    typeof job.leaseToken !== 'string' || !uuid.test(job.leaseToken)) {
    throw new Error('Invalid RevenueCat Sandbox job');
  }
  const outcome = await postReceipt(key, {
    subscriptionId: job.subscriptionId, appUserId: job.appUserId, priceId: job.priceId,
  }, request);
  const settled = paddleObject(await rpc('settle_revenuecat_paddle_sync', {
    p_subscription_id: job.subscriptionId, p_lease_token: job.leaseToken, p_outcome: outcome,
  }));
  if (settled.status === 'synced' || settled.status === 'retry' || settled.status === 'stale') return settled.status;
  throw new Error('Invalid RevenueCat Sandbox settlement');
}
