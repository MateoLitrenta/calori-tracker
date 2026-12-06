import { segmentGroup, segmentOption } from './segmented-options.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { go, open, repo, start } from './browser.mjs';
import { contrast } from './liquid-glass-home-2c-contrast.mjs';
import { settle } from './liquid-glass-home-2c-flows.mjs';

const webkit = process.argv.includes('--webkit');
const browserModule = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(browserModule))).webkit.launch() : await start();
const rows = [];

async function checkTarget(button) {
  const box = await button.boundingBox();
  assert.ok(box && box.width >= 44 && box.height >= 44, JSON.stringify(box));
}

async function checkFocus(button) {
  assert.ok(await button.evaluate(el => el === document.activeElement && el.matches(':focus-visible') && (
    getComputedStyle(el).outlineStyle !== 'none' || (getComputedStyle(el, '::after').content !== 'none' && parseFloat(getComputedStyle(el, '::after').borderTopWidth) >= 2))));
}

async function verifySystem(page) {
  assert.equal(await page.evaluate(() => localStorage.getItem('calori-theme')), 'system');
  for (const colorScheme of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, colorScheme === 'dark');
  }
}

async function checkLargeDialog(page) {
  const trigger = page.locator('.profile-signout');
  await trigger.focus();
  await trigger.press('Enter');
  const dialog = page.getByRole('dialog', { name: '¿Cerrar sesión?' });
  await dialog.evaluate(el => {
    const text = [...el.querySelectorAll('h2, p, button')];
    const sizes = text.map(node => parseFloat(getComputedStyle(node).fontSize));
    text.forEach((node, index) => { node.style.fontSize = 2 * sizes[index] + 'px'; });
  });
  const cancel = dialog.getByRole('button', { name: 'Cancelar' });
  const confirm = dialog.getByRole('button', { name: 'Cerrar sesión', exact: true });
  await checkFocus(cancel);
  await checkTarget(cancel);
  await cancel.press('Tab');
  await checkFocus(confirm);
  await checkTarget(confirm);
  assert.ok(await dialog.evaluate(el => {
    const b = el.getBoundingClientRect();
    return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight + 1 &&
      el.scrollWidth <= el.clientWidth + 1 && [...el.querySelectorAll('button')].every(button => button.scrollWidth <= button.clientWidth + 1);
  }));
  await confirm.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  await checkFocus(trigger);
  assert.deepEqual(await page.evaluate(() => window.__homeQA.authEvents), []);
}

try {
  for (const width of [320, 375, 768, 1440]) {
    for (const theme of ['light', 'dark']) {
      const { context, page, errors } = await open(browser, width, theme, theme);
      try {
        const phase = process.argv.includes('--2f') ? 'liquid-glass-home-2f-after' : 'liquid-glass-home-2e-v5-after';
        assert.equal(await page.evaluate(() => window.__homeQA.phase), phase);
        const readings = [];
        if (width >= 768) {
          const footer = page.locator('.sidebar-footer');
          const trigger = footer.locator('.appearance-trigger');
          const picker = footer.locator('.appearance-picker');
          const signout = footer.locator('.sidebar-signout');
          for (const button of [trigger, signout]) await checkTarget(button);
          await trigger.focus();
          await trigger.press('Enter');
          await trigger.press('Tab');
          await checkFocus(picker.getByRole('button', { name: 'Claro' }));
          await page.keyboard.press('Escape');
          await checkFocus(trigger);
          assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
          // Double the actual caption font size without changing the sidebar or the hit targets.
          await page.addStyleTag({ content: '.sidebar-footer button {font-size:1.75rem !important}' });
          await trigger.press('Enter');
          for (const button of await picker.getByRole('button').all()) {
            await checkTarget(button);
            assert.ok(await button.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
          }
          readings.push(await contrast(page, footer, 'Opciones de apariencia', false, {
            targets: '.appearance-picker button', scope: '.sidebar-footer',
          }));
          await picker.getByRole('button', { name: 'Sistema' }).click();
          assert.ok(await trigger.evaluate(el => el === document.activeElement));
          // Measure resting controls in the original theme instead of the popup's focus state.
          await trigger.evaluate(el => el.blur());
          await settle(page);
          readings.push(await contrast(page, footer, 'Acciones del lateral', false, {
            targets: '.appearance-trigger, .sidebar-signout', scope: '.sidebar-footer',
          }));
          await verifySystem(page);
        }
        await go(page, 'Perfil');
        const group = segmentGroup(page, 'Apariencia');
        await group.scrollIntoViewIfNeeded();
        const system = segmentOption(group, 'Sistema');
        await checkTarget(system);
        if (width >= 768) assert.ok(await segmentOption(group, 'Sistema', true).isVisible());
        for (const [name, value] of [['Oscuro','dark'], ['Claro','light'], ['Sistema','system']]) {
          const button = segmentOption(group, name);
          await button.focus();
          await button.press('Enter');
          assert.ok(await segmentOption(group, name, true).isVisible());
          assert.equal(await page.evaluate(() => localStorage.getItem('calori-theme')), value);
          await checkFocus(button);
        }
        await verifySystem(page);
        await segmentOption(group, theme === 'dark' ? 'Oscuro' : 'Claro').click();
        await checkLargeDialog(page);
        assert.deepEqual(await page.evaluate(() => [window.__homeQA.writes.length, window.__homeQA.aiCalls.length,
          window.__homeQA.externalRequests]), [0, 0, 0]);
        assert.deepEqual(errors.filter(message => !webkit || message !== 'ResizeObserver loop completed with undelivered notifications.'), []);
        rows.push({ width, theme, readings });
      } finally {
        await context.close();
      }
    }
  }
  const output = process.argv.find(arg => arg.startsWith('--results='))?.slice('--results='.length);
  if (output) await writeFile(output, JSON.stringify({ browser: browser.version(), rows }, null, 2) + '\n');
  console.log(browser.version(), rows.length, 'recorridos de apariencia aprobados');
} finally {
  await browser.close();
}
