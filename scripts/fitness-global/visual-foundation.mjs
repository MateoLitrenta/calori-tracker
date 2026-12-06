// Run against the loopback-only synthetic fixture in scripts/home-mobile/serve-qa.mjs.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [phase, origin, output] = process.argv.slice(2);
assert.ok(['before', 'after'].includes(phase));
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(output, 'Pass the evidence directory as the third argument');
const { chromium } = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE))) : await import('playwright');
const directory = path.join(output, phase);
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'chrome', headless: true });
const sessions = [];
const tabs = { es: ['Inicio', 'Coach', 'Datos', 'Perfil'], en: ['Home', 'Coach', 'Insights', 'Profile'] };
const ready = ['.home-variants', '.assistant-view textarea', '.charts-insights:not(.view-skeleton)', '.profile-view:not(.view-skeleton)'];
const frames = page => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
});

async function navigate(page, names, index) {
  const button = page.getByRole('navigation').getByRole('button', { name: names[index], exact: true });
  await button.click();
  await page.locator(ready[index]).first().waitFor();
  await frames(page);
  assert.equal(await button.getAttribute('aria-current'), 'page');
}

async function measureEnd(page, rich) {
  // One meal day leaves Activity last. Two days in *each* week also render Comparison.
  await page.evaluate(rich => {
    const q = window.__homeQA;
    const current = q.profiles[q.account].records[q.today];
    const records = { [q.today]: current };
    if (rich) for (const date of ['2026-11-30', '2026-11-29', '2026-11-28']) {
      records[date] = { ...current, dateStr: date, date: date + 'T12:00:00' };
    }
    q.setProfile({ records });
  }, rich);
  await frames(page);
  const result = await page.evaluate(() => {
    const main = document.querySelector('.app-main');
    const nav = document.querySelector('.app-bottom-nav');
    const view = document.querySelector('.charts-insights');
    const card = view.querySelector(':scope > section:last-child');
    main.scrollTop = main.scrollHeight;
    const navRect = nav.getBoundingClientRect();
    const bottom = navRect.height ? navRect.top : main.getBoundingClientRect().bottom;
    const box = card.getBoundingClientRect();
    const round = number => Number(number.toFixed(2));
    return { card: card.classList[1], cardTop: round(box.top), cardBottom: round(box.bottom), availableBottom: round(bottom),
      clearance: round(bottom - box.bottom), scrollTop: main.scrollTop, maxScroll: main.scrollHeight - main.clientHeight,
      horizontalOverflow: main.scrollWidth - main.clientWidth,
      controlsInFinalCard: card.querySelectorAll('button, input, a[href], summary').length };
  });
  assert.equal(result.card, rich ? 'charts-comparison' : 'charts-activity-panel');
  assert.equal(result.horizontalOverflow, 0);
  assert.ok(Math.abs(result.maxScroll - result.scrollTop) <= 1);
  if (phase === 'after') assert.ok(result.clearance >= 12, JSON.stringify(result));
  return result;
}

async function checkLastControl(page) {
  // These last cards are read-only. Exercise the chart detail, the last interactive element above them.
  await page.locator('.charts-bucket').first().click();
  const clear = page.locator('.charts-detail button');
  await clear.focus();
  await clear.evaluate(button => button.scrollIntoView({ block: 'center' }));
  await frames(page);
  const visible = await clear.evaluate(button => {
    const box = button.getBoundingClientRect();
    return document.activeElement === button && [box.top + 2, box.bottom - 2].every(y =>
      button.contains(document.elementFromPoint(box.left + box.width / 2, y)));
  });
  assert.ok(visible, 'The final control must receive focus and be unobscured');
  await page.keyboard.press('Enter');
  await clear.waitFor({ state: 'hidden' });
  return visible;
}

async function board(buffers, titles, name, tileWidth) {
  const page = await browser.newPage({ viewport: { width: tileWidth * 2, height: 600 }, deviceScaleFactor: 1 });
  try {
    await page.setContent(`<style>*{box-sizing:border-box}body{margin:0;background:#25262a;color:#fff;font:600 15px -apple-system,sans-serif}main{display:grid;grid-template-columns:1fr 1fr;gap:2px}figure{margin:0}figcaption{padding:6px 12px}img{width:100%;display:block}</style><main>${buffers.map((buffer, i) => `<figure><figcaption>${titles[i]}</figcaption><img src="data:image/jpeg;base64,${buffer.toString('base64')}"></figure>`).join('')}</main>`);
    await page.locator('main').screenshot({ path: path.join(directory, name + '.jpg'), quality: 85 });
  } finally { await page.close(); }
}

async function inspectSelector(group) {
  return group.evaluate(el => {
    const selected = el.querySelector('[aria-checked="true"]');
    const fill = el.querySelector('[data-glass-highlight]');
    const color = getComputedStyle(selected).color;
    const background = getComputedStyle(fill).backgroundColor;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    function luminance(value) {
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map(channel => {
        const s = channel / 255;
        return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
      });
      return .2126 * r + .7152 * g + .0722 * b;
    }
    const [low, high] = [luminance(color), luminance(background)].sort((a, b) => a - b);
    const sizes = [...el.querySelectorAll('[role="radio"]')].map(item => item.getBoundingClientRect());
    return { dimensions: sizes.map(box => [Math.round(box.width), Math.round(box.height)]),
      singleTabStop: [...el.querySelectorAll('[role="radio"]')].every(item => (item === selected ? 0 : -1) === item.tabIndex),
      focusVisible: document.activeElement === selected && selected.matches(':focus-visible') &&
        Number.parseFloat(getComputedStyle(selected, '::after').borderTopWidth) >= 2,
      selectedContrast: Number(((high + .05) / (low + .05)).toFixed(2)),
      flatHighlight: getComputedStyle(fill).opacity === '1' };
  });
}

async function capture({ width, height, language, theme }) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, locale: language,
    timezoneId: 'America/Argentina/Buenos_Aires', reducedMotion: 'no-preference', serviceWorkers: 'block' });
  const errors = [];
  const name = `${width}-${language}-${theme}`;
  try {
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      errors.push('External request: ' + url.hostname);
      return route.abort();
    });
    await context.addInitScript(language => localStorage.setItem('calori-language', language), language);
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/qa?controls=0&theme=' + theme);
    await page.locator(ready[0]).waitFor();
    assert.equal((await page.locator('html').getAttribute('lang')).split('-')[0], language);
    const snap = () => page.screenshot({ type: 'jpeg', quality: 90, animations: 'disabled' });
    const names = tabs[language];
    const skeletons = [];
    for (let i = 0; i < names.length; i++) {
      await navigate(page, names, i);
      await page.evaluate(() => window.__homeQA.setLoading(true));
      await page.locator('.view-skeleton').waitFor();
      await frames(page);
      skeletons.push(await snap());
      await page.evaluate(() => window.__homeQA.setLoading(false));
      await page.locator(ready[i]).first().waitFor();
    }
    await board(skeletons, names, `${name}-skeletons`, width > 767 ? 920 : width);
    await navigate(page, names, 2);
    const sparse = await measureEnd(page, false);
    const comparison = await measureEnd(page, true);
    const endImage = await snap();
    const finalControl = await checkLastControl(page);
    await page.locator('.app-main').evaluate(main => { main.scrollTop = 0; });
    await frames(page);
    const allowMonth = language === 'es' ? 'Mes' : 'Month';
    await page.getByText(allowMonth, { exact: true }).filter({ visible: true }).first().click();
    await frames(page);
    await page.waitForFunction(() => !document.querySelector('[data-glass-moving]'));
    const monthImage = await snap();
    let periodStyle, appearanceStyle;
    if (phase === 'after') {
      const group = page.getByRole('radiogroup', { name: language === 'es' ? 'Período' : 'Period' });
      await group.getByRole('radio', { checked: true }).focus();
      await page.keyboard.press('Home');
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => !document.querySelector('[data-glass-moving]'));
      periodStyle = await inspectSelector(group);
      if (language === 'en' && theme === 'dark' && await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))) {
        const box = await group.getByRole('radio', { checked: true }).boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        try {
          await page.waitForFunction(() => document.querySelector('[data-glass-moving] canvas')?.getBoundingClientRect().width > 0);
          await page.locator('.charts-header').screenshot({ path: path.join(output, 'lens-press.png') });
        } finally { await page.mouse.up(); }
      }
    }
    await navigate(page, names, 3);
    const appearance = page.locator('.profile-settings');
    await appearance.evaluate(el => el.scrollIntoView({ block: 'start' }));
    await frames(page);
    const profileImage = await snap();
    if (phase === 'after') {
      const group = page.getByRole('radiogroup', { name: language === 'es' ? 'Apariencia' : 'Appearance' });
      await group.getByRole('radio', { checked: true }).focus();
      await page.keyboard.press('Home');
      await page.keyboard.press(theme === 'dark' ? 'End' : 'ArrowRight');
      await page.waitForFunction(() => !document.querySelector('[data-glass-moving]'));
      appearanceStyle = await inspectSelector(group);
      for (const state of [periodStyle, appearanceStyle]) {
        assert.ok(state.singleTabStop && state.focusVisible && state.flatHighlight);
        assert.ok(state.selectedContrast >= 4.5, JSON.stringify(state));
        assert.ok(state.dimensions.every(([w, h]) => w >= 44 && h >= 44));
      }
    }
    await navigate(page, names, 0);
    const homeImage = await snap();
    await board([homeImage, monthImage, endImage, profileImage], [names[0], names[2], language === 'es' ? 'Datos · final del scroll' : 'Insights · end of scroll', names[3]], `${name}-views`, width > 767 ? 920 : width);
    assert.deepEqual(errors, []);
    sessions.push({ width, height, language, theme, sparse, comparison, finalControl, periodStyle, appearanceStyle, pageErrors: errors.length });
    console.log(name, sparse.clearance, comparison.clearance);
  } finally { await context.close(); }
}
try {
  for (const theme of ['light', 'dark']) {
    await capture({ width: 1440, height: 900, language: 'es', theme });
    await capture({ width: 320, height: 680, language: 'en', theme });
  }
  await writeFile(path.join(directory, 'web.json'), JSON.stringify({ phase, browser: await browser.version(), sessions }, null, 2) + '\n');
} finally { await browser.close(); }
