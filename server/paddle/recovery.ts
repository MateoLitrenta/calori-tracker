import { paddleEntityId, paddleObject } from './client.ts';
import { reconcilePaddleEvent } from './webhooks.ts';

type Entity = Record<string, unknown>;
type Notification = Parameters<typeof reconcilePaddleEvent>[0];
type Read = (path: string) => Promise<Entity>;
type Rpc = (name: string, params: Entity) => Promise<unknown>;

// An operator selects one signed event already recorded by the webhook. Its
// identity comes from the inbox and its settlement comes from Paddle now.
export async function recoverRecordedPaddleEvent(eventId: string, read: Read, rpc: Rpc) {
  if (!paddleEntityId(eventId, 'evt')) return 'ineligible';
  const event = paddleObject(await rpc('get_paddle_recovery_event', { p_event_id: eventId }));
  if (event.status !== 'eligible') return event.status === 'duplicate' ? 'duplicate' : 'ineligible';
  const { eventType, entityId, occurredAt, outcome } = event;
  const pending = outcome === 'pending';
  if (pending && eventType !== 'transaction.completed') return 'ineligible';
  if (typeof occurredAt !== 'string' || !Number.isFinite(Date.parse(occurredAt))) return 'ineligible';

  let notification: Notification;
  if (eventType === 'transaction.completed' && paddleEntityId(entityId, 'txn')) {
    notification = { id: eventId, type: eventType, entityId, occurredAt, source: 'transaction', reconcile: true };
  } else if ((eventType === 'adjustment.updated' || eventType === 'adjustment.created') &&
             paddleEntityId(entityId, 'adj')) {
    const adjustment = await read(`/adjustments/${entityId}`);
    if (adjustment.id !== entityId || !paddleEntityId(adjustment.transaction_id, 'txn')) return 'retry';
    notification = { id: eventId, type: eventType, entityId, occurredAt, source: 'adjustment', reconcile: true,
      transactionId: adjustment.transaction_id };
  } else {
    return 'ineligible';
  }

  const snapshot = await reconcilePaddleEvent(notification, read);
  if (notification.source === 'transaction') {
    if (snapshot.transactionOrigin !== 'subscription_recurring') return 'ineligible';
    if (pending && snapshot.paymentState !== 'credited') return 'ineligible';
    if (snapshot.paymentState !== 'paid' && snapshot.paymentState !== 'credited') return 'ineligible';
  } else if (snapshot.paymentState !== 'revoked') {
    return 'ineligible';
  }
  const { status } = paddleObject(await rpc('recover_paddle_event', { p_event_id: eventId, p_snapshot: snapshot }));
  if (status === 'applied' || status === 'duplicate' || status === 'ineligible' || status === 'ignored') return status;
  return 'retry';
}
