import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { before, go, open, repo, start } from './browser.mjs';
import { installCoachCamera } from './coach-3c-camera-fixture.mjs';
import { installSignalSource } from './coach-3d-audio-source.mjs';
import { observeCoachErrors } from './coach-3c-qa-errors.mjs';

const webkit = process.argv.includes('--webkit');
const evidence = process.argv.includes('--capture');
const dir = path.join(repo, 'docs/evidence/liquid-glass-coach-3c1');
const pw = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(pw))).webkit.launch() : await start();
const button = (page, name) => page.getByRole('button', { name, exact: true });
const photo = page => button(page, 'Adjuntar foto de comida');
const chat = page => page.locator('.chat-messages');
const frame = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
const shot = async (page, name) => {
  if (evidence) await page.screenshot({ path: path.join(dir, name + '.jpg'), type: 'jpeg', quality: 86 });
};
async function seed(page) {
  await page.evaluate(() => {
    const qa = window.__homeQA;
    const key = 'calori:assistant:messages:' + qa.store.user.id + ':';
    const messages = Array.from({ length: 12 }, (_, index) => ({
      id: 'example-' + index, role: index % 2 ? 'bot' : 'user',
      text: index % 2 ? 'Registraste entrenamientos en cuatro días. Podemos revisar cómo distribuiste las sesiones.' : '¿Cómo viene mi objetivo de entrenar?',
    }));
    localStorage.setItem(key + qa.today, JSON.stringify(messages));
    localStorage.setItem(key + '2026-11-12', JSON.stringify(messages.slice(0, 4)));
    qa.goals[qa.account] = [{
      id: '00000000-0000-4000-8000-000000000055', type: 'workout_sessions', target: 3, status: 'active', version: 1,
      startDate: '2026-10-31', endDate: '2026-11-13', stepThreshold: null,
      createdAt: '2026-10-31T12:00:00Z', updatedAt: '2026-10-31T12:00:00Z',
    }];
  });
}
async function resizeText(page) {
  await page.locator('.assistant-view').evaluate(view => {
    const elements = Array.from(view.querySelectorAll('*')).filter(el => el instanceof HTMLElement);
    elements.forEach(el => {
      if (el.dataset.testDoubled) {
        el.style.removeProperty('font-size');
        delete el.dataset.testDoubled;
      }
    });
    const sizes = elements.map(el => parseFloat(getComputedStyle(el).fontSize));
    elements.forEach((el, index) => {
      el.style.fontSize = sizes[index] * 2 + 'px';
      el.dataset.testDoubled = 'true';
    });
  });
  await frame(page);
}
async function compact(theme) {
  const { page, context, errors } = await open(browser, 320, theme, theme, undefined, { isMobile: true, hasTouch: true });
  try {
    await page.evaluate(observeCoachErrors);
    await seed(page);
    await go(page, 'Coach');
    await page.locator('.chat-proactive[data-insight-kind]').waitFor();
    const disclosure = page.locator('.chat-composer-suggestions summary');
    await disclosure.tap();
    await resizeText(page);
    const suggestions = await chat(page).evaluate(el => el.clientHeight);
    if (theme === 'dark') await shot(page, before ? '01-antes-sugerencias-320' : '02-despues-sugerencias-320');
    for (const choice of await page.locator('.chat-suggestion-list button').all()) {
      await choice.scrollIntoViewIfNeeded();
      assert.ok(await choice.evaluate(el => {
        const box = el.getBoundingClientRect();
        const clip = el.parentElement.getBoundingClientRect();
        const top = Math.max(box.top, clip.top), bottom = Math.min(box.bottom, clip.bottom);
        return bottom > top && el.contains(document.elementFromPoint(box.x + box.width / 2, (top + bottom) / 2));
      }), 'Each suggestion is reachable at 200%');
    }
    await disclosure.tap();
    await installCoachCamera(page);
    const png = await page.evaluate(() => window.__coachCameraQA.png);
    await page.locator('.chat-composer input[type=file]').setInputFiles({ name: 'plato-sintetico.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    const editor = page.getByRole('textbox', { name: 'Mensaje para Coach' });
    const draft = 'Borrador largo con detalles de una comida.\n'.repeat(12);
    await editor.fill(draft);
    await resizeText(page);
    const photoDraft = await chat(page).evaluate(el => el.clientHeight);
    if (!before && theme === 'light') await shot(page, '03-foto-y-borrador-320');
    assert.equal(await editor.inputValue(), draft);
    assert.ok(await button(page, 'Quitar foto').isVisible());
    for (const control of [button(page, 'Quitar foto'), button(page, 'Iniciar dictado por voz'), button(page, 'Enviar mensaje')]) {
      const box = await control.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44);
    }
    const metrics = await page.evaluate(() => ({
      overflow: [...document.querySelectorAll('.assistant-view, .chat-composer-frame')].some(el => el.scrollWidth > el.clientWidth + 1),
      gap: document.querySelector('.bottom-nav-track').getBoundingClientRect().top - document.querySelector('.chat-composer-frame').getBoundingClientRect().bottom,
      calls: window.__homeQA.aiCalls.length,
      writes: window.__homeQA.writes.length,
    }));
    assert.equal(metrics.overflow, false);
    assert.ok(metrics.gap >= 0);
    assert.equal(metrics.calls + metrics.writes, 0);
    if (!before) {
      assert.ok(photoDraft >= 65 && suggestions >= 35, JSON.stringify({ photoDraft, suggestions }));
      assert.deepEqual(await page.evaluate(() => window.coachQAErrors), []);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ theme, width: 320, text: 200, suggestions, photoDraft, ...metrics }));
  } finally {
    await context.close();
  }
}

async function walkthrough(width, theme, record = false) {
  const { page, context, errors } = await open(browser, width, theme, theme, undefined, {
    isMobile: width < 768, hasTouch: width < 768,
    ...(record ? { recordVideo: { dir, size: { width: 375, height: 812 } } } : {}),
  });
  const video = page.video();
  const pause = () => record ? page.waitForTimeout(900) : Promise.resolve();
  try {
    await page.evaluate(observeCoachErrors);
    await seed(page);
    await go(page, 'Coach');
    await button(page, 'Mis objetivos').click();
    const goals = page.getByRole('dialog', { name: 'Mis objetivos' });
    await goals.getByText('5/3', { exact: true }).waitFor();
    assert.match(await goals.getByRole('progressbar').getAttribute('aria-valuetext'), /167\s*%/);
    await shot(page, width < 768 ? '04-objetivo-superado-375' : '05-objetivo-superado-1440');
    await pause();
    await button(goals, 'Editar objetivo').click();
    await goals.getByLabel('Nueva meta (sesiones)').fill('4');
    await button(goals, 'Revisar cambio').click();
    await button(goals, 'Confirmar modificación').waitFor();
    await shot(page, width < 768 ? '06-confirmacion-375' : '07-confirmacion-1440');
    await pause();
    await goals.getByRole('button', { name: /^Cerrar/ }).click();

    await installSignalSource(page);
    await installCoachCamera(page);
    await photo(page).click();
    await page.getByRole('menu', { name: 'Opciones de foto' }).waitFor();
    if (width < 768) await shot(page, '08-menu-fotos-375');
    await pause();
    await page.getByRole('menuitem', { name: 'Tomar foto' }).click();
    await page.waitForFunction(() => !!window.__coachCameraQA.release);
    await page.evaluate(() => window.__coachCameraQA.release());
    const camera = page.getByRole('dialog', { name: 'Tomar foto' });
    await camera.locator('video').waitFor();
    await page.waitForFunction(() => !document.querySelector('.chat-camera-capture').disabled);
    if (width > 768) await shot(page, '09-camara-1440');
    await pause();
    await camera.getByRole('button', { name: /cancelar/i }).click();

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await button(page, 'Iniciar dictado por voz').click();
    await page.locator('.chat-signal-meter[data-level="silent"]').waitFor();
    await page.evaluate(() => window.__signalQA.setGain(.35));
    await page.locator('.chat-signal-meter[data-level="active"]').waitFor();
    await shot(page, width < 768 ? '10-voz-activa-375' : '11-voz-activa-1440');
    await pause();
    await page.locator('.chat-recording-bar').getByRole('button', { name: 'Cancelar' }).click();
    await button(page, 'Historial').click();
    await page.locator('#coach-history-date').waitFor();
    if (width < 768) await shot(page, '12-historial-375');
    await pause();
    assert.deepEqual(await page.evaluate(() => window.coachQAErrors), []);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ width, theme, goals: '5/3', confirm: 'visible', photo: 'menu-to-camera', wave: 'active', browserErrors: 0 }));
  } finally {
    await context.close();
    if (video) {
      await video.saveAs(path.join(dir, 'recorrido.webm'));
      await video.delete();
    }
  }
}

try {
  if (evidence) await mkdir(dir, { recursive: true });
  if (!process.argv.includes('--walkthrough')) {
    for (const theme of ['dark', 'light']) await compact(theme);
  }
  if (!before && !process.argv.includes('--compact')) {
    await walkthrough(375, 'dark', evidence && !webkit);
    await walkthrough(1440, 'light');
  }
} finally {
  await browser.close();
}
