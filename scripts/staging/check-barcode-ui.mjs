import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildCatalogData, clock } from './commercial-ui-catalog.mjs';
import { openFixture } from './commercial-ui-fixture.mjs';

const origin = process.env.CALORI_BARCODE_ORIGIN ?? 'http://127.0.0.1:4357';
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const modulePath = process.env.PLAYWRIGHT_MODULE;
assert.ok(modulePath, 'Set PLAYWRIGHT_MODULE to the Playwright index.mjs file');
const evidence = process.env.CALORI_BARCODE_EVIDENCE;
if (evidence) await mkdir(evidence, { recursive: true });
const { chromium, webkit } = await import(pathToFileURL(resolve(modulePath)));
const catalog = await buildCatalogData();

function barcode(stem) {
  const sum = [...stem].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return stem + (10 - sum % 10) % 10;
}
const solid = {
  barcode: barcode('779000000001'), name: 'Calori Lab Cereal', brand: 'Fixture Kitchen', imageUrl: null,
  basis: { amount: 100, unit: 'g' }, nutrients: { calories: 160, proteinG: 6, carbsG: 20, fatG: 3 }, serving: null,
};
const liquid = {
  barcode: barcode('779000000002'), name: 'Calori Lab Drink', brand: 'Fixture Kitchen', imageUrl: null,
  basis: { amount: 100, unit: 'ml' }, nutrients: { calories: 44, proteinG: 0, carbsG: 10.8, fatG: null },
  serving: { amount: 250, unit: 'ml' },
};
const outcomes = new Map([
  [barcode('779000000003'), [404, 'not_found']],
  [barcode('779000000005'), [503, 'provider_unavailable']],
  [barcode('779000000004'), [429, 'rate_limited']],
]);
const copy = {
  es: { add: 'Agregar comida', save: 'Guardar comida', back: 'Volver al registro', editAmount: 'Cambiar cantidad', macros: ['Proteínas', 'Carbohidratos', 'Grasas'],
    missing: /sin datos|no tenemos|no disponible|sin informar|desconocido|datos parciales/i,
    cameraDenied: /no se concedi[oó] permiso/i,
    lookup: { not_found: /no encontramos|no se encontr[oó]|producto no encontrado/i,
      rate_limited: /l[ií]mite|demasiadas|esper[aá]|m[aá]s tarde/i,
      provider_unavailable: /no est[aá] disponible|no pudimos|intentalo|intent[aá]|error/i } },
  en: { add: 'Add meal', save: 'Save meal', back: 'Back to meal entry', editAmount: 'Change amount', macros: ['Protein', 'Carbohydrates', 'Fat'],
    missing: /no data|missing|not available|unknown|partial data/i,
    cameraDenied: /camera permission was denied/i,
    lookup: { not_found: /not found|wasn.t found|couldn.t find/i, rate_limited: /limit|too many|try again|wait/i,
      provider_unavailable: /unavailable|couldn.t|unable|try again|error/i } },
};

async function attachBarcodeResponses(page) {
  const requests = [];
  await page.route(origin + '/api/foods/barcode', async route => {
    const request = route.request();
    assert.equal(request.method(), 'POST');
    assert.equal(request.headers().authorization, 'Bearer synthetic-session-free');
    const body = request.postDataJSON();
    assert.deepEqual(Object.keys(body), ['barcode']);
    requests.push(body.barcode);
    const hit = [solid, liquid].find(product => product.barcode === body.barcode);
    if (hit) {
      return route.fulfill({ status: 200, json: { status: 'found', product: { ...hit,
        source: 'open_food_facts', sourceUrl: 'https://world.openfoodfacts.org/product/' + hit.barcode } } });
    }
    const [status, reason] = outcomes.get(body.barcode) ?? [400, 'invalid_barcode'];
    return route.fulfill({ status, json: { status: reason, ...(status === 429 ? { retryAfterSeconds: 90 } : {}) } });
  });
  return requests;
}

async function attachCameraFixture(context) {
  await context.addInitScript(() => {
    const control = { mode: 'denied', stopped: 0 };
    Object.defineProperty(window, 'caloriBarcodeTestCamera', { value: control });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: () => control.mode === 'denied'
          ? Promise.reject(new DOMException('Synthetic permission denial', 'NotAllowedError'))
          : new Promise(resolve => {
            control.finish = () => resolve({ getTracks: () => [{ stop: () => { control.stopped += 1; } }] });
          }),
      },
    });
  });
}

async function checkCameraFallback(page, translations) {
  const start = page.getByTestId('barcode-camera-start');
  await start.click();
  await page.getByText(translations.cameraDenied).waitFor();
  assert.equal(await start.evaluate(button => button === document.activeElement), true);
  await page.evaluate(() => { window.caloriBarcodeTestCamera.mode = 'pending'; });
  await start.click();
  await page.getByTestId('barcode-camera-cancel').click();
  await page.evaluate(() => window.caloriBarcodeTestCamera.finish());
  await page.waitForFunction(() => window.caloriBarcodeTestCamera.stopped === 1);
  await start.waitFor();
  assert.equal(await page.getByTestId('barcode-code').isEnabled(), true);
}

async function checkViewport(browser, engine, width, language, theme) {
  const { page, context, state } = await openFixture(browser, catalog, origin,
    { account: 'free', width, language, theme, mealMacrosWritable: true });
  const tag = [engine, width, language, theme].join('-');
  const translations = copy[language];
  const requests = await attachBarcodeResponses(page);
  await attachCameraFixture(context);
  const controls = Object.fromEntries(['entry', 'code', 'lookup', 'amount', 'unit', 'review'].map(
    key => [key, page.getByTestId('barcode-' + key)],
  ));
  const add = page.getByRole('button', { name: translations.add, exact: true });
  const form = page.locator('form').filter({ has: page.locator('#add-meal-description') });
  const shot = name => evidence ? page.screenshot({ path: join(evidence, tag + '-' + name + '.png') }) : undefined;
  const today = () => state.accounts.free.records.find(record => record.date === clock.slice(0, 10));
  const lookup = async code => {
    await controls.code.fill(code);
    await controls.lookup.click();
  };
  const decimal = value => value ? Number(value.replace(',', '.')) : null;

  async function confirm(product, amount, expected) {
    await lookup(product.barcode);
    await page.getByText(product.name, { exact: true }).last().waitFor();
    assert.equal(await controls.unit.inputValue(), product.basis.unit);
    assert.ok((await controls.unit.boundingBox()).height >= 44, 'Unit selector has a 44px pointer target');
    await controls.unit.focus();
    assert.equal(await controls.unit.evaluate(node => node === document.activeElement), true);
    await page.getByText(product.name, { exact: true }).last().scrollIntoViewIfNeeded();
    await shot(product === solid ? 'producto-solido' : 'producto-parcial');
    if (product === solid) {
      await controls.amount.fill('0');
      assert.equal(await controls.review.isDisabled(), true);
    }
    if (product === liquid) {
      await controls.unit.selectOption('serving');
      await controls.amount.fill('1');
      const nutrition = page.locator('.barcode-nutrition').last();
      assert.match(await nutrition.innerText(), /110\s*kcal/);
      assert.match(await nutrition.innerText(), /27\s*g/);
      await controls.unit.selectOption('ml');
      await page.getByText(translations.missing).first().waitFor();
    }
    await controls.amount.fill(String(amount));
    await shot(product === solid ? 'cantidad-solido' : 'cantidad-parcial');
    await controls.review.click();
    await form.waitFor();
    assert.equal(await form.locator('#add-meal-description').inputValue(), product.name);
    assert.equal(Number(await form.locator('#add-meal-calories').inputValue()), expected[0]);
    for (const [index, label] of translations.macros.entries()) {
      assert.equal(decimal(await form.getByLabel(label + ' (g)', { exact: true }).inputValue()), expected[index + 1]);
    }
    if (product === solid) {
      const fat = form.getByLabel(translations.macros[2] + ' (g)', { exact: true });
      const editAmount = form.getByRole('button', { name: translations.editAmount, exact: true });
      const searchesBefore = requests.length;
      await fat.fill('5');
      await editAmount.click();
      assert.equal(await controls.amount.inputValue(), '150');
      await controls.review.click();
      assert.equal(await fat.inputValue(), '5');
      await editAmount.click();
      await controls.amount.fill('100');
      await controls.review.click();
      assert.equal(await form.locator('#add-meal-calories').inputValue(), '160');
      assert.equal(await fat.inputValue(), '3');
      await editAmount.click();
      await controls.amount.fill('150');
      await controls.review.click();
      assert.equal(decimal(await fat.inputValue()), 4.5);
      assert.equal(requests.length, searchesBefore);
    }
    await shot(product === solid ? 'revision' : 'revision-parcial');
    const previousWrites = state.writes.length;
    const submit = form.getByRole('button', { name: translations.save, exact: true });
    await submit.evaluate(button => {
      button.click();
      button.click();
    });
    await form.waitFor({ state: 'hidden' });
    assert.equal(state.writes.length, previousWrites + 1);
    assert.equal(state.recordWriteAttempts, previousWrites + 1);
    const meal = today().meals.find(item => item.description === product.name);
    assert.ok(meal);
    assert.deepEqual([meal.calories, meal.protein_g ?? null, meal.carbs_g ?? null, meal.fat_g ?? null], expected);
    assert.match(meal.meal_details, /Open Food Facts/i);
    assert.match(meal.meal_details, new RegExp(product.barcode));
    assert.match(meal.meal_details, new RegExp(amount + '\\s*' + product.basis.unit, 'i'));
  }

  try {
    assert.equal((await page.goto(origin + '/app', { waitUntil: 'domcontentloaded' })).status(), 200);
    const initialCount = today().meals.length;
    const quotaBefore = structuredClone(state.statuses.free.usage);
    await add.click();
    await controls.entry.click();
    await controls.code.waitFor();
    await checkCameraFallback(page, translations);
    await controls.code.fill('123');
    await controls.code.press('Enter');
    assert.equal(requests.length, 0);
    assert.equal(state.writes.length, 0);

    for (const [code, [, reason]] of outcomes) {
      await lookup(code);
      await page.getByText(translations.lookup[reason]).first().waitFor();
      assert.equal(await controls.code.inputValue(), code);
      assert.equal(state.writes.length, 0);
      if (reason === 'not_found') await shot('producto-desconocido');
      if (reason === 'rate_limited') assert.equal(await controls.lookup.isDisabled(), true);
    }

    await page.getByRole('button', { name: translations.back, exact: true }).click();
    await controls.entry.click();
    await confirm(solid, 150, [240, 9, 30, 4.5]);
    await add.click();
    await controls.entry.click();
    await confirm(liquid, 250, [110, 0, 27, null]);
    assert.equal(today().meals.length, initialCount + 2);
    assert.deepEqual(state.statuses.free.usage, quotaBefore);
    assert.equal(state.calls.filter(call => call.path === '/api/ai/chat').length, 0);
    assert.deepEqual(requests, [...outcomes.keys(), solid.barcode, liquid.barcode]);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.daily-records button').filter({ hasText: liquid.name }).click();
    const detail = page.locator('.record-detail-modal');
    await detail.waitFor();
    assert.match(await detail.innerText(), /110\s*kcal/);
    assert.match(await detail.innerText(), /0\s*g/);
    assert.match(await detail.innerText(), /27\s*g/);
    assert.match(await detail.innerText(), /Open Food Facts/i);
    await shot('detalle-guardado');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), false);
    assert.deepEqual(state.errors, []);
    assert.equal(state.blocked.some(call => call.hostname.endsWith('openfoodfacts.org')), false);
    return { engine, width, language, theme, network: 'synthetic', recordWriter: 'simulated',
      invalidCodeRequests: 0, lookups: requests.length, lookupStates: ['not_found', 'rate_limited', 'provider_unavailable', 'found'],
      quantities: ['150 g', '250 ml'], servingEquivalent: true, editQuantityWithoutLookup: true, partialAndZero: true, writes: state.writes.length,
      repeatSubmitPrevented: true, reload: true, aiUsageUnchanged: true,
      camera: 'permission denial and late stream cleanup after cancellation simulated' };
  } catch (error) {
    await shot('fallo');
    throw error;
  } finally {
    await context.close();
  }
}

const results = [];
for (const [engine, launch] of [
  ['chromium', () => chromium.launch({ channel: 'chrome' })],
  ['webkit', () => webkit.launch()],
]) {
  if (process.env.CALORI_BARCODE_ENGINE && process.env.CALORI_BARCODE_ENGINE !== engine) continue;
  const browser = await launch();
  try {
    results.push(await checkViewport(browser, engine, 393, 'es', 'dark'));
    results.push(await checkViewport(browser, engine, 1440, 'en', 'light'));
  } finally {
    await browser.close();
  }
}
assert.ok(results.length, 'CALORI_BARCODE_ENGINE must be chromium or webkit');
for (const result of results) console.log(JSON.stringify(result));
if (evidence) await writeFile(join(evidence, 'results.json'), JSON.stringify(results, null, 2) + '\n');
