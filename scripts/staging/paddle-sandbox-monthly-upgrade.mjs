import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { stdin, stdout, stderr } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { getCommercialStatus } from '../../server/commercial.ts';
import { isPaddleSandboxLaboratory, paddleEntityId, paddleObject, paddleRpc } from '../../server/paddle/client.ts';
import { createSandboxMonthlyUpgrade, sandboxMonthlyTargetPrice } from '../../server/paddle/sandboxMonthlyUpgrade.ts';
import {
  createPaddleSandboxMonthlyPreview, createPaddleSandboxMonthlyRecovery, dispatchPaddleSandboxMonthlyUpdate,
} from '../../server/paddle/sandboxMonthlyUpgradeTransport.ts';
import { reviewPaddleSandboxMonthlySettlement } from '../../server/paddle/sandboxMonthlySettlement.ts';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const sandboxKey = /^pdl_sdbx_apikey_[a-zA-Z0-9_]+$/;
const usage = 'Uso: node --env-file=<entorno local> scripts/staging/paddle-sandbox-monthly-upgrade.mjs <preview|execute-once|recover> <archivo privado de identidades>';

function readPrivate(file) {
  if (!isAbsolute(file)) throw new Error('Expected an absolute private path');
  const directory = lstatSync(dirname(file)), info = lstatSync(file);
  const owner = process.getuid?.();
  if (!directory.isDirectory() || !info.isFile() || directory.uid !== owner || info.uid !== owner ||
      (directory.mode & 0o777) !== 0o700 || (info.mode & 0o777) !== 0o600 || info.size > 512 * 1024) {
    throw new Error('Unsafe private input');
  }
  return JSON.parse(readFileSync(file, 'utf8'));
}

async function question(prompt, hidden = false) {
  const output = hidden ? new Writable({ write(_chunk, _encoding, done) { done(); } }) : stdout;
  const terminal = createInterface({ input: stdin, output, terminal: true, historySize: 0 });
  const controller = new AbortController();
  const stop = () => controller.abort();
  terminal.once('SIGINT', stop);
  terminal.once('close', stop);
  try {
    if (hidden) stdout.write(prompt);
    return (await terminal.question(hidden ? '' : prompt, { signal: controller.signal })).trim();
  } finally {
    terminal.close();
    if (hidden) stdout.write('\n');
  }
}

async function privateSandboxKey(permissions) {
  const key = await question(`Clave temporal de Paddle Sandbox (${permissions}, entrada oculta): `, true);
  if (!sandboxKey.test(key)) throw new Error('A Sandbox API key is required');
  return key;
}

function getScope(fixtures) {
  if (!Array.isArray(fixtures)) throw new Error('Invalid private scope');
  const approved = fixtures.filter(value => value?.label === 'A/G');
  const sample = approved[0];
  if (approved.length !== 1 || !uuid.test(sample.owner) || !paddleEntityId(sample.customer, 'ctm') ||
      !Array.isArray(sample.subscriptions) || sample.subscriptions.length !== 1 ||
      !paddleEntityId(sample.subscriptions[0], 'sub')) throw new Error('Invalid private scope');
  return { ownerId: sample.owner, customerId: sample.customer, subscriptionId: sample.subscriptions[0] };
}

async function recover(scope, evidenceDirectory) {
  const intentId = await question('ID local de la intención a revisar: ');
  if (!uuid.test(intentId)) throw new Error('Invalid intent');
  const row = paddleObject(await paddleRpc('read_paddle_sandbox_monthly_upgrade', {
    p_user_id: scope.ownerId, p_intent_id: intentId,
  }));
  const terms = paddleObject(row.terms);
  if (!['dispatching', 'acknowledged', 'ambiguous', 'rejected'].includes(row.status) ||
      row.intentId !== intentId || typeof row.dispatchedAt !== 'string' ||
      terms.source !== 'paddle_preview' || terms.subscriptionId !== scope.subscriptionId ||
      terms.customerId !== scope.customerId || terms.targetPriceId !== sandboxMonthlyTargetPrice) {
    throw new Error('No compatible real intent');
  }
  const transactionId = (await question('ID de transacción real ya identificado en Paddle, o Enter para omitir: ', true)) || null;
  if (transactionId !== null && !paddleEntityId(transactionId, 'txn')) throw new Error('Invalid confirmed transaction reference');
  const apiKey = await privateSandboxKey(transactionId ? 'subscription.read y transaction.read' : 'subscription.read');
  const transport = createPaddleSandboxMonthlyRecovery({ apiKey, subscriptionId: scope.subscriptionId, transactionId });
  const subscription = await transport.readSubscription();
  const transaction = transactionId ? await transport.readTransaction() : null;
  const notificationPath = await question('Archivo privado de notificación firmada, o Enter para omitir: ');
  let notification;
  if (notificationPath) {
    const delivery = readPrivate(notificationPath);
    notification = {
      raw: delivery?.raw, signature: delivery?.signature, receivedAtMs: delivery?.receivedAtMs,
      secret: await question('Secreto de firma Sandbox (entrada oculta): ', true),
    };
  }
  const result = reviewPaddleSandboxMonthlySettlement(terms, subscription, transaction, {
    transactionId, dispatchedAt: row.dispatchedAt, notification,
  });
  writeFileSync(join(evidenceDirectory, `monthly-upgrade-review-${intentId}-${Date.now()}.json`),
    JSON.stringify({ intentId, reportedDispatch: row.status, ...result }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify(result));
}

async function main(args) {
  const [mode, scopePath] = args;
  if (args.length !== 2 || !['preview', 'execute-once', 'recover'].includes(mode)) throw new Error('Invalid arguments');
  if (!stdin.isTTY || !stdout.isTTY || !stderr.isTTY || !isPaddleSandboxLaboratory() ||
      process.env.CALORI_PADDLE_SANDBOX_SALES !== 'false' || !process.env.SUPABASE_AI_SECRET_KEY) {
    throw new Error('Local laboratory and interactive terminal required');
  }
  const scope = getScope(readPrivate(scopePath));
  if (mode === 'recover') return recover(scope, dirname(scopePath));
  const readKey = await privateSandboxKey('subscription.read');
  const service = createSandboxMonthlyUpgrade(scope, {
    rpc: paddleRpc, status: getCommercialStatus, now: Date.now,
    provider: () => createPaddleSandboxMonthlyPreview({
      apiKey: readKey, subscriptionId: scope.subscriptionId, customerId: scope.customerId,
      targetPriceId: sandboxMonthlyTargetPrice,
    }),
  });
  const quote = await service.quote();
  if (quote.status !== 'preview') {
    console.log(JSON.stringify(quote));
    process.exitCode = 1;
    return;
  }
  console.log(JSON.stringify({
    source: quote.source, case: 'A/G', currency: 'USD', moneyCents: quote.money,
    renewsAt: quote.renewsAt, expiresAt: quote.expiresAt,
  }, null, 2));
  if (mode !== 'execute-once') return;
  const phrase = `CONFIRMO A/G USD ${(quote.money.dueTodayCents / 100).toFixed(2)}`;
  const answer = await question(`Para autorizar ese importe en Sandbox, escribí "${phrase}": `);
  if (answer !== phrase) {
    console.log('Operación cancelada antes de reservar la intención.');
    return;
  }
  const writeKey = await privateSandboxKey('subscription.write');
  const intentId = randomUUID();
  console.log(JSON.stringify({ intentId, stage: 'revalidando' }));
  const result = await service.confirm(quote.quoteToken, intentId, grant => dispatchPaddleSandboxMonthlyUpdate({
    apiKey: writeKey, subscriptionId: scope.subscriptionId, targetPriceId: sandboxMonthlyTargetPrice, grant,
  }));
  console.log(JSON.stringify(result));
  if (result.status === 'quote_expired' || result.status === 'quote_changed') {
    console.log('Se requiere una nueva cotización y aceptación.');
  } else if (result.status === 'claim_unconfirmed' || result.status === 'ambiguous' || result.journaled === false) {
    console.log('Conservá el ID local para revisar la intención. No repitas el envío.');
  }
}

try {
  await main(process.argv.slice(2));
} catch {
  console.error('Ensayo detenido. Revisá el alcance local y el estado de la intención antes de continuar.');
  console.error(usage);
  process.exitCode = 2;
}
