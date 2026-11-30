import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';
import { repo, start } from './browser.mjs';
import { seedActivityScenario } from './liquid-glass-home-2e-v3-fixtures.mjs';

// Each static build is produced by serve-qa --build-qa. All three reuse the same
// data, CSS processor, React production runtime, browser and fixed local clock.
const phases = { v2: 'liquid-glass-home-2e-v3-second', v3: 'liquid-glass-home-2e-v4-before', v4: 'liquid-glass-home-2e-v4-after' };
const revisions = Object.keys(phases);
const engine = process.argv.includes('--webkit') ? 'webkit' : 'chrome';
const output = process.argv.find(arg => arg.startsWith('--results='))?.slice('--results='.length);
const servers = [];
const sessions = {};
const report = { engine, revisions: {}, layout: '375 × 812, oscuro', rounds: 6 };
const interval = ms => new Promise(resolve => setTimeout(resolve, ms));
let browser;

async function prepare(revision) {
  const phase = phases[revision];
  const outDir = path.resolve(repo, '../home-v10-1-1-qa-cache/optimized', phase);
  const html = await readFile(path.join(outDir, 'index.html'), 'utf8');
  assert.match(html, /src="\/assets\/index-[\w-]+\.js"/);
  assert.doesNotMatch(html, /@vite\/client|@react-refresh/);
  const server = await preview({ configFile: false, envDir: false, root: repo, build: { outDir },
    preview: { host: '127.0.0.1', port: 0, headers: { 'Content-Security-Policy': "connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:" } } });
  servers.push(server);
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, colorScheme: 'dark',
    locale: 'es-AR', timezoneId: 'America/Buenos_Aires', reducedMotion: 'no-preference', hasTouch: true });
  const errors = [];
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    errors.push('external request'); return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/?controls=0&theme=dark');
  await page.locator('.home-variants').waitFor();
  assert.equal(await page.evaluate(() => window.__homeQA.phase), phase);
  await page.evaluate(seedActivityScenario, 'abundante');
  await page.locator('.home-history-toggle').click();
  await page.evaluate(() => document.fonts.ready);
  sessions[revision] = { page, errors };
  report.revisions[revision] = { samples: [] };
}

async function tap(page, button, ready) {
  await button.scrollIntoViewIfNeeded();
  await page.evaluate(selector => {
    window.__benchTiming = new Promise(resolve => {
      document.addEventListener('click', () => {
        const start = performance.now();
        const frame = () => {
          const content = document.querySelector(selector);
          if (content && content.getBoundingClientRect().width > 0) return resolve(performance.now() - start);
          if (performance.now() - start > 5000) return resolve(null);
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }, { capture: true, once: true });
    });
  }, ready);
  await button.tap();
  const ms = await page.evaluate(() => window.__benchTiming);
  assert.ok(Number.isFinite(ms), ready);
  // Start the next action after the preceding transition has settled.
  await interval(400);
  return +ms.toFixed(1);
}

async function cycle(revision) {
  const { page, errors } = sessions[revision];
  await page.bringToFront();
  const scale = name => page.locator('.ah-view-switch').getByRole('button', { name, exact: true });
  const history = page.locator('[data-history-root]');
  const date = day => '.ah-day[data-date="2026-11-' + day + '"]';
  const samples = {};
  samples.fecha = await tap(page, page.locator(date('09')), date('09') + '[aria-pressed="true"]');
  samples.semana = await tap(page, scale('Semana'), '.ah-calendar-surface--week');
  samples.año = await tap(page, scale('Año'), '.ah-month[data-month="2026-10"]');
  assert.equal(await page.locator('.ah-month').count(), 12);
  const monthlyReadings = await page.locator('.ah-month').evaluateAll(months => months.map(month => month.getAttribute('aria-label')));
  if (report.months) assert.deepEqual(monthlyReadings, report.months);
  else report.months = monthlyReadings;
  samples.abrirOctubre = await tap(page, page.locator('.ah-month[data-month="2026-10"]'), '.ah-day[aria-pressed="true"][data-date^="2026-10"]');
  samples.mesAnterior = await tap(page, history.getByRole('button', { name: 'Mes anterior', exact: true }),
    '.ah-day[aria-pressed="true"][data-date^="2026-09"]');
  samples.hoy = await tap(page, page.locator('.ah-today'), date('13') + '[aria-pressed="true"]');
  assert.deepEqual(await page.evaluate(() => [window.__homeQA.writes.length, window.__homeQA.aiCalls.length, window.__homeQA.externalRequests]), [0, 0, 0]);
  assert.deepEqual(errors, []);
  return samples;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : +((sorted[middle - 1] + sorted[middle]) / 2).toFixed(1);
}

try {
  if (engine === 'chrome') browser = await start();
  else {
    const pw = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
    const { webkit } = await import(pathToFileURL(pw));
    browser = await webkit.launch({ headless: true });
  }
  report.browser = browser.version();
  for (const revision of revisions) await prepare(revision);
  for (const revision of revisions) await cycle(revision);
  for (let round = 0; round < report.rounds; round++) {
    for (let offset = 0; offset < revisions.length; offset++) {
      const revision = revisions[(round + offset) % revisions.length];
      report.revisions[revision].samples.push(await cycle(revision));
    }
    console.log(engine, 'round', round + 1);
  }
  for (const version of Object.values(report.revisions)) {
    version.median = Object.fromEntries(Object.keys(version.samples[0]).map(key => [key, median(version.samples.map(row => row[key]))]));
  }
  if (output) await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(Object.fromEntries(Object.entries(report.revisions).map(([key, value]) => [key, value.median])));
} finally {
  await browser?.close();
  for (const server of servers) await server.close();
}
