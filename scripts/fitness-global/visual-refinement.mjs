// Run the bilingual synthetic fixture from main and the candidate. Pass their loopback origins and an output directory.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [baseline, candidate, output] = process.argv.slice(2);
for (const origin of [baseline, candidate]) assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(output, 'Pass an output directory for the comparisons.');
const { chromium } = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE))) : await import('playwright');

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'chrome', headless: true });
const labels = {
  es: { tabs: ['Inicio', 'Coach', 'Datos', 'Perfil'], meal: 'Agregar comida', week: 'Semana', month: 'Mes',
    scenes: ['Inicio · sin registros', 'Inicio · con registros', 'Coach · bienvenida', 'Datos · sin selección',
      'Datos · detalle seleccionado', 'Perfil · identidad y objetivo', 'Perfil · idioma y apariencia', 'Perfil · sin objetivo'] },
  en: { tabs: ['Home', 'Coach', 'Insights', 'Profile'], meal: 'Add food', week: 'Week', month: 'Month',
    scenes: ['Home · no records', 'Home · with records', 'Coach · welcome', 'Insights · before selection',
      'Insights · selected detail', 'Profile · identity and goal', 'Profile · language and appearance', 'Profile · no goal'] },
};
async function frames(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}
async function measure(page, selectors) {
  return page.evaluate(selectors => Object.fromEntries(Object.entries(selectors).map(([key, selector]) => {
    const element = document.querySelector(selector);
    if (!element) return [key, null];
    const { height, top, bottom } = element.getBoundingClientRect();
    return [key, { height: +height.toFixed(1), top: +top.toFixed(1), bottom: +bottom.toFixed(1),
      color: getComputedStyle(element).color, text: element.textContent.trim().replace(/\s+/g, ' ').slice(0, 200) }];
  })), selectors);
}
async function recordChartValues(page, openCharts, periods) {
  const values = [];
  await page.evaluate(() => window.__homeQA.reset());
  for (const account of ['A', 'B']) {
    await page.evaluate(account => window.__homeQA.switchAccount(account), account);
    await openCharts();
    const group = page.locator('.charts-period');
    await group.waitFor();
    for (const period of periods) {
      await group.getByRole('radio', { name: period, exact: true }).click();
      values.push(await page.locator('.charts-insights').evaluate((view, { account, period }) => {
        const text = selector => view.querySelector(selector)?.textContent.trim() ?? null;
        return { account, period, balance: text('.charts-balance-value'), coverage: text('.charts-summary-note strong'),
          metrics: [...view.querySelectorAll('.charts-summary-metrics dd')].map(item => item.textContent.trim()),
          buckets: [...view.querySelectorAll('.charts-bucket')].map(item => item.getAttribute('aria-label').match(/[−-]?\d+(?:[.,]\d+)*/g)),
        };
      }, { account, period }));
    }
  }
  return values;
}

async function visit(origin, setting, isCandidate) {
  const { width, height, theme, language } = setting;
  const copy = labels[language];
  const context = await browser.newContext({ viewport: { width, height }, locale: language, colorScheme: theme,
    timezoneId: 'America/Argentina/Buenos_Aires', reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  try {
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      errors.push('External request: ' + url.hostname);
      return route.abort();
    });
    await context.addInitScript(language => localStorage.setItem('calori-language', language), language);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(15_000);
    await page.goto(origin + '/qa?controls=0&reset=1&theme=' + theme);
    await page.locator('.daily-panel').waitFor();
    assert.equal((await page.locator('html').getAttribute('lang')).split('-')[0], language);
    const nav = page.getByRole('navigation');
    const go = name => nav.getByRole('button', { name, exact: true }).click();
    const scroll = async selector => {
      await page.locator(selector).first().evaluate(el => el.scrollIntoView({ block: 'start' }));
      await frames(page);
    };
    const pictures = [];
    async function snap() {
      await frames(page);
      const overflow = await page.locator('.app-main').evaluate(el => el.scrollWidth - el.clientWidth);
      assert.ok(overflow <= 1, 'Horizontal scroll: ' + overflow);
      pictures.push(await page.screenshot({ type: 'jpeg', quality: 84, animations: 'disabled' }));
    }
    await page.evaluate(() => {
      const qa = window.__homeQA;
      window.visualRefinementProfile = structuredClone(qa.profiles[qa.account]);
      const today = visualRefinementProfile.records[qa.today];
      const set = {
        ...visualRefinementProfile.records,
        [qa.today]: today,
        '2026-11-30': { ...today, meals: [], steps: 8400, dateStr: '2026-11-30', date: '2026-11-30T12:00:00' },
      };
      window.visualRefinementRecords = set;
      qa.setProfile({ records: {} });
    });
    await page.locator('[data-energy-state="empty"]').waitFor();
    const emptyHome = await measure(page, { panel: '.daily-panel', balance: '.fitness-score', add: '.daily-quick-actions',
      habits: '.daily-habits-block', records: '.daily-logs' });
    await snap();
    await page.evaluate(() => window.__homeQA.setProfile({ records: window.visualRefinementRecords }));
    await page.locator('[data-energy-state="recorded"]').waitFor();
    const filledHome = await measure(page, { balance: '.energy-number', add: '.daily-quick-actions', habits: '.daily-habits-block',
      records: '.daily-logs', breakdown: '.fitness-breakdown' });
    await snap();

    await go(copy.tabs[1]);
    const editor = page.locator('.chat-composer textarea');
    await editor.waitFor();
    await page.locator('.chat-empty-suggestions').waitFor();
    const coachWelcome = await measure(page, { summary: '.chat-proactive', suggestions: '.chat-empty-suggestions',
      editor: '.chat-composer-frame' });
    await snap();
    await editor.fill(language === 'es' ? 'Consulta sintética de prueba' : 'Synthetic test question');
    await editor.press('Enter');
    await page.locator('.chat-message-user').waitFor();
    await frames(page);
    const coachConversation = await measure(page, { editor: '.chat-composer-frame' });
    if (width >= 768) assert.ok(coachConversation.editor.top > coachWelcome.editor.top + 25, 'Desktop composer must move down when a conversation starts.');

    await go(copy.tabs[2]);
    await page.locator('.charts-insights .charts-period button').first().waitFor();
    const week = page.locator('.charts-period [aria-checked="true"]');
    assert.equal((await week.textContent()).trim(), copy.week);
    const emptyDetail = await measure(page, { slot: '.charts-detail-slot', prompt: '.charts-detail-prompt', balance: '.charts-balance-value',
      coverage: '.charts-summary-note', activityOnly: '.charts-summary-supplemental' });
    await snap();
    const detailButton = page.locator('.charts-detail-clear');
    await page.locator('.charts-bucket').first().click();
    await detailButton.waitFor({ state: 'visible' });
    await scroll('.charts-detail');
    const selectedDetail = await measure(page, { slot: '.charts-detail-slot', details: '.charts-detail' });
    await snap();
    await detailButton.focus();
    await page.keyboard.press('Enter');
    await detailButton.waitFor({ state: 'hidden' });
    const endClearance = await page.locator('.app-main').evaluate(main => {
      main.scrollTo({ top: main.scrollHeight, behavior: 'instant' });
      const last = document.querySelector('.charts-insights > section:last-of-type').getBoundingClientRect();
      const nav = document.querySelector('.app-bottom-nav').getBoundingClientRect();
      return Math.round(Math.min(main.getBoundingClientRect().bottom, nav.height ? nav.top : Infinity) - last.bottom);
    });
    assert.ok(endClearance >= 12, 'Datos must leave space after the final card.');

    await go(copy.tabs[3]);
    await page.locator('.profile-view .profile-identity').waitFor();
    const profile = await measure(page, { identity: '.profile-identity', personal: '.profile-personal', goal: '.profile-main-goal' });
    await snap();
    await scroll('.profile-settings');
    const languageControl = await measure(page, { language: '.profile-language-row button', appearance: '.profile-theme-control' });
    if (isCandidate) assert.ok(languageControl.language.text.includes(language === 'en' ? 'English' : 'Español'));
    await snap();
    await page.evaluate(() => window.__homeQA.setProfile({ goal: null }));
    await scroll('.profile-main-goal');
    const missingGoal = await measure(page, { goal: '.profile-main-goal-value' });
    if (isCandidate) assert.match(missingGoal.goal.text, /sin definir|no definido|aún no|todavía no|not set|no goal/i);
    await snap();
    const originalGoal = await page.evaluate(() => window.visualRefinementProfile.goal);
    await page.evaluate(goal => window.__homeQA.setProfile({ goal }), originalGoal);

    await go(copy.tabs[0]);
    const activity = page.locator('.ah-view-switch');
    const historyToggle = page.locator('.home-history-toggle');
    if (await historyToggle.isVisible() && await historyToggle.getAttribute('aria-expanded') === 'false') {
      await historyToggle.click();
    }
    await activity.scrollIntoViewIfNeeded();
    const month = activity.getByText(copy.month, { exact: true });
    await month.click();
    let activitySelector = null;
    if (isCandidate) {
      const radios = activity.getByRole('radio');
      assert.equal(await radios.count(), 3);
      const chosen = activity.getByRole('radio', { checked: true });
      assert.equal((await chosen.textContent()).trim(), copy.month);
      await chosen.focus();
      await page.keyboard.press('Home');
      assert.equal((await chosen.textContent()).trim(), copy.week);
      await page.keyboard.press('ArrowRight');
      assert.equal((await chosen.textContent()).trim(), copy.month);
      activitySelector = await chosen.evaluate(el => ({
        focus: el === document.activeElement && el.matches(':focus-visible'),
        targets: [...el.parentElement.querySelectorAll('[role="radio"]')].map(option => {
          const { width, height } = option.getBoundingClientRect();
          return [Math.round(width), Math.round(height)];
        }),
      }));
      assert.ok(activitySelector.focus && activitySelector.targets.every(([w, h]) => w >= 44 && h >= 44));
    }
    if (isCandidate) {
      assert.equal(await activity.locator('canvas').count(), 0, 'Reduced motion keeps the flat selector.');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const supportsGlass = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
      activitySelector.webglLensMoved = false;
      if (supportsGlass) {
        await activity.locator('canvas').waitFor({ state: 'attached' });
        const box = await activity.getByRole('radio', { checked: true }).boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        try {
          await activity.locator('xpath=self::*[@data-glass-moving]').waitFor();
          activitySelector.webglLensMoved = true;
        } finally { await page.mouse.up(); }
      }
    }
    const chartValues = language === 'es' && theme === 'light'
      ? await recordChartValues(page, () => go(copy.tabs[2]), [copy.week, copy.month, 'Año']) : undefined;
    assert.deepEqual(errors, []);
    return { pictures, chartValues, measurements: { emptyHome, filledHome, coachWelcome, coachConversation, emptyDetail,
      selectedDetail, endClearance, profile, languageControl, missingGoal, activitySelector, pageErrors: errors.length } };
  } finally {
    await context.close();
  }
}

async function board(before, after, setting) {
  const width = setting.width > 767 ? 830 : setting.width;
  const page = await browser.newPage({ viewport: { width: width * 2 + 28, height: 850 } });
  try {
    const cell = (image, title) => `<figure><figcaption>${title}</figcaption><img src="data:image/jpeg;base64,${image.toString('base64')}"></figure>`;
    const scenes = labels[setting.language].scenes;
    await page.setContent(`<style>*{box-sizing:border-box}body{margin:0;background:#19201e;color:#f5f4ee;font:600 14px system-ui}main{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:8px}figure{margin:0}figcaption{padding:6px}img{width:100%;display:block}</style>
      <main>${scenes.map((scene, index) => cell(before[index], 'Antes · ' + scene) + cell(after[index], 'Después · ' + scene)).join('')}</main>`);
    await page.locator('main').screenshot({ path: path.join(output, `${setting.width}-${setting.language}-${setting.theme}.jpg`), quality: 83 });
  } finally {
    await page.close();
  }
}

try {
  const sessions = [];
  let numericParity = [];
  for (const theme of ['light', 'dark']) {
    for (const preset of [{ width: 1440, height: 900, language: 'es' }, { width: 320, height: 680, language: 'en' }]) {
      const setting = { ...preset, theme };
      const before = await visit(baseline, setting, false);
      const after = await visit(candidate, setting, true);
      if (before.chartValues) {
        assert.deepEqual(after.chartValues, before.chartValues);
        numericParity = after.chartValues;
      }
      await board(before.pictures, after.pictures, setting);
      sessions.push({ ...setting, before: before.measurements, after: after.measurements });
      console.info(setting);
    }
  }
  await writeFile(path.join(output, 'web.json'), JSON.stringify({ browser: await browser.version(), sessions, numericParity }, null, 2) + '\n');
} finally {
  await browser.close();
}
