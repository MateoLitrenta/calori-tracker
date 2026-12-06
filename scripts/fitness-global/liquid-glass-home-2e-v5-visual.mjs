import { segmentOption } from './segmented-options.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { before, go, open, origin, repo, start } from './browser.mjs';

const engine = process.argv.includes('--webkit') ? 'webkit' : 'chrome';
const filming = process.argv.includes('--video');
const dayOnly = process.argv.includes('--day-only');
const directory = path.join(repo, 'docs/evidence/liquid-glass-home-2e-v5', before ? 'antes' : 'despues');
const phase = 'liquid-glass-home-2e-v5-' + (before ? 'before' : 'after');
const pw = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = engine === 'chrome' ? await start() : await (await import(pathToFileURL(pw))).webkit.launch();
const name = (root, label) => root.getByRole('button', {name:label, exact:true});
const settle = page => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
});
const isFocused = control => control.evaluate(node => node === document.activeElement);
const signOutState = page => page.evaluate(() => ({
  calls:window.__homeQA.authEvents.length, session: Boolean(window.__homeQA.store.user), path:location.pathname,
}));

// A short, synthetic slate precedes the first interaction. Decode it so that a
// slow font load or a fast host cannot put empty startup frames in the result.
async function finishVideo(raw, output) {
  const decoder = await browser.newPage();
  try {
    const start = await decoder.evaluate(async encoded => {
      const film = document.createElement('video');
      const once = event => new Promise((resolve, reject) => {
        film.addEventListener(event, resolve, {once:true});
        film.addEventListener('error', reject, {once:true});
      });
      const metadata = once('loadedmetadata');
      film.src = 'data:video/webm;base64,' + encoded;
      await metadata;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', {willReadFrequently:true});
      async function slateAt(time) {
        const seek = once('seeked');
        film.currentTime = time;
        await seek;
        ctx.drawImage(film, Math.floor(film.videoWidth / 2), Math.floor(film.videoHeight / 2), 1, 1, 0, 0, 1, 1);
        const [r,g,b] = ctx.getImageData(0,0,1,1).data;
        return r < 24 && g > 190 && b < 24;
      }
      let lastSlate = 0;
      for (let t = .1; t < film.duration; t += .25) {
        const slate = await slateAt(t);
        if (slate) lastSlate = t;
        if (lastSlate && !slate) {
          for (let f = lastSlate + .04; f <= t + .04; f += .04) if (!(await slateAt(f))) return f + .04;
        }
      }
      throw Error('No se encontró el inicio del recorrido en la grabación');
    }, (await readFile(raw)).toString('base64'));
    execFileSync(process.env.QA_FFMPEG || 'ffmpeg', ['-hide_banner','-v','error','-y','-ss',start.toFixed(2),'-i',raw,
      '-an','-c:v','libvpx','-deadline','realtime','-cpu-used','5','-crf','10','-b:v','2400k',output]);
    console.log('Video desde el primer estado útil', output, '· arranque recortado', start.toFixed(2), 's');
  } finally { await decoder.close(); }
}

async function run(width, height, theme) {
  const desktop = width >= 768;
  const video = filming && !before && engine === 'chrome' && theme === 'dark';
  const options = {deviceScaleFactor:2, hasTouch:!desktop};
  if (video) options.recordVideo = { dir:path.join(repo, '../home-2e-v5-recording'), size:{width,height} };
  const { page, context, errors } = await open(browser, 375, theme, theme, undefined, options);
  page.setDefaultTimeout(40000);
  const clip = page.video();
  let verified = false;
  const prefix = width + '-' + theme + '-';
  const interact = control => desktop ? control.click() : control.tap();
  const pause = () => video ? page.waitForTimeout(440) : settle(page);
  async function frame(key, target, {maxWidth, padding = 12} = {}) {
    await settle(page);
    if (engine !== 'chrome' || video) return;
    if (!target) {
      await page.screenshot({path:path.join(directory, prefix + key + '.jpg'), quality:85, scale:'css', caret:'hide'});
      return;
    }
    const b = await target.boundingBox();
    assert.ok(b && b.width && b.height, key);
    const x = Math.max(0, Math.floor(b.x - padding));
    const y = Math.max(0, Math.floor(b.y - padding));
    const region = {x,y,width:Math.min(width - x, Math.ceil(Math.min(b.width, maxWidth ?? b.width) + padding * 2)),
      height:Math.min(height - y, Math.ceil(b.height + padding * 2))};
    assert.ok(region.width > 0 && region.height > 0, key);
    await page.screenshot({path:path.join(directory, prefix + key + '.png'), clip:region, scale:'device', caret:'hide'});
  }
  async function pointerStates(button, target, key) {
    if (!desktop) return;
    await button.hover();
    await page.waitForTimeout(230);
    await frame(key + '-hover', target);
    await page.mouse.down();
    try {
      assert.ok(await button.evaluate(el => el.matches(':active')));
      await page.waitForTimeout(180);
      await frame(key + '-pulsado', target);
      await pause();
      // Release outside so a press captured for appearance does not activate a command.
      await page.mouse.move(width - 2, 2);
    } finally { await page.mouse.up(); }
  }
  try {
    await page.setViewportSize({width,height});
    await page.goto(origin + '/qa?controls=0&clock=monday&theme=' + theme, {waitUntil:'commit', timeout:90000});
    await page.locator('.home-variants').waitFor();
    assert.equal(await page.evaluate(() => window.__homeQA.phase), phase);
    if (video) await page.emulateMedia({reducedMotion:'no-preference'});
    await settle(page);
    const returnToToday = name(page.locator('.home-date-nav'), 'Hoy');
    if (await returnToToday.isVisible()) await interact(returnToToday);
    await page.mouse.move(width - 2, 2);
    await page.waitForTimeout(320);
    const monday = page.locator('.home-week-days [data-day="2026-11-30"]');
    assert.equal(await monday.getAttribute('aria-pressed'), 'true');
    if (video) {
      const slate = await page.evaluateHandle(() => {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:lime;pointer-events:none';
        document.body.append(overlay);
        return overlay;
      });
      await page.waitForTimeout(750);
      await slate.evaluate(node => node.remove());
    }
    await pause();
    await frame('lun-30', page.locator('.home-week-days'), {maxWidth:200});
    if (desktop) await pointerStates(monday, monday, 'lun-30');
    if (dayOnly) return;
    // Show the real selection travelling between two earlier weekdays.
    await interact(name(page.locator('.home-date-nav'), 'Semana anterior'));
    await interact(page.locator('.home-week-days [data-day="2026-11-27"]'));
    await pause();
    await interact(name(page.locator('.home-date-nav'), 'Hoy'));
    assert.equal(await monday.getAttribute('aria-pressed'), 'true');
    const toggle = page.locator('.home-history-toggle');
    if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await interact(toggle);
    const track = page.locator('.ah-view-switch');
    const month = name(track, 'Mes'), year = name(track, 'Año');
    await interact(month);
    await track.evaluate(el => el.scrollIntoView({block:'center',behavior:'instant'}));
    await page.mouse.move(width - 2, 2);
    await pause();
    await frame('periodos', track);
    await pointerStates(year, track, 'periodos');
    await interact(year);
    await pause();
    assert.equal(await year.getAttribute('aria-pressed'), 'true');
    const opposite = theme === 'light' ? 'Oscuro' : 'Claro';
    const original = theme === 'light' ? 'Claro' : 'Oscuro';
    if (desktop) {
      const button = page.locator('.app-sidebar .appearance-trigger');
      await frame('tema', button);
      await pointerStates(button, button, 'tema');
      await interact(button);
      await frame('menu-tema', page.locator('.app-sidebar .appearance-picker'));
      await interact(name(page.locator('.app-sidebar .appearance-picker'), opposite));
      await pause();
      await interact(button);
      await interact(name(page.locator('.app-sidebar .appearance-picker'), original));
    } else {
      await go(page, 'Perfil');
      const picker = page.locator('.profile-theme-control');
      await picker.scrollIntoViewIfNeeded();
      await frame('tema-perfil', picker);
      await interact(segmentOption(picker, opposite));
      await pause();
      await interact(segmentOption(picker, original));
    }
    assert.equal(await page.locator('html').evaluate(el => el.classList.contains('dark')), theme === 'dark');
    const trigger = page.locator(desktop ? '.app-sidebar .sidebar-signout' : '.profile-signout');
    await trigger.scrollIntoViewIfNeeded();
    await frame('salida', trigger);
    await pointerStates(trigger, trigger, 'salida');
    if (desktop) {
      await trigger.focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
      assert.ok(await isFocused(trigger));
      await frame('salida-foco', trigger);
    }
    await interact(trigger);
    const dialog = page.locator('dialog[open]').filter({has:page.getByRole('heading', {name:'¿Cerrar sesión?'})});
    if (before && desktop) {
      await page.locator('.landing-page').waitFor();
      assert.deepEqual(await signOutState(page), {calls:1,session:false,path:'/'});
      await frame('tras-pulsar-salida');
    } else {
      await dialog.waitFor();
      const cancel = name(dialog, 'Cancelar');
      assert.ok(await isFocused(cancel));
      assert.deepEqual(await signOutState(page), {calls:0,session:true,path:'/app'});
      await frame('tras-pulsar-salida');
      await pause();
      if (before) {
        await interact(cancel);
      } else {
        const confirm = name(dialog, 'Cerrar sesión');
        assert.ok(await dialog.getByText('Podrás volver a iniciar sesión cuando quieras. Tus registros guardados se conservarán.', {exact:true}).isVisible());
        for (const action of ['cancel','escape']) {
          if (action === 'cancel') await interact(cancel);
          else await page.keyboard.press('Escape');
          await dialog.waitFor({state:'hidden'});
          assert.ok(await isFocused(trigger));
          assert.deepEqual(await signOutState(page), {calls:0,session:true,path:'/app'});
          await interact(trigger);
        }
        await page.evaluate(() => {window.__homeQA.signOutError = true;});
        await interact(confirm);
        await dialog.getByRole('alert').waitFor();
        assert.deepEqual(await signOutState(page), {calls:1,session:true,path:'/app'});
        await frame('fallo-y-reintento');
        await pause();
        await page.evaluate(() => {
          const qa = window.__homeQA;
          qa.signOutError = false;
          qa.signOutGate = new Promise(done => { qa.resolveSignOut = done; });
        });
        await interact(confirm);
        assert.ok(await cancel.isDisabled());
        await page.keyboard.press('Escape');
        assert.ok(await dialog.isVisible());
        assert.deepEqual(await signOutState(page), {calls:2,session:true,path:'/app'});
        await frame('procesando');
        await pause();
        await page.evaluate(() => window.__homeQA.resolveSignOut());
        await page.locator('.landing-page').waitFor();
        assert.deepEqual(await signOutState(page), {calls:2,session:false,path:'/'});
        await pause();
      }
    }
    assert.deepEqual(await page.evaluate(() => [window.__homeQA.writes.length,window.__homeQA.aiCalls.length,window.__homeQA.externalRequests]), [0,0,0]);
    assert.deepEqual(errors, []);
    verified = true;
    console.log(engine, prefix, phase, 'ok');
  } finally {
    await context.close();
    if (clip) {
      const raw = path.join(repo, '../home-2e-v5-recording', width + '-completo.webm');
      await clip.saveAs(raw);
      await clip.delete();
      if (verified) await finishVideo(raw, path.join(directory, width + '-interacciones.webm'));
    }
  }
}

try {
  await mkdir(directory,{recursive:true});
  const requestedWidth = process.argv.find(arg => arg.startsWith('--width='))?.slice(8);
  for (const [width,height] of [[375,812],[1440,900]]) {
    if (requestedWidth && Number(requestedWidth) !== width) continue;
    for (const theme of filming ? ['dark'] : ['light','dark']) await run(width,height,theme);
  }
} finally { await browser.close(); }
