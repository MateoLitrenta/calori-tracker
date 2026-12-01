import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { before, go, holdResponse, open, repo, start } from './browser.mjs';

const webkit = process.argv.includes('--webkit');
const playwright = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(playwright))).webkit.launch() : await start();
const reader = page => page.locator('.chat-messages');
const frames = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));

try {
  if (!before) {
    const { page, context, errors } = await open(browser, 375, 'dark', 'dark', undefined, { isMobile: true, hasTouch: true });
    try {
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      await page.route('**/src/components/ChatView.tsx*', async route => { await gate; await route.continue(); });
      await page.reload({ waitUntil: 'commit' });
      await page.locator('.home-variants').waitFor();
      await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('button', { name: 'Coach', exact: true }).click();
      const skeleton = page.locator('.view-skeleton-chat');
      await skeleton.waitFor();
      const areas = await skeleton.evaluate(el => {
        const rects = ['.chat-heading', '.coach-placeholder-reader', '.chat-composer']
          .map(selector => el.querySelector(selector).getBoundingClientRect());
        return rects.map(rect => [rect.top, rect.bottom]);
      });
      assert.ok(areas.every(([top, bottom]) => bottom > top) && areas[0][1] <= areas[1][0] && areas[1][1] <= areas[2][0]);
      release();
      await skeleton.waitFor({ state: 'detached' });
      await page.getByRole('textbox', { name: 'Mensaje para Coach' }).waitFor();
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ skeleton: { heading: areas[0], reader: areas[1], composer: areas[2], loader: 'isolated module gate' } }));
    } finally {
      await context.close();
    }
  }
  for (const [width, theme] of [[375, 'dark'], [1440, 'light'], [320, 'light']]) {
    const { page, context, errors } = await open(browser, width, theme, theme, undefined,
      { isMobile: width < 768, hasTouch: width < 768 });
    try {
      await page.evaluate(() => {
        const qa = window.__homeQA;
        const prefix = 'calori:assistant:messages:' + qa.store.user.id + ':';
        for (const date of [qa.today, '2026-11-12']) {
          localStorage.setItem(prefix + date, JSON.stringify(Array.from({ length: 20 }, (_, index) => ({
            id: date + '-' + index, role: index % 2 ? 'bot' : 'user',
            text: index % 2 ? 'Respuesta sintética extensa, para comprobar qué párrafo ve la persona al regresar. '.repeat(6) : 'Consulta de prueba ' + index,
          }))));
        }
      });
      await go(page, 'Coach');
      const scroll = offset => reader(page).evaluate((element, value) => { element.scrollTop = value; }, offset);
      const getScroll = () => reader(page).evaluate(element => element.scrollTop);
      assert.ok(await getScroll() > 900, 'The latest turn opens near the end');
      await scroll(220);
      await frames(page);
      await go(page, 'Inicio');
      await page.evaluate(() => {
        window.coachReturnFrames = [];
        let remaining = 20;
        function sample() {
          const log = document.querySelector('.assistant-view:not(.view-skeleton) .chat-messages');
          if (log) window.coachReturnFrames.push(log.scrollTop);
          if (remaining--) requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
      });
      await go(page, 'Coach');
      await frames(page);
      const returned = await getScroll();
      const presented = await page.evaluate(() => window.coachReturnFrames.slice(0, 5));
      assert.equal(returned, 220);
      if (!before) assert.ok(presented.length && presented.every(value => Math.abs(value - 220) <= 1), JSON.stringify(presented));

      await holdResponse(page);
      await page.getByRole('textbox', { name: 'Mensaje para Coach' }).fill('Consulta sintética de revisión');
      await page.getByRole('button', { name: 'Enviar mensaje' }).click();
      await page.waitForFunction(() => typeof window.__homeQA.releaseResponse === 'function');
      await scroll(260);
      await frames(page);
      await page.evaluate(() => window.__homeQA.releaseResponse());
      await page.getByRole('status', { name: 'Coach está respondiendo' }).waitFor({ state: 'hidden' });
      await frames(page);
      assert.equal(await getScroll(), 260, 'A delayed reply respects earlier reading');

      await page.getByRole('button', { name: 'Historial', exact: true }).click();
      await page.locator('#coach-history-date').selectOption('2026-11-12');
      await page.getByRole('button', { name: 'Volver a hoy' }).waitFor();
      assert.ok(await getScroll() > 900, 'A historical day has an independent reader');
      await scroll(340);
      await frames(page);
      await page.getByRole('button', { name: 'Volver a hoy' }).click();
      assert.equal(await getScroll(), 260);
      await page.getByRole('button', { name: 'Nueva conversación' }).click();
      await frames(page);
      assert.equal(await getScroll(), 0, 'A new conversation opens at the top');
      if (!before) {
        await page.evaluate(() => {
          const local = window.fetch;
          window.fetch = (input, options) => new URL(typeof input === 'string' ? input : input.url, location.href).pathname === '/api/ai/chat'
            ? Promise.reject(new TypeError('Conexión sintética interrumpida'))
            : local(input, options);
        });
        const draft = page.getByRole('textbox', { name: 'Mensaje para Coach' });
        await draft.fill('Mensaje sintético para recuperar');
        await page.getByRole('button', { name: 'Enviar mensaje' }).click();
        const error = reader(page).locator('.chat-response-error');
        await error.waitFor();
        assert.match(await error.textContent(), /No se completó la consulta/);
        assert.equal(await draft.inputValue(), 'Mensaje sintético para recuperar');
      }
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ width, theme, returned, presented, delayed: 260, historical: 340, newChat: 0 }));
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
