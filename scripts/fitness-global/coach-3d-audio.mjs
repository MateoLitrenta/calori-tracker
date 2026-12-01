import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { go, open, repo, start } from './browser.mjs';
import { installSignalSource } from './coach-3d-audio-source.mjs';

const webkit = process.argv.includes('--webkit');
const pw = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(pw))).webkit.launch() : await start();
try {
  for (const [width, theme, reduced] of [[320, 'dark', false], [1440, 'light', true]]) {
    const { page, context, errors } = await open(browser, width, theme, theme);
    try {
      const supported = await installSignalSource(page);
      assert.ok(supported || webkit, 'Chrome must exercise the native AnalyserNode path');
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await go(page, 'Coach');
      const mic = page.getByRole('button', { name: 'Iniciar dictado por voz' });
      const meter = page.locator('.chat-signal-meter');
      const level = expected => page.locator(`.chat-signal-meter[data-level="${expected}"]`).waitFor();
      const pathData = () => meter.locator('path').getAttribute('d');
      if (!supported) {
        await mic.click();
        await page.getByRole('status').filter({hasText:'Grabando'}).waitFor();
        assert.equal(await meter.isVisible(), false);
        assert.ok(await page.locator('.chat-recording-time').isVisible());
        await page.locator('.chat-cancel-dictation').click();
        await mic.click();
        await page.evaluate(() => window.__dictationQA.interrupt());
        await mic.waitFor();
        await mic.click();
        await page.locator('.chat-finish-dictation').click();
        await page.waitForFunction(() => document.querySelector('.chat-textarea')?.value.includes('Texto de dictado sintético.'));
        const result = await page.evaluate(() => [window.__dictationQA.requests, window.__dictationQA.tracks.every(t => t.readyState === 'ended'),
          window.__homeQA.aiCalls.map(call => call.mode)]);
        assert.deepEqual(result, [3, true, ['transcribe']]);
        assert.deepEqual(errors, []);
        console.log(browser.browserType().name(),browser.version(),{width,theme,reduced,webAudio:false,fallbackTakes:3,syntheticTranscriptions:1});
        continue;
      }
      async function released(recorders, transcriptions) {
        await page.waitForFunction(() => window.__signalQA.contexts.every(ctx => ctx.state === 'closed'));
        const result = await page.evaluate(() => {
          const q = window.__signalQA;
          return [q.requests, window.__dictationQA.recorders, q.streams.flatMap(s => s.getTracks()).every(t => t.readyState === 'ended'),
            q.streams.at(-1) === window.__dictationQA.recorder.stream, q.contexts.length, window.__homeQA.aiCalls.map(call => call.mode)];
        });
        assert.deepEqual(result, [recorders, recorders, true, true, Math.min(recorders,4), Array(transcriptions).fill('transcribe')]);
        await page.evaluate(() => Promise.all(window.__signalQA.sources.splice(0).map(ctx => ctx.close())));
      }

      await mic.click();
      await level('silent');
      const silent = await pathData();
      await page.evaluate(() => window.__signalQA.setGain(.012));
      await level('low');
      const low = await pathData();
      await page.evaluate(() => window.__signalQA.setGain(.35));
      await level('active');
      const high = await pathData();
      assert.notEqual(low,silent);
      assert.notEqual(high,low);
      if (reduced) {
        await page.evaluate(() => window.__signalQA.setGain(.55));
        await page.waitForTimeout(450);
        assert.equal(await pathData(), high, 'Reduced motion keeps a fixed silhouette within each level');
      }
      await page.evaluate(() => window.__signalQA.setGain(0));
      await level('silent');
      await page.waitForFunction(flat => document.querySelector('.chat-signal-meter path')?.getAttribute('d') === flat, silent);
      if (width === 320) {
        await page.locator('.chat-recording-bar').evaluate(bar => {
          const children = [bar, ...bar.querySelectorAll('*')].filter(el => el instanceof HTMLElement);
          const sizes = children.map(el => 2 * parseFloat(getComputedStyle(el).fontSize));
          children.forEach((el, index) => { el.style.fontSize = sizes[index] + 'px'; });
        });
      }
      const fit = await page.locator('.chat-recording-bar').evaluate(bar => {
        const buttons = [...bar.querySelectorAll('button')].map(el => el.getBoundingClientRect());
        const r = bar.getBoundingClientRect();
        const clock = bar.querySelector('.chat-recording-time').getBoundingClientRect();
        const wave = bar.querySelector('svg.chat-signal-meter').getBoundingClientRect();
        return ![...buttons, clock, wave].some(b => b.width <= 0 || b.left < r.left - 1 || b.right > r.right + 1) &&
          !buttons.some(b => b.height < 44 || b.width < 44) && document.documentElement.scrollWidth <= innerWidth;
      });
      assert.ok(fit, 'The waveform, clock, touch targets and viewport fit');
      await page.locator('.chat-cancel-dictation').click();
      await released(1,0);

      await mic.click();
      await level('silent');
      await page.evaluate(() => window.__signalQA.streams.at(-1).getAudioTracks()[0].dispatchEvent(new Event('ended')));
      await mic.waitFor();
      await released(2,0);

      await mic.click();
      await level('silent');
      await page.locator('.chat-finish-dictation').click();
      await page.waitForFunction(() => document.querySelector('.chat-textarea')?.value.includes('Texto de dictado sintético.'));
      await released(3,1);

      await mic.click();
      await level('silent');
      await go(page, 'Inicio');
      await released(4,1);
      await go(page, 'Coach');

      await page.evaluate(() => { window.AudioContext = window.webkitAudioContext = undefined; });
      await mic.click();
      await page.getByRole('status').filter({ hasText: 'Grabando' }).waitFor();
      assert.equal(await meter.isVisible(), false);
      assert.ok(await page.locator('.chat-recording-time').isVisible());
      await page.locator('.chat-cancel-dictation').click();
      await released(5,1);
      assert.deepEqual(errors, []);
      console.log(browser.browserType().name(), browser.version(), { width, theme, reduced, takes: 5, recordingContexts: 4, syntheticTranscriptions: 1 });
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
