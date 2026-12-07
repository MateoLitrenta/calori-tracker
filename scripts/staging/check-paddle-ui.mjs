import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildCatalogData } from './commercial-ui-catalog.mjs';
import { openFixture } from './commercial-ui-fixture.mjs';

const origin = process.env.CALORI_COMMERCIAL_QA_ORIGIN ?? 'http://127.0.0.1:4230';
const evidence = process.env.CALORI_PADDLE_UI_EVIDENCE;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(process.env.PLAYWRIGHT_MODULE, 'Set PLAYWRIGHT_MODULE to your local Playwright index.mjs');
const { chromium, webkit } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const catalog = await buildCatalogData();
if (evidence) await mkdir(evidence, { recursive: true });

const transactionId = 'txn_' + 'z'.repeat(26);
const portalUrl = 'https://sandbox-customer-portal.paddle.com/cpl_synthetic?action=overview&token=synthetic';
const mockedPaddle = `(() => {
  const probe = window.caloriPaddleProbe = { calls: [] };
  window.Paddle = {
    Environment: { set: environment => probe.calls.push({ environment }) },
    Initialize: ({ eventCallback }) => { probe.emit = eventCallback; },
    Checkout: { open: options => probe.calls.push(options), close: () => {} },
  };
})();`;

function navigation(page, language) {
  return page.getByRole('navigation', { name: language === 'es' ? 'Navegación principal' : 'Main navigation' });
}

async function compare(page, language) {
  await navigation(page, language).getByRole('button', { name: language === 'es' ? 'Perfil' : 'Profile', exact: true }).click();
  const section = page.locator('.profile-subscription');
  await section.getByRole('button', { name: language === 'es' ? 'Comparar planes' : 'Compare plans', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: language === 'es' ? 'Planes de Calori' : 'Calori plans' });
  await dialog.waitFor();
  return dialog;
}

async function noOverflow(locator) {
  assert.ok(await locator.evaluate(element => element.scrollWidth <= element.clientWidth + 1), 'commercial content overflows');
}

async function checkout(browser, engine) {
  const language = 'es';
  const { context, page, state } = await openFixture(browser, catalog, origin, { account: 'free', language, theme: 'dark', width: 1440 });
  const purchases = [];
  let expectedOpens = 0;
  let sdkLoads = 0;
  state.statuses.free.paddleSandbox = { checkout: true, portal: false };
  try {
    await context.route(origin + '/api/commercial/checkout', async route => {
      assert.equal(route.request().headers().authorization, 'Bearer synthetic-session-free');
      purchases.push(route.request().postDataJSON());
      await route.fulfill({ json: { environment: 'sandbox', transactionId, clientToken: 'test_synthetic' } });
    });
    await context.route('https://cdn.paddle.com/paddle/v2/paddle.js', route => {
      sdkLoads += 1;
      return route.fulfill({ body: mockedPaddle, contentType: 'text/javascript' });
    });
    await page.goto(origin + '/app');
    const dialog = await compare(page, language);
    assert.equal(sdkLoads, 0);
    await noOverflow(dialog);
    assert.equal(await dialog.locator('[data-plan="free"] .commercial-plan-highlights li').count(), 3);
    for (const interval of ['month', 'year']) {
      await dialog.getByRole('button', { name: interval === 'month' ? 'Mensual' : 'Anual', exact: true }).click();
      for (const [plan, label] of [['pro', 'Pro'], ['ultra', 'Ultra']]) {
        const completion = interval === 'year' && plan === 'ultra';
        if (completion && evidence && engine === 'chrome') await page.screenshot({ path: join(evidence, '01-planes-anuales-es.jpg') });
        await dialog.getByRole('button', { name: `Contratar ${label}`, exact: true }).click();
        expectedOpens += 1;
        await page.waitForFunction(expected => window.caloriPaddleProbe?.calls.filter(call => call.transactionId).length === expected, expectedOpens);
        assert.deepEqual(purchases.at(-1), { plan, interval });
        const probeCalls = await page.evaluate(() => window.caloriPaddleProbe.calls);
        assert.deepEqual(probeCalls[0], { environment: 'sandbox' });
        assert.deepEqual(probeCalls.at(-1), { transactionId, settings: { displayMode: 'overlay', locale: 'es', theme: 'dark',
          allowLogout: false, showAddDiscounts: false, allowedPaymentMethods: ['card'] } });
        assert.equal(await dialog.count(), 0, 'Paddle overlay needs the native top layer free');
        await page.evaluate(({ transactionId, completion }) => {
          const data = { transaction_id: transactionId };
          window.caloriPaddleProbe.emit({ name: completion ? 'checkout.completed' : 'checkout.payment.failed', data });
          window.caloriPaddleProbe.emit({ name: 'checkout.closed', data });
        }, { transactionId, completion });
        await dialog.waitFor();
        if (completion) {
          await dialog.getByText('Paddle recibió el pago.', { exact: false }).waitFor();
          assert.equal(await dialog.locator('.commercial-plan-card[data-current="true"] h3').textContent(), 'Gratis');
        }
      }
    }
    assert.equal(sdkLoads, 1);
    assert.deepEqual(state.errors, []);
    assert.deepEqual(state.writes, []);
    if (evidence && engine === 'chrome') await page.screenshot({ path: join(evidence, '02-pago-pendiente-verificacion.jpg') });
    console.log(`${engine} · compra Pro/Ultra mensual y anual, rechazo/abandono, resultado sin acceso automático`);
  } finally { await context.close(); }
}

async function emptyCoach(browser, engine) {
  const language = 'en';
  const { context, page, state } = await openFixture(browser, catalog, origin, { account: 'free', language, theme: 'light', width: 320 });
  state.statuses.free.paddleSandbox = { checkout: true, portal: false };
  try {
    await page.goto(origin + '/app');
    const coach = navigation(page, language).getByRole('button', { name: 'Coach', exact: true });
    await coach.click();
    await page.locator('[data-commercial-issue="commercial_feature_unavailable"]').waitFor();
    assert.equal(await page.locator('[data-coach-free-welcome]').count(), 0);
    await page.getByRole('button', { name: 'History', exact: true }).click();
    await page.locator('#coach-history-date').selectOption('2026-12-14');
    await page.getByText('Esta respuesta anterior sigue disponible.').waitFor();
    await page.evaluate(() => {
      for (const key of Object.keys(localStorage)) if (key.startsWith('calori:assistant:messages:')) localStorage.removeItem(key);
    });
    await page.reload();
    await coach.click();
    const welcome = page.locator('[data-coach-free-welcome]');
    await welcome.getByRole('heading', { name: 'Talk through your activity' }).waitFor();
    await noOverflow(welcome);
    assert.equal(await welcome.locator('li').count(), 3);
    if (evidence && engine === 'chrome') await page.screenshot({ path: join(evidence, '03-coach-free-en.jpg') });
    await welcome.getByRole('button', { name: 'Explore Pro' }).click();
    await page.getByRole('dialog', { name: 'Calori plans' }).waitFor();
    assert.deepEqual(state.errors, []);
    assert.ok(!state.calls.some(call => call.path === '/api/ai/chat'));
    console.log(`${engine} · Coach Free vacío e historial conservado, comparación en inglés y 320 px`);
  } finally { await context.close(); }
}

async function portal(browser, engine) {
  const language = 'es';
  const { context, page, state } = await openFixture(browser, catalog, origin, { account: 'pro', language, theme: 'dark', width: evidence && engine === 'chrome' ? 1440 : 390 });
  state.statuses.pro.paddleSandbox = { checkout: true, portal: true };
  state.statuses.pro.entitlements.subscription.source = 'web';
  try {
    await context.route(origin + '/api/commercial/portal', async route => {
      assert.equal(route.request().headers().authorization, 'Bearer synthetic-session-pro');
      assert.deepEqual(route.request().postDataJSON(), {});
      await route.fulfill({ json: { url: portalUrl } });
    });
    await context.route('https://sandbox-customer-portal.paddle.com/**', route => route.fulfill({ body: 'Portal simulado' }));
    await page.goto(origin + '/app');
    await navigation(page, language).getByRole('button', { name: 'Perfil', exact: true }).click();
    const subscription = page.locator('.profile-subscription');
    await subscription.getByRole('heading', { name: 'Mi suscripción' }).waitFor();
    await noOverflow(subscription);
    const manage = subscription.getByRole('button', { name: 'Gestionar suscripción' });
    await manage.evaluate(button => button.scrollIntoView({ block: 'center' }));
    if (evidence && engine === 'chrome') {
      await page.evaluate(() => document.fonts.ready);
      await subscription.screenshot({ path: join(evidence, 'perfil-pro-oscuro-es.png'), animations: 'disabled' });
      await subscription.getByRole('button', { name: 'Comparar planes', exact: true }).click();
      const comparison = page.getByRole('dialog', { name: 'Planes de Calori' });
      await comparison.getByRole('button', { name: 'Anual', exact: true }).click();
      await comparison.locator('.commercial-plan-cards').screenshot({
        path: join(evidence, 'comparador-anual-oscuro-es.png'), animations: 'disabled',
      });
      await page.keyboard.press('Escape');
      await comparison.waitFor({ state: 'hidden' });
    }
    await manage.click();
    await page.waitForURL(portalUrl);
    await page.getByText('Portal simulado').waitFor();
    assert.deepEqual(state.errors, []);
    console.log(`${engine} · Perfil abre el portal propio por la navegación oficial interceptada`);
  } finally { await context.close(); }
}

async function disabled(browser, engine) {
  const language = 'en';
  const { context, page, state } = await openFixture(browser, catalog, origin, { account: 'legacy', language, theme: 'light', width: 390 });
  try {
    await page.goto(origin + '/app');
    const nav = navigation(page, language);
    await nav.getByRole('button', { name: 'Profile', exact: true }).click();
    await page.getByRole('heading', { name: 'Appearance', exact: true }).waitFor();
    const subscription = page.locator('.profile-subscription');
    await subscription.getByText('The server hasn’t assigned a subscription plan', { exact: false }).waitFor();
    const compareButton = subscription.getByRole('button', { name: 'Compare plans' });
    const target = await compareButton.boundingBox();
    assert.ok(target && target.width >= 44 && target.height >= 44);
    await compareButton.focus();
    await compareButton.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Calori plans' });
    await dialog.getByText('Reference catalog. Limits are shown to compare the plans.').waitFor();
    assert.ok(await dialog.getByRole('heading', { name: 'Calori plans', exact: true }).evaluate(el => el.ownerDocument.activeElement === el));
    assert.equal(await dialog.locator('[data-current="true"], .commercial-plan-action').count(), 0);
    await dialog.getByRole('button', { name: 'Annual', exact: true }).click();
    const pro = dialog.locator('.commercial-plan-card[data-plan="pro"]');
    const ultra = dialog.locator('.commercial-plan-card[data-plan="ultra"]');
    assert.match(await pro.innerText(), /USD\s35\.93[\s\S]*USD\s2\.99[\s\S]*About 40%/);
    assert.match(await ultra.innerText(), /USD\s71\.93[\s\S]*USD\s5\.99[\s\S]*About 40%/);
    assert.equal(await dialog.getByRole('button', { name: /^Subscribe to/ }).count(), 0);
    if (evidence && engine === 'webkit') {
      await page.evaluate(() => document.fonts.ready);
      await pro.screenshot({ path: join(evidence, 'comparador-pro-anual-claro-en.png'), animations: 'disabled' });
      await ultra.screenshot({ path: join(evidence, 'comparador-ultra-anual-claro-en.png'), animations: 'disabled' });
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await compareButton.evaluate(el => el.ownerDocument.activeElement === el));
    await nav.getByRole('button', { name: 'Coach', exact: true }).click();
    await page.getByRole('heading', { name: 'Coach', exact: true }).waitFor();
    assert.equal(await page.locator('[data-coach-free-welcome]').count(), 0);
    assert.deepEqual(state.errors, []);
    assert.ok(!state.calls.some(call => /\/(checkout|portal)$/.test(call.path)));
    console.log(`${engine} · monetización desactivada, apertura y cierre del comparador por teclado, sin operaciones de Paddle`);
  } finally { await context.close(); }
}

for (const [engine, browserType, options] of [['chrome', chromium, { channel: 'chrome' }], ['webkit', webkit, {}]]) {
  const browser = await browserType.launch({ headless: true, ...options });
  try {
    await checkout(browser, engine);
    await emptyCoach(browser, engine);
    await portal(browser, engine);
    await disabled(browser, engine);
  } finally { await browser.close(); }
}
