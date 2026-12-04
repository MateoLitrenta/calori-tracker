import {
  paddleEntityId, paddleError, paddleList, paddleObject, paddleRequest, PaddleRequestError, paddleRpc,
  type PaddleSandboxConfig,
} from './client.ts';

const opaqueId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Purchase = { plan: 'pro' | 'ultra'; interval: 'month' | 'year' };

interface CheckoutPrice {
  productId: string;
  priceId: string;
  amountCents: number;
  currency: 'USD';
  interval: Purchase['interval'];
}

function matchesPrice(value: unknown, price: CheckoutPrice) {
  const candidate = paddleObject(value);
  const billing = paddleObject(candidate.billing_cycle);
  const amount = paddleObject(candidate.unit_price);
  return candidate.id === price.priceId && candidate.product_id === price.productId &&
    billing.interval === price.interval && billing.frequency === 1 &&
    amount.amount === String(price.amountCents) && amount.currency_code === price.currency &&
    candidate.trial_period === null && Array.isArray(candidate.unit_price_overrides) &&
    candidate.unit_price_overrides.length === 0;
}

function matchOpening(value: Record<string, unknown>, price: CheckoutPrice, customerId: string) {
  const items = value.items;
  if (!Array.isArray(items) || items.length !== 1) return false;
  const item = paddleObject(items[0]);
  return value.customer_id === customerId && value.collection_mode === 'automatic' &&
    value.currency_code === price.currency && value.discount_id === null && value.subscription_id === null &&
    item.quantity === 1 && matchesPrice(item.price, price);
}

async function findOrCreateCustomer(config: PaddleSandboxConfig, appUserId: string) {
  // Paddle gets only a deterministic synthetic alias. Auth emails stay in Calori.
  const email = 'calori-' + appUserId + '@example.com';
  const found = await paddleList(config, '/customers?' + new URLSearchParams({ email }));
  const customer = found.length === 0
    ? await paddleRequest(config, '/customers', {
      method: 'POST', body: JSON.stringify({ email, marketing_consent: false }),
    })
    : found.length === 1 ? found[0] : {};
  if (!paddleEntityId(customer.id, 'ctm') || customer.email !== email || customer.status !== 'active') {
    throw paddleError('paddle_unavailable', 503);
  }
  return customer.id;
}

export async function openPaddleCheckout(config: PaddleSandboxConfig, userId: string, purchase: Purchase) {
  if (!config.salesEnabled) throw paddleError('paddle_unavailable', 503);
  const reservation = paddleObject(await paddleRpc('reserve_paddle_checkout', {
    p_user_id: userId, p_plan: purchase.plan, p_interval: purchase.interval, p_market: config.market,
  }));
  if (reservation.status === 'subscription_exists') throw paddleError('paddle_subscription_exists', 409);
  if (reservation.status === 'busy') throw paddleError('paddle_checkout_pending', 409);
  const { checkoutId, appUserId, productId, priceId, currency, amountCents, market, interval } = reservation;
  if ((reservation.status !== 'reserved' && reservation.status !== 'resume') ||
    typeof checkoutId !== 'string' || !opaqueId.test(checkoutId) ||
    typeof appUserId !== 'string' || !opaqueId.test(appUserId)) throw paddleError('paddle_unavailable', 503);

  let postingTransaction = false;
  try {
    if (!paddleEntityId(productId, 'pro') || !paddleEntityId(priceId, 'pri') || currency !== 'USD' ||
      typeof amountCents !== 'number' || !Number.isSafeInteger(amountCents) || amountCents <= 0 ||
      market !== config.market || interval !== purchase.interval) throw paddleError('paddle_unavailable', 503);
    const price = { productId, priceId, amountCents, currency, interval: purchase.interval } satisfies CheckoutPrice;

    const external = await paddleRequest(config, '/prices/' + priceId);
    if (external.status !== 'active' || !matchesPrice(external, price)) throw paddleError('paddle_unavailable', 503);

    const { customerId: boundCustomer, transactionId } = reservation;
    if (reservation.status === 'resume') {
      if (!paddleEntityId(boundCustomer, 'ctm') || !paddleEntityId(transactionId, 'txn')) {
        throw paddleError('paddle_unavailable', 503);
      }
      const existing = await paddleRequest(config, '/transactions/' + transactionId);
      if (existing.id !== transactionId || !matchOpening(existing, price, boundCustomer) ||
        (existing.status !== 'draft' && existing.status !== 'ready')) throw paddleError('paddle_checkout_pending', 409);
      return { transactionId, clientToken: config.clientToken, environment: 'sandbox' as const };
    }

    const customerId = paddleEntityId(boundCustomer, 'ctm') ? boundCustomer : await findOrCreateCustomer(config, appUserId);
    if (await paddleRpc('bind_paddle_customer', { p_checkout_id: checkoutId, p_customer_id: customerId }) !== true) {
      throw paddleError('paddle_unavailable', 503);
    }
    const body = JSON.stringify({
      items: [{ price_id: priceId, quantity: 1 }], customer_id: customerId, collection_mode: 'automatic',
      currency_code: currency, custom_data: { calori_checkout_id: checkoutId },
    });
    // Paddle does not provide a guaranteed idempotency key for this endpoint.
    // Hold the reservation until the outcome is known before opening another checkout.
    postingTransaction = true;
    const transaction = await paddleRequest(config, '/transactions', { method: 'POST', body });
    if (!paddleEntityId(transaction.id, 'txn') || !matchOpening(transaction, price, customerId) ||
      (transaction.status !== 'draft' && transaction.status !== 'ready')) throw paddleError('paddle_unavailable', 503);
    if (await paddleRpc('attach_paddle_checkout', {
      p_checkout_id: checkoutId, p_customer_id: customerId, p_transaction_id: transaction.id,
    }) !== true) throw paddleError('paddle_unavailable', 503);
    return { transactionId: transaction.id, clientToken: config.clientToken, environment: 'sandbox' as const };
  } catch (error) {
    if (reservation.status === 'reserved' && (!postingTransaction ||
      error instanceof PaddleRequestError && error.definiteProviderRejection)) {
      await paddleRpc('release_paddle_checkout', { p_checkout_id: checkoutId }).catch(() => null);
    }
    throw error;
  }
}
