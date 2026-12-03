import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium, webkit } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const origin = process.env.CALORI_QA_ORIGIN ?? 'http://127.0.0.1:4212';
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const directory = resolve('docs/evidence/i18n-internal-6b-2');
const capture = process.argv.includes('--capture');
if (capture) await mkdir(directory, { recursive: true });

async function check(browser, engine, width, language, theme) {
  const context = await browser.newContext({ viewport: { width, height: width === 320 ? 675 : 875 },
    locale: language === 'es' ? 'es-AR' : 'en-US', timezoneId: 'America/Buenos_Aires',
    colorScheme: theme, reducedMotion: 'reduce' });
  try {
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/qa?controls=0&theme=' + theme, { waitUntil: 'commit' });
    await page.locator('.home-date-context time').waitFor();
    const button = (name) => page.getByRole('button', { name, exact: true });
    const english = language === 'en';
    const day = await page.locator('.home-date-context time').getAttribute('datetime');
    assert.equal(await page.locator('html').getAttribute('lang'), english ? 'en' : 'es-AR');
    assert.equal(await page.locator('html').evaluate(el => el.classList.contains('dark')), theme === 'dark');
    const baseline = await page.locator('.energy-channel-value, .energy-number').allTextContents();
    assert.ok(baseline.length);
    if (capture && engine === 'Chrome' && width === 1440 && english && theme === 'dark') {
      await page.screenshot({ path: resolve(directory, '01-inicio-ingles-oscuro.jpg'), quality: 84 });
    }
    await button(english ? 'Add meal' : 'Agregar comida').click();
    await page.locator('#add-meal-description').fill('Ensalada casera · QA');
    await page.locator('#add-meal-type').selectOption('Almuerzo');
    await page.locator('#add-meal-calories').fill('1325');
    assert.equal(await page.locator('#add-meal-type option:checked').textContent(), english ? 'Lunch' : 'Almuerzo');
    if (capture && engine === 'WebKit' && width === 390 && english && theme === 'light') {
      await page.locator('#add-meal-calories').blur();
      await page.screenshot({ path: resolve(directory, '02-comida-ingles-claro.jpg'), quality: 84 });
    }
    // Change the public preference from a second document while the editor is open.
    const second = await context.newPage();
    await second.goto(origin + '/brand/calori-logo-symbol.png');
    const change = async lang => {
      await second.evaluate(value => localStorage.setItem('calori-language', value), lang);
      await page.waitForFunction(value => document.documentElement.lang === value, lang === 'es' ? 'es-AR' : 'en');
    };
    await change(english ? 'es' : 'en');
    assert.equal(await page.locator('.entry-date-context time').getAttribute('datetime'), day);
    assert.equal(await page.locator('#add-meal-description').inputValue(), 'Ensalada casera · QA');
    assert.equal(await page.locator('#add-meal-calories').inputValue(), '1325');
    assert.equal(await page.locator('#add-meal-type').inputValue(), 'Almuerzo');
    assert.equal(await page.locator('#add-meal-type option:checked').textContent(), english ? 'Almuerzo' : 'Lunch');
    const digits = values => values.map(value => value.replace(/[.,\s]/g, ''));
    assert.deepEqual(digits(await page.locator('.energy-channel-value, .energy-number').allTextContents()), digits(baseline));
    await change(language);
    if (width === 320) await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    assert.ok(await page.locator('html').evaluate(el => el.scrollWidth <= innerWidth + 1));
    for (const selector of ['.entry-form-footer .entry-save', '.entry-form-footer .entry-cancel']) {
      const size = await page.locator(selector).evaluate(el => ({ left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right, scroll: el.scrollWidth, client: el.clientWidth }));
      assert.ok(size.left >= -1 && size.right <= width + 1 && size.scroll <= size.client + 2, JSON.stringify(size));
    }
    await page.locator('form.entry-form button[type=submit]').click();
    const row = () => page.evaluate(day => window.__homeQA.profiles.A.records[day], day);
    await page.locator('.meal-saved').waitFor();
    const saved = (await row()).meals.find(m => m.name === 'Ensalada casera · QA');
    assert.equal(saved.type, 'Almuerzo'); assert.equal(saved.calories, 1325);
    // After the receipt reveals the saved row it remains the same entry across edits.
    await page.locator('.meal-saved-open').click();
    await page.locator('[data-entry-id="' + saved.id + '"]').click();
    await page.locator('.record-detail-edit').click();
    await page.locator('#edit-meal-type').selectOption('Cena');
    await page.locator('form.entry-form button[type=submit]').click();
    await page.locator('.meal-saved').waitFor();
    assert.equal((await row()).meals.find(m => m.id === saved.id).type, 'Cena');
    await page.locator('.meal-saved-open').click();
    await page.locator('[data-entry-id="' + saved.id + '"]').click();
    await page.locator('.record-detail-delete').click();
    const confirm = page.locator('dialog[open]');
    await confirm.getByRole('button').last().click();
    await page.waitForFunction(({ day, id }) => !window.__homeQA.profiles.A.records[day].meals.some(m => m.id === id), { day, id: saved.id });
    assert.equal(await page.evaluate(() => window.__homeQA.externalRequests), 0);
    assert.deepEqual(errors, []);
    console.log(engine, width, language, theme, 'PASS');
  } finally { await context.close(); }
}

for (const [name, type, options] of [['Chrome', chromium, { channel: 'chrome' }], ['WebKit', webkit, {}]]) {
  if (process.env.CALORI_QA_ENGINE && process.env.CALORI_QA_ENGINE !== name) continue;
  const browser = await type.launch(options);
  try {
    for (const width of [320, 390, 1440]) for (const language of ['es', 'en']) for (const theme of ['light', 'dark']) {
      await check(browser, name, width, language, theme);
    }
  } finally { await browser.close(); }
}
