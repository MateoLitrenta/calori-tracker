// Run from the repository root with PLAYWRIGHT_MODULE pointing to Playwright's index.mjs.
// Only a synthetic Vite build is served, entirely through Playwright's request interception.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const { chromium, webkit } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const origin = 'http://127.0.0.1:5194';
const fixture = `
  import { calculateDailyExpenditure } from '../utils/helpers.ts';
  const user = { id: 'synthetic-owner', user_metadata: {} };
  const profile = { id: 'sample', user_id: user.id, name: 'Lab', sex: 'Masculino', age: 32,
    height: 176, weight: 73, activity: 'Moderado', goal: 'Mantenimiento',
    onboarding_completed: true, mealMacrosWritable: true, records: {} };
  for (let i = 0; i < 60; i++) {
    if (i % 7 === 3) continue;
    const date = new Date(2026, 11, 19 - i, 12);
    const dateStr = date.toISOString().slice(0, 10);
    const meal = { id: 'meal-' + i, name: 'Arroz', type: 'Almuerzo', time: '13:15',
      calories: 430, proteinG: 65.5, carbsG: 138.5, fatG: 32.1 };
    const record = { dateStr, date, meals: [meal], workouts: [], steps: 7200, water: 1850, weight: 73 };
    profile.records[dateStr] = record;
    meal.calories = calculateDailyExpenditure(profile, record, 73) + [-1651, 1324, 0][i % 3];
  }
  export const AppStoreProvider = ({ children }) => children;
  const state = { user, activeProfile: profile, loading: false, updateRecord: async () => { throw Error('Read only'); } };
  export const useAppStore = () => state;
`;
const settle = page => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
});

async function verify(browser, lang, outDir) {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce',
    timezoneId: 'America/Argentina/Buenos_Aires', locale: lang, serviceWorkers: 'block' });
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => { throw error; });
  await page.clock.setFixedTime(new Date('2026-12-19T18:15:00Z'));
  await page.addInitScript(value => localStorage.setItem('calori-language', value), lang);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== 'GET' || url.pathname.startsWith('/api/')) return route.abort();
    return route.fulfill({ path: join(outDir, url.pathname === '/app' ? 'index.html' : url.pathname) });
  });
  await page.goto(origin + '/app');
  await page.locator('.daily-panel .daily-quick-actions').waitFor();
  await settle(page);
  await page.locator('.daily-quick-actions button').first().click();
  const fields = page.locator('.entry-meal-fields');
  await fields.waitFor();
  for (const expanded of [false, true]) {
    if (expanded) await fields.locator('.fitness-extras summary').click();
    await settle(page);
    const gap = await fields.evaluate(el => {
      el.scrollTop = el.scrollHeight;
      return el.getBoundingClientRect().bottom - el.querySelector('.fitness-extras').getBoundingClientRect().bottom;
    });
    assert.ok(gap >= 0 && gap <= 24, 'Unexpected space below notes: ' + gap);
  }
  await page.keyboard.press('Escape');
  await page.locator('.home-history-toggle').click();
  await page.locator('.ah-calendar-surface').waitFor();
  for (const [width, height] of [[320, 568], [360, 740], [375, 667], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await settle(page);
    const readings = await page.locator('.ah-week:visible .ah-day-balance').evaluateAll(nodes => nodes.map(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      const cell = el.closest('button').getBoundingClientRect();
      return { value: el.textContent, fits: range.getClientRects().length === 1 && cell.width >= 44 &&
        text.left >= cell.left && text.right <= cell.right && el.scrollWidth <= el.clientWidth + 1 };
    }));
    const values = readings.map(item => item.value.replace(',', '.'));
    for (const expected of ['-1.651', '+1.324', '0']) assert.ok(values.includes(expected), expected);
    assert.deepEqual(readings.filter(item => !item.fits), [], lang + ' at ' + width);
  }
  await page.locator('.bottom-nav-item:visible').nth(2).click();
  await page.locator('.charts-period button').last().click();
  const plot = page.locator('.charts-plot-scroll');
  await page.locator('.charts-bucket').last().click();
  await plot.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  await page.setViewportSize({ width: 320, height: 568 });
  await settle(page);
  assert.ok(await plot.evaluate(el => {
    const bar = el.querySelector('[aria-pressed=true]').getBoundingClientRect();
    const bounds = el.getBoundingClientRect();
    return bar.left >= bounds.left - 1 && bar.right <= bounds.right + 1;
  }), 'Selected month clipped after resize');
  await plot.evaluate(el => { el.scrollLeft = 0; });
  await settle(page);
  assert.equal(await plot.evaluate(el => el.scrollLeft), 0, 'Manual pan was reset');
  const rows = await page.locator('.macro-trend-detail dt').evaluateAll(labels => labels.map(dt =>
    [Math.round(dt.clientHeight / parseFloat(getComputedStyle(dt).lineHeight)), dt.nextElementSibling.offsetTop]));
  assert.equal(rows.length, 3);
  assert.ok(rows.every(([lines, y]) => lines === 1 && y === rows[0][1]), 'Broken labels or misaligned values');
  await page.close();
}

const outDir = await mkdtemp(join(tmpdir(), 'calori-ux1a-'));
try {
  await build({ envDir: false, logLevel: 'error', build: { outDir }, plugins: [{
    name: 'ux1a-synthetic', enforce: 'pre', load(id) {
      if (id.endsWith('/src/hooks/useAppStore.ts')) return fixture;
      if (id.endsWith('/src/lib/supabaseConfig.ts')) return "export const supabaseUrl='" + origin + "', supabasePublishableKey='synthetic-only'";
    },
  }] });
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {});
    try {
      for (const lang of ['es', 'en']) {
        await verify(browser, lang, outDir);
        console.log('OK', engine.name(), lang);
      }
    } finally { await browser.close(); }
  }
} finally { await rm(outDir, { recursive: true, force: true }); }
