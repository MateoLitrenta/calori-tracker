import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { paddleQuoteOrigin } from '../../server/paddle/quoteLaboratory.ts';
import { buildCatalogData } from './commercial-ui-catalog.mjs';
import { openFixture } from './commercial-ui-fixture.mjs';
import { createUpgradeFixture } from './commercial-upgrade-fixture.mjs';

const origin = process.env.CALORI_COMMERCIAL_QA_ORIGIN ?? paddleQuoteOrigin;
const evidence = process.env.CALORI_PADDLE_UPGRADE_EVIDENCE;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(process.env.PLAYWRIGHT_MODULE, 'Set PLAYWRIGHT_MODULE to the local Playwright index.mjs');
const { chromium, webkit } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const catalog = await buildCatalogData();
if (evidence) await mkdir(evidence, { recursive: true });

const scenarios = [
  { account: 'pro', interval: 'month', language: 'es', theme: 'dark', width: 1440, profile: 'Perfil',
    open: 'Comparar planes y cotizar', target: 'Cotizar cambio a Ultra', title: 'Planes de Calori',
    state: 'pending', image: 'mejora-mensual-pendiente-es.jpg' },
  { account: 'monthly', interval: 'year', language: 'en', theme: 'light', width: 390, profile: 'Profile',
    open: 'Compare plans and get a quote', target: 'Get a quote for Ultra', title: 'Calori plans',
    state: 'settled', image: 'annual-upgrade-settled-en.jpg' },
  { account: 'pro', interval: 'month', language: 'es', theme: 'light', width: 320, profile: 'Perfil',
    open: 'Comparar planes y cotizar', target: 'Cotizar cambio a Ultra', title: 'Planes de Calori',
    state: 'failed', image: 'mejora-rechazada-es.jpg' },
];

async function verify(browser, engine, scenario) {
  const { context, page, state } = await openFixture(browser, catalog, origin, scenario);
  const lab = createUpgradeFixture(catalog, scenario.state);
  state.statuses[scenario.account] = lab.statuses[scenario.account];
  const accepts = [];
  try {
    for (const name of ['quote', 'upgrade', 'upgrade/reconcile']) {
      await context.route(origin + '/api/commercial/' + name + '?lang=*', async route => {
        const incoming = route.request(), url = new URL(incoming.url());
        const handlerUrl = new URL(url.pathname + url.search, paddleQuoteOrigin);
        assert.equal(incoming.headers().authorization, 'Bearer synthetic-session-' + scenario.account);
        if (name === 'quote') assert.deepEqual(incoming.postDataJSON(), { plan: 'ultra', interval: scenario.interval });
        if (name === 'upgrade' && incoming.method() === 'POST') {
          const data = incoming.postDataJSON();
          assert.deepEqual(Object.keys(data).sort(), ['interval', 'plan', 'quoteToken']);
          assert.equal(data.interval, scenario.interval);
          assert.match(incoming.headers()['idempotency-key'], /^[a-f0-9-]{36}$/);
          accepts.push(incoming.headers()['idempotency-key']);
        }
        const backend = name === 'quote' ? lab.quoteHandler : lab.upgradeHandler;
        const response = await backend.fetch(new Request(handlerUrl, {
          method: incoming.method(), body: incoming.postData() ?? undefined,
          headers: { ...incoming.headers(), origin: paddleQuoteOrigin },
        }));
        await route.fulfill({ status: response.status, json: await response.json() });
      });
    }
    await page.goto(origin + '/app');
    const nav = page.getByRole('navigation', { name: scenario.language === 'es' ? 'Navegación principal' : 'Main navigation' });
    await nav.getByRole('button', { name: scenario.profile, exact: true }).click();
    const open = page.locator('.profile-subscription').getByRole('button', { name: scenario.open, exact: true });
    await open.press('Enter');
    const dialog = page.getByRole('dialog', { name: scenario.title });
    await dialog.getByRole('button', { name: scenario.target, exact: true }).press('Enter');
    const review = page.getByTestId('commercial-quote-review');
    const confirm = review.locator('button[data-upgrade-confirm]');
    try { await confirm.waitFor(); }
    catch (error) {
      console.error(`${engine} · ${scenario.width} px · panel ${await review.getAttribute('data-quote-state')}`);
      throw error;
    }
    assert.equal(accepts.length, 0);
    assert.equal(await dialog.locator('.commercial-plan-card[data-current="true"] h3').textContent(), 'Pro');
    const usageBefore = lab.statuses[scenario.account].usage.monthly.used;
    await confirm.press('Enter');
    await review.and(page.locator(`[data-quote-state="${scenario.state}"]`)).waitFor();
    const current = scenario.state === 'settled' ? 'Ultra' : 'Pro';
    await dialog.locator('.commercial-plan-card[data-current="true"] h3').getByText(current, { exact: true }).waitFor();
    assert.equal(lab.statuses[scenario.account].usage.monthly.used, usageBefore);
    assert.equal(accepts.length, 1);
    assert.equal(lab.dispatches.length, 1);
    assert.equal(lab.settlements.length, scenario.state === 'settled' ? 1 : 0);
    assert.ok(await review.evaluate(element => element.scrollWidth <= element.clientWidth + 1));
    assert.ok(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1));
    if (evidence && engine === 'chrome') {
      await page.evaluate(() => document.fonts.ready);
      if (scenario.width > 640) {
        await review.getByRole('heading', { level: 3 }).evaluate(element => element.scrollIntoView({ block: 'start' }));
      } else {
        await review.locator('[data-upgrade-status]').evaluate(element => element.scrollIntoView({ block: 'center' }));
      }
      await page.screenshot({ path: join(evidence, scenario.image), animations: 'disabled', quality: 90 });
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await open.evaluate(element => element === element.ownerDocument.activeElement));
    assert.deepEqual(state.errors, []);
    assert.deepEqual(state.writes, []);
    assert.ok(!state.blocked.some(call => /paddle\.com$/.test(call.hostname)));
    console.log(`${engine} · ${scenario.width} px · ${scenario.language} · ${scenario.state} · una aceptación`);
  } finally {
    await context.close();
  }
}

for (const [engine, browserType, options] of [['chrome', chromium, { channel: 'chrome' }], ['webkit', webkit, {}]]) {
  const browser = await browserType.launch({ headless: true, ...options });
  try { for (const scenario of scenarios) await verify(browser, engine, scenario); }
  finally { await browser.close(); }
}
