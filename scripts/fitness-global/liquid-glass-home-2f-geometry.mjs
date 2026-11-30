import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { before, go, open, repo, start } from './browser.mjs';
import { settle } from './liquid-glass-home-2c-flows.mjs';

const arg = name => process.argv.find(value => value.startsWith(name + '='))?.slice(name.length + 1);
const webkit = process.argv.includes('--webkit');
const pw = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(pw))).webkit.launch() : await start();
const previous = arg('--reference') ? JSON.parse(await readFile(arg('--reference'), 'utf8')) : null;
const results = [];

async function measure(locator, pseudo) {
  return locator.first().evaluate((el, pseudo) => {
    const s = getComputedStyle(el, pseudo);
    const r = el.getBoundingClientRect();
    return { width: r.width, height: r.height, corner: s.borderTopLeftRadius,
      padX: parseFloat(s.paddingLeft), padY: parseFloat(s.paddingTop), top: s.top, left: s.left };
  }, pseudo);
}

async function fingerprint(page, scope) {
  return page.locator(scope).first().evaluate(root => {
    const nodes = [root, ...root.querySelectorAll('h1, h2, input, button, textarea, a, select')];
    return nodes.filter(el => el.getClientRects().length).map(el => {
      const s = getComputedStyle(el);
      return [el.tagName, el.getAttribute('class'), s.borderRadius, s.font, s.padding,
        s.backgroundColor, s.color, s.borderWidth, s.boxShadow];
    });
  });
}

try {
  for (const width of [375, 1440]) for (const theme of ['light', 'dark']) {
    const { context, page, errors } = await open(browser, width, theme, theme);
    try {
      assert.equal(await page.evaluate(() => window.__homeQA.phase), 'liquid-glass-home-2f-' + (before ? 'before' : 'after'));
      const row = { width, theme, version: browser.version(), squircle: await page.evaluate(() => CSS.supports('corner-shape', 'squircle')) };
      const toggle = page.locator('.home-history-toggle');
      if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
      const period = page.locator('.ah-view-switch');
      await period.getByRole('button', { name: 'Mes', exact: true }).click();
      await settle(page);
      const cell = page.locator('.ah-day[aria-pressed="true"]');
      row.calendar = await measure(page.locator('.ah-calendar-surface'));
      row.day = await measure(cell);
      row.rim = await measure(cell, '::before');
      row.fill = await measure(cell.locator('.ah-day-fill'));
      row.detail = await measure(page.locator('.ah-detail'));
      row.energy = await measure(page.locator('.ah-day-energy'));
      row.period = await measure(period);
      await period.getByRole('button', { name: 'Año', exact: true }).click();
      row.year = await measure(page.locator('.ah-year'));
      row.month = await measure(page.locator('.ah-month[data-selected="true"]'));
      if (!before) {
        assert.equal(parseFloat(row.year.corner) - row.year.padX, parseFloat(row.month.corner));
        const axes = row.rim.corner.split(' ').map(parseFloat);
        assert.equal(axes[0], parseFloat(row.calendar.corner) - row.calendar.padX);
        assert.equal(axes.at(-1), parseFloat(row.calendar.corner) - row.calendar.padY - parseFloat(row.rim.top));
        assert.equal(row.rim.corner, row.fill.corner);
        assert.equal(row.rim.top, row.fill.top);
        assert.equal(row.rim.left, row.fill.left);
        const january = page.locator('.ah-month').first();
        assert.notEqual(await january.getAttribute('data-selected'), 'true');
        await january.hover();
        assert.equal((await measure(january)).corner, row.month.corner);
        await page.mouse.move(0, 0);
        await january.focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        assert.ok(await january.evaluate(el => el.matches(':focus-visible')));
        assert.equal((await measure(january)).corner, row.month.corner);
      }
      row.outside = {};
      for (const [tab, scope] of [['Coach','.assistant-view'],['Datos','.charts-insights'],['Perfil','.profile-view']]) {
        await go(page, tab);
        await settle(page);
        row.outside[tab] = await fingerprint(page, scope);
      }
      await page.locator('.profile-signout').click();
      await page.getByRole('dialog', { name: '¿Cerrar sesión?' }).getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
      await page.locator('.landing-page').waitFor();
      await settle(page);
      row.outside.Landing = await fingerprint(page, '.landing-page');
      for (const list of Object.values(row.outside)) assert.ok(list.length > 1);
      if (previous) assert.deepEqual(row.outside, previous.find(r => r.width === width && r.theme === theme).outside);
      assert.deepEqual(errors.filter(error => !(webkit && error === 'ResizeObserver loop completed with undelivered notifications.')), []);
      results.push(row);
      console.log(width, theme, row.calendar.corner, row.day.corner, row.year.corner, row.month.corner, row.squircle);
    } finally { await context.close(); }
  }
  if (arg('--results')) await writeFile(arg('--results'), JSON.stringify(results, null, 2) + '\n');
} finally { await browser.close(); }
