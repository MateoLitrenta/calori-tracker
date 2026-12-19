import { lstatSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { stdin, stdout, stderr } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { createPaddleQuoteHandler } from '../../api/commercial/quote.ts';
import { createPaddleUpgradeHandler } from '../../api/commercial/upgrade.ts';
import { authenticateAIRequest } from '../../server/aiSecurity.ts';
import { isPaddleSandboxLaboratory, paddleEntityId, paddleError, paddleObject } from '../../server/paddle/client.ts';
import {
  inPaddleLaboratory, paddleQuoteLaboratoryEnabled, paddleQuoteOrigin, sandboxUpgradePermit,
} from '../../server/paddle/quoteLaboratory.ts';
import { laboratoryQuoteDependencies } from '../../server/paddle/quoteService.ts';

const usage = 'Uso: node --env-file=<entorno local> scripts/staging/paddle-sandbox-monthly-upgrade.mjs <preview|execute-once|recover> <archivo privado de identidades>';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const intentIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const sandboxKey = /^pdl_sdbx_[A-Za-z0-9_]+$/;
const webhookSecret = /^pdl_ntfset_[!-~]{24,}$/;
const monthly = { plan: 'ultra', interval: 'month' };
const targetPriceId = 'pri_01m990atr6n35ys32efntgknrp';
const targetProductId = 'pro_01m91jh8gf275kgb2pn28fycyp';
const localSwitches = [
  'CALORI_PADDLE_QUOTE_MODE', 'CALORI_PADDLE_QUOTE_API_KEY', 'CALORI_PADDLE_UPGRADE_MODE', 'CALORI_PADDLE_UPGRADE_SUBSCRIPTION',
  'CALORI_PADDLE_UPGRADE_INTENT', 'CALORI_PADDLE_UPGRADE_WEBHOOK_SECRET', 'CALORI_PADDLE_UPGRADE_WRITE_KEY',
];
const publicAmounts = [
  'remainingTimeCreditCents', 'newProratedChargeCents', 'taxCents', 'existingCreditCents', 'dueTodayCents', 'nextChargeCents',
];
const progressStates = new Set([
  'requested', 'processing', 'pending', 'settled', 'failed', 'review_required', 'quote_changed', 'quote_expired', 'conflict', 'not_found',
]);

function readPrivateScope(file) {
  if (!isAbsolute(file)) throw new Error('Absolute private path required');
  const directory = lstatSync(dirname(file));
  const info = lstatSync(file);
  const owner = process.getuid?.();
  if (!directory.isDirectory() || !info.isFile() || directory.uid !== owner || info.uid !== owner ||
      (directory.mode & 0o777) !== 0o700 || (info.mode & 0o777) !== 0o600 || info.size > 512 * 1024) {
    throw new Error('Unsafe private input');
  }
  const fixtures = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(fixtures)) throw new Error('Invalid private scope');
  const approved = fixtures.filter(value => value?.label === 'A/G');
  const [sample] = approved;
  if (approved.length !== 1 || typeof sample.owner !== 'string' || !uuid.test(sample.owner) ||
      !paddleEntityId(sample.customer, 'ctm') || !Array.isArray(sample.subscriptions) || sample.subscriptions.length !== 1 ||
      !paddleEntityId(sample.subscriptions[0], 'sub')) throw new Error('Invalid private scope');
  return { ownerId: sample.owner, customerId: sample.customer, subscriptionId: sample.subscriptions[0] };
}

async function terminalQuestion(prompt, hidden = false) {
  const output = hidden ? new Writable({ write(_chunk, _encoding, done) { done(); } }) : stdout;
  const terminal = createInterface({ input: stdin, output, terminal: true, historySize: 0 });
  const controller = new AbortController();
  const stop = () => controller.abort();
  terminal.once('SIGINT', stop);
  terminal.once('close', stop);
  try {
    if (hidden) stdout.write(prompt);
    return await terminal.question(hidden ? '' : prompt, { signal: controller.signal });
  } finally {
    terminal.close();
    if (hidden) stdout.write('\n');
  }
}

const terminal = {
  interactive: () => stdin.isTTY && stdout.isTTY && stderr.isTTY,
  question: terminalQuestion,
  report: value => stdout.write(JSON.stringify(value) + '\n'),
};

async function privateValue(io, prompt, pattern) {
  const answer = (await io.question(prompt, true)).trim();
  if (!pattern.test(answer)) throw new Error('Invalid private input');
  return answer;
}

function createMonthlyHandlers(scope) {
  const dependencies = {
    ...laboratoryQuoteDependencies,
    async authenticate(request) {
      const ownerId = await authenticateAIRequest(request);
      if (ownerId !== scope.ownerId) throw paddleError('unauthorized', 401);
      return ownerId;
    },
    provider(binding, now) {
      const source = binding?.source;
      const historical = binding?.historical;
      const target = binding?.target;
      if (binding?.environment !== 'sandbox' || binding.ownerId !== scope.ownerId ||
          binding.customerId !== scope.customerId || binding.subscriptionId !== scope.subscriptionId ||
          source?.internalPriceId !== 'pro-month-usd-v1' || source.plan !== 'pro' || source.interval !== 'month' || source.amountCents !== 399 ||
          historical?.internalPriceId !== source.internalPriceId || historical.priceId !== source.priceId ||
          target?.internalPriceId !== 'ultra-month-usd-v2' || target.plan !== 'ultra' || target.interval !== 'month' ||
          target.priceId !== targetPriceId || target.productId !== targetProductId || target.amountCents !== 999) {
        throw paddleError('paddle_quote_unavailable', 503);
      }
      return laboratoryQuoteDependencies.provider(binding, now);
    },
  };
  return {
    quote: createPaddleQuoteHandler({ ...dependencies, enabled: paddleQuoteLaboratoryEnabled }),
    upgrade: createPaddleUpgradeHandler({
      ...dependencies, enabled: () => !!sandboxUpgradePermit(), outcome: () => null,
      deliver: async () => { throw new Error('Simulated receipt unavailable in this flow'); },
    }),
  };
}

function handle(handler, token, path, method, { body, intentId } = {}) {
  const headers = new Headers({ Origin: paddleQuoteOrigin, Authorization: 'Bearer ' + token });
  if (body) headers.set('Content-Type', 'application/json');
  if (intentId) headers.set('Idempotency-Key', intentId);
  const request = new Request(paddleQuoteOrigin + path, { method, headers, body: body && JSON.stringify(body) });
  return inPaddleLaboratory(() => handler.fetch(request));
}

function safeDate(value) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}

function safeMonthlyQuote(response, body) {
  const quote = paddleObject(body);
  if (!response.ok || quote.status !== 'preview' || quote.source !== 'paddle_preview' || quote.transition !== 'upgrade' ||
      quote.currency !== 'USD' || typeof quote.quoteToken !== 'string') return null;
  const money = paddleObject(quote.money);
  const moneyCents = Object.fromEntries(publicAmounts.map(name => [name, money[name]]));
  if (!Object.values(moneyCents).every(amount => Number.isSafeInteger(amount) && amount >= 0)) return null;
  const expiresAt = safeDate(quote.expiresAt);
  const renewsAt = safeDate(quote.renewsAt);
  const startsAt = safeDate(quote.billingCycle?.startsAt);
  const endsAt = safeDate(quote.billingCycle?.endsAt);
  if (!expiresAt || !renewsAt || !startsAt || !endsAt) return null;
  return {
    token: quote.quoteToken,
    report: { case: 'A/G', stage: 'preview', status: 'preview', currency: 'USD', moneyCents, expiresAt, renewsAt,
      billingCycle: { startsAt, endsAt } },
  };
}

function progress(response, data, intentId, mode) {
  const value = paddleObject(data);
  const status = value.intentId !== undefined && value.intentId !== intentId ? 'unavailable' :
    progressStates.has(value.status) ? value.status : 'unavailable';
  return { case: 'A/G', stage: mode, intentId, status, httpStatus: response.status };
}

async function readIntent(handler, token, intentId, stage, io) {
  const response = await handle(handler, token, '/api/commercial/upgrade?intentId=' + intentId, 'GET');
  const data = paddleObject(await response.json());
  const report = progress(response, data, intentId, stage);
  io.report(report);
  return { report, matches: data.intentId === intentId, ok: response.ok };
}

export async function runPaddleSandboxMonthlyUpgrade(args, io = terminal) {
  const [mode, file] = args;
  if (args.length !== 2 || !['preview', 'execute-once', 'recover'].includes(mode)) throw new Error('Invalid arguments');
  if (!io.interactive() || !isPaddleSandboxLaboratory() || process.env.CALORI_PADDLE_LAB_LOCAL_SUPABASE_URL !== 'http://127.0.0.1:56321' ||
      process.env.CALORI_PADDLE_SANDBOX_SALES !== 'false' || !process.env.SUPABASE_AI_SECRET_KEY ||
      localSwitches.some(name => process.env[name] !== undefined)) throw new Error('Private local laboratory required');
  const scope = readPrivateScope(file);
  const handlers = createMonthlyHandlers(scope);
  const token = await privateValue(io, 'JWT efímero de la sesión sintética local (entrada oculta): ',
    /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  const readKey = await privateValue(io, 'Clave temporal Paddle Sandbox subscription.read (entrada oculta): ', sandboxKey);

  try {
    process.env.CALORI_PADDLE_QUOTE_MODE = 'sandbox_preview';
    process.env.CALORI_PADDLE_QUOTE_API_KEY = readKey;
    let intentId;
    if (mode !== 'preview') {
      intentId = (await io.question(mode === 'execute-once'
        ? 'UUID v4 local de la intención aprobada y configurada en el runner de webhook: '
        : 'ID local de la intención a consultar: ')).trim();
      if (!intentIdPattern.test(intentId)) throw new Error('Invalid private intent');
      const secret = await privateValue(io, 'Secreto del destino Paddle Sandbox autorizado (entrada oculta): ', webhookSecret);
      process.env.CALORI_PADDLE_UPGRADE_MODE = 'sandbox_once';
      process.env.CALORI_PADDLE_UPGRADE_INTENT = intentId;
      process.env.CALORI_PADDLE_UPGRADE_SUBSCRIPTION = scope.subscriptionId;
      process.env.CALORI_PADDLE_UPGRADE_WEBHOOK_SECRET = secret;
    }

    if (mode === 'recover') {
      const evidence = await readIntent(handlers.upgrade, token, intentId, mode, io);
      return evidence.ok && evidence.matches ? 0 : 1;
    }
    if (mode === 'execute-once') {
      const evidence = await readIntent(handlers.upgrade, token, intentId, 'before', io);
      if (!evidence.matches || evidence.report.httpStatus !== 404 || evidence.report.status !== 'not_found') return 1;
    }

    const response = await handle(handlers.quote, token, '/api/commercial/quote', 'POST', { body: monthly });
    const quote = safeMonthlyQuote(response, await response.json());
    if (!quote) {
      io.report({ case: 'A/G', stage: 'preview', status: 'unavailable', httpStatus: response.status });
      return 1;
    }
    io.report(quote.report);
    if (mode === 'preview') return 0;

    const phrase = 'CONFIRMO A/G USD ' + (quote.report.moneyCents.dueTodayCents / 100).toFixed(2);
    if (await io.question('Escribí exactamente "' + phrase + '" para confirmar en Sandbox: ') !== phrase) {
      io.report({ case: 'A/G', stage: mode, status: 'cancelled' });
      return 0;
    }
    const writeKey = await privateValue(io, 'Clave temporal Paddle Sandbox subscription.write (entrada oculta): ', sandboxKey);
    if (writeKey === readKey) throw new Error('Separate Paddle keys required');
    process.env.CALORI_PADDLE_UPGRADE_WRITE_KEY = writeKey;
    // Print the local reference before entering the one handler that can reserve and dispatch.
    io.report({ case: 'A/G', stage: mode, status: 'revalidating', intentId });
    let upgrade;
    try {
      upgrade = await handle(handlers.upgrade, token, '/api/commercial/upgrade', 'POST',
        { body: { ...monthly, quoteToken: quote.token }, intentId });
    } finally {
      delete process.env.CALORI_PADDLE_UPGRADE_WRITE_KEY;
    }
    io.report(progress(upgrade, await upgrade.json(), intentId, mode));
    const evidence = await readIntent(handlers.upgrade, token, intentId, 'after', io);
    return upgrade.ok && evidence.ok && evidence.matches ? 0 : 1;
  } finally {
    for (const name of localSwitches) delete process.env[name];
  }
}

if (import.meta.main) {
  try {
    process.exitCode = await runPaddleSandboxMonthlyUpgrade(process.argv.slice(2));
  } catch {
    stderr.write('Ensayo detenido. Revisá el entorno privado y el estado de la intención local antes de continuar.\n' + usage + '\n');
    process.exitCode = 2;
  }
}
