// Verify date semantics and the CSS fallback against a synthetic loopback fixture.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [origin, base] = process.argv.slice(2);
for (const url of [origin, base].filter(Boolean)) assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(origin);
const { chromium } = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE))) : await import('playwright');
const browser = await chromium.launch({ channel: 'chrome' });
const strip = '.home-week-days';
const marker = strip + ' > .home-week-indicator';
const selected = strip + ' button[aria-pressed=true]';
const day = date => `${strip} button[data-day="${date}"]`;
const fallbackModes = ['reduced-motion', 'reduced-transparency', 'contrast', 'forced-colors', 'webgl-unavailable', 'module-unavailable'];
const results = [];

async function session(url, theme, width, mode, run) {
  const context = await browser.newContext({ viewport: { width, height: width < 768 ? 844 : 930 },
    locale: 'es-AR', colorScheme: theme, hasTouch: width < 768, isMobile: width < 768,
    reducedMotion: mode === 'reduced-motion' ? 'reduce' : 'no-preference',
    forcedColors: mode === 'forced-colors' ? 'active' : 'none',
    timezoneId: 'America/Argentina/Buenos_Aires', serviceWorkers: 'block' });
  try {
    const requests = [];
    await context.route('**/*', route => {
      const requested = new URL(route.request().url());
      if (requested.origin !== url) requests.push(requested.hostname);
      const blocked = mode === 'module-unavailable' && /\/glass-lens(?:\.|-)/.test(requested.pathname);
      return requested.origin !== url || blocked ? route.abort() : route.continue();
    });
    if (mode === 'webgl-unavailable') await context.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
        return kind === 'webgl2' ? null : getContext.call(this, kind, ...options);
      };
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    const feature = mode === 'contrast' ? { name: 'prefers-contrast', value: 'more' }
      : mode === 'reduced-transparency' ? { name: 'prefers-reduced-transparency', value: 'reduce' } : null;
    if (feature) await cdp.send('Emulation.setEmulatedMedia', { features: [feature] });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url + '/qa?controls=0&reset=1&theme=' + theme);
    await page.locator(selected).waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (mode === 'glass') await page.locator(strip + '[data-glass-controlled]').waitFor({ state: 'attached' });
    const initial = await page.evaluate(() => window.__homeQA.externalRequests);
    const result = await run(page, cdp);
    assert.deepEqual(await page.evaluate(() => [window.__homeQA.writes.length, window.__homeQA.externalRequests]), [0, initial]);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    return result;
  } finally { await context.close(); }
}

async function assertDate(page, date) {
  await page.waitForFunction(expected => {
    const active = document.querySelectorAll('.home-week-days button[aria-pressed=true]');
    return active.length === 1 && active[0].dataset.day === expected &&
      document.querySelector('.home-date-context time').dateTime === expected &&
      document.querySelector('.daily-heading time').dateTime === expected;
  }, date);
}

async function resting(page) {
  await page.waitForFunction(() => {
    const group = document.querySelector('.home-week-days');
    const marker = group.querySelector('.home-week-indicator');
    if (group.hasAttribute('data-glass-moving') || group.hasAttribute('data-glass-departing') ||
        getComputedStyle(marker).visibility === 'hidden') return false;
    const box = marker.getBoundingClientRect();
    const button = group.querySelector('button[aria-pressed=true]').getBoundingClientRect();
    return Math.abs(box.left - button.left) < 1 && Math.abs(box.top - button.top) < 1 &&
      Math.abs(box.width - button.width) < 1 && Math.abs(box.height - button.height) < 1;
  });
}

const selectedDate = page => page.locator(selected).getAttribute('data-day');
const days = page => page.locator(strip + ' button[data-day]').evaluateAll(buttons => buttons.map(el => el.dataset.day));

async function runCalendar(page, cdp, view) {
  const today = await selectedDate(page);
  const initialDates = await days(page);
  assert.equal(initialDates.length, 7);
  assert.equal(await page.locator(day(today)).getAttribute('aria-current'), 'date');
  await assertDate(page, today);
  assert.match(await page.locator('.daily-records').innerText(), /Yogur, fruta y avena/);
  await resting(page);

  const future = page.locator(strip + ' button:disabled').first();
  assert.equal(await future.isDisabled(), true);
  const box = await future.boundingBox();
  const at = area => ({ x: area.x + area.width / 2, y: area.y + area.height / 2 });
  const point = at(box);
  if (view < 768) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  await assertDate(page, today);

  const previous = page.getByRole('button', { name: 'Semana anterior' });
  const next = page.getByRole('button', { name: 'Semana siguiente' });
  assert.ok(await next.isDisabled());
  await previous.click();
  const historicalWeek = await days(page);
  assert.equal(historicalWeek.length, 7);
  assert.notDeepEqual(historicalWeek, initialDates);
  assert.equal(await next.isEnabled(), true);
  const choose = async date => {
    await page.locator(day(date)).click();
    await assertDate(page, date);
  };
  const [first, second, third, , fifth, , last] = historicalWeek;
  await choose(first);
  const accepted = [first];
  // Use native click activation even during an unfinished prior transition.
  for (const date of [last, third, fifth, first]) {
    const { x, y } = at(await page.locator(day(date)).boundingBox());
    await page.mouse.click(x, y);
    await assertDate(page, date);
    accepted.push(date);
  }
  await resting(page);

  await page.locator(day(first)).focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator(day(second)).evaluate(el => document.activeElement === el), true);
  await assertDate(page, first);
  assert.equal(await page.locator(day(second)).evaluate(el => getComputedStyle(el).outlineWidth), '2px');
  await page.keyboard.press('Enter');
  await assertDate(page, second);
  await page.keyboard.press('End');
  assert.equal(await page.locator(day(last)).evaluate(el => document.activeElement === el), true);
  await assertDate(page, second);
  await page.keyboard.press('Space');
  await assertDate(page, last);
  await resting(page);

  if (view < 768) {
    const point = at(await page.locator(day(first)).boundingBox());
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  } else {
    const point = at(await page.locator(day(first)).boundingBox());
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x, point.y + 85, { steps: 5 });
    await page.mouse.up();
  }
  await assertDate(page, last);
  await resting(page);

  await next.click();
  await assertDate(page, today);
  assert.deepEqual(await days(page), initialDates);
  assert.ok(await next.isDisabled());
  // Cross to the second dated synthetic record and back to verify record binding.
  for (let i = 0; i < 3; i++) await previous.click();
  await choose('2026-11-12');
  await resting(page);
  const records = await page.locator('.daily-records').innerText();
  assert.match(records, /Comida de ayer/);
  assert.match(records, /Fútbol 5/);
  assert.doesNotMatch(records, /Yogur, fruta y avena/);
  const todayButton = page.locator('.home-date-today');
  await todayButton.focus();
  await todayButton.press('Enter');
  await assertDate(page, today);
  assert.equal(await page.locator('.home-date-calendar').evaluate(el => document.activeElement === el), true);
  await resting(page);
  const sizes = await page.locator(strip + ' button').evaluateAll(buttons => buttons.map(el => {
    const box = el.getBoundingClientRect();
    return { width: box.width, height: box.height };
  }));
  assert.ok(sizes.every(box => box.width >= 44 && box.height >= 44));
  return { today, initialDates, historicalWeek, accepted, disabledFuture: true, restoresTodayFocus: true,
    keyboard: ['ArrowRight', 'Enter', 'End', 'Space'], cancel: view < 768 ? 'touchCancel' : 'mouse release outside',
    recordDate: '2026-11-12', dayViewsSynchronized: true, writes: 0,
    minimumTarget: [Math.min(...sizes.map(box => box.width)), Math.min(...sizes.map(box => box.height))] };
}

async function fallback(page, mode) {
  const selection = page.locator(selected);
  const today = await selectedDate(page);
  const choice = page.locator(strip + ' button:not(:disabled):not([aria-pressed=true])').first();
  const date = await choice.getAttribute('data-day');
  await choice.click();
  await assertDate(page, date);
  await resting(page);
  const solid = await page.locator(marker).evaluate(el => {
    const paint = getComputedStyle(el);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = paint.backgroundColor;
    ctx.fillRect(0, 0, 1, 1);
    const alpha = ctx.getImageData(0, 0, 1, 1).data[3];
    const highlight = document.createElement('span');
    highlight.style.cssText = 'position:absolute;color:HighlightText;background:Highlight';
    el.parentElement.append(highlight);
    const system = getComputedStyle(highlight);
    const systemColors = paint.backgroundImage === 'none' && paint.backgroundColor === system.backgroundColor &&
      getComputedStyle(el.parentElement.querySelector('button[aria-pressed=true]')).color === system.color;
    highlight.remove();
    return { alpha, systemColors, transition: paint.transitionDuration, controlled: el.parentElement.hasAttribute('data-glass-controlled'),
      filledCanvas: !!el.parentElement.querySelector('.calori-week-glass-lens[data-lens-box]') };
  });
  if (mode === 'forced-colors') assert.equal(solid.systemColors, true);
  else assert.equal(solid.alpha, 255, mode);
  assert.equal(solid.controlled, false);
  assert.equal(solid.filledCanvas, false);
  if (mode === 'reduced-motion') assert.equal(solid.transition, '0s');
  await page.locator(day(today)).click();
  await assertDate(page, today);
  await resting(page);
  assert.equal(await selection.count(), 1);
  return { mode, ...solid };
}

async function enlarged(page) {
  await page.getByRole('button', { name: 'Semana anterior' }).click();
  const historical = await days(page);
  await page.locator(strip).evaluate(el => { el.style.fontSize = '32px'; });
  const rail = page.locator('.home-week-scroll');
  await rail.evaluate(el => { el.scrollLeft = 0; });
  const before = await rail.evaluate(el => [el.clientWidth, el.scrollWidth, el.scrollLeft]);
  assert.ok(before[1] > before[0] && before[2] === 0);
  // Focus-only exploration reveals the last day without changing the active writer day.
  const first = page.locator(day(historical[0]));
  await first.focus();
  const old = await selectedDate(page);
  await page.keyboard.press('End');
  assert.equal(await page.locator(day(historical[6])).evaluate(el => document.activeElement === el), true);
  await assertDate(page, old);
  const revealed = await rail.evaluate(el => el.scrollLeft);
  assert.ok(revealed > 0);
  await page.keyboard.press('Enter');
  await assertDate(page, historical[6]);
  await resting(page);
  assert.equal(await rail.evaluate(el => el.scrollWidth), before[1], 'Lens canvas and overscan cannot add an extra horizontal range');
  return { before, revealed, after: await rail.evaluate(el => [el.clientWidth, el.scrollWidth, el.scrollLeft]),
    enlargedTrackFont: 32, selected: historical[6] };
}

async function captureRest(page) {
  await resting(page);
  await page.locator('.home-variants').evaluate(el => Promise.all(
    el.getAnimations().map(animation => animation.finished.catch(() => {}))
  ));
  // Sample a centre crop plus the CSS paint and the location of all seven days.
  const selector = (await page.locator('.home-week-rail').count()) ? '.home-week-rail' : '.home-week-scroll';
  const rail = await page.locator(selector).boundingBox();
  const box = await page.locator(marker).boundingBox();
  const paint = await page.locator(marker).evaluate(el => {
    const css = getComputedStyle(el);
    return [css.backgroundColor, css.backgroundImage, css.borderColor, css.borderTopLeftRadius];
  });
  const clip = { x: Math.floor(box.x + 6), y: Math.floor(box.y + 8), width: Math.floor(box.width - 12), height: Math.floor(box.height - 16) };
  const crop = 'data:image/png;base64,' + (await page.screenshot({ clip })).toString('base64');
  return { rail, box, paint, crop };
}

async function compareRest(a, b) {
  assert.deepEqual(a.rail, b.rail, 'The visible rail keeps the same width, height and placement');
  assert.deepEqual(a.box, b.box, 'The date indicator keeps the same width, height and placement');
  assert.deepEqual(a.paint, b.paint, 'Both versions use the same computed color, gradient, edge and radius');
  const result = await session(origin, 'light', 390, 'glass', page => page.evaluate(async ([left, right]) => {
    const getPixels = async src => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, img.width, img.height).data;
    };
    const [a, b] = await Promise.all([getPixels(left), getPixels(right)]);
    return { pixels: a.length / 4, channelDelta: a.reduce((max, v, i) => Math.max(max, Math.abs(v - b[i])), 0),
      changedChannels: a.reduce((count, value, index) => count + Number(value !== b[index]), 0) };
  }, [a.crop, b.crop]));
  assert.ok(result.channelDelta <= 1, 'The stationary finish can differ by at most one 8-bit rasterization step');
  return { button: b.box, paint: b.paint, ...result };
}

try {
  for (const theme of ['light', 'dark']) {
    for (const width of [390, 1440]) {
      const calendar = await session(origin, theme, width, 'glass', (page, cdp) => runCalendar(page, cdp, width));
      results.push({ theme, width, ...calendar });
    }
    if (base) {
      const before = await session(base, theme, 390, 'base', captureRest);
      const after = await session(origin, theme, 390, 'glass', captureRest);
      results.push({ theme, resting: await compareRest(before, after) });
    }
  }
  const fallbacks = [];
  for (const mode of fallbackModes) fallbacks.push(await session(origin, 'dark', 390, mode, page => fallback(page, mode)));
  const narrow = await session(origin, 'dark', 320, 'glass', enlarged);
  console.log(JSON.stringify({ browser: browser.version(), results, fallbacks, narrow }, null, 2));
} finally { await browser.close(); }
