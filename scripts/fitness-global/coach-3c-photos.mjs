import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { go, open, repo, start } from './browser.mjs';
import { simulateViewport } from './coach-qa-viewport.mjs';
import { installCoachCamera } from './coach-3c-camera-fixture.mjs';

const webkit = process.argv.includes('--webkit');
const pw = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(pw))).webkit.launch() : await start();
const results = [];
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function exercise(width, theme) {
  const mobile = width === 320;
  const activate = locator => mobile ? locator.tap() : locator.click();
  const { context, page, errors } = await open(browser, width, 'system', theme, undefined, { isMobile: mobile, hasTouch: mobile });
  try {
    assert.equal(await page.evaluate(() => window.__homeQA.phase), 'liquid-glass-coach-3c-after');
    await page.evaluate(simulateViewport);
    await go(page, 'Coach');
    await installCoachCamera(page);
    const editor = page.getByRole('textbox', { name: 'Mensaje para Coach' });
    const attach = button(page, 'Adjuntar foto de comida');
    const menu = page.getByRole('menu', { name: 'Opciones de foto' });
    const take = menu.getByRole('menuitem', { name: 'Tomar foto' });
    const gallery = menu.getByRole('menuitem', { name: 'Elegir de galería' });
    const dialog = page.getByRole('dialog', { name: 'Tomar foto' });
    const capture = button(page, 'Capturar');
    const draft = 'Borrador de comida sintética';
    await editor.fill(draft);
    await editor.evaluate(el => el.setSelectionRange(3, 9));
    if (mobile) {
      await page.addStyleTag({ content: `html { font-size: 200%; }
        .chat-textarea { font-size: 1rem !important; }` });
      await page.evaluate(() => window.simulateCoachViewport({ reduction: 250, offsetTop: 12, keyboard: true }));
      await page.locator('[data-coach-keyboard="open"]').waitFor();
    }
    await activate(attach);
    await menu.waitFor();
    assert.equal(await attach.getAttribute('aria-expanded'), 'true');
    assert.equal(await attach.getAttribute('aria-controls'), await menu.getAttribute('id'));
    assert.equal(await take.evaluate(el => el === document.activeElement), true);
    const geometry = await menu.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      const trigger = el.parentElement.querySelector('.chat-image-button').getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        top: bounds.top, bottom: bounds.bottom, left: bounds.left, right: bounds.right,
        visualTop: visualViewport.offsetTop, visualBottom: visualViewport.offsetTop + visualViewport.height,
        width: innerWidth, triggerTop: trigger.top, duration: style.transitionDuration,
        radius: parseFloat(style.borderRadius), itemRadius: parseFloat(getComputedStyle(el.querySelector('button')).borderRadius),
        buttons: [...el.querySelectorAll('button')].map(item => [item.offsetWidth, item.offsetHeight]),
      };
    });
    assert.ok(geometry.top >= geometry.visualTop + 6 && geometry.bottom <= geometry.visualBottom, JSON.stringify(geometry));
    assert.ok(geometry.left >= 0 && geometry.right <= geometry.width && geometry.bottom < geometry.triggerTop);
    assert.equal(geometry.duration, '0s');
    assert.equal(geometry.radius - geometry.itemRadius, 6);
    assert.ok(geometry.buttons.every(([w, h]) => w >= 44 && h >= 44));
    await page.keyboard.press('End');
    assert.equal(await gallery.evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('ArrowDown');
    assert.equal(await take.evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert.equal(await attach.evaluate(el => el === document.activeElement), true);
    assert.equal(await editor.inputValue(), draft);
    assert.deepEqual(await editor.evaluate(el => [el.selectionStart, el.selectionEnd]), [3, 9]);

    await activate(attach);
    await menu.waitFor();
    const chooser = page.waitForEvent('filechooser');
    await activate(gallery);
    const png = await page.evaluate(() => window.__coachCameraQA.png);
    await (await chooser).setFiles({ name: 'sintetica.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await page.getByAltText('Foto de comida adjunta').waitFor();
    assert.equal(await attach.evaluate(el => el === document.activeElement), true);
    await button(page, 'Quitar foto').click();
    if (mobile) await page.evaluate(() => window.simulateCoachViewport());

    await activate(attach);
    await activate(take);
    await dialog.getByRole('status').waitFor();
    assert.equal(await capture.isEnabled(), false);
    await page.waitForFunction(() => !!window.__coachCameraQA.release);
    await page.evaluate(() => window.__coachCameraQA.release());
    await page.waitForFunction(() => !document.querySelector('.chat-camera-capture')?.disabled);
    assert.equal(await dialog.getByRole('status').count(), 0);
    const camera = await dialog.evaluate(el => ({
      overflow: el.scrollWidth - el.clientWidth,
      controls: [...el.querySelectorAll('button')].map(item => [item.offsetWidth, item.offsetHeight]),
      video: el.querySelector('video').srcObject.getVideoTracks().length,
      nativeCanvasStream: window.__coachCameraQA.nativeCanvasStream,
    }));
    assert.equal(camera.overflow, 0);
    assert.equal(camera.video, 1);
    assert.ok(camera.controls.every(([w, h]) => w >= 44 && h >= 44));
    await activate(capture);
    await page.getByAltText('Foto de comida adjunta').waitFor();
    assert.equal(await page.evaluate(() => window.__coachCameraQA.streams[0].getTracks().every(t => t.readyState === 'ended')), true);
    assert.deepEqual(await page.evaluate(() => window.__coachCameraQA.requests), [{ audio: false, video: { facingMode: { ideal: 'environment' } } }]);
    assert.equal(await editor.inputValue(), draft);
    await button(page, 'Quitar foto').click();

    await activate(attach);
    await activate(take);
    await dialog.getByRole('status').waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await attach.evaluate(el => el === document.activeElement), true);
    await page.evaluate(() => window.__coachCameraQA.release());
    await page.waitForFunction(() => window.__coachCameraQA.streams[1]?.getTracks().every(t => t.readyState === 'ended'));
    assert.equal(await page.getByAltText('Foto de comida adjunta').count(), 0);

    await page.evaluate(() => { window.__coachCameraQA.deny = true; });
    await activate(attach);
    await activate(take);
    await page.getByText('No pude acceder a la cámara.', { exact: false }).last().waitFor();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await attach.evaluate(el => el === document.activeElement), true);
    assert.equal(await page.evaluate(() => window.__homeQA.aiCalls.length), 0);
    assert.equal(await page.evaluate(() => window.__homeQA.writes.length), 0);
    assert.deepEqual(errors, []);
    results.push({ width, theme, text: mobile ? 200 : 100, geometry, camera });
  } finally {
    await context.close();
  }
}

try {
  for (const width of [320, 1440]) {
    for (const theme of ['light', 'dark']) await exercise(width, theme);
  }
  console.log(JSON.stringify({ engine: browser.version(), results }, null, 2));
} finally {
  await browser.close();
}
