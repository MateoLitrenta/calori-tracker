import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { before, go, open, repo, start, tabs } from './browser.mjs';
import { contrast } from './liquid-glass-home-2c-contrast.mjs';
import { settle } from './liquid-glass-home-2c-flows.mjs';

const engine = process.argv.includes('--webkit') ? 'webkit' : 'chrome';
const option = name => process.argv.find(arg => arg.startsWith('--' + name + '='))?.slice(name.length + 3);
const reference = option('reference') ? JSON.parse(await readFile(option('reference'), 'utf8')) : null;
const playwright = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = engine === 'chrome' ? await start() : await (await import(pathToFileURL(playwright))).webkit.launch();

function material(element) {
  const s = getComputedStyle(element);
  return { background: s.backgroundColor, layers: s.backgroundImage, border: s.borderTopColor,
    shadow: s.boxShadow, filter: s.backdropFilter || s.webkitBackdropFilter || 'none' };
}

async function solidPreference(page, name, track) {
  assert.ok(await page.evaluate(feature => matchMedia('(' + feature + ')').matches, name), name);
  const nav = await page.locator(track).evaluate(material);
  const period = await page.locator('.ah-view-switch').evaluate(material);
  for (const style of [nav, period]) {
    assert.equal(style.layers, 'none');
    assert.equal(style.filter, 'none');
    assert.match(style.background, /^rgb\(\d+, \d+, \d+\)$/);
  }
  return { nav, period };
}

async function audit(width, height, theme) {
  const { context, page, errors } = await open(browser, 375, theme, theme);
  try {
    await page.setViewportSize({ width, height });
    await settle(page);
    assert.equal(await page.evaluate(() => window.__homeQA.phase), 'liquid-glass-home-2e-v4-' + (before ? 'before' : 'after'));
    const toggle = page.locator('.home-history-toggle');
    if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
    await page.locator('.ah-view-switch').getByRole('button', { name: 'Año' }).click();
    await settle(page);
    const track = width < 768 ? '.bottom-nav-track' : '.app-sidebar';
    const indicator = width < 768 ? '.bottom-nav-indicator' : '.sidebar-nav-indicator';
    const buttons = width < 768 ? '.bottom-nav-item' : '.sidebar-nav-item';
    const paints = {};
    for (const selector of [track, indicator, '.ah-view-switch', '.ah-view-switch .segmented-control-indicator',
      '.ah-nav-actions', '.ah-month[data-selected="true"]', '.ah-detail', '.energy-card', '.daily-quick-actions button']) {
      paints[selector] = await page.locator(selector).first().evaluate(material);
    }
    const today = page.locator('.ah-today');
    await today.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await settle(page);
    const box = await today.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const rest = await today.evaluate(material);
    await page.mouse.down();
    let pressed;
    try {
      const pointer = await today.evaluate(node => {
        const b = node.getBoundingClientRect(), hit = document.elementFromPoint(b.x + b.width/2, b.y + b.height/2);
        return { active: node.matches(':active'), hit: node.contains(hit), over: hit?.className };
      });
      assert.ok(pointer.active && pointer.hit, JSON.stringify(pointer));
      pressed = await today.evaluate(material);
      assert.notDeepEqual(pressed, rest, 'Hoy debe responder a la presión');
    } finally {
      await page.mouse.up();
    }
    assert.ok(await page.getByRole('button', { name: 'Año siguiente', exact: true }).isDisabled());
    await today.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await settle(page);
    const clips = await page.locator('.ah-view-switch, .ah-nav-actions').evaluateAll(controls => controls.map(control => {
      const b = control.getBoundingClientRect(), ancestors = [];
      for (let ancestor = control.parentElement; ancestor; ancestor = ancestor.parentElement) {
        const s = getComputedStyle(ancestor);
        if (!['hidden','clip'].includes(s.overflowX) && !['hidden','clip'].includes(s.overflowY)) continue;
        const a = ancestor.getBoundingClientRect();
        const margin = parseFloat(s.overflowClipMargin) || 0;
        ancestors.push({ x: Math.min(b.left - a.left, a.right - b.right) + margin,
          y: Math.min(b.top - a.top, a.bottom - b.bottom) + margin, className: ancestor.className });
      }
      return { control: control.className, ancestors };
    }));
    // The capsule shadows extend 2px down plus a 4px blur. Test the controls
    // within the scroller, away from its normal viewport cut at the boundary.
    assert.ok(clips.every(item => item.ancestors.every(a => a.x >= 6 && a.y >= 6)), JSON.stringify(clips));
    // Scroll the real reader while checking the floating navigation at each painted-frame callback.
    const scroll = await page.evaluate(async ({ track, buttons, mobile }) => {
      const main = document.querySelector('.app-main'), nav = document.querySelector(track);
      const control = document.querySelector(buttons + '[aria-current="page"]');
      const max = main.scrollHeight - main.clientHeight;
      const top = nav.getBoundingClientRect().top;
      const gaps = [], positions = [];
      let prior = performance.now();
      for (const fraction of [0, .05, .17, .31, .49, .64, .8, 1, .5, 0]) {
        main.scrollTop = Math.round(max * fraction);
        await new Promise(requestAnimationFrame);
        const time = performance.now(), bounds = control.getBoundingClientRect();
        gaps.push(time - prior);
        prior = time;
        positions.push({ y: main.scrollTop, top: nav.getBoundingClientRect().top,
          visible: getComputedStyle(control).visibility === 'visible' && +getComputedStyle(control).opacity === 1,
          hit: control.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)) });
      }
      return { positions, top, mobile, max, frameMax: Math.round(Math.max(...gaps)) };
    }, { track, buttons, mobile: width < 768 });
    assert.ok(scroll.max > 0);
    assert.ok(scroll.positions.every(frame => frame.hit && frame.visible && Math.abs(frame.top - scroll.top) < 1), JSON.stringify(scroll));

    const preferences = {};
    await page.emulateMedia({ contrast: 'more', reducedMotion: 'reduce' });
    await settle(page);
    preferences.more = await solidPreference(page, 'prefers-contrast: more', track);
    await page.emulateMedia({ contrast: 'no-preference', reducedMotion: 'reduce' });
    if (engine === 'chrome') {
      const session = await context.newCDPSession(page);
      try {
        await session.send('Emulation.setEmulatedMedia', { features: [
          { name: 'prefers-reduced-transparency', value: 'reduce' },
          { name: 'prefers-reduced-motion', value: 'reduce' },
          { name: 'prefers-color-scheme', value: theme },
        ] });
        preferences.transparency = await solidPreference(page, 'prefers-reduced-transparency: reduce', track);
      } finally {
        await session.send('Emulation.setEmulatedMedia', { features: [] });
        await session.detach();
        await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
      }
    }

    const screens = {};
    for (const name of ['Inicio', 'Coach', 'Datos', 'Perfil']) {
      await go(page, name);
      const control = page.locator(buttons + '[aria-current="page"]');
      await control.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      const focus = await control.evaluate(node => node === document.activeElement && node.matches(':focus-visible') && parseFloat(getComputedStyle(node).outlineWidth) >= 2);
      assert.ok(focus, name + ' foco visible');
      // Move the keyboard outline away before sampling normal text and icon colors.
      await control.evaluate(node => node.blur());
      const geometry = await page.locator(buttons).evaluateAll(nodes => nodes.map(node => {
        const b = node.getBoundingClientRect();
        return { label: node.textContent.trim(), w: b.width, h: b.height, x: b.x, y: b.y,
          hit: node.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)) };
      }));
      assert.deepEqual(geometry.map(node => node.label), ['Inicio','Coach','Datos','Perfil']);
      assert.ok(geometry.every(node => node.hit && node.w >= 43.9 && node.h >= 43.9));
      const samples = await contrast(page, page.locator(track), name + ' · ' + theme + ' · ' + width, false, { targets: buttons, scope: track });
      const content = await page.locator(tabs[name]).first().evaluate(node => {
        const s = getComputedStyle(node), b = node.getBoundingClientRect();
        return { width: b.width, height: b.height, background: s.backgroundColor, color: s.color, radius: s.borderRadius, font: s.font };
      });
      screens[name] = { geometry, content, contrast: samples };
    }
    assert.deepEqual(errors.filter(error => engine !== 'webkit' || error !== 'ResizeObserver loop completed with undelivered notifications.'), []);
    assert.deepEqual(await page.evaluate(() => [window.__homeQA.writes.length, window.__homeQA.aiCalls.length, window.__homeQA.externalRequests]), [0, 0, 0]);
    if (reference) {
      const prior = reference.rows.find(row => row.width === width && row.theme === theme);
      assert.ok(prior);
      for (const [name, screen] of Object.entries(screens)) {
        assert.deepEqual(screen.geometry, prior.screens[name].geometry, name + ' geometría');
        assert.deepEqual(screen.content, prior.screens[name].content, name + ' superficie de lectura');
      }
      if (theme === 'light') assert.deepEqual(paints, prior.paints, 'Cambió el material claro');
    }
    return { width, theme, paints, screens, scroll, preferences, rest, pressed, clips };
  } finally {
    await context.close();
  }
}

try {
  const rows = [];
  for (const [width, height] of [[375,812], [1440,900]]) {
    for (const theme of ['light','dark']) {
      rows.push(await audit(width, height, theme));
      console.log(engine, width, theme, '· navegación, preferencias y desplazamiento');
    }
  }
  if (option('results')) await writeFile(option('results'), JSON.stringify({ version: browser.version(), engine, rows }, null, 2) + '\n');
} finally {
  await browser.close();
}
