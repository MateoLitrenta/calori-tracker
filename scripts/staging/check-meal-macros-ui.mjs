import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildCatalogData, clock } from './commercial-ui-catalog.mjs';
import { openFixture } from './commercial-ui-fixture.mjs';

const origin = process.env.CALORI_MACROS_ORIGIN ?? 'http://127.0.0.1:4347';
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const modulePath = process.env.PLAYWRIGHT_MODULE;
assert.ok(modulePath, 'Set PLAYWRIGHT_MODULE to the Playwright index.mjs file');
const evidence = process.env.CALORI_MACROS_EVIDENCE;
if (evidence) await mkdir(evidence, { recursive: true });
const { chromium, webkit } = await import(pathToFileURL(resolve(modulePath)));
const catalog = await buildCatalogData();
const copy = {
  es: { add: 'Agregar comida', save: 'Guardar comida', protein: 'Proteínas', fat: 'Grasas',
    charts: 'Datos', month: 'Mes', year: 'Año', unavailable: /Sin datos de macronutrientes/, partial: /Datos parciales/ },
  en: { add: 'Add meal', save: 'Save meal', protein: 'Protein', fat: 'Fat',
    charts: 'Insights', month: 'Month', year: 'Year', unavailable: /No macronutrient data/, partial: /Partial data/ },
};

async function check(browser, engine, width, language, theme) {
  const { page, context, state } = await openFixture(browser, catalog, origin, { account: 'pro', width, language, theme, mealMacrosWritable: true });
  const tr = copy[language];
  const tag = [engine, width, language, theme].join('-');
  const day = state.accounts.pro.records.find(record => record.date === clock.slice(0, 10));
  const current = day.meals[0];
  Object.assign(current, { description: 'Macro fixture', calories: 610, protein_g: 24.8, fat_g: 0 });
  day.meals.push({ ...current, id: randomUUID(), description: 'Legacy fixture', calories: 480,
    time_str: '14:00', protein_g: undefined, fat_g: undefined });
  const shot = (locator, name) => evidence ? locator.screenshot({ path: join(evidence, tag + '-' + name + '.png') }) : undefined;
  const literalGrams = value => new Intl.NumberFormat(language === 'es' ? 'es-AR' : 'en-US').format(value) + ' g';
  const daily = page.locator('.daily-summary .meal-macro-readout');
  try {
    assert.equal((await page.goto(origin + '/app', { waitUntil: 'domcontentloaded' })).status(), 200);
    await daily.waitFor();
    const initial = await daily.innerText();
    assert.match(initial, tr.partial);
    assert.ok(initial.includes(literalGrams(24.8)) && initial.includes('0 g'));
    await shot(daily, 'inicio-parcial');

    await page.locator('.daily-records button').filter({ hasText: 'Legacy fixture' }).click();
    const record = page.locator('.record-detail-modal');
    await record.waitFor();
    assert.match(await record.innerText(), tr.unavailable);
    assert.match(await record.innerText(), /480\s*kcal/);
    await shot(record, 'detalle-historico');
    await record.locator('.record-detail-edit').click();
    const edit = page.locator('form').filter({ has: page.locator('#edit-meal-description') });
    const editProtein = edit.getByLabel(tr.protein + ' (g)', { exact: true });
    assert.equal(await editProtein.inputValue(), '');
    await editProtein.fill(language === 'es' ? '12,5' : '12.5');
    await shot(edit.locator('.meal-macro-fields'), 'edicion');
    await edit.locator('button[type=submit]').click();
    await edit.waitFor({ state: 'hidden' });
    const edited = day.meals.find(meal => meal.description === 'Legacy fixture');
    assert.equal(edited.protein_g, 12.5);
    assert.equal(edited.calories, 480);
    assert.equal(edited.time_str, '14:00');
    assert.equal(state.writes.at(-1).day, day.date);
    assert.equal(edited.carbs_g, undefined);

    await page.getByRole('button', { name: tr.add, exact: true }).click();
    const form = page.locator('form').filter({ has: page.locator('#add-meal-description') });
    await form.locator('#add-meal-description').fill('Manual macro fixture');
    await form.locator('#add-meal-calories').fill('530');
    const proteinField = form.getByLabel(tr.protein + ' (g)', { exact: true });
    await proteinField.fill('-2');
    assert.equal(await proteinField.getAttribute('aria-invalid'), 'true');
    await proteinField.fill(language === 'es' ? '18,2' : '18.2');
    await form.getByLabel(tr.fat + ' (g)', { exact: true }).fill('0');
    await form.getByRole('button', { name: tr.save, exact: true }).click();
    await form.waitFor({ state: 'hidden' });
    assert.equal(day.meals.find(meal => meal.description === 'Manual macro fixture').protein_g, 18.2);
    assert.equal(day.meals.find(meal => meal.description === 'Manual macro fixture').fat_g, 0);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await daily.waitFor();
    assert.ok((await daily.innerText()).includes(literalGrams(55.5)));
    await page.locator('.daily-records button').filter({ hasText: 'Manual macro fixture' }).click();
    await record.waitFor();
    assert.ok((await record.innerText()).includes(literalGrams(18.2)));
    assert.match(await record.innerText(), /530\s*kcal/);
    await shot(record, 'detalle-guardado');
    await page.keyboard.press('Escape');
    await record.waitFor({ state: 'hidden' });

    await page.getByRole('navigation', { name: language === 'es' ? 'Navegación principal' : 'Main navigation' })
      .getByRole('button', { name: tr.charts, exact: true }).click();
    const graph = page.locator('.macro-trend');
    await graph.waitFor();
    assert.ok((await graph.locator('.macro-trend-detail').innerText()).includes(literalGrams(55.5)));
    assert.equal(await graph.locator('[aria-pressed=true] [data-value=zero]').count(), 1);
    assert.ok(await graph.locator('[aria-pressed=true] [data-value=missing]').count() >= 1);
    await shot(graph, 'evolucion-semanal');
    for (const period of [tr.month, tr.year]) {
      await page.locator('.charts-period').getByRole('radio', { name: period, exact: true }).check();
      assert.ok((await graph.locator('.macro-trend-detail').innerText()).includes(language === 'es' ? 'g/día' : 'g/day'));
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2);
    assert.equal(overflow, false);
    assert.deepEqual(state.errors, []);
    assert.equal(state.writes.length, 2);
    console.log(tag + ' · día, historial, edición, alta y Semana/Mes/Año');
    return { engine, width, language, theme, writes: state.writes.length, errors: state.errors.length };
  } finally {
    await context.close();
  }
}

async function checkDraftAfterWriterChange(browser, source) {
  const { page, context, state } = await openFixture(browser, catalog, origin,
    { account: 'pro', width: 1280, language: 'en', theme: 'light', mealMacrosWritable: true });
  try {
    await page.goto(origin + '/app', { waitUntil: 'domcontentloaded' });
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    const protein = scope => scope.getByLabel('Protein (g)', { exact: true });
    if (source === 'manual') {
      await page.getByRole('button', { name: 'Add meal', exact: true }).click();
      const form = page.locator('form').filter({ has: page.locator('#add-meal-description') });
      await form.locator('#add-meal-description').fill('Pending macro fixture');
      await form.locator('#add-meal-calories').fill('420');
      await protein(form).fill('0');
      state.mealMacrosWritable = false;
      state.nextRecordWriteConflict = true;
      const save = form.getByRole('button', { name: 'Save meal', exact: true });
      await save.click();
      await form.getByText(/Your draft still contains its macronutrients/).first().waitFor();
      assert.equal(await protein(form).inputValue(), '0');
      assert.equal(await protein(form).isDisabled(), true);
      assert.equal(await form.locator('#add-meal-calories').inputValue(), '420');
      const attempts = state.recordWriteAttempts;
      assert.equal(attempts, 1);
      await save.click();
      await form.locator('.meal-write-error').getByText(/Your draft still contains its macronutrients/).waitFor();
      assert.equal(state.recordWriteAttempts, attempts);
      assert.equal(state.writes.length, 0);
    } else {
      await nav.getByRole('button', { name: 'Coach', exact: true }).click();
      state.nextAI = { body: { reply: 'Please review this entry.', actions: [{ type: 'add_meal', estimated: true,
        payload: { dateStr: clock.slice(0, 10), name: 'Pending Coach fixture', type: 'Almuerzo', time: '13:00',
          calories: 420, proteinG: 3.5, carbsG: 0 } }] } };
      await page.locator('.chat-composer-form textarea').fill('Please log this lunch for me.');
      await page.locator('.chat-send').click();
      const proposal = page.locator('.chat-record-proposal');
      await proposal.getByRole('button', { name: 'Edit', exact: true }).click();
      await protein(proposal).fill('0');
      await nav.getByRole('button', { name: 'Home', exact: true }).click();
      state.mealMacrosWritable = false;
      state.nextRecordWriteConflict = true;
      const refresh = page.waitForResponse(response => new URL(response.url()).pathname === '/rest/v1/rpc/calori_record_snapshot_v1');
      await page.getByRole('button', { name: 'Add 250 ml of water', exact: true }).click();
      await refresh;
      await nav.getByRole('button', { name: 'Coach', exact: true }).click();
      await proposal.getByText(/Your draft still contains its macronutrients/).waitFor();
      assert.equal(await protein(proposal).inputValue(), '0');
      assert.equal(await protein(proposal).isDisabled(), true);
      const attempts = state.recordWriteAttempts;
      assert.equal(attempts, 1);
      await proposal.getByRole('button', { name: 'Confirm', exact: true }).click();
      await page.locator('.chat-record-failure').getByText(/Your draft still contains its macronutrients/).waitFor();
      assert.equal(state.recordWriteAttempts, attempts);
      assert.equal(state.writes.length, 0);
    }
    assert.deepEqual(state.errors, []);
    console.log('chromium · capacidad retirada durante el borrador · ' + source);
    return { engine: 'chromium', source, writerRemoved: true, pendingPreserved: true, writes: state.writes.length };
  } finally {
    await context.close();
  }
}

const results = [];
for (const [engine, startBrowser] of [
  ['chromium', () => chromium.launch({ channel: 'chrome' })],
  ['webkit', () => webkit.launch()],
]) {
  const browser = await startBrowser();
  try {
    results.push(await check(browser, engine, 393, 'es', 'dark'));
    results.push(await check(browser, engine, 1440, 'en', 'light'));
    if (engine === 'chromium') {
      results.push(await checkDraftAfterWriterChange(browser, 'manual'));
      results.push(await checkDraftAfterWriterChange(browser, 'coach'));
    }
  } finally {
    await browser.close();
  }
}
if (evidence) await writeFile(join(evidence, 'results.json'), JSON.stringify(results, null, 2) + '\n');
