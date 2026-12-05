import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { accountIds, buildCatalogData } from './commercial-ui-catalog.mjs';
import { openFixture } from './commercial-ui-fixture.mjs';

const value = (name, fallback) => process.argv.find(option => option.startsWith('--' + name + '='))?.split('=')[1] ?? fallback;
const origin = process.env.CALORI_COMMERCIAL_QA_ORIGIN ?? 'http://127.0.0.1:4230';
const engine = value('engine','chrome');
const account = value('account','pro');
const language = value('language','es');
const theme = value('theme','dark');
const width = Number(value('width','1440'));
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/,'Use only the local preview');
assert.ok(['chrome','webkit'].includes(engine) && Object.hasOwn(accountIds,account)
  && ['es','en'].includes(language) && ['light','dark'].includes(theme)
  && Number.isInteger(width) && width >= 320 && width <= 1920,'Invalid review options');
assert.ok(process.env.PLAYWRIGHT_MODULE,'Set PLAYWRIGHT_MODULE to your local Playwright index.mjs');

const { chromium, webkit } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const catalog = await buildCatalogData();
const options = { headless:false };
const browser = engine === 'chrome' ? await chromium.launch({ ...options, channel:'chrome' }) : await webkit.launch(options);
try {
  const { page } = await openFixture(browser,catalog,origin,{ account,language,theme,width });
  const closed = page.waitForEvent('close',{ timeout:0 });
  const response = await page.goto(origin + '/app',{ waitUntil:'domcontentloaded' });
  assert.equal(response.status(),200);
  const nav = page.getByRole('navigation',{name:language === 'es' ? 'Navegación principal' : 'Main navigation'});
  await nav.getByRole('button',{name:language === 'es' ? 'Perfil' : 'Profile',exact:true}).click();
  await page.locator('.profile-view').waitFor();
  if (account !== 'legacy') {
    const subscription = page.locator('.profile-subscription');
    await subscription.locator('.profile-subscription-plan').waitFor();
    if (process.argv.includes('--plans')) {
      await subscription.getByRole('button',{name:language === 'es' ? 'Comparar planes' : 'Compare plans',exact:true}).click();
      await page.locator('dialog.commercial-plans').waitFor();
    } else {
      await subscription.evaluate(node => node.scrollIntoView({block:'start'}));
    }
  }
  console.log('Calori 7B · ' + account + ' · ' + language + ' · ' + theme + ' · ' + width + ' px');
  await closed;
} finally {
  await browser.close();
}
