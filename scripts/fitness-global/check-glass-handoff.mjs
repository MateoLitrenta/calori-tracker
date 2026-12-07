// Run after starting scripts/home-mobile/serve-qa.mjs --i18n-internal on loopback.
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [origin, browserName = 'chrome'] = process.argv.slice(2);
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(['chrome', 'webkit'].includes(browserName));
const playwright = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE))) : await import('playwright');
const browser = browserName === 'webkit' ? await playwright.webkit.launch()
  : await playwright.chromium.launch({ channel: 'chrome' });
const measurements = [];

const selectors = {
  Inicio: { group: '.ah-view-switch', values: ['week', 'month', 'year'] },
  Datos: { group: '.charts-period', values: ['Semana', 'Mes', 'Año'] },
  Perfil: { group: '.profile-theme-control' },
};

async function watchFrames(group) {
  await group.evaluate(root => {
    const frames = root.glassFrameCheck = { samples: 0, duplicates: 0, misaligned: 0, travel: 0 };
    function sample() {
      if (root.glassFrameCheck !== frames || !root.isConnected) return;
      const canvas = root.querySelector('canvas'), marker = root.querySelector('[data-glass-highlight]');
      if (!canvas || !marker) return;
      const frame = canvas.getBoundingClientRect(), strip = root.getBoundingClientRect();
      const y = Math.floor((strip.top + strip.height / 2 - frame.top) * canvas.height / frame.height);
      if (canvas.width > 1 && y >= 0 && y < canvas.height && Number(getComputedStyle(canvas).opacity) > 0.05) {
        const row = canvas.getContext('2d').getImageData(0, y, canvas.width, 1).data;
        let first = -1, last = -1;
        for (let i = 3; i < row.length; i += 4) {
          if (row[i] <= 90) continue;
          if (first < 0) first = i >> 2;
          last = i >> 2;
        }
        if (first >= 0) {
          const lensCenter = frame.left + (first + last) / 2 * frame.width / canvas.width;
          const shape = marker.getBoundingClientRect();
          const error = Math.abs(lensCenter - (shape.left + shape.width / 2));
          if (Number(getComputedStyle(marker).opacity) > 0.05) {
            frames.duplicates++;
            if (error > 4) frames.misaligned++;
          }
          if (error > 4) frames.travel++;
        }
      }
      frames.samples++;
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
}

async function ready(group) {
  await group.locator('canvas').waitFor({ state: 'attached' });
  await group.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await group.locator('button[data-glass-origin]').waitFor({ state: 'detached' });
  await group.page().waitForFunction(el => el.getBoundingClientRect().height > 0, await group.elementHandle());
  // IntersectionObserver must get one frame after the control scrolls into view.
  await group.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function accepted(page, tab, group, index) {
  const checked = group.locator('[aria-checked=true]');
  await group.getByRole('radio').nth(index).locator('xpath=self::*[@aria-checked="true"]').waitFor();
  assert.equal(await checked.count(), 1);
  assert.equal(await checked.getAttribute('tabindex'), '0');
  if (tab === 'Datos') assert.equal(await page.locator('.charts-plot').getAttribute('data-period'), selectors[tab].values[index]);
  if (tab === 'Inicio') {
    const period = selectors[tab].values[index];
    const calendar = period === 'year' ? '.ah-year' : '.ah-calendar-surface--' + period;
    await page.locator(calendar).waitFor();
  }
  if (tab === 'Perfil' && index > 0) assert.equal(await page.locator('html').evaluate(el => el.classList.contains('dark')), index === 2);
}

async function settle(group) {
  await group.page().waitForFunction(el => {
    const marker = el.querySelector('[data-glass-highlight]');
    return !el.hasAttribute('data-glass-moving') && !el.hasAttribute('data-glass-departing') &&
      marker && getComputedStyle(marker).opacity === '1';
  }, await group.elementHandle(), { timeout: 4000 });
}

async function point(group, index) {
  const radio = group.getByRole('radio').nth(index);
  const box = await radio.boundingBox();
  assert.ok(box && box.width >= 44 && box.height >= 44);
  const at = [box.x + box.width / 2, box.y + box.height / 2];
  assert.ok(await radio.evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x, y)), at), 'Option center must be unobstructed');
  return at;
}

try {
  for (const width of [1440, 390]) {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width, height: width === 1440 ? 900 : 844 },
        locale: 'es-AR', colorScheme: theme, hasTouch: width < 768 });
      try {
        await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', message => {
          if (message.type() === 'error') errors.push(message.text());
        });
        await page.goto(origin + '/qa?controls=0&reset=1&theme=' + theme);
        const nav = page.getByRole('navigation', { name: 'Navegación principal' });
        for (const [tab, { group: selector }] of Object.entries(selectors)) {
          if (tab === 'Inicio') {
            const toggle = page.locator('.home-history-toggle');
            if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
          } else await nav.getByRole('button', { name: tab, exact: true }).click();
          const group = page.locator(selector + '[role=radiogroup]');
          await ready(group);
          await watchFrames(group);
          const initial = await group.locator('button').evaluateAll(options => options.findIndex(option => option.getAttribute('aria-checked') === 'true'));
          const next = (initial + 1) % 3;
          const last = (initial + 2) % 3;
          for (const index of [next, last, next, initial]) {
            await page.mouse.click(...await point(group, index));
            await accepted(page, tab, group, index);
            await page.waitForTimeout(65);
          }
          await settle(group);
          await page.mouse.move(...await point(group, initial));
          await page.mouse.down();
          const [targetX, targetY] = await point(group, next);
          await page.mouse.move(targetX, targetY, { steps: 10 });
          await page.mouse.up();
          await accepted(page, tab, group, next);
          await settle(group);
          await page.mouse.move(...await point(group, next));
          await page.mouse.down();
          const [returnX, returnY] = await point(group, initial);
          await page.mouse.move(returnX, returnY, { steps: 5 });
          await page.mouse.move(returnX, Math.max(0, returnY - 60), { steps: 4 });
          await page.mouse.up();
          await accepted(page, tab, group, next);
          await settle(group);
          const focused = group.getByRole('radio').nth(next);
          await focused.focus();
          await focused.press('Home');
          await accepted(page, tab, group, 0);
          await focused.press('End');
          await accepted(page, tab, group, 2);
          await settle(group);
          const counts = await group.evaluate(el => {
            const result = el.glassFrameCheck;
            el.glassFrameCheck = null;
            return result;
          });
          assert.equal(counts.duplicates, 0, JSON.stringify({ width, theme, tab, counts }));
          assert.ok(counts.travel > 0, JSON.stringify({ width, theme, tab, counts }));
          measurements.push({ width, theme, tab, ...counts });
        }
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify({ browser: browser.version(), measurements }, null, 2));
