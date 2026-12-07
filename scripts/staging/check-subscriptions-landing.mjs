import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildCatalogData } from './commercial-ui-catalog.mjs';

const origin = process.env.CALORI_LANDING_ORIGIN ?? 'http://127.0.0.1:4336';
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const { PLAYWRIGHT_MODULE: playwrightModule } = process.env;
assert.ok(playwrightModule, 'Set PLAYWRIGHT_MODULE to the Playwright index.mjs file');

const evidence = process.env.CALORI_LANDING_EVIDENCE;
if (evidence) await mkdir(evidence, { recursive: true });
const { chromium, webkit } = await import(pathToFileURL(resolve(playwrightModule)));
const { plans, prices } = await buildCatalogData();
const planNames = {
  es: { free: 'Gratis', pro: 'Pro', ultra: 'Ultra' },
  en: { free: 'Free', pro: 'Pro', ultra: 'Ultra' },
};
const intervals = ['month', 'year'];
const bannedRequest = /(?:^|\.)(?:paddle\.com|revenuecat\.com|apple\.com|googleapis\.com)$/i;
const blockedEndpoint = /^\/api\/commercial\/(?:checkout|portal|paddle\/webhook)(?:\/|$)/i;

function pricePattern(price, language) {
  const amount = new Intl.NumberFormat(language === 'es' ? 'es-AR' : 'en-US', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(price.amountCents / 100);
  return new RegExp('(?:^|[^0-9])' + amount.replace('.', '\\.') + '(?:[^0-9]|$)');
}

function matchesPlan(cards, language) {
  assert.deepEqual(cards.map(card => card.plan), plans.map(({ plan }) => plan));
  for (const { plan, title } of cards) assert.equal(title, planNames[language][plan]);
}

function checkAmounts(cards, period, language) {
  for (const { plan, text } of cards.filter(card => card.plan !== 'free')) {
    const offer = prices.find(price => price.plan === plan && price.billingPeriod === period);
    assert.ok(offer, 'The published offer must exist in the isolated SQL catalog');
    assert.match(text, pricePattern(offer, language), plan + ' ' + period + ' price');
    if (period === 'year') {
      assert.match(text, pricePattern({ amountCents: Math.round(offer.amountCents / 12) }, language));
      assert.match(text, language === 'es' ? /Pago anual por adelantado/ : /Annual payment upfront/);
      assert.match(text, language === 'es' ? /Aproximadamente 40\s?%/ : /About 40%/);
    }
  }
}

async function summaries(parent) {
  return parent.locator('.lp-plan-card[data-plan]').evaluateAll(nodes => nodes.map(node => ({
    plan: node.dataset.plan,
    title: node.querySelector('h3, h2')?.textContent.trim() ?? '',
    text: node.innerText,
    features: [...node.querySelectorAll('.lp-plan-features dd')].map(value => value.textContent.trim()),
  })));
}

async function startupCards(page, html, language) {
  return page.evaluate(({ html, language }) => {
    const staticPage = new DOMParser().parseFromString(html, 'text/html');
    const startup = staticPage.querySelector('#landing-' + language)?.content;
    if (!startup) return null;
    return [...startup.querySelectorAll('.lp-plans .lp-plan-card[data-plan]')].map(node => ({
      plan: node.dataset.plan,
      title: node.querySelector('h3, h2')?.textContent.trim() ?? '',
      text: node.textContent,
    }));
  }, { html, language });
}

function displayedNumber(value) {
  return new RegExp('(?:^|[^0-9])' + value + '(?:[^0-9]|$)');
}

function verifyLimits(cards, language) {
  for (const { plan, features } of cards) {
    assert.equal(features.length, 5, plan + ' displays the five comparison rows');
    const { limits, capabilities } = plans.find(summary => summary.plan === plan);
    const [coach, requests, photos, audio, goals] = features;
    if (capabilities.coach) {
      for (const days of capabilities.analysisDays) assert.match(coach, displayedNumber(days));
    } else {
      assert.equal(coach, language === 'es' ? 'No incluido' : 'Not included');
    }
    assert.match(requests, displayedNumber(limits.daily));
    assert.match(requests, displayedNumber(limits.monthly));
    assert.equal(Number(photos), limits.photoDaily);
    assert.equal(Number(audio), limits.audioDaily);
    assert.equal(Number(goals), limits.activeGoals);
  }
}

async function check(browser, engine, { width, language, theme }) {
  const context = await browser.newContext({
    locale: language === 'es' ? 'es-AR' : 'en-US',
    viewport: { width, height: width < 641 ? 852 : 960 },
    colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  const blocked = [];
  const dangerous = [];
  const errors = [];
  try {
    await context.addInitScript(({ origin, language, theme }) => {
      if (location.origin !== origin) return;
      localStorage.setItem('calori-language', language);
      localStorage.setItem('calori-theme', theme);
    }, { origin, language, theme });
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      const requestLabel = request.method() + ' ' + url.origin + url.pathname;
      if (bannedRequest.test(url.hostname) || blockedEndpoint.test(url.pathname)) dangerous.push(requestLabel);
      if (url.origin !== origin || url.pathname.startsWith('/api/')) {
        blocked.push(requestLabel);
        return route.abort();
      }
      return route.continue();
    });

    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => errors.push(error.name));
    const response = await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
    assert.equal(response.status(), 200);
    const section = page.locator('#root #planes.lp-plans');
    await section.waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'), language === 'es' ? 'es-AR' : 'en');
    assert.equal(await page.locator('html').evaluate(el => el.classList.contains('dark')), theme === 'dark');

    const header = page.locator('#root [data-landing-navigation]');
    const mobile = header.locator('.lp-mobile-menu');
    const mobileNavigation = await mobile.isVisible();
    if (mobileNavigation) await mobile.locator('summary').click();
    const jump = header.locator('a[href="#planes"]:visible');
    assert.equal(await jump.count(), 1);
    await jump.press('Enter');
    await page.waitForURL(url => url.hash === '#planes' && url.origin === origin);
    await page.waitForFunction(() => {
      const section = document.getElementById('planes');
      if (!section) return false;
      const heading = section.querySelector('h2');
      const header = document.querySelector('#root [data-landing-navigation]');
      if (!heading || !header) return false;
      const box = heading.getBoundingClientRect();
      return box.top >= Math.min(header.getBoundingClientRect().bottom, innerHeight - 1) - 2
        && box.top < innerHeight && document.activeElement === section;
    });
    if (mobileNavigation) assert.equal(await mobile.getAttribute('open'), null);

    const cards = await summaries(section);
    matchesPlan(cards, language);
    verifyLimits(cards, language);
    checkAmounts(cards, 'month', language);
    assert.match(await section.innerText(), language === 'es'
      ? /La contratación de planes pagos todavía no está disponible/ : /Paid subscriptions are not available yet/);

    const monthly = section.getByRole('radio', { name: language === 'es' ? 'Mensual' : 'Monthly' });
    const annual = section.getByRole('radio', { name: language === 'es' ? 'Anual' : 'Annual' });
    assert.ok(await monthly.isChecked());
    const touchTarget = await annual.boundingBox();
    assert.ok(touchTarget && touchTarget.height >= 44);
    await monthly.focus();
    await page.keyboard.press('ArrowRight');
    assert.ok(await annual.isChecked(), 'Arrow key changes the billing period');
    const annualCards = await summaries(section);
    checkAmounts(annualCards, 'year', language);
    verifyLimits(annualCards, language);
    await annual.press('ArrowLeft');
    assert.ok(await monthly.isChecked());
    checkAmounts(await summaries(section), 'month', language);

    const startup = await startupCards(page, await response.text(), language);
    if (process.argv.includes('--require-startup')) assert.ok(startup, 'Boot templates must be present in a build');
    if (startup) {
      matchesPlan(startup, language);
      checkAmounts(startup, 'month', language);
    }
    const overflow = await section.evaluate(element => Math.max(
      document.documentElement.scrollWidth - innerWidth,
      element.scrollWidth - element.clientWidth,
      ...[...element.querySelectorAll('.lp-plan-card')].map(card => card.scrollWidth - card.clientWidth),
    ));
    assert.ok(overflow <= 1, 'No horizontal overflow at ' + width + ' px: ' + overflow);

    const urls = await section.locator('a[href]').evaluateAll(links => links.map(link => link.href));
    assert.ok(urls.every(url => new URL(url).origin === origin && !blockedEndpoint.test(new URL(url).pathname)),
      'Plan actions remain local and carry no billing link');
    assert.equal(await section.locator('form').count(), 0);
    assert.equal(await section.getByRole('button', {
      name: /^(?:buy|purchase|checkout|subscribe|comprar|contratar|suscribirme|pagar)\b/i,
    }).count(), 0, 'The public plan section has no checkout action');
    assert.deepEqual(dangerous, [], 'No attempted provider or checkout requests');
    assert.deepEqual(errors, [], 'No uncaught browser errors');

    const file = engine === 'Chromium' && width === 1440 && language === 'es' && theme === 'light'
      ? 'landing-es-claro-escritorio.jpg'
      : engine === 'WebKit' && width === 390 && language === 'en' && theme === 'dark'
        ? 'landing-en-oscuro-movil.jpg' : undefined;
    if (evidence && file) {
      if (width < 641) {
        await annual.check();
        assert.ok(await annual.isChecked());
      }
      await page.evaluate(() => document.fonts.ready);
      const clip = await section.evaluate(element => {
        element.blur();
        const section = element.getBoundingClientRect();
        return {
          x: 0,
          y: Math.ceil(scrollY + section.top + 8),
          width: innerWidth,
          height: Math.floor(section.height - 16),
        };
      });
      await page.screenshot({ path: resolve(evidence, file), quality: 89, animations: 'disabled',
        fullPage: true, clip, style: '[data-landing-navigation] { visibility: hidden !important; }' });
    }
    return { engine, width, language, theme, overflow, keyboardAnchor: true, keyboardBillingPeriod: true,
      billingPeriods: intervals, limitsMatchSql: true, startupChecked: Boolean(startup), externalRequestsBlocked: blocked.length,
      billingRequests: dangerous.length, screenshot: evidence ? file ?? null : null };
  } finally {
    await context.close();
  }
}

const scenarios = [320, 390, 1440].flatMap(width => ['es', 'en'].flatMap(language =>
  ['light', 'dark'].map(theme => ({ width, language, theme }))));
const report = [];
for (const [engine, type, options] of [['Chromium', chromium, { channel: 'chrome' }], ['WebKit', webkit, {}]]) {
  if (process.env.CALORI_QA_ENGINE && process.env.CALORI_QA_ENGINE !== engine) continue;
  const browser = await type.launch(options);
  try {
    for (const scenario of scenarios) {
      const result = await check(browser, engine, scenario);
      report.push(result);
      console.log(JSON.stringify(result));
    }
  } finally {
    await browser.close();
  }
}
assert.ok(report.length > 0, 'No browser cases selected');
if (evidence) await writeFile(resolve(evidence, 'landing-checks.json'), JSON.stringify(report, null, 2) + '\n');
console.log(report.length + ' landing combinations passed');
