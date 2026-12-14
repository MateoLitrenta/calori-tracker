import { pathToFileURL } from 'node:url';
import { paddleEntityId, paddleRpc } from '../../server/paddle/client.ts';
import { getPaddleReportConfig, readPaddleReportProvider } from '../../server/paddle/reportProvider.ts';
import { buildPaddleReconciliationReport, validatePaddleReportWindow } from '../../server/paddle/reconciliationReport.ts';

const usage = 'Uso: node --env-file=<archivo privado> scripts/staging/report-paddle-sandbox.mjs <uuid-local> <desde-UTC> <hasta-UTC> --ack-local-sandbox';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const entity = (id) => ['txn', 'sub', 'adj'].some(prefix => paddleEntityId(id, prefix));

export async function runPaddleSandboxReport(args, { rpc = paddleRpc, read = readPaddleReportProvider } = {}) {
  const [owner, from, to, ack] = args;
  if (args.length !== 4 || !uuid.test(owner) || ack !== '--ack-local-sandbox') throw new Error('Invalid report arguments');
  const scope = validatePaddleReportWindow({ from, to });
  if (Date.parse(scope.to) > Date.now()) throw new Error('The report window has not ended');
  const config = getPaddleReportConfig();
  if (!config || !process.env.SUPABASE_AI_SECRET_KEY) throw new Error('Sandbox reporting is unavailable');

  const snapshot = async (ids) => {
    // PostgREST invokes this fixed STABLE function in a read-only transaction.
    const result = await rpc('read_paddle_report_snapshot', {
      p_user_id: owner, p_from: scope.from, p_to: scope.to, p_entity_ids: ids,
    });
    if (result?.account?.userId !== owner.toLowerCase() || !paddleEntityId(result.account.customerId, 'ctm')) {
      throw new Error('A bound synthetic Sandbox account is required');
    }
    return result;
  };
  const before = await snapshot([]);
  const customerId = before.account.customerId;
  const provider = await read(config, customerId, scope.from, scope.to, {
    transactionIds: [...new Set([...before.payments, ...before.checkouts].map(row => row.transactionId))],
    subscriptionIds: [...new Set([...before.subscriptions, ...before.coverages].map(row => row.subscriptionId))],
  });
  const ids = new Set();
  for (const transaction of provider.transactions) {
    if (transaction.customer_id !== customerId) continue;
    if (entity(transaction.id)) ids.add(transaction.id);
    for (const adj of Array.isArray(transaction.adjustments) ? transaction.adjustments : []) {
      if (entity(adj?.id) && adj.customer_id === customerId && adj.transaction_id === transaction.id) ids.add(adj.id);
    }
  }
  for (const subscription of provider.subscriptions) {
    if (subscription.customer_id === customerId && entity(subscription.id)) ids.add(subscription.id);
  }
  for (const event of provider.events) {
    if (event.data?.customer_id === customerId && entity(event.data.id)) ids.add(event.data.id);
  }
  const truncated = ids.size > 600;
  const after = await snapshot([...ids].sort().slice(0, 600));
  const { events: _originalEvents, ...originalBindings } = before;
  const { events: _currentEvents, ...currentBindings } = after;
  if (after.account.customerId !== customerId || after.account.appUserId !== before.account.appUserId) {
    throw new Error('Sandbox reporting account changed');
  }
  // Abort a comparison across changes to the ledger. Events can arrive while
  // reading Paddle and are taken from the newer snapshot.
  if (JSON.stringify(originalBindings) !== JSON.stringify(currentBindings)) throw new Error('Local ledger changed during report');
  return buildPaddleReconciliationReport(after, { ...provider, complete: provider.complete && !truncated }, scope);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const report = await runPaddleSandboxReport(process.argv.slice(2));
    console.log(JSON.stringify(report, null, 2));
    // A partial report may contain evidence, but cannot certify consistency.
    if (!report.complete) process.exitCode = 1;
  } catch {
    console.error('No se pudo generar el informe local de Paddle Sandbox. Revisá el alcance, la configuración y el estado del laboratorio.');
    console.error(usage);
    process.exitCode = 2;
  }
}
