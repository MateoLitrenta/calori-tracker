import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { before, go, open, start } from './browser.mjs';

const browser = await start();
const rows = [];
const paragraph = 'Podés consultar las comidas y los días de entrenamiento en el historial. '.repeat(9).trim();
const answer = ['## Lectura semanal', paragraph, '- Primer registro', '- Segundo registro',
  '**Cantidad registrada**: 1.250 kcal.', '[Ver referencia](https://example.test/fuente)',
  'Identificador sintético ' + '1234567890'.repeat(12)].join('\n\n');

async function measure(page) {
  return page.evaluate(() => {
    const box = el => Math.round(el.getBoundingClientRect().width * 10) / 10;
    const message = document.querySelector('[data-coach-message-id="normal"]');
    const content = message.querySelector('.chat-markdown');
    const p = content.querySelector('p');
    const reader = document.querySelector('.chat-messages');
    const bubble = message.querySelector('.chat-bubble');
    const text = p.firstChild;
    const range = document.createRange();
    const firstLine = [];
    for (let i = 0; i < text.length; i++) {
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      const top = range.getBoundingClientRect().top;
      if (firstLine.length && Math.abs(top - firstLine[0]) > 1) break;
      firstLine.push(top);
    }
    return {
      frame: box(reader), prose: box(p), firstLine: firstLine.length, size: parseFloat(getComputedStyle(p).fontSize),
      line: parseFloat(getComputedStyle(p).lineHeight), radius: getComputedStyle(bubble).borderRadius,
      bubbleBorder: parseFloat(getComputedStyle(bubble).borderLeftWidth),
      scrollOverflow: reader.scrollWidth - reader.clientWidth, textOverflow: p.scrollWidth - p.clientWidth,
    };
  });
}

try {
  for (const width of [375, 768, 1440]) for (const theme of ['light', 'dark']) {
    const { page, context, errors } = await open(browser, width, theme, theme);
    try {
      const past = await page.evaluate(({ paragraph, answer }) => {
        const q = window.__homeQA;
        const prefix = 'calori:assistant:messages:' + q.store.user.id + ':';
        const yesterday = new Date(q.today + 'T12:00:00');
        yesterday.setDate(yesterday.getDate() - 1);
        const day = yesterday.toLocaleDateString('en-CA');
        localStorage.setItem(prefix + day, JSON.stringify([{ id: 'past', role: 'user', text: 'Mi consulta anterior' }]));
        localStorage.setItem(prefix + q.today, JSON.stringify([{ id: 'question', role: 'user', text: paragraph },
          { id: 'normal', role: 'bot', text: answer }]));
        return day;
      }, { paragraph, answer });
      await go(page, 'Coach');
      const message = page.locator('[data-coach-message-id="normal"]');
      assert.equal(await message.getByRole('heading', { name: 'Lectura semanal' }).count(), 1);
      assert.equal(await message.locator('li').count(), 2);
      assert.equal(await message.locator('strong').textContent(), 'Cantidad registrada');
      assert.equal(await message.getByRole('link').getAttribute('href'), 'https://example.test/fuente');
      assert.equal(await message.locator('.chat-markdown p').first().textContent(), paragraph);
      const metrics = await measure(page);
      assert.equal(metrics.scrollOverflow, 0);
      assert.equal(metrics.textOverflow, 0);
      const history = page.getByRole('button', { name: 'Historial', exact: true });
      await history.press('Enter');
      const select = page.locator('.chat-history-picker select');
      assert.ok(await select.isVisible());
      if (!before) {
        assert.equal(await message.getAttribute('aria-label'), 'Coach');
        assert.equal(await page.locator('[data-coach-message-id="question"]').getAttribute('aria-label'), 'Vos');
        assert.equal(metrics.bubbleBorder, 0);
        assert.ok(metrics.size >= 16 && metrics.line >= metrics.size * 1.5);
        await select.press('Escape');
        await select.waitFor({ state: 'detached' });
        assert.ok(await history.evaluate(el => el === document.activeElement));
        await history.press('Enter');
      }
      await select.selectOption(past);
      const back = page.getByRole('button', { name: 'Volver a hoy' });
      await back.waitFor();
      assert.ok(await page.getByText(/Solo lectura/).isVisible());
      if (!before) assert.ok(await history.evaluate(el => el === document.activeElement));
      await back.press('Enter');
      await message.waitFor();
      if (!before) assert.ok(await history.evaluate(el => el === document.activeElement));
      assert.deepEqual(await page.evaluate(() => [window.__homeQA.writes.length, window.__homeQA.aiCalls.length,
        window.__homeQA.externalRequests]), [0, 0, 0]);
      assert.deepEqual(errors, []);
      rows.push({ width, theme, ...metrics });
    } finally { await context.close(); }
  }
  const output = process.argv.find(arg => arg.startsWith('--results='))?.slice('--results='.length);
  if (output) await writeFile(output, JSON.stringify({ version: browser.version(), rows }, null, 2) + '\n');
  console.table(rows);
} finally { await browser.close(); }
