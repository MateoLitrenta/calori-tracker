import { getPaddleSandboxConfig, paddleEntityId, paddleRequest } from '../../server/paddle/client.ts';

const [transactionId, ack] = process.argv.slice(2);
const config = getPaddleSandboxConfig();
const adjustmentKey = process.env.CALORI_PADDLE_ADJUSTMENT_KEY;
const fixtureAlias = /^calori-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}@example\.com$/;

async function refund() {
  const transaction = await paddleRequest(config, '/transactions/' + transactionId + '?include=adjustments');
  if (transaction.id !== transactionId || transaction.status !== 'completed' || transaction.origin !== 'api' ||
      transaction.collection_mode !== 'automatic' || transaction.currency_code !== 'USD' ||
      !paddleEntityId(transaction.customer_id, 'ctm') || !paddleEntityId(transaction.subscription_id, 'sub') ||
      !Array.isArray(transaction.items) || transaction.items.length !== 1 || transaction.items[0]?.quantity !== 1 ||
      !Array.isArray(transaction.payments) || !transaction.payments.some(payment => payment.status === 'captured') ||
      (transaction.adjustments != null && (!Array.isArray(transaction.adjustments) || transaction.adjustments.length !== 0))) {
    return false;
  }
  const customer = await paddleRequest(config, '/customers/' + transaction.customer_id);
  if (customer.id !== transaction.customer_id || !fixtureAlias.test(customer.email)) return false;

  const adjusted = await paddleRequest({ ...config, apiKey: adjustmentKey }, '/adjustments', {
    method: 'POST',
    body: JSON.stringify({ action: 'refund', type: 'full', transaction_id: transactionId, reason: 'Calori Sandbox lifecycle rehearsal' }),
  });
  if (adjusted.action !== 'refund' || adjusted.type !== 'full' || adjusted.transaction_id !== transactionId ||
      !['pending_approval', 'approved'].includes(adjusted.status)) return false;
  console.log('Reembolso total de Sandbox: ' + adjusted.status);
  return true;
}

if (!config || !/^pdl_sdbx_[A-Za-z0-9_]+$/.test(adjustmentKey ?? '') || adjustmentKey === config.apiKey ||
    !paddleEntityId(transactionId, 'txn') || ack !== '--ack-synthetic-full-refund') {
  console.error('Uso: node --env-file=<entorno privado> scripts/staging/refund-paddle-sandbox.mjs txn_… --ack-synthetic-full-refund');
  process.exitCode = 2;
} else {
  try {
    if (!await refund()) {
      console.error('La transacción o el ajuste no coinciden con el contrato sintético. Revisá Sandbox antes de reintentar.');
      process.exitCode = 1;
    }
  } catch {
    console.error('Paddle no confirmó el ajuste. Revisá el estado en Sandbox antes de reintentar.');
    process.exitCode = 1;
  }
}
