// Capture the real Calori components using the loopback synthetic fixture.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [before, after, directory] = process.argv.slice(2);
for (const url of [before, after]) assert.match(url ?? '', /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(directory);
await mkdir(directory, { recursive: true });
const { chromium } = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE))) : await import('playwright');
const browser = await chromium.launch({ channel: 'chrome' });
const fixture = (origin, theme) => origin + '/qa?controls=0&reset=1&theme=' + theme;
const names = { day: '.home-week-indicator', sidebar: '.sidebar-nav-indicator', mobile: '.bottom-nav-indicator' };
const date = '.home-week-days button[aria-pressed=true]';
const errors = [];

async function localContext(options) {
  const context = await browser.newContext({ locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires',
    serviceWorkers: 'block', ...options });
  await context.route('**/*', route => [before, after].includes(new URL(route.request().url()).origin)
    ? route.continue() : route.abort());
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  return context;
}

async function loadHome(page, url) {
  await page.goto(url);
  const selected = page.locator(date);
  await selected.waitFor();
  await selected.evaluate(() => document.fonts.ready);
  // Let the route's entrance animation finish before measuring its paint.
  await page.waitForTimeout(330);
  return (await selected.innerText()).replaceAll('\n', ' ');
}

async function crop(page, marker) {
  // Keep the control at its actual position relative to its surrounding glass.
  const target = page.locator(marker).first();
  const box = await target.boundingBox();
  assert.ok(box && box.height > 0);
  await target.evaluate(el => el.getAnimations().forEach(animation => animation.finish()));
  const { x, y, width, height } = await target.boundingBox();
  const left = Math.max(0, Math.floor(x - 8));
  const top = Math.max(0, Math.floor(y - 8));
  const image = await page.screenshot({ clip: { x: left, y: top, width: Math.ceil(width + 16), height: Math.ceil(height + 16) } });
  const style = await target.evaluate(el => {
    const css = getComputedStyle(el);
    return { background: css.backgroundImage, border: css.borderColor, shadow: css.boxShadow, radius: css.borderRadius };
  });
  return { image: 'data:image/png;base64,' + image.toString('base64'),
    width, height, dx: x - left, dy: y - top, style };
}

async function compare() {
  const report = {};
  for (const theme of ['dark', 'light']) {
    const rows = [];
    for (const origin of [before, after]) {
      const desktop = await localContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: theme });
      const phone = await localContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme });
      try {
        const wide = await desktop.newPage(), small = await phone.newPage();
        const labels = await Promise.all([loadHome(wide, fixture(origin, theme)), loadHome(small, fixture(origin, theme))]);
        assert.equal(labels[0], labels[1]);
        const [day, sidebar, mobile] = await Promise.all([
          crop(small, names.day), crop(wide, names.sidebar), crop(small, names.mobile),
        ]);
        // Guard the shared material against changes from one date to another.
        const previousDate = small.locator('.home-week-days button:not(:disabled):not([aria-pressed=true])').first();
        await previousDate.click();
        await small.waitForFunction(label => document.querySelector('.home-week-days [aria-pressed=true]')
          ?.innerText.replaceAll('\n', ' ') !== label, labels[0]);
        const otherDay = await crop(small, names.day);
        assert.deepEqual(day.style, otherDay.style);
        rows.push({ label: labels[0], day, sidebar, mobile });
      } finally { await Promise.all([desktop.close(), phone.close()]); }
    }
    assert.equal(rows[0].label, rows[1].label);
    assert.deepEqual(rows[0].day.style, rows[1].day.style);
    const context = await localContext({ viewport: { width: 640, height: 273 }, deviceScaleFactor: 2, colorScheme: theme });
    try {
      const page = await context.newPage();
      const columns = [['day', 'Fecha de Inicio'], ['sidebar', 'Sidebar'], ['mobile', 'Menú móvil']];
      await page.setContent(`<!doctype html><html lang="es"><meta charset="utf-8">
        <style>
          body { margin: 0; font: 600 15px system-ui; background: ${theme === 'dark' ? '#171d19' : '#f6f4ed'};
            color: ${theme === 'dark' ? '#f3eee4' : '#232923'}; padding: 14px 18px; }
          header { font-size: 18px; margin-bottom: 14px; }
          main { display: grid; grid-template-columns: 105px 120px 245px 125px; grid-auto-rows: 77px; align-items: center; }
          main > div { text-align: center; } main > div:nth-child(4n+1) { text-align: start; }
          img { display: block; margin: auto; } small { font-size: 12px; }
        </style>
        <header>Calori · Acabado naranja · ${theme === 'dark' ? 'Oscuro' : 'Claro'}</header>
        <main><div></div>${columns.map(([, label]) => '<div>' + label + '</div>').join('')}
        ${rows.map((row, i) => '<div>' + (i ? 'Candidato' : 'Base revisada') + '</div>' +
          columns.map(([key, label]) => '<div><img alt="' + label + '" src="' + row[key].image + '" width="' +
            Math.ceil(row[key].width + 16) + '"></div>').join('')).join('')}</main></html>`);
      await page.locator('img').evaluateAll(images => Promise.all(images.map(img => img.decode())));
      await page.screenshot({ path: resolve(directory, 'material-' + theme + '.png') });
      report[theme] = await page.evaluate(async rows => {
        const result = [];
        for (const row of rows) {
          const materials = {};
          for (const key of ['day', 'sidebar', 'mobile']) {
            const { image, width, height, dx, dy, style } = row[key];
            const input = new Image();
            input.src = image;
            await input.decode();
            const canvas = document.createElement('canvas');
            canvas.width = input.width; canvas.height = input.height;
            const context = canvas.getContext('2d');
            context.drawImage(input, 0, 0);
            const at = (x, y) => Array.from(context.getImageData(
              Math.round((dx + width * x) * 2), Math.round((dy + height * y) * 2), 1, 1).data.slice(0, 3));
            materials[key] = { top: at(.24, .13), body: at(.84, .47), lower: at(.76, .85),
              insideBottom: at(.50, .96), borderBottom: at(.50, .99), outside: at(.5, 1.07), ...style };
          }
          result.push({ date: row.label, ...materials });
        }
        return result;
      }, rows);
    } finally { await context.close(); }
  }
  await writeFile(resolve(directory, 'material.json'), JSON.stringify(report, null, 2) + '\n');
}

async function record() {
  const viewport = { width: 814, height: 727 };
  const context = await localContext({ viewport, recordVideo: { dir: directory, size: viewport }, reducedMotion: 'no-preference' });
  try {
    const page = await context.newPage();
    const video = page.video();
    const board = after + '/__nav-motion';
    await page.route(board, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Calori · Lente</title>' }));
    await page.goto(board);
    await page.setContent(`<style>
      body { margin: 0; background: #141b17; color: #f1ede6; font: 600 15px system-ui; }
      header { padding: 11px 13px; display: flex; justify-content: space-between; }
      main { display: flex; justify-content: center; gap: 12px; }
      iframe { border: 0; width: 390px; height: 666px; border-radius: 8px; }
      .pointer { position: fixed; display: none; z-index: 2; pointer-events: none; width: 14px; height: 14px;
        border: 2px solid white; box-shadow: 0 0 0 1px #202520; border-radius: 50%; transform: translate(-50%, -50%); }
      .pointer[data-down] { background: #fff8; }
    </style>
    <header><span>Selector de Datos</span><span id="stage"></span><span>Navegación inferior</span></header>
    <main><iframe title="Datos" src="${fixture(after, 'dark')}"></iframe>
      <iframe title="Menú" src="${fixture(after, 'dark')}"></iframe></main><span class="pointer"></span>`);
    const charts = page.frameLocator('iframe[title=Datos]');
    const mobile = page.frameLocator('iframe[title=Menú]');
    const nav = (frame, name) => frame.locator('.app-bottom-nav').getByRole('button', { name, exact: true });
    const period = index => charts.locator('.charts-period').getByRole('radio').nth(index);
    await Promise.all([charts.locator(date).waitFor(), mobile.locator(date).waitFor()]);
    await nav(charts, 'Datos').click();
    await period(0).waitFor();
    await charts.locator('.charts-period canvas').waitFor({ state: 'attached' });
    await mobile.locator('.bottom-nav-track[data-glass-controlled]').waitFor({ state: 'attached' });
    const center = async target => {
      const rect = await target.boundingBox();
      assert.ok(rect);
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    };
    const mark = async (point, down) => {
      await page.locator('.pointer').evaluate((el, { x, y, down }) => {
        el.style.cssText = 'display:block;left:' + x + 'px;top:' + y + 'px';
        el.toggleAttribute('data-down', down);
      }, { ...point, down });
      await page.mouse.move(point.x, point.y);
    };
    const pause = duration => page.waitForTimeout(duration);
    const title = caption => page.locator('#stage').evaluate((el, caption) => { el.textContent = caption; }, caption);
    async function tap(target) {
      const point = await center(target);
      await mark(point, true);
      await page.mouse.down();
      await pause(120);
      await page.mouse.up();
      await mark(point, false);
    }
    async function drag(origin, via, end) {
      let from = await center(origin);
      await mark(from, true);
      await page.mouse.down();
      for (const goal of [await center(via), end ? await center(end) : null].filter(Boolean)) {
        for (let i = 1; i <= 10; i++) {
          await mark({ x: from.x + (goal.x - from.x) * i / 10, y: from.y + (goal.y - from.y) * i / 10 }, true);
          await pause(14);
        }
        from = goal;
      }
      await page.mouse.up();
      await mark(from, false);
    }
    await title('Pulsación y asentamiento');
    await pause(500);
    await tap(period(2));
    await pause(580);
    await tap(nav(mobile, 'Perfil'));
    await pause(580);
    await title('Arrastre e inversión');
    await drag(period(2), period(0), period(1));
    await pause(600);
    await drag(nav(mobile, 'Perfil'), nav(mobile, 'Inicio'), nav(mobile, 'Coach'));
    await pause(600);
    await title('Regreso y reposo');
    await tap(period(0));
    await pause(550);
    await tap(nav(mobile, 'Inicio'));
    await pause(600);
    assert.equal(await period(0).getAttribute('aria-checked'), 'true');
    assert.equal(await nav(mobile, 'Inicio').getAttribute('aria-current'), 'page');
    await page.close();
    await video.saveAs(resolve(directory, 'lentes-a-velocidad-normal.webm'));
    await video.delete();
  } finally { await context.close(); }
}

try {
  await compare();
  if (!process.env.CALORI_CAPTURE_STILLS_ONLY) await record();
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
