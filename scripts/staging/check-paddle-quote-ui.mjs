import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildCatalogData } from './commercial-ui-catalog.mjs';
import { openFixture } from './commercial-ui-fixture.mjs';
import { createQuoteFixture } from './commercial-quote-fixture.mjs';

const origin = process.env.CALORI_COMMERCIAL_QA_ORIGIN ?? 'http://127.0.0.1:4230';
const evidence = process.env.CALORI_PADDLE_QUOTE_EVIDENCE;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(process.env.PLAYWRIGHT_MODULE, 'Set PLAYWRIGHT_MODULE to the local Playwright index.mjs');
const { chromium, webkit } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const catalog = await buildCatalogData();
if (evidence) await mkdir(evidence, { recursive: true });

const scenarios = [
  { account: 'pro', language: 'es', theme: 'dark', width: 1440, profile: 'Perfil', nav: 'Navegación principal',
    open: 'Comparar planes y cotizar', target: 'Cotizar cambio a Ultra', plan: 'ultra', interval: 'month',
    confirm: 'Confirmar cambio', state: 'preview', source: 'Vista previa simulada de Paddle', image: 'upgrade-mensual-es-oscuro.jpg' },
  { account: 'audio', language: 'en', theme: 'light', width: 390, profile: 'Profile', nav: 'Main navigation',
    open: 'Compare plans and get a quote', target: 'Get a quote for Pro', plan: 'pro', interval: 'year',
    confirm: 'Confirm change', state: 'projection', source: 'Projection based on Calori policy', image: 'downgrade-anual-en-claro.jpg' },
];

async function verify(browser, engine, scenario) {
  const { context, page, state } = await openFixture(browser, catalog, origin, scenario);
  const fixture = createQuoteFixture(catalog);
  const expected = { plan: scenario.plan, interval: scenario.interval };
  state.statuses[scenario.account] = fixture.statuses[scenario.account];
  const quotes = [];
  try {
    await context.route(origin + '/api/commercial/quote?lang=*', async route => {
      const req = route.request();
      assert.equal(req.method(), 'POST');
      assert.deepEqual(req.postDataJSON(), expected);
      assert.equal(req.headers().authorization, 'Bearer synthetic-session-' + scenario.account);
      quotes.push(expected);
      const url = new URL(req.url());
      const handlerUrl = new URL(url.pathname + url.search, 'http://127.0.0.1:4230');
      const response = await fixture.handler.fetch(new Request(handlerUrl, {
        method: req.method(), body: req.postData(), headers: { ...req.headers(), origin: handlerUrl.origin },
      }));
      assert.equal(response.status, 200);
      await route.fulfill({ status: response.status, json: await response.json() });
    });
    await page.goto(origin + '/app');
    await page.getByRole('navigation', { name: scenario.nav }).getByRole('button', { name: scenario.profile, exact: true }).click();
    const open = page.locator('.profile-subscription').getByRole('button', { name: scenario.open, exact: true });
    await open.press('Enter');
    const dialog = page.getByRole('dialog', { name: scenario.language === 'es' ? 'Planes de Calori' : 'Calori plans' });
    await dialog.getByRole('button', { name: scenario.target, exact: true }).press('Enter');
    const review = page.getByTestId('commercial-quote-review');
    await review.and(page.locator(`[data-quote-state="${scenario.state}"]`)).waitFor();
    assert.ok((await review.innerText()).includes(scenario.source));
    const charge = scenario.state === 'preview' ? /USD\s[\d,.]+/ : /Amount pending verification/;
    assert.match(await review.locator('[data-quote-field="nextChargeCents"] dd').textContent(), charge);
    assert.ok(await review.getByRole('button', { name: scenario.confirm }).isDisabled());
    assert.ok(await review.getByRole('heading', { level: 3 }).evaluate(el => el === el.ownerDocument.activeElement));
    assert.ok(await review.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    if (evidence && scenario.image && engine === 'chrome') {
      await page.evaluate(() => document.fonts.ready);
      await review.getByRole('heading', { level: 3 }).evaluate(el => el.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: join(evidence, scenario.image), animations: 'disabled', quality: 90 });
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await open.evaluate(el => el === el.ownerDocument.activeElement));
    assert.deepEqual(quotes, [expected]);
    assert.equal(fixture.readings.length, 1);
    assert.deepEqual(state.errors, []);
    assert.deepEqual(state.writes, []);
    assert.ok(!state.calls.some(call => /\/(checkout|portal|webhook)$/.test(call.path)));
    assert.ok(!state.blocked.some(call => /paddle\.com$/.test(call.hostname)));
    console.log(`${engine} · ${scenario.width} px · ${scenario.language} · ${scenario.state} · consulta por teclado y sin escrituras`);
  } finally {
    await context.close();
  }
}

for (const [engine, browserType, options] of [['chrome', chromium, { channel: 'chrome' }], ['webkit', webkit, {}]]) {
  const browser = await browserType.launch({ headless: true, ...options });
  try {
    for (const scenario of scenarios) await verify(browser, engine, scenario);
    await verify(browser, engine, { ...scenarios[1], width: 320, image: undefined });
  } finally {
    await browser.close();
  }
}
