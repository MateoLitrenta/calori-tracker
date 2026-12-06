import { segmentOption } from './segmented-options.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { before, go, open, repo, start } from './browser.mjs';
import { seedActivityScenario } from './liquid-glass-home-2e-v3-fixtures.mjs';
import { button, openForm } from './liquid-glass-home-2d-flows.mjs';

const shapeStudy = process.argv.includes('--shapes');
if (shapeStudy) assert.ok(process.argv.includes('--gallery') && !['--video','--compare','--study'].some(flag => process.argv.includes(flag)),
  'El modo 2F de este recorrido genera la galería comparativa.');
const stage = shapeStudy ? 'liquid-glass-home-2f' : 'liquid-glass-home-2e-v4';
const folder = path.join(repo, 'docs/evidence', stage);
const group = before ? 'antes' : 'despues';
const view = (page, name) => button(page.locator('.ah-view-switch'), name);
const sizes = shapeStudy ? [[375, 812], [1440, 900]] : [[375, 812], [390, 844], [1024, 768], [1440, 900]];
const phase = stage + '-' + (before ? 'before' : 'after');
const settle = page => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
});
const align = (page, selector) => page.locator(selector).evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
const top = page => page.locator('.app-main').evaluate(el => el.scrollTo({ top: 0, behavior: 'instant' }));

async function init(page, width, height) {
  await page.setViewportSize({ width, height });
  assert.equal(await page.evaluate(() => window.__homeQA.phase), phase);
  await page.evaluate(seedActivityScenario, 'abundante');
  await settle(page);
  // Chromium can composite a resized backdrop one frame after DOM geometry settles.
  await page.waitForTimeout(400);
}
async function chooseSeptember(page) {
  const toggle = page.locator('.home-history-toggle');
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  await view(page, 'Mes').click();
  await button(page.locator('.ah-nav-actions'), 'Hoy').click();
  for (let i = 0; i < 2; i++) await button(page.locator('.ah-nav-actions'), 'Mes anterior').click();
  await page.locator('.ah-day[data-date="2026-09-23"]').click();
  assert.equal(await page.locator('.ah-day[data-date^="2026-09-"][data-completeness="with-meals"]').count(), 30);
}
async function shot(page, name, where = group) {
  await settle(page);
  await page.screenshot({ path: path.join(folder, where, name + '.jpg'), quality: 84, scale: 'css', caret: 'hide' });
}

// The three CSS swatches run only on the frozen reference for the design comparison.
const studies = {
  referencia: '',
  'a-neutro': { plate: '#252c2a', rail: '#2b302f', tint: '#ab5724', year: '#272b28', glint: '.11' },
  'b-tintado': { plate: '#302924', rail: '#3b2d24', tint: '#c47840', year: '#3a2e26', glint: '.16' },
  'c-adaptativo': { plate: '#222a27', rail: '#2a312d', tint: '#ed9555', year: '#272a26', glint: '.14' },
};
function swatchCss(name) {
  const s = studies[name];
  if (!s) return '';
  const track = 'html.dark .home-variants.fitness-home .home-history :is(.ah-view-switch, .ah-nav-actions)';
  const pigment = name === 'a-neutro' ? '#fff4e4' : '#271d16';
  return `html.dark {--glass-nav-glint:rgb(255 248 235 / ${s.glint});--glass-nav-reflection:rgb(255 248 235 / .03);}
    ${track}, html.dark :is(.bottom-nav-track,.app-sidebar) {
      background:linear-gradient(180deg,rgba(255,248,232,.035),transparent 9px),${s.rail}ed;
      border-color:rgba(138,150,142,.25);
      box-shadow:inset 0 1px rgba(255,251,240,.11),inset 0 -1px rgba(0,0,0,.3),0 2px 3px rgba(0,0,0,.38),0 7px 14px rgba(0,0,0,.2);}
    html.dark :is(.bottom-nav-indicator,.sidebar-nav-indicator),
    html.dark .home-variants.fitness-home .home-history .ah-view-switch .segmented-control-indicator {
      border-color:color-mix(in srgb,${s.tint} 75%,#ffe2c8);
      box-shadow:inset 0 1px rgba(255,219,175,.20),inset 0 -1px rgba(0,0,0,.18);
      background:linear-gradient(168deg,color-mix(in srgb,${s.tint} 91%,#ffdfc7),${s.tint});}
    html.dark :is(.bottom-nav-item,.sidebar-nav-item)[aria-current="page"],
    ${track} > button[aria-pressed="true"] {color:${pigment};}
    html.dark .ah-month[data-selected="true"] {background:${s.year};box-shadow:inset 0 0 0 1px ${s.tint},inset 0 2px 0 rgba(255,228,197,.09);}
    html.dark .home-variants.fitness-home .home-history .ah-detail {background:${s.plate};box-shadow:inset 0 1px rgba(184,200,187,.14),0 2px 4px #0003;}`;
}
async function explore(browser) {
  assert.ok(before);
  await mkdir(path.join(folder, 'exploracion'), { recursive: true });
  for (const [width, height] of [sizes[0], sizes.at(-1)]) {
    const { page, context, errors } = await open(browser, 375, 'dark', 'dark');
    try {
      await init(page, width, height);
      await top(page);
      await shot(page, width + '-dark-inicio');
      await chooseSeptember(page);
      await view(page, 'Año').click();
      await align(page, '.home-history');
      for (const name of Object.keys(studies)) {
        const style = name === 'referencia' ? null : await page.addStyleTag({ content: swatchCss(name) });
        await shot(page, width + '-' + name, 'exploracion');
        if (style) await style.evaluate(el => el.remove());
      }
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
}

// Compose adjacent portions of the real scroll viewport at the original width.
// Each slice excludes the fixed mobile capsule. Normal viewport photos retain it.
async function panorama(page, name) {
  const main = page.locator('.app-main');
  const geometry = await main.evaluate(el => {
    const box = el.getBoundingClientRect(), nav = document.querySelector('.app-bottom-nav');
    const navTop = nav?.getClientRects().length ? nav.getBoundingClientRect().top - 2 : innerHeight;
    return { x: Math.ceil(box.x), y: Math.ceil(box.y), width: Math.floor(box.width),
      height: Math.floor(Math.min(box.bottom, navTop) - box.y), total: el.scrollHeight,
      viewport: el.clientHeight };
  });
  const rows = [];
  let next = 0;
  while (next < geometry.total) {
    const offset = await main.evaluate((el, top) => { el.scrollTo({ top, behavior:'instant' }); return el.scrollTop; }, next);
    const skip = next - Math.round(offset);
    const height = Math.min(geometry.height - skip, geometry.total - next);
    if (height <= 0) break; // Only terminal space underneath the system capsule remains.
    const bytes = await page.screenshot({ scale:'css', caret:'hide', clip: {
      x: geometry.x, y: geometry.y + skip, width: geometry.width, height } });
    rows.push({ y: next, image: bytes.toString('base64') });
    next += height;
  }
  assert.ok(next >= geometry.total - (geometry.viewport - geometry.height) - 1);
  const encoded = await page.evaluate(async ({ rows, width, height }) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    for (const row of rows) {
      const image = new Image();
      image.src = 'data:image/png;base64,' + row.image;
      await image.decode();
      context.drawImage(image, 0, row.y);
    }
    return canvas.toDataURL('image/jpeg', .82).split(',')[1];
  }, { rows, width: geometry.width, height: next });
  await writeFile(path.join(folder, group, name + '-recorrido.jpg'), Buffer.from(encoded, 'base64'));
}

async function gallery(browser, width, height, theme) {
  const { page, context, errors } = await open(browser, 375, theme, theme);
  const prefix = width + '-' + theme + '-';
  const detailsOnly = process.argv.includes('--details-only');
  const capture = async (name, selector) => {
    if (selector) await align(page, selector);
    if (detailsOnly && !['hoy-pulsado','formulario','confirmacion','aviso','recibo'].includes(name)) return;
    await shot(page, prefix + name);
  };
  try {
    await init(page, width, height);
    await top(page);
    await capture('inicio');
    await capture('habitos', '.daily-habits-block');
    await capture('registros', '.daily-logs');
    await chooseSeptember(page);
    await capture('mes', '.home-history');
    if (!detailsOnly) await panorama(page, width + '-' + theme);
    await capture('detalle', '.ah-detail');
    await view(page, 'Semana').click();
    await capture('semana', '.home-history');
    await view(page, 'Año').click();
    await capture('ano', '.home-history');
    if (width < 768) await capture('mes-seleccionado', '[data-month="2026-09"]');
    await button(page.locator('.ah-nav-actions'), 'Hoy').click();
    const next = button(page.locator('.ah-nav-actions'), 'Año siguiente');
    assert.ok(await next.isDisabled());
    await align(page, '.home-history');
    const current = button(page.locator('.ah-nav-actions'), 'Hoy');
    const target = await current.boundingBox();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2);
    await page.mouse.down();
    assert.ok(await current.evaluate(el => el.matches(':active')));
    await page.waitForTimeout(400);
    await capture('hoy-pulsado');
    await page.mouse.up();
    await page.mouse.move(0, 0);

    const form = (await openForm(page, 'Agregar comida')).window;
    const description = form.locator('#add-meal-description');
    await description.fill('Prueba de superficie de Inicio');
    await form.locator('#add-meal-time').fill('12:00');
    await form.locator('#add-meal-calories').fill('350');
    await capture('formulario');
    await page.keyboard.press('Escape');
    const confirm = page.locator('dialog[data-discard-draft][open]');
    await confirm.waitFor();
    assert.ok(await button(confirm, 'Seguir editando').evaluate(el => el === document.activeElement));
    await page.waitForTimeout(400);
    await capture('confirmacion');
    await button(confirm, 'Seguir editando').click();
    await page.evaluate(() => { window.__homeQA.failed = true; });
    await button(form, 'Guardar comida').click();
    await form.locator('.meal-write-error').waitFor();
    await capture('aviso');
    await page.evaluate(() => { window.__homeQA.failed = false; });
    await button(form, 'Guardar comida').click();
    await page.getByRole('complementary', {name:'Confirmación de comida'}).waitFor();
    await capture('recibo');
    assert.deepEqual(await page.evaluate(() => [window.__homeQA.writes.map(w => w.status),
      window.__homeQA.aiCalls.length, window.__homeQA.externalRequests]), [['failed','confirmed'],0,0]);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

async function record(browser, width, height) {
  const { context, page, errors } = await open(browser, 375, 'light', 'light', undefined, {
    recordVideo: { dir: path.join(repo, '../home-2e-v4-recording'), size: {width,height} } });
  const video = page.video();
  const pause = () => page.waitForTimeout(500);
  try {
    await init(page, width, height);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await top(page);
    await pause();
    if (width >= 768) {
      await button(page, 'Cambiar Tema').click();
      await pause();
      await button(page.locator('.appearance-picker'), 'Oscuro').click();
    } else {
      await go(page, 'Perfil');
      await segmentOption(page.locator('.profile-theme-control'), 'Oscuro').click();
      await pause();
      await go(page, 'Inicio');
    }
    assert.ok(await page.locator('html').evaluate(el => el.classList.contains('dark')));
    await top(page);
    await pause();
    await page.locator('.daily-habits-block').evaluate(el => el.scrollIntoView({block:'start',behavior:'smooth'}));
    await pause();
    await page.locator('.daily-logs').evaluate(el => el.scrollIntoView({block:'start',behavior:'smooth'}));
    await pause();
    await chooseSeptember(page);
    await align(page, '.home-history');
    await pause();
    for (const name of ['Semana','Año']) {
      await view(page, name).click();
      await pause();
    }
    await page.locator('[data-month="2026-09"]').click();
    await pause();
    await button(page.locator('.ah-nav-actions'), 'Hoy').click();
    await pause();
    assert.deepEqual(errors, []);
    assert.deepEqual(await page.evaluate(() => [window.__homeQA.writes.length,window.__homeQA.externalRequests,window.__homeQA.aiCalls.length]), [0,0,0]);
  } finally {
    await context.close();
    await video.saveAs(path.join(folder, group, width + '-cambio-de-tema.webm'));
    await video.delete();
  }
}

async function compareImages(browser) {
  const baseline = path.join(folder, 'antes'), candidate = path.join(folder, 'despues');
  const frames = (await readdir(baseline)).filter(name => name.endsWith('.jpg')).sort();
  assert.deepEqual((await readdir(candidate)).filter(name => name.endsWith('.jpg')).sort(), frames);
  const page = await browser.newPage();
  const results = [];
  try {
    for (const name of frames) {
      const first = await readFile(path.join(baseline, name));
      const second = await readFile(path.join(candidate, name));
      if (first.equals(second)) { results.push({ name, percent:0 }); continue; }
      const delta = await page.evaluate(async bytes => {
        const bitmaps = await Promise.all(bytes.map(async encoded => {
          const image = new Image();
          image.src = 'data:image/jpeg;base64,' + encoded;
          await image.decode();
          return image;
        }));
        const [a,b] = bitmaps;
        if (a.width !== b.width || a.height !== b.height) throw Error('Cambió la geometría de la imagen');
        const canvas = document.createElement('canvas');
        canvas.width = a.width; canvas.height = a.height;
        const ctx = canvas.getContext('2d', {willReadFrequently:true});
        const data = bitmaps.map(image => {
          ctx.drawImage(image, 0, 0);
          return ctx.getImageData(0,0,canvas.width,canvas.height).data;
        });
        let changed = 0, x0=a.width, y0=a.height, x1=0, y1=0;
        for (let i=0; i<data[0].length; i+=4) {
          if ([0,1,2].some(c => data[0][i+c] !== data[1][i+c])) {
            changed++;
            const x = (i/4) % a.width, y = Math.floor(i/4/a.width);
            x0=Math.min(x0,x); y0=Math.min(y0,y); x1=Math.max(x1,x); y1=Math.max(y1,y);
          }
        }
        return { percent:+(100*changed/(a.width*a.height)).toFixed(4),
          bounds: changed ? [x0,y0,x1,y1] : null };
      }, [first.toString('base64'),second.toString('base64')]);
      results.push({name,...delta});
    }
  } finally { await page.close(); }
  console.log(JSON.stringify(results));
}

await mkdir(path.join(folder, group), { recursive: true });
const browser = await start();
try {
  if (process.argv.includes('--study')) await explore(browser);
  if (process.argv.includes('--gallery')) {
    for (const [width, height] of sizes) for (const theme of ['light','dark']) {
      const only = process.argv.find(v => v.startsWith('--only='))?.slice(7);
      if (only && only !== width + '-' + theme) continue;
      await gallery(browser, width, height, theme);
      console.log(group, width, theme);
    }
  }
  if (process.argv.includes('--video')) {
    assert.ok(!before);
    for (const [width, height] of [sizes[0], sizes[2]]) await record(browser, width, height);
  }
  if (process.argv.includes('--compare')) await compareImages(browser);
} finally { await browser.close(); }
