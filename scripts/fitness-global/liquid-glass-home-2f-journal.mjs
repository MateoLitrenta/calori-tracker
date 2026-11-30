import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { before, open, repo, start } from './browser.mjs';
import { settle } from './liquid-glass-home-2c-flows.mjs';

const entries = {
  calendar: ['.home-date-nav'],
  calendarButton: ['.home-date-calendar', '.home-date-nav'],
  rail: ['.home-week-scroll', '.home-date-nav'],
  day: ['.home-week-indicator', '.home-week-scroll'],
  balance: ['.fitness-score'],
  disclosure: ['.fitness-breakdown > summary', '.fitness-score'],
  add: ['.daily-quick-actions button'],
  card: ['.habit-card'],
  lessWater: ['.habit-controls button', '.habit-card'],
  moreWater: ['.habit-controls button:nth-child(2)', '.habit-card'],
  lessSteps: ['.habit-card:nth-child(2) .habit-controls button', '.habit-card'],
  moreSteps: ['.habit-card:nth-child(2) .habit-controls button:nth-child(2)', '.habit-card'],
  weight: ['.habit-edit', '.habit-card'],
  list: ['.daily-records'],
  firstRow: ['.daily-records li:first-child .daily-record-open', '.daily-records'],
  mark: ['.fitness-record-mark', '.daily-record-open'],
};

async function measure(page, selectors) {
  return page.evaluate(entries => Object.fromEntries(Object.entries(entries).map(([name, [selector, parent]]) => {
    const el = document.querySelector(selector);
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const outer = parent && el.parentElement.closest(parent).getBoundingClientRect();
    return [name, { width: rect.width, height: rect.height, corners: [
      style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius,
    ], inset: outer && [rect.top - outer.top, outer.right - rect.right, outer.bottom - rect.bottom, rect.left - outer.left],
    shadow: style.boxShadow, background: style.background, color: style.color }];
  })), selectors);
}

const rounded = (value) => Array(4).fill(value + 'px');

async function verifyJournal(page, controls) {
  assert.deepEqual(controls.calendar.corners, ['28px', '28px', '0px', '0px']);
  assert.deepEqual(controls.balance.corners, ['0px', '0px', '28px', '28px']);
  assert.deepEqual(controls.day.corners, controls.rail.corners);
  assert.deepEqual(controls.rail.corners, rounded(14));
  assert.equal(controls.day.inset[0], 0);
  assert.equal(controls.day.inset[2], 0);
  assert.deepEqual(controls.card.corners, rounded(20));
  for (const name of ['lessWater', 'moreWater', 'lessSteps', 'moreSteps', 'weight']) {
    assert.equal(controls[name].inset[2], 8, name);
    assert.deepEqual(controls[name].corners, rounded(20 - controls[name].inset[2]), name);
  }
  assert.deepEqual(controls.list.corners, rounded(20));
  assert.equal(controls.firstRow.inset[0], 5);
  assert.equal(controls.firstRow.inset[3], 5);
  assert.deepEqual(controls.firstRow.corners, ['15px', '15px', '0px', '0px']);
  assert.deepEqual(controls.mark.corners, rounded(10));
  const actions = await measure(page, { exercise: ['.daily-quick-actions button:nth-child(2)'] });
  for (const action of [controls.add, actions.exercise]) {
    assert.ok(action.width >= action.height && action.height >= 44);
    assert.ok(action.corners.every(radius => parseFloat(radius) >= action.height / 2));
  }
  const summaryCorner = (28 - controls.disclosure.inset[1]) + 'px ' + (28 - controls.disclosure.inset[2]) + 'px';
  assert.deepEqual(controls.disclosure.corners, ['10px', '10px', summaryCorner, summaryCorner]);
  await page.locator('.fitness-breakdown > summary').click();
  const opened = await measure(page, { summary: ['.fitness-breakdown[open] > summary'] });
  assert.deepEqual(opened.summary.corners, rounded(10));
  await page.locator('.fitness-breakdown > summary').click();
}

async function verifyRows(page) {
  const list = page.locator('.daily-records');
  const row = list.locator('.daily-record-open:visible');
  const corners = el => {
    const s = getComputedStyle(el);
    return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius];
  };
  const check = async () => {
    assert.deepEqual(await row.nth(1).evaluate(corners), rounded(0));
    assert.deepEqual(await row.last().evaluate(corners), ['0px', '0px', '15px', '15px']);
  };
  assert.equal(await row.count(), 4);
  await check();
  const toggle = page.locator('.daily-records-toggle');
  await toggle.click();
  assert.ok(await row.count() > 4);
  assert.deepEqual(await row.nth(3).evaluate(corners), rounded(0));
  await check();
  await toggle.click();
  await check();
}

const option = name => process.argv.find(arg => arg.startsWith('--' + name + '='))?.split('=')[1];
const webkit = process.argv.includes('--webkit');
const playwright = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(playwright))).webkit.launch() : await start();
const reference = option('reference') ? JSON.parse(await readFile(option('reference'), 'utf8')) : null;
const results = [];
try {
  for (const width of [320, 375, 1440]) {
    for (const theme of ['light', 'dark']) {
      const { page, context, errors } = await open(browser, width, theme, theme);
      try {
        await settle(page);
        const controls = await measure(page, entries);
        if (!before) await verifyJournal(page, controls);
        const dayButton = page.locator('.home-week-days button[aria-pressed="true"]');
        await dayButton.focus();
        await dayButton.press('Tab');
        await page.keyboard.press('Shift+Tab');
        const dayFocus = await dayButton.evaluate(el => document.activeElement === el && el.matches(':focus-visible') &&
          parseFloat(getComputedStyle(el).outlineOffset) < 0 && parseFloat(getComputedStyle(el).outlineWidth) >= 2);
        assert.ok(dayFocus, 'Focus stays inside the clipped weekly rail');
        const weight = page.locator('.habit-edit');
        await weight.focus();
        assert.ok(await weight.evaluate(el => el.matches(':focus-visible') && parseFloat(getComputedStyle(el).outlineOffset) < 0));
        await page.getByRole('button', { name: 'Agregar comida', exact: true }).click();
        await page.locator('#add-meal-description').fill('Registro sintético 2F');
        await page.locator('#add-meal-calories').fill('350');
        await page.getByRole('button', { name: 'Guardar comida', exact: true }).click();
        const receipt = page.locator('.meal-saved');
        await receipt.waitFor();
        Object.assign(controls, await measure(page, { receipt: ['.meal-saved'],
          receiptClose: ['.meal-saved-close', '.meal-saved'], receiptOpen: ['.meal-saved-open', '.meal-saved'] }));
        if (!before) {
          assert.deepEqual(controls.receipt.corners, rounded(28));
          await page.locator('.meal-saved-close').click();
          await verifyRows(page);
        }
        await page.evaluate(() => window.__homeQA.setProfile({ records: {} }));
        await page.locator('.daily-logs-empty').waitFor();
        Object.assign(controls, await measure(page, { empty: ['.daily-logs-empty'], registerWeight: ['.habit-edit', '.habit-card'] }));
        assert.equal(await weight.textContent(), 'Registrar peso');
        if (!before) {
          assert.deepEqual(controls.empty.corners, rounded(20));
          assert.deepEqual(controls.registerWeight.corners, rounded(12));
        }
        assert.equal(controls.calendar.corners[3], '0px');
        assert.equal(controls.balance.corners[0], '0px');
        for (const key of ['add','lessWater','moreWater','lessSteps','moreSteps','weight','registerWeight','firstRow','day','calendarButton','receiptClose','receiptOpen']) {
          assert.ok(controls[key].width >= 44 && controls[key].height >= 44, key);
        }
        if (reference) {
          const old = reference.find(row => row.width === width && row.theme === theme);
          for (const [key, shape] of Object.entries(controls)) {
            for (const property of ['width','height','background','shadow','color','inset']) {
              assert.deepEqual(shape[property], old.controls[key][property], [width, theme, key, property].join(' '));
            }
          }
        }
        assert.deepEqual(errors.filter(msg => !webkit || msg !== 'ResizeObserver loop completed with undelivered notifications.'), []);
        results.push({ width, theme, controls });
      } finally { await context.close(); }
    }
  }
} finally { await browser.close(); }
if (option('results')) await writeFile(option('results'), JSON.stringify(results, null, 2) + '\n');
console.log(browser.version(), before ? 'referencia' : 'candidato', results.length, 'recorridos de geometría del diario');
