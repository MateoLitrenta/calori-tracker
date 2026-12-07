// Chromium touch input against the real UI with the local synthetic fixture.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [origin] = process.argv.slice(2);
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:\d+$/);
const { chromium } = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE))) : await import('playwright');
const browser = await chromium.launch({ channel: 'chrome' });
const names = ['Inicio', 'Coach', 'Datos', 'Perfil'];
const tabs = ['home', 'chat', 'charts', 'profile'];
const results = [];

async function watch(track) {
  await track.evaluate(root => {
    const data = root.navQA = { tabs: [], frames: [], stopped: false };
    const shell = root.closest('.app-shell');
    let last = shell.dataset.tab;
    const observer = new MutationObserver(() => {
      if (shell.dataset.tab !== last) data.tabs.push(last = shell.dataset.tab);
    });
    observer.observe(shell, { attributeFilter: ['data-tab'] });
    requestAnimationFrame(function sample() {
      if (data.stopped) { observer.disconnect(); return; }
      const marker = root.querySelector('.bottom-nav-indicator');
      const canvas = root.querySelector('canvas.calori-nav-glass-lens');
      const style = getComputedStyle(marker);
      const canvasStyle = canvas && getComputedStyle(canvas);
      const visibleColor = color => !['transparent', 'rgba(0, 0, 0, 0)'].includes(color);
      const markerVisible = style.visibility === 'visible' && +style.opacity > .05 &&
        (style.backgroundImage !== 'none' || visibleColor(style.backgroundColor) ||
          parseFloat(style.borderTopWidth) > 0 && visibleColor(style.borderTopColor));
      const frame = canvas?.getBoundingClientRect();
      const track = root.getBoundingClientRect();
      let optical = null;
      // Sample a row through the shape, ignoring the soft anti-aliased edge.
      if (canvas?.width && frame?.height && canvasStyle.visibility === 'visible' && +canvasStyle.opacity > .05) {
        const y = Math.floor((track.top + track.height / 2 - frame.top) * canvas.height / frame.height);
        if (y >= 0 && y < canvas.height) {
          const pixels = canvas.getContext('2d').getImageData(0, y, canvas.width, 1).data;
          let first = -1, last = -1;
          for (let i = 3; i < pixels.length; i += 4) {
            if (pixels[i] < 90) continue;
            if (first < 0) first = i >> 2;
            last = i >> 2;
          }
          if (first >= 0) {
            optical = { x: frame.left + (first + last) / 2 * frame.width / canvas.width,
              width: (last - first) * frame.width / canvas.width };
          }
        }
      }
      data.frames.push({ markerVisible, optical, moving: root.hasAttribute('data-glass-moving') });
      requestAnimationFrame(sample);
    });
  });
}

async function check(theme, mode = 'glass') {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-AR',
    colorScheme: theme, isMobile: true, hasTouch: true, reducedMotion: mode === 'reduced-motion' ? 'reduce' : 'no-preference',
    forcedColors: mode === 'forced-colors' ? 'active' : 'none' });
  try {
    const blocked = [/\/glass-lens(?:\.|-)/];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || (mode === 'module-unavailable' && blocked.some(pattern => pattern.test(url.pathname)))) return route.abort();
      return route.continue();
    });
    if (mode === 'webgl-unavailable') await context.addInitScript(() => {
      const context = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
        return kind === 'webgl2' ? null : context.call(this, kind, ...options);
      };
    });
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    if (mode === 'reduced-transparency' || mode === 'contrast') {
      const feature = mode === 'contrast' ? { name: 'prefers-contrast', value: 'more' }
        : { name: 'prefers-reduced-transparency', value: 'reduce' };
      await session.send('Emulation.setEmulatedMedia', { features: [feature] });
    }
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(origin + '/qa?controls=0&reset=1&theme=' + theme);
    const track = page.locator('.bottom-nav-track');
    const marker = track.locator('.bottom-nav-indicator');
    const button = index => track.getByRole('button', { name: names[index], exact: true });
    await page.locator('.home-variants:not(.view-skeleton)').waitFor();
    await button(0).waitFor();
    if (mode === 'glass') await page.locator('.bottom-nav-track[data-glass-controlled]').waitFor({ state: 'attached' });
    const centers = [];
    let minTarget = Infinity;
    for (const i of [0, 1, 2, 3]) {
      const box = await button(i).boundingBox();
      minTarget = Math.min(minTarget, box.height, box.width);
      assert.ok(minTarget >= 44);
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      assert.ok(await button(i).evaluate((button, point) => button.contains(document.elementFromPoint(point.x, point.y)), point));
      centers.push(point);
    }
    const readSelection = async i => {
      await button(i).and(track.locator('[aria-current=page]')).waitFor();
      assert.equal(await track.locator('[aria-current=page]').count(), 1);
      assert.equal(await page.locator('.app-shell').getAttribute('data-tab'), tabs[i]);
    };
    async function rest(i) {
      await readSelection(i);
      await page.waitForFunction(({ x, y }) => {
        const mark = document.querySelector('.bottom-nav-indicator');
        const box = mark.getBoundingClientRect();
        const css = getComputedStyle(mark);
        return !mark.parentElement.hasAttribute('data-glass-moving') && !mark.parentElement.hasAttribute('data-glass-departing') &&
          css.visibility === 'visible' && +css.opacity > .98 && Math.abs(x - box.x - box.width / 2) < 1 &&
          Math.abs(y - box.y - box.height / 2) < 1;
      }, centers[i], { timeout: 4000 });
    }
    const touch = (type, point) => session.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
    const tap = async i => {
      await touch('touchStart', centers[i]);
      await touch('touchEnd');
      await readSelection(i);
    };
    async function move(from, to) {
      for (let i = 1; i <= 12; i++) {
        await touch('touchMove', { x: from.x + (to.x - from.x) * i / 12, y: from.y + (to.y - from.y) * i / 12 });
      }
    }
    async function drag(indices, cancel = false) {
      await touch('touchStart', centers[indices[0]]);
      for (let i = 1; i < indices.length; i++) await move(centers[indices[i-1]], centers[indices[i]]);
      await readSelection(indices[0]);
      await touch(cancel ? 'touchCancel' : 'touchEnd');
    }
    await rest(0);
    await watch(track);
    for (const i of [1, 2, 3, 0]) { await tap(i); await rest(i); }
    for (const i of [2, 1, 3, 0]) await tap(i);
    await rest(0);
    await drag([0, 3, 1]);
    await rest(1);
    await drag([1, 3], true);
    await rest(1);
    await drag([1, 2, 1]);
    await rest(1);
    await touch('touchStart', centers[1]);
    await move(centers[1], { x: centers[3].x, y: centers[3].y - 90 });
    await touch('touchEnd');
    await rest(1);
    // Catch the newly accepted selection while its previous animation is still settling.
    await tap(2);
    await drag([2, 0, 1]);
    await rest(1);
    await button(0).press('Tab');
    await page.waitForFunction(() => document.querySelector('.bottom-nav-item:focus-visible'));
    const focus = await track.locator('.bottom-nav-item:focus-visible').evaluate(el => getComputedStyle(el).outlineStyle);
    assert.notEqual(focus, 'none');
    await button(0).press('Enter');
    await rest(0);
    const state = await track.evaluate(root => { root.navQA.stopped = true; return root.navQA; });
    assert.deepEqual(state.tabs, ['chat', 'charts', 'profile', 'home', 'charts', 'chat', 'profile', 'home', 'chat', 'charts', 'chat', 'home']);
    const motion = state.frames.filter(frame => frame.optical);
    const duplicates = motion.filter(frame => frame.markerVisible);
    const empty = state.frames.filter(frame => !frame.optical && !frame.markerVisible);
    assert.equal(duplicates.length, 0, 'Both the CSS indicator and canvas were visible');
    assert.equal(empty.length, 0, 'Neither marker nor lens were visible in ' + theme + '/' + mode);
    if (mode === 'glass') {
      assert.ok(motion.length > 20, 'The optics should remain visible through the drag and return');
      const xs = motion.map(({ optical }) => optical.x);
      const widths = motion.map(({ optical }) => optical.width);
      const travel = Math.max(...xs) - Math.min(...xs);
      const changeWidth = Math.max(...widths) - Math.min(...widths);
      assert.ok(travel > 150 && changeWidth > 2, 'The same lens should deform and travel across the strip');
      results.push({ theme, mode, tabChanges: state.tabs, frames: state.frames.length, lensFrames: motion.length,
        duplicates: duplicates.length, empty: empty.length, opticalTravel: Math.round(travel), widthChange: Math.round(changeWidth),
        minTarget, focus, pageErrors: errors.length });
    } else {
      assert.equal(motion.length, 0, mode);
      const opaque = await marker.evaluate(el => {
        const css = getComputedStyle(el);
        return { image: css.backgroundImage, color: css.backgroundColor };
      });
      results.push({ theme, mode, tabChanges: state.tabs, frames: state.frames.length, lensFrames: 0, duplicates: 0, empty: 0, opaque, minTarget, focus, pageErrors: errors.length });
    }
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

try {
  for (const theme of ['light', 'dark']) await check(theme);
  for (const mode of ['reduced-motion', 'reduced-transparency', 'contrast', 'forced-colors', 'module-unavailable', 'webgl-unavailable']) await check('dark', mode);
  console.log(JSON.stringify({ browser: browser.version(), results }, null, 2));
} finally { await browser.close(); }
