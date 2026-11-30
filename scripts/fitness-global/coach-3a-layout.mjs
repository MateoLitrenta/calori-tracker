import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { before, go, open, repo, start } from './browser.mjs';
import { contrast } from './liquid-glass-home-2c-contrast.mjs';
import { settle } from './liquid-glass-home-2c-flows.mjs';

const webkit = process.argv.includes('--webkit');
const engine = webkit ? 'webkit' : 'chrome';
const modulePath = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(modulePath))).webkit.launch() : await start();
const directory = path.join(repo, 'docs/evidence/liquid-glass-coach-3a');
const report = { engine, version: browser.version(), matrix: [], contrast: [], preferences: [], notices: [] };
const frames = [[320,568],[375,812],[390,844],[430,932],[768,1024],[1024,768],[1440,900]];
const targets = '.chat-heading button, .screen-title, .chat-proactive-heading, .chat-proactive-observation, .chat-proactive-action, .chat-suggestion, .chat-bubble, .chat-markdown a';
const expectedActions = ['Mis objetivos', 'Historial', 'Nueva conversación'];
const themeOnly = process.argv.find(a => a.startsWith('--theme='))?.split('=')[1];
const widthOnly = Number(process.argv.find(a => a.startsWith('--width='))?.split('=')[1]);
const button = (page, name) => page.getByRole('button', { name, exact: true });

// Double computed sizes, including px declarations. Clearing them before each
// resize lets media/container queries choose the correct native sizes again.
async function textScale(page, enlarged) {
  await page.locator('.assistant-view').evaluate((screen, enlarged) => {
    for (const el of screen.querySelectorAll('[data-test-large-text]')) {
      el.style.removeProperty('font-size');
      delete el.dataset.testLargeText;
    }
    if (!enlarged) return;
    const nodes = [screen, ...screen.querySelectorAll('*')].filter(el => el instanceof HTMLElement);
    const sizes = nodes.map(el => parseFloat(getComputedStyle(el).fontSize));
    nodes.forEach((el, i) => {
      // Leave visualViewport and geometry alone, change only rendered text.
      if (el === screen) return;
      el.style.fontSize = sizes[i] * 2 + 'px';
      el.dataset.testLargeText = '1';
    });
  }, enlarged);
  await settle(page);
}

async function inspect(page, width, theme, zoom, state) {
  const screen = page.locator('.assistant-view');
  const metrics = await screen.evaluate(el => {
    const reader = el.querySelector('.chat-messages'), composer = el.querySelector('.chat-composer');
    const box = node => node.getBoundingClientRect();
    const header = box(el.querySelector('.chat-heading h1'));
    const visible = el => el.checkVisibility ? el.checkVisibility() && el.getClientRects().length : el.getClientRects().length > 0;
    const controls = [...el.querySelectorAll('.chat-heading-actions button, .chat-suggestion, .chat-send, .chat-proactive-heading, .chat-proactive-action')].filter(visible);
    const tooSmall = controls.filter(n => box(n).width < 43.99 || box(n).height < 43.99)
      .map(n => [n.className, box(n).width, box(n).height]);
    const overlaps = [...el.querySelectorAll('.chat-heading-actions button')].filter(n => {
      const b = box(n);
      return b.left < header.right - 1 && b.right > header.left + 1 && b.top < header.bottom - 1 && b.bottom > header.top + 1;
    }).map(n => n.getAttribute('aria-label'));
    const clips = [];
    for (const node of el.querySelectorAll('.chat-heading h1, .chat-heading-actions button, .chat-suggestion, .chat-proactive-title, .chat-proactive-action, .chat-user, .chat-markdown, .chat-field')) {
      if (node.clientWidth < 1 || !visible(node)) continue;
      if (node.scrollWidth > node.clientWidth + 1) clips.push([node.className, node.scrollWidth - node.clientWidth]);
      if (getComputedStyle(node).textOverflow === 'ellipsis' && node.scrollWidth > node.clientWidth) clips.push(['ellipsis', node.className]);
    }
    const nav = el.ownerDocument.querySelector('.bottom-nav-track');
    const navTop = nav?.getClientRects().length ? box(nav).top : innerHeight;
    return {
      headingHeight: Math.round(box(el.querySelector('.chat-heading')).height),
      readerHeight: reader.clientHeight, composerGap: Math.round(navTop - box(composer).bottom),
      overflow: Math.max(document.documentElement.scrollWidth - innerWidth, reader.scrollWidth - reader.clientWidth),
      tooSmall, overlaps, clips,
    };
  });
  const label = [engine, width, theme, zoom, state].join(' ');
  if (!before) {
    assert.ok(metrics.readerHeight > 0 && metrics.composerGap >= -1 && metrics.overflow <= 1, label + ' ' + JSON.stringify(metrics));
    assert.deepEqual([metrics.tooSmall, metrics.overlaps, metrics.clips], [[],[],[]], label);
  }
  report.matrix.push({ width, theme, zoom, state, ...metrics });
}

async function measurePreferences(page, context, theme) {
  const media = () => page.evaluate(() => ({
    contrast: matchMedia('(prefers-contrast: more)').matches,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    reducedTransparency: matchMedia('(prefers-reduced-transparency: reduce)').matches,
    recognizesTransparency: matchMedia('(prefers-reduced-transparency: no-preference)').matches ||
      matchMedia('(prefers-reduced-transparency: reduce)').matches,
    material: getComputedStyle(document.querySelector('.chat-heading-actions')).backgroundImage,
  }));
  await page.emulateMedia({ contrast: 'more', reducedMotion: 'reduce' });
  const high = await media();
  assert.ok(high.contrast && high.reducedMotion, JSON.stringify(high));
  if (!before) assert.equal(high.material, 'none');
  report.contrast.push(await contrast(page, page.locator('.assistant-view'), theme + ' contraste elevado', before, { targets, scope: '.assistant-view' }));
  await page.emulateMedia({ contrast: 'no-preference', reducedMotion: 'reduce' });
  let transparency;
  if (!webkit) {
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setEmulatedMedia', { features: [
      { name:'prefers-reduced-transparency', value:'reduce' }, { name:'prefers-color-scheme', value:theme },
      { name:'prefers-reduced-motion', value:'reduce' },
    ] });
    transparency = await media();
    assert.ok(transparency.reducedTransparency);
    if (!before) assert.equal(transparency.material, 'none');
    report.contrast.push(await contrast(page, page.locator('.assistant-view'), theme + ' transparencia reducida', before, { targets, scope: '.assistant-view' }));
    await session.detach();
  }
  report.preferences.push({ theme, high, transparency });
}

async function matrix(theme, state) {
  const { page, context, errors } = await open(browser, 375, theme, theme);
  try {
    assert.equal(await page.evaluate(() => window.__homeQA.phase), 'liquid-glass-coach-3a-' + (before ? 'before' : 'after'));
    if (state === 'active') await page.evaluate(() => {
      const q = window.__homeQA;
      const messages = Array.from({ length:18 }, (_, i) => ({
        id: 'lectura-' + i, role: i % 2 ? 'bot' : 'user',
        text: i % 2 ? '## Registros de prueba\n\n' +
          'Una respuesta con **énfasis**, valores sintéticos y un [enlace de ejemplo](https://example.test/datos).\n\n' +
          '- Energía: 1.250 kcal.\n- Pasos: 98765432101234567890.\n\n' + 'Párrafo de lectura. '.repeat(18) :
          'Me gustaría revisar mis registros de entrenamiento. '.repeat(4),
      }));
      localStorage.setItem('calori:assistant:messages:' + q.store.user.id + ':' + q.today, JSON.stringify(messages));
    });
    await go(page, 'Coach');
    await page.locator('.chat-proactive[data-insight-kind]').waitFor();
    assert.equal(await page.locator('.chat-message').count(), state === 'active' ? 18 : 0);
    const actions = page.locator('.chat-heading-actions button');
    assert.deepEqual(await actions.evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label'))), expectedActions);
    for (const [width,height] of frames) {
      if (widthOnly && width !== widthOnly) continue;
      await textScale(page, false);
      await page.setViewportSize({ width,height });
      for (const zoom of [100,200]) {
        await textScale(page, zoom === 200);
        await inspect(page, width, theme, zoom, state);
        if (zoom === 100 && [375,1440].includes(width)) {
          report.contrast.push(await contrast(page, page.locator('.assistant-view'), [width,theme,state].join(' '), before, { targets, scope: '.assistant-view' }));
        }
        // Keyboard access still works when visual labels switch to icons.
        await actions.first().focus();
        await page.keyboard.press('Tab');
        assert.ok(await button(page,'Historial').evaluate(el => el === document.activeElement && el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'));
        await page.keyboard.press('Tab');
        assert.ok(await button(page,'Nueva conversación').evaluate(el => el === document.activeElement));
        if (state === 'empty') {
          for (const q of await page.locator('.chat-empty-suggestions button').all()) {
            await q.scrollIntoViewIfNeeded();
            const hit = await q.evaluate(el => {
              const b = el.getBoundingClientRect();
              return el.contains(document.elementFromPoint(b.x + b.width/2, b.y + b.height/2));
            });
            if (!before) assert.ok(hit, width + ' ' + theme + ' ' + zoom + ': sugerencia inaccesible');
          }
        }
      }
      console.log(engine, theme, state, width, '100/200');
    }
    if (state === 'active') await measurePreferences(page, context, theme);
    assert.deepEqual(await page.evaluate(() => {
      const q = window.__homeQA;
      return [q.aiCalls.length, q.writes.length, q.goalWrites.length, q.externalRequests];
    }), [0,0,0,0]);
    const ro = 'ResizeObserver loop completed with undelivered notifications.';
    report.notices.push(...errors.filter(e => webkit && e === ro));
    assert.deepEqual(errors.filter(e => !webkit || e !== ro), []);
  } finally { await context.close(); }
}

try {
  for (const theme of themeOnly ? [themeOnly] : ['light','dark']) for (const state of ['empty','active']) await matrix(theme,state);
  if (!widthOnly && !themeOnly) {
    await mkdir(directory, { recursive:true });
    await writeFile(path.join(directory, 'matriz-' + engine + (before ? '-base' : '') + '.json'), JSON.stringify(report, null, 2) + '\n');
  }
  console.log(engine, report.version, report.matrix.length, 'estados medidos');
} finally { await browser.close(); }
