import { paddleEntityId, paddleError, paddleObject, paddleRequest, paddleRpc, sandboxPortalOrigin, type PaddleSandboxConfig } from './client.ts';

export function readPaddleCustomer(userId: string) {
  return paddleRpc('get_paddle_customer', { p_user_id: userId }).then(paddleObject);
}

export async function openPaddlePortal(config: PaddleSandboxConfig, userId: string) {
  const { customerId, subscriptionId } = await readPaddleCustomer(userId);
  if (!paddleEntityId(customerId, 'ctm')) throw paddleError('paddle_portal_unavailable', 404);
  const session = await paddleRequest(config, '/customers/' + customerId + '/portal-sessions', {
    method: 'POST',
    body: JSON.stringify({ subscription_ids: paddleEntityId(subscriptionId, 'sub') ? [subscriptionId] : [] }),
  });
  if (session.customer_id !== customerId) throw paddleError('paddle_portal_unavailable', 503);
  const { overview } = paddleObject(paddleObject(session.urls).general);
  const url = typeof overview === 'string' ? new URL(overview) : null;
  if (!url || url.origin !== sandboxPortalOrigin || url.username || url.password || url.hash) {
    throw paddleError('paddle_portal_unavailable', 503);
  }
  return { url: url.href };
}
