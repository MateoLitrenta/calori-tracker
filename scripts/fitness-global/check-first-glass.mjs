// Start the synthetic fixture with node scripts/home-mobile/serve-qa.mjs --i18n-internal.
// Pass its loopback origin. PLAYWRIGHT_MODULE can point to an existing Playwright installation.
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const origin = process.argv[2];
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:\d+$/, 'Expected the loopback origin of the synthetic lab');
const { chromium } = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE))) : await import('playwright');
const browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'chrome', args: ['--enable-unsafe-swiftshader'] });

async function checkMode(mode) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, colorScheme: 'dark', locale: 'es-AR',
    reducedMotion: mode === 'reduced-motion' ? 'reduce' : 'no-preference',
    forcedColors: mode === 'forced-colors' ? 'active' : 'none',
  });
  try {
    const errors = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (mode === 'chunk-unavailable' && url.pathname.includes('/vendor/liquid-glass/glass-lens')) return route.abort();
      if (url.origin === origin) return route.continue();
      errors.push('Unexpected external request to ' + url.hostname);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('calori-language', 'es'));
    if (mode === 'no-webgl2') {
      await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
          return kind === 'webgl2' ? null : getContext.call(this, kind, ...args);
        };
      });
    }
    if (mode === 'reduced-transparency') {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
      });
    }

    await page.goto(origin + '/qa?controls=0&theme=dark');
    await page.locator('.home-variants').waitFor();
    const nav = page.getByRole('navigation');
    await nav.getByRole('button', { name: 'Datos', exact: true }).click();
    const period = page.getByRole('radiogroup', { name: 'Período' });
    await period.getByRole('radio', { name: 'Semana' }).waitFor();
    const media = await page.evaluate(() => ({
      reducedTransparency: matchMedia('(prefers-reduced-transparency: reduce)').matches,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      forcedColors: matchMedia('(forced-colors: active)').matches,
      webgl2: !!document.createElement('canvas').getContext('webgl2'),
    }));
    assert.equal(media.reducedTransparency, mode === 'reduced-transparency');
    assert.equal(media.reducedMotion, mode === 'reduced-motion');
    assert.equal(media.forcedColors, mode === 'forced-colors');
    assert.equal(media.webgl2, mode !== 'no-webgl2');
    if (mode === 'optics' || mode === 'no-webgl2') await period.locator('canvas').waitFor({ state: 'attached' });

    await period.evaluate(el => {
      window.__caloriLensObserved = false;
      new MutationObserver(() => {
        if (el.hasAttribute('data-glass-moving')) window.__caloriLensObserved = true;
      }).observe(el, { attributes: true, attributeFilter: ['data-glass-moving'] });
    });
    const month = period.getByRole('radio', { name: 'Mes', exact: true });
    await month.click();
    await period.getByRole('radio', { name: 'Mes', checked: true }).waitFor();
    if (mode === 'optics') await page.waitForFunction(() => window.__caloriLensObserved);
    const sizes = await period.getByRole('radio').evaluateAll(radios => radios.map(button => [button.offsetWidth, button.offsetHeight]));
    assert.ok(sizes.every(([width, height]) => width >= 44 && height >= 44));
    await month.focus();
    for (const [key, expected] of [['ArrowRight', 'Año'], ['ArrowRight', 'Semana'], ['End', 'Año'], ['Home', 'Semana']]) {
      await page.keyboard.press(key);
      assert.equal(await period.getByRole('radio', { checked: true }).textContent(), expected);
      assert.equal(await page.evaluate(() => document.activeElement.textContent), expected);
      assert.equal(await period.locator('[tabindex="0"]').count(), 1);
    }
    await page.keyboard.press('Tab');
    assert.ok(await period.evaluate(el => !el.contains(document.activeElement)));

    await nav.getByRole('button', { name: 'Perfil', exact: true }).click();
    const appearance = page.getByRole('radiogroup', { name: 'Apariencia' });
    const light = appearance.getByRole('radio', { name: 'Claro', exact: true });
    await light.click();
    assert.equal(await page.locator('html').evaluate(el => el.classList.contains('dark')), false);
    await light.press('ArrowRight');
    assert.equal(await page.locator('html').evaluate(el => el.classList.contains('dark')), true);
    const lensObserved = await page.evaluate(() => window.__caloriLensObserved);
    assert.equal(lensObserved, mode === 'optics');
    assert.deepEqual(errors, []);
    return { mode, media, lensObserved, targetSizes: sizes, keyboard: true, appearance: true, pageErrors: errors.length };
  } finally {
    await context.close();
  }
}

try {
  const results = [];
  for (const mode of ['optics', 'reduced-motion', 'reduced-transparency', 'no-webgl2', 'chunk-unavailable', 'forced-colors']) {
    results.push(await checkMode(mode));
  }
  console.log(JSON.stringify({ browser: await browser.version(), results }, null, 2));
} finally {
  await browser.close();
}
