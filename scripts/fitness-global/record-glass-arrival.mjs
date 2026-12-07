// Real-time recording. The panels crop the three live Calori views at the same scale.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [phase, origin, directory] = process.argv.slice(2);
assert.ok(['antes', 'despues'].includes(phase));
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(directory);
await mkdir(directory, { recursive: true });
const { chromium } = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE))) : await import('playwright');
const browser = await chromium.launch({ channel: 'chrome' });
const viewport = { width: 1212, height: 272 };
const context = await browser.newContext({ viewport, recordVideo: { dir: directory, size: viewport },
  locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires', reducedMotion: 'no-preference', serviceWorkers: 'block' });

try {
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const video = page.video();
  const stage = origin + '/__arrivals';
  await page.route(stage, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Calori · Llegada de Liquid Glass</title>' }));
  await page.goto(stage);
  await page.setContent(`<style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #171e19; color: #f4f1e8; font: 600 15px system-ui; overflow: hidden; }
    body[data-light] { background: #f1efe6; color: #212922; }
    header { display: flex; justify-content: space-between; padding: 12px; line-height: 20px; }
    main { display: grid; grid-template-columns: repeat(3, 390px); gap: 12px; justify-content: center; }
    h2 { margin: 0; padding: 6px 8px; font-size: 15px; }
    .crop { position: relative; overflow: hidden; height: 184px; border-radius: 10px; background: #202820; }
    body[data-light] .crop { background: #eeeae1; }
    body[data-preparing] iframe { opacity: 0; }
    iframe { position: absolute; display: block; border: 0; inset: 0 auto auto 0; width: 390px; height: 810px; }
    #pointer { display: none; position: fixed; z-index: 1; width: 18px; height: 18px; border: 2px solid white;
      box-shadow: 0 0 0 1px #202520; border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; }
    #pointer[data-down] { background: #fffb; }
  </style>
  <body data-preparing><header><span>Calori · ${phase === 'antes' ? 'Base revisada' : 'Candidato'}</span>
    <span id="state">Preparando las vistas</span></header>
  <main>${[['ref', 'Datos · Selector aprobado'], ['nav', 'Navegación inferior'], ['date', 'Inicio · Calendario superior']].map(([key, title]) =>
    '<div><h2>' + title + '</h2><div class="crop"><iframe title="' + key + '"></iframe></div></div>').join('')}</main>
  <i id="pointer" aria-hidden="true"></i>`);
  const frame = key => page.frameLocator('iframe[title="' + key + '"]');
  const group = { ref: '.charts-period', nav: '.bottom-nav-track', date: '.home-week-days' };
  const nav = (key, name) => frame(key).locator('.bottom-nav-track').getByRole('button', { name, exact: true });
  const day = iso => frame('date').locator(group.date + ' [data-day="' + iso + '"]');
  const period = name => frame('ref').locator(group.ref).getByRole('radio', { name, exact: true });
  const pause = ms => page.waitForTimeout(ms);
  const description = label => page.locator('#state').evaluate((el, label) => { el.textContent = label; }, label);
  async function place(key, selector) {
    const y = await frame(key).locator(selector).evaluate(async el => {
      await document.fonts.ready;
      return el.getBoundingClientRect().top;
    });
    await page.locator('iframe[title="' + key + '"]').evaluate((el, y) => { el.style.top = 80 - y + 'px'; }, y);
  }
  async function scene(theme) {
    const label = theme === 'dark' ? 'Oscuro' : 'Claro';
    await description(label + ' · Preparando las vistas');
    await page.locator('body').evaluate(el => el.setAttribute('data-preparing', ''));
    await page.locator('body').evaluate((el, theme) => { el.toggleAttribute('data-light', theme === 'light'); }, theme);
    await page.locator('#pointer').evaluate(el => { el.style.display = 'none'; });
    await page.locator('iframe').evaluateAll((frames, url) => frames.forEach(el => {
      el.style.removeProperty('top');
      el.src = url;
    }), origin + '/qa?controls=0&reset=1&theme=' + theme);
    const themed = (theme === 'dark' ? 'html.dark' : 'html:not(.dark)') + ' .home-week-days [aria-pressed=true]';
    await Promise.all(['ref', 'nav', 'date'].map(key => frame(key).locator(themed).waitFor({ state: 'attached' })));
    // Position each live view before the recorded input. The recorded gestures use real pointer events.
    await place('ref', group.nav);
    await nav('ref', 'Datos').click();
    if (!await day('2026-11-24').count()) {
      await place('date', '.home-date-heading');
      await frame('date').getByRole('button', { name: /semana anterior/i }).click();
    }
    await period('Semana').waitFor({ state: 'attached' });
    await day('2026-11-24').waitFor({ state: 'attached' });
    for (const key of ['ref', 'nav', 'date']) await place(key, group[key]);
    await page.locator('body').evaluate(el => el.removeAttribute('data-preparing'));
    await description(label + ' · Selección en reposo');
    await pause(520);
    await description(label + ' · Llegada');
    for (const option of [period('Mes'), nav('nav', 'Coach'), day('2026-11-25')]) {
      await tap(option);
      await pause(520);
    }
    await description(label + ' · Regreso');
    for (const option of [period('Semana'), nav('nav', 'Inicio'), day('2026-11-24')]) {
      await tap(option);
      await pause(520);
    }
    assert.equal(await period('Semana').getAttribute('aria-checked'), 'true');
    assert.equal(await nav('nav', 'Inicio').getAttribute('aria-current'), 'page');
    assert.equal(await day('2026-11-24').getAttribute('aria-pressed'), 'true');
    await pause(420);
  }
  async function tap(option) {
    const box = await option.boundingBox();
    assert.ok(box && box.height >= 44 && box.width >= 44, JSON.stringify(box));
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    assert.ok(y > 85 && y < viewport.height - 20, JSON.stringify(box));
    assert.ok(await option.evaluate(el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }));
    await page.locator('#pointer').evaluate((el, { x, y }) => {
      el.style.cssText = 'display:block;left:' + x + 'px;top:' + y + 'px';
      el.setAttribute('data-down', '');
    }, { x, y });
    await page.mouse.move(x, y);
    await page.mouse.down();
    await pause(100);
    await page.mouse.up();
    await page.locator('#pointer').evaluate(el => el.removeAttribute('data-down'));
  }
  await scene('dark');
  await scene('light');
  assert.deepEqual(errors, []);
  await page.close();
  await video.saveAs(resolve(directory, phase + '.webm'));
  await video.delete();
} finally {
  await context.close();
  await browser.close();
}
