import { constants, readFileSync, openSync, fstatSync, closeSync, writeSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { outsideGit } from './target.mjs';

// Disable debug streams before Playwright loads so it cannot print authenticated URLs.
delete process.env.DEBUG;
delete process.env.PWDEBUG;

function stopWithSanitizedError() {
  writeSync(process.stderr.fd, 'Error inesperado en la prueba del portal de Paddle Sandbox.\n');
  process.exit(1);
}

process.on('unhandledRejection', stopWithSanitizedError);
process.on('uncaughtException', stopWithSanitizedError);

const app = 'http://127.0.0.1:4230';
const supabase = 'http://127.0.0.1:54321';
const portalOrigin = 'https://sandbox-customer-portal.paddle.com';
const [account = 'a', mode = 'inspect'] = process.argv.slice(2);
const modes = ['inspect', 'visible', 'cancel-at-period-end'];
const cases = {
  a: { product: 'Pro', period: 'month' },
  b: { product: 'Pro', period: 'year' },
  c: { product: 'Ultra', period: 'month' },
  d: { product: 'Ultra', period: 'year' },
};
const active = /^(active|activa|activo)$/i;
const cancel = /^(cancel (?:my )?subscription|cancelar (?:mi |la )?suscripción)$/i;
const manage = /^(manage (?:my )?subscription|gestionar (?:mi |la )?suscripción)$/i;
const confirm = /^(confirm cancellation|confirmar cancelación|confirmar la cancelación|yes,? cancel(?: my subscription)?|sí,? cancelar(?: mi suscripción)?|continue with cancellation|continuar con la cancelación)$/i;
const endOfPeriod = /(?:at|until|through) the end of (?:your |the )?(?:current |paid )?(?:billing |subscription )?period|access until|next billing date|expir(?:e|es|ation) on|al (?:final|finalizar) (?:de |el )?(?:tu |del |el )?per[ií]odo|acceso hasta|termina(?:rá)? el|cancelará el|fin (?:del|de tu) per[ií]odo|próxima fecha de facturación/i;
const scheduled = /(?:scheduled to cancel|scheduled cancellation|will be cancelled on|will be canceled on|your subscription has been canceled|resubscribe|resume subscription|cancelaci[oó]n (?:programada|confirmada)|(?:se )?cancelar[aá] el|se ha cancelado tu suscripci[oó]n|reactivar (?:tu |la )?suscripci[oó]n|reanudar suscripci[oó]n)/i;

function credentials() {
  const path = outsideGit(process.env.CALORI_PADDLE_ACCOUNTS_FILE ?? '');
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || (typeof process.getuid === 'function' && stat.uid !== process.getuid()) || (stat.mode & 0o077) || stat.size > 4096) throw new Error();
    const password = JSON.parse(readFileSync(fd, 'utf8'))[account];
    if (!/^[a-f0-9]{48}$/.test(password)) throw new Error();
    return password;
  } finally {
    closeSync(fd);
  }
}

function visibleAction(root, name) {
  return root.getByRole('button', { name }).or(root.getByRole('link', { name })).filter({ visible: true });
}

function exactOrigin(page) {
  if (new URL(page.url()).origin !== portalOrigin) throw new Error();
}

async function selectUnique(locator, timeout = 5000) {
  await locator.first().waitFor({ state: 'visible', timeout });
  if (await locator.count() !== 1) throw new Error();
  return locator;
}

async function reportPortal(page, product) {
  const body = await page.locator('body').innerText();
  const summary = {
    product: new RegExp(`Calori\\s+${product}`, 'i').test(body),
    syntheticAlias: /\bcalori-[0-9a-f-]{36}@example\.com\b/i.test(body),
    subscriptionControls: await visibleAction(page, manage).count(),
    cancellationControls: await visibleAction(page, cancel).count(),
    visiblyScheduled: scheduled.test(body),
  };
  console.log('Portal Paddle Sandbox: ' + JSON.stringify(summary));
  return summary;
}

async function schedule(page, product) {
  exactOrigin(page);
  let summary = await reportPortal(page, product);
  if (!summary.product) throw new Error();
  if (summary.visiblyScheduled) return;
  if (summary.cancellationControls === 0) {
    const productLink = visibleAction(page, new RegExp(`^(?:Calori\\s+)?${product}(?: (?:Monthly|Annual))?$`, 'i'));
    const entry = summary.subscriptionControls ? visibleAction(page, manage) : productLink;
    await (await selectUnique(entry)).click();
    exactOrigin(page);
    await visibleAction(page, cancel).first().waitFor({ state: 'visible', timeout: 8000 });
    summary = await reportPortal(page, product);
  }
  if (!summary.product) throw new Error();
  await page.getByText(active).first().waitFor({ state: 'visible', timeout: 5000 });
  await (await selectUnique(visibleAction(page, cancel))).click();
  exactOrigin(page);
  const dialog = page.getByRole('dialog').filter({ visible: true });
  await dialog.first().waitFor({ state: 'visible', timeout: 7000 });
  if (await dialog.count() !== 1) throw new Error();
  const text = await dialog.innerText();
  const immediate = /(?:cancel immediately|cancel now|with immediate effect|cancelar (?:ahora|de inmediato)|con efecto inmediato)/i;
  if (!endOfPeriod.test(text) || immediate.test(text)) {
    throw new Error();
  }
  const confirmation = visibleAction(dialog, confirm);
  const action = await confirmation.count() === 1 ? confirmation : visibleAction(dialog, cancel);
  await (await selectUnique(action)).click();
  exactOrigin(page);
  const showsScheduled = await page.waitForFunction(regex => new RegExp(regex, 'i').test(document.body.innerText), scheduled.source, { timeout: 8000 }).then(() => true, () => false);
  console.log(showsScheduled ? 'Portal informó que la cancelación quedó programada.' : 'Confirmación enviada. Verificá el estado canónico de Paddle y el webhook antes de retomar.');
  if (!showsScheduled) process.exitCode = 1;
}

async function run() {
  const playwright = process.env.PLAYWRIGHT_MODULE ?? '';
  if (!Object.hasOwn(cases, account) || !modes.includes(mode) || !isAbsolute(playwright)) {
    console.error('Configurá PLAYWRIGHT_MODULE y CALORI_PADDLE_ACCOUNTS_FILE con rutas absolutas.');
    console.error('Uso: node scripts/staging/check-paddle-sandbox-portal.mjs a|b|c|d [inspect|visible|cancel-at-period-end]');
    process.exitCode = 2;
    return;
  }
  const { product, period } = cases[account];
  let stage = 'cargando la cuenta sintética local';
  let browser;
  try {
    const password = credentials();
    stage = 'iniciando Chrome';
    const { chromium } = await import(pathToFileURL(playwright));
    browser = await chromium.launch({ channel: 'chrome', headless: mode !== 'visible' });
    const context = await browser.newContext({ locale: 'es-AR', serviceWorkers: 'block' });
    await context.route('**/*', async route => {
      try {
        const request = route.request();
        const url = new URL(request.url());
        const allowed = [app, supabase, portalOrigin].includes(url.origin) ||
          (!request.isNavigationRequest() && url.protocol === 'https:' && /(^|\.)paddle\.com$/.test(url.hostname));
        if (allowed) await route.continue();
        else await route.abort();
      } catch {
        try {
          await route.abort();
        } catch {}
      }
    });
    const page = await context.newPage();
    stage = 'identificando la cuenta sintética';
    await page.goto(app + '/login', { waitUntil: 'domcontentloaded' });
    const email = 'calori-staging-' + account + '@example.test';
    await page.locator('#auth-email').fill(email, { timeout: 12000 });
    await page.locator('#auth-password').fill(password);
    const [login, response] = await Promise.all([
      page.waitForResponse(response => response.url() === supabase + '/auth/v1/token?grant_type=password' &&
        response.request().method() === 'POST', { timeout: 15000 }),
      page.waitForResponse(response => response.url().startsWith(app + '/api/commercial/status?') &&
        response.request().method() === 'GET', { timeout: 15000 }),
      page.locator('form button[type=submit]').click({ timeout: 12000 }),
    ]);
    const identity = await login.json();
    if (!login.ok() || identity?.user?.email !== email || !/^[a-f0-9-]{36}$/i.test(identity?.user?.id ?? '') ||
        !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(identity?.access_token ?? '')) throw new Error();
    const authorization = 'Bearer ' + identity.access_token;
    stage = 'confirmando la suscripción local activa';
    await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('button', { name: 'Perfil', exact: true }).click({ timeout: 15000 });
    const { entitlements, paddleSandbox } = await response.json();
    if (!response.ok() || await response.request().headerValue('authorization') !== authorization ||
        entitlements?.plan !== product.toLowerCase() ||
        entitlements?.subscription?.status !== 'active' || entitlements.subscription.billingPeriod !== period ||
        !(Date.parse(entitlements.subscription.periodEndsAt) > Date.now()) || paddleSandbox?.portal !== true) throw new Error();
    if (mode === 'cancel-at-period-end' && entitlements.subscription.cancelAtPeriodEnd) {
      console.log('Calori ya registra la cancelación al fin del período para esta cuenta sintética.');
      return;
    }
    stage = 'abriendo Gestionar suscripción';
    const [session] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === '/api/commercial/portal' &&
        new URL(response.url()).origin === app && response.request().method() === 'POST', { timeout: 15000 }),
      page.waitForURL(url => url.origin === portalOrigin, { waitUntil: 'domcontentloaded', timeout: 15000 }),
      page.getByRole('button', { name: 'Gestionar suscripción', exact: true }).click({ timeout: 12000 }),
    ]);
    if (!session.ok() || await session.request().headerValue('authorization') !== authorization) throw new Error();
    const { url } = await session.json();
    const destination = new URL(url);
    if (destination.origin !== portalOrigin || destination.username || destination.password) throw new Error();
    exactOrigin(page);
    stage = 'verificando el portal y el producto';
    await page.getByText(new RegExp(`Calori\\s+${product}`, 'i')).first().waitFor({ state: 'visible', timeout: 12000 });
    if (mode === 'cancel-at-period-end') {
      stage = 'buscando el flujo de cancelación al fin del período';
      await schedule(page, product);
    } else {
      await reportPortal(page, product);
    }
    if (mode === 'visible') {
      console.log('Portal de la cuenta sintética abierto en Chrome.');
      await new Promise(resolve => page.once('close', resolve));
    }
  } catch {
    console.error('Se interrumpió la prueba ' + stage + '.');
    process.exitCode = 1;
  } finally {
    try {
      await browser?.close();
    } catch {
      console.error('No se pudo cerrar Chrome después de probar el portal de Paddle Sandbox.');
      process.exitCode = 1;
    }
  }
}

await run();
