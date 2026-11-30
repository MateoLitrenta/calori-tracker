import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';
import { before, go, openLoopbackFixture, repo, start } from './browser.mjs';
import { settle } from './liquid-glass-home-2c-flows.mjs';

const option = key => process.argv.find(value => value.startsWith('--' + key + '='))?.split('=')[1];
const engine = process.argv.includes('--webkit') ? 'webkit' : 'chrome';
const modulePath = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
// Vite's optimized build has the production CSS order. Dev/HMR can insert the
// older form stylesheets in a different order on two independent page loads.
const phase = 'liquid-glass-home-2f-' + (before ? 'before' : 'after');
const outDir = path.resolve(repo, '../home-v10-1-1-qa-cache/optimized', phase);
const html = await readFile(path.join(outDir, 'index.html'), 'utf8');
assert.match(html, /src="\/assets\/index-[\w-]+\.js"/);
assert.doesNotMatch(html, /@vite\/client|@react-refresh/);
const server = await preview({ configFile: false, envDir: false, root: repo, build: { outDir },
  preview: { host: '127.0.0.1', port: 0, headers: { 'Content-Security-Policy': "connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:" } } });
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
let browser;
const widths = (option('widths') || '320,375,1440').split(',').map(Number);
const reference = option('reference') ? JSON.parse(await readFile(option('reference'), 'utf8')) : null;
const rows = [];

async function enter(page, opener, title) {
  await opener.scrollIntoViewIfNeeded();
  await opener.press('Enter');
  const dialog = page.getByRole('dialog', { name: title, exact: true });
  await dialog.waitFor();
  await settle(page);
  return dialog;
}

async function leave(page, dialog) {
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
}

// Measure from the outside of the actual border box, including the sheet border.
// The two distances differ in a footer whose inline and block padding differ.
async function measure(dialog, selectors) {
  return dialog.evaluate((root, controls) => {
    const outer = root.getBoundingClientRect();
    const round = value => Math.round(value * 100) / 100;
    const readings = {};
    for (const [name, selector] of Object.entries({ shell: '', ...controls })) {
      const node = selector ? root.querySelector(selector) : root;
      if (!node || !node.getClientRects().length) throw new Error(name + ' is missing: ' + selector);
      const box = node.getBoundingClientRect(), s = getComputedStyle(node);
      readings[name] = {
        size: [box.width, box.height].map(round),
        inset: [box.left - outer.left, box.top - outer.top, outer.right - box.right, outer.bottom - box.bottom].map(round),
        corners: [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius],
        paint: [s.color, s.backgroundColor, s.backgroundImage, s.boxShadow, s.borderColor], font: s.font,
      };
    }
    return readings;
  }, selectors);
}

const header = '.entry-sheet-header';
const actions = { cancel: '.entry-cancel', save: '.entry-save' };
const confirmation = { cancel: '.profile-form-actions button:first-child', confirm: '.profile-form-actions button:last-child' };

function checkShapes(readings, mobile) {
  const all = px => Array(4).fill(px + 'px');
  const top = ['28px','28px','0px','0px'];
  const headerCorners = ['27px','27px','0px','0px'];
  for (const view of ['meal','exercise','weight']) {
    assert.deepEqual(readings[view].shell.corners, all(mobile ? 0 : 28), view);
    assert.deepEqual(readings[view].header.corners, mobile ? all(0) : headerCorners, view);
    assert.deepEqual(readings[view].field.corners, all(14), view);
  }
  for (const view of ['picker','detail']) {
    assert.deepEqual(readings[view].shell.corners, mobile ? top : all(28), view);
    assert.deepEqual(readings[view].header.corners, headerCorners, view);
    assert.deepEqual(readings[view].header.inset.slice(0, 3), [1,1,1], view);
  }
  assert.deepEqual(readings.picker.grid.corners, all(20));
  assert.deepEqual(readings.picker.lastLeft.corners, ['14px','14px','14px','19px']);
  assert.deepEqual(readings.picker.lastRight.corners, ['14px','14px','19px','14px']);
  assert.equal(readings.picker.lastLeft.inset[0] - readings.picker.grid.inset[0], 1);
  assert.equal(Math.round(readings.picker.lastRight.inset[3] - readings.picker.grid.inset[3]), 1);
  for (const view of ['discard','deletion','signout']) {
    const { shell, confirm } = readings[view];
    assert.deepEqual(shell.corners, all(28), view);
    assert.equal(confirm.inset[2], confirm.inset[3], view);
    assert.deepEqual(confirm.corners, all(Math.max(10, 28 - confirm.inset[3])), view);
  }
}

async function touchWithLargeText(theme) {
  const { page, context } = await openLoopbackFixture(browser, 375, theme, theme, origin, { hasTouch: true });
  try {
    await page.addStyleTag({ content: ':root { font-size: 200% !important; }' });
    await page.getByRole('button', { name: 'Agregar comida', exact: true }).tap();
    const meal = page.getByRole('dialog', { name: 'Agregar comida', exact: true });
    // Keep the media promise pending while inspecting the camera controls.
    // No device or permission prompt is involved. Resolve only after closing.
    await page.evaluate(() => Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
      getUserMedia: () => new Promise(resolve => { window.finishSyntheticCamera = () => resolve({ getTracks: () => [] }); }),
    } }));
    const camera = meal.getByRole('button', { name: 'Tomar foto' });
    await camera.tap();
    const closeCamera = meal.getByRole('button', { name: 'Cerrar cámara' });
    const capture = meal.getByRole('button', { name: 'Capturar' });
    for (const control of [closeCamera,capture]) {
      const size = await control.boundingBox();
      assert.ok(size && size.width >= 44 && size.height >= 44);
      assert.equal(await control.evaluate(el => getComputedStyle(el).borderTopLeftRadius), '999px');
    }
    await closeCamera.tap();
    await capture.waitFor({ state: 'hidden' });
    await page.evaluate(() => window.finishSyntheticCamera());
    await settle(page);
    assert.ok(await camera.evaluate(el => el === document.activeElement));
    await meal.locator('#add-meal-description').fill('Ejemplo de prueba');
    await meal.locator('.entry-cancel').tap();
    const discard = page.getByRole('dialog', { name: '¿Descartar los cambios?' });
    await discard.waitFor();
    const labels = await discard.locator('button').evaluateAll(buttons => buttons.map(el => {
      const box = el.getBoundingClientRect();
      return { width: box.width, height: box.height, left: box.left, right: box.right, fits: el.scrollWidth <= el.clientWidth + 1 };
    }));
    for (const label of labels) assert.ok(label.width >= 44 && label.height >= 44 && label.left >= 0 && label.right <= 375 && label.fits);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), '32px');
    await discard.getByRole('button', { name: 'Descartar cambios' }).tap();
    await meal.waitFor({ state: 'hidden' });
    assert.deepEqual(await page.evaluate(() => [window.__homeQA.writes.length, window.__homeQA.aiCalls.length]), [0,0]);
    console.log(engine, 375, theme, '· toque y descarte a texto 200%');
  } finally {
    await context.close();
  }
}

try {
  browser = engine === 'chrome' ? await start() : await (await import(pathToFileURL(modulePath))).webkit.launch();
  assert.equal(browser.browserType().name(), engine === 'chrome' ? 'chromium' : 'webkit');
  if (reference) {
    assert.equal(reference.engine, engine);
    assert.equal(reference.version, browser.version());
  }
  for (const width of widths) for (const theme of ['light','dark']) {
    const { page, context, errors } = await openLoopbackFixture(browser, width, theme, theme, origin);
    try {
      assert.equal(await page.evaluate(() => window.__homeQA.phase), phase);
      const button = name => page.getByRole('button', { name, exact: true });
      const readings = {};
      const meal = await enter(page, button('Agregar comida'), 'Agregar comida');
      readings.meal = await measure(meal, { header, close: header + ' button', field: '#add-meal-description',
        select: '#add-meal-type', time: '#add-meal-time', photo: '.entry-photo-action', camera: '.entry-photo-action + .entry-photo-action', ...actions });
      await meal.locator('#add-meal-description').fill('Muestra sintética');
      const discard = await enter(page, meal.locator('.entry-cancel'), '¿Descartar los cambios?');
      readings.discard = await measure(discard, confirmation);
      await discard.getByRole('button', { name: 'Descartar cambios' }).press('Enter');
      await meal.waitFor({ state: 'hidden' });
      const exercise = await enter(page, button('Agregar ejercicio'), 'Agregar ejercicio');
      readings.exercise = await measure(exercise, { header, field: '#add-workout-activity', chip: '.entry-activity-chips button', ...actions });
      await leave(page, exercise);
      const weight = await enter(page, button('Editar peso'), 'Editar peso');
      readings.weight = await measure(weight, { header, field: 'input:not([type=hidden])', ...actions });
      await leave(page, weight);
      const picker = await enter(page, button('Abrir calendario mensual'), 'Elegir fecha');
      readings.picker = await measure(picker, { header, grid: '.home-month-grid', day: '.home-month-row button',
        lastLeft: '.home-month-row:last-child > :first-child button', lastRight: '.home-month-row:last-child > :last-child button',
        today: '.home-calendar-footer button' });
      const day = picker.locator('.home-month-row button[tabindex="0"]');
      await day.press('ArrowLeft');
      assert.ok(await day.evaluate(el => el === document.activeElement && el.matches(':focus-visible') && parseFloat(getComputedStyle(el).outlineWidth) > 0));
      await leave(page, picker);
      const record = await enter(page, page.locator('.daily-record-open').first(), 'Detalle del registro');
      readings.detail = await measure(record, { header, edit: '.record-detail-edit', remove: '.record-detail-delete' });
      await record.locator('.record-detail-delete').press('Enter');
      const deletion = page.locator('dialog[data-record-delete][open]');
      await deletion.waitFor();
      readings.deletion = await measure(deletion, confirmation);
      await leave(page, deletion);
      await leave(page, record);
      const mobile = width < 768;
      if (mobile) await go(page, 'Perfil');
      const trigger = page.locator(mobile ? '.profile-signout' : '.sidebar-signout');
      const signout = await enter(page, trigger, '¿Cerrar sesión?');
      readings.signout = await measure(signout, confirmation);
      assert.ok(await signout.getByRole('button', { name: 'Cancelar' }).evaluate(el => el === document.activeElement));
      await leave(page, signout);
      assert.ok(await trigger.evaluate(el => el === document.activeElement));
      if (!before) checkShapes(readings, mobile);
      for (const [view, elements] of Object.entries(readings)) {
        for (const [part, sample] of Object.entries(elements)) {
          if (!['shell','header','grid'].includes(part)) assert.ok(sample.size[0] >= 44 && sample.size[1] >= 44,
            [width, theme, view, part, sample.size].join(' '));
        }
      }
      const prior = reference?.rows.find(row => row.width === width && row.theme === theme);
      if (reference) {
        assert.ok(prior);
        for (const [view, elements] of Object.entries(readings)) {
          for (const [part, sample] of Object.entries(elements)) {
            const prev = prior.readings[view][part];
            for (const prop of ['size','inset','paint','font']) {
              assert.deepEqual(sample[prop], prev[prop], [engine, width, theme, view, part, prop].join(' '));
            }
          }
        }
      }
      assert.deepEqual(await page.evaluate(() => [window.__homeQA.writes.length, window.__homeQA.aiCalls.length,
        window.__homeQA.externalRequests, window.__homeQA.authEvents.length]), [0,0,0,0]);
      assert.deepEqual(errors.filter(e => engine !== 'webkit' || e !== 'ResizeObserver loop completed with undelivered notifications.'), []);
      rows.push({ width, theme, readings });
      console.log(engine, width, theme, '· ocho diálogos y restauración del foco');
    } finally {
      await context.close();
    }
  }
  if (!before) for (const theme of ['light','dark']) await touchWithLargeText(theme);
  if (option('results')) await writeFile(option('results'), JSON.stringify({ engine, version: browser.version(), rows }, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}
