// Measure the painted contour and the accepted option in the real loopback fixture.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [phase, origin] = process.argv.slice(2);
assert.ok(['base', 'candidate'].includes(phase));
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:\d+$/);
const { chromium } = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE))) : await import('playwright');
const browser = await chromium.launch({ channel: 'chrome' });

async function capture({ root, target, mark, trigger, current }) {
  const targetIndex = await target.evaluate(el => [...el.parentElement.children].indexOf(el));
  await root.evaluate((root, { targetIndex, mark, current }) => {
    const data = { running: true, frames: [] };
    root.arrivalEvidence = data;
    const destination = root.children[targetIndex];
    const start = performance.now();
    function scan(slice) {
      let start = -1, end = -1;
      for (let i = 3; i < slice.length; i += 4) if (slice[i] >= 120) {
        if (start < 0) start = i >> 2;
        end = i >> 2;
      }
      return start < 0 ? null : [start, end + 1];
    }
    function sample() {
      if (!data.running || !root.isConnected) return;
      const marker = root.querySelector(mark);
      const canvas = root.querySelector('canvas');
      const button = destination.getBoundingClientRect();
      const center = button.left + button.width / 2;
      const yCenter = button.top + button.height / 2;
      const style = marker && getComputedStyle(marker);
      const css = marker && style.visibility === 'visible' && +style.opacity > .05 && !marker.hidden
        ? marker.getBoundingClientRect() : null;
      let lens = null;
      if (canvas?.width && getComputedStyle(canvas).visibility === 'visible' && +getComputedStyle(canvas).opacity > .05) {
        const box = canvas.getBoundingClientRect();
        const row = Math.floor((yCenter - box.top) * canvas.height / box.height);
        if (box.width > 0 && row >= 0 && row < canvas.height) {
          const ctx = canvas.getContext('2d');
          const xs = scan(ctx.getImageData(0, row, canvas.width, 1).data);
          if (xs) {
            const x = (xs[0] + xs[1]) / 2;
            const ys = scan(ctx.getImageData(Math.floor(x), 0, 1, canvas.height).data);
            if (ys) {
              const top = box.top + ys[0] * box.height / canvas.height;
              const bottom = box.top + ys[1] * box.height / canvas.height;
              let clipStart = top, clipEnd = bottom;
              for (let el = canvas.parentElement; el && clipEnd > clipStart; el = el.parentElement) {
                if (getComputedStyle(el).overflowY === 'visible') continue;
                const clip = el.getBoundingClientRect();
                clipStart = Math.max(clipStart, clip.top + el.clientTop);
                clipEnd = Math.min(clipEnd, clip.top + el.clientTop + el.clientHeight);
              }
              lens = {
                x: box.left + x * box.width / canvas.width, w: (xs[1] - xs[0]) * box.width / canvas.width,
                h: bottom - top, visibleHeight: Math.max(0, clipEnd - clipStart),
                opening: canvas.dataset.lensOpening === undefined ? null : Number(canvas.dataset.lensOpening),
                deformation: canvas.dataset.lensDeformation === undefined ? null : Number(canvas.dataset.lensDeformation),
                phase: canvas.dataset.lensPhase ?? null,
              };
            }
          }
        }
      }
      const label = destination.querySelector('strong, span:not([data-glass-highlight]), svg') ?? destination;
      const labelBox = label.getBoundingClientRect();
      const n = value => Math.round(value * 100) / 100;
      const rounded = rect => rect
        ? Object.fromEntries(Object.entries(rect).map(([key, value]) => [key, typeof value === 'number' ? n(value) : value])) : null;
      data.frames.push({ t: n(performance.now() - start), accepted: destination.matches(current),
        target: [n(center), n(button.width), n(button.height)],
        label: [n(labelBox.left), n(labelBox.top), n(labelBox.width), n(labelBox.height)],
        marker: rounded(css && { x: css.left + css.width / 2, w: css.width, h: css.height }), lens: rounded(lens) });
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  }, { targetIndex, mark, current });
  await trigger();
  await target.and(root.locator(current)).waitFor();
  await root.page().waitForTimeout(1350);
  const frames = await root.evaluate(root => {
    root.arrivalEvidence.running = false;
    return root.arrivalEvidence.frames;
  });
  assert.ok(frames.length >= 18);
  assert.ok(frames.at(-1).accepted && frames.at(-1).marker);
  assert.equal(frames.at(-1).lens, null);
  const last = frames.at(-1);
  assert.ok(Math.abs(last.marker.x - last.target[0]) < 1, JSON.stringify(last));
  const active = frames.filter(frame => frame.lens);
  const firstAccepted = frames.find(frame => frame.accepted)?.t ?? 0;
  const onTarget = active.filter(({ lens, accepted, target }) => accepted && Math.abs(lens.x - target[0]) <= target[1] * .06);
  const peakHeight = Math.max(0, ...onTarget.map(({ lens, target }) => (lens.h / target[2] - 1) * 100));
  const visiblePeak = Math.max(0, ...onTarget.map(({ lens, target }) => (lens.visibleHeight / target[2] - 1) * 100));
  const paintedCompression = Math.min(0, ...onTarget.filter(({ lens }) => lens.deformation < 0)
    .map(({ lens, target }) => lens.h - target[2]));
  const labelPositions = new Set(frames.map(frame => frame.label.join(','))).size;
  const report = {
    target: last.target,
    frames: frames.length,
    opticalFrames: active.length,
    doubleFrames: active.filter(frame => frame.marker).length,
    emptyFrames: frames.filter(frame => !frame.marker && !frame.lens).length,
    onTargetFrames: onTarget.length,
    peakHeightAtArrivalPercent: +peakHeight.toFixed(1),
    visibleHeightAtArrivalPercent: +visiblePeak.toFixed(1),
    paintedCompressionPx: +paintedCompression.toFixed(1),
    signedCompression: Math.min(0, ...active.map(({ lens }) => lens.deformation ?? 0)),
    settleAfterAcceptanceMs: active.length ? Math.round(active.at(-1).t - firstAccepted) : null,
    labelPositions,
    arrivalSamples: onTarget.map(({ t, lens }) => ({ ms: Math.round(t - firstAccepted), ...lens })),
  };
  assert.equal(report.doubleFrames, 0);
  assert.equal(report.emptyFrames, 0);
  return report;
}

const reports = [];
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, locale: 'es-AR', colorScheme: theme,
      isMobile: true, hasTouch: true, reducedMotion: 'no-preference', serviceWorkers: 'block',
    });
    try {
      await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin + '/qa?controls=0&theme=' + theme + '&reset=1');
      const cdp = await context.newCDPSession(page);
      const tap = async locator => {
        const rect = await locator.boundingBox();
        assert.ok(rect && rect.width >= 44 && rect.height >= 44);
        const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await page.waitForTimeout(90);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      const nav = page.locator('.bottom-nav-track');
      const destination = name => nav.getByRole('button', { name, exact: true });
      const home = page.locator('.home-week-days');
      const calendarDay = home.locator('button[data-day="2026-11-25"]');
      await home.locator('[aria-pressed=true]').waitFor();
      await page.getByRole('button', { name: /semana anterior/i }).click();
      await calendarDay.waitFor();
      await page.waitForTimeout(400);
      const date = await capture({ root: home, target: calendarDay, mark: '.home-week-indicator',
        trigger: () => tap(calendarDay), current: 'button[aria-pressed=true]' });
      assert.equal(await page.locator('.home-date-heading time').getAttribute('datetime'), '2026-11-25');
      if (phase === 'candidate') {
        assert.ok(date.onTargetFrames > 5 && date.visibleHeightAtArrivalPercent > 12, JSON.stringify(date));
        assert.ok(date.signedCompression < -.02 && date.paintedCompressionPx <= -1, 'Calendar lens should pass through a signed landing deformation');
        assert.equal(date.labelPositions, 1);
      }
      const navCandidate = await capture({ root: nav, target: destination('Coach'), mark: '.bottom-nav-indicator',
        trigger: () => tap(destination('Coach')), current: 'button[aria-current=page]' });
      if (phase === 'candidate') {
        assert.ok(navCandidate.onTargetFrames > 5 && navCandidate.visibleHeightAtArrivalPercent > 12, JSON.stringify(navCandidate));
        assert.ok(navCandidate.signedCompression < -.02 && navCandidate.paintedCompressionPx <= -1, 'BottomNav lens should pass through a signed landing deformation');
        assert.equal(navCandidate.labelPositions, 1);
      }
      await tap(destination('Datos'));
      const chart = page.locator('.charts-period');
      const month = chart.getByRole('radio', { name: 'Mes', exact: true });
      await month.waitFor();
      await chart.locator('canvas').waitFor({ state: 'attached' });
      await page.waitForTimeout(250);
      const reference = await capture({ root: chart, target: month, mark: '[data-glass-highlight]',
        trigger: () => tap(month), current: 'button[aria-checked=true]' });
      assert.ok(reference.onTargetFrames > 5);
      assert.deepEqual(errors, []);
      reports.push({ theme, reference, navigation: navCandidate, date });
    } finally { await context.close(); }
  }
  console.log(JSON.stringify({ phase, browser: browser.version(), reports }, null, 2));
} finally { await browser.close(); }
