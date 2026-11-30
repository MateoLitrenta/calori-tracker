import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { go, heights, holdResponse, open, repo, start } from './browser.mjs';

const reference = process.argv.includes('--reference');
const november = process.argv.includes('--november-flows');
const glass = process.argv.includes('--coach-3a');
const glassBase = glass && process.argv.includes('--before');
const webkit = process.argv.includes('--webkit');
const directory = glass ? path.join(repo, 'docs/evidence/liquid-glass-coach-3a') : november ? path.join(repo, 'docs/evidence/coach-noviembre/despues') : path.join(repo, 'docs/evidence/ux-stage3', reference ? 'before' : 'after');
await mkdir(directory, { recursive: true });
const pw = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(pw))).webkit.launch() : await start();
const results = [];
const origin = glassBase ? 'http://127.0.0.1:5193' : 'http://127.0.0.1:5194';
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const shot = (page, name) => page.screenshot({ path: path.join(directory, name + '.jpg'), quality: 86 });
const button = (page, name) => page.getByRole('button', { name, exact: true });
async function visiblePrompt(page, suggestion) {
  const text = (await suggestion.textContent()).trim();
  assert.ok(text.length);
  assert.equal(await suggestion.getAttribute('aria-description'), null);
  assert.equal(await suggestion.getAttribute('title'), null);
  assert.equal(await button(page, text).count(), 1);
  return text;
}
const measure = page => page.evaluate(() => {
  const log = document.querySelector('.chat-messages');
  const observation = document.querySelector('.chat-proactive');
  const footer = document.querySelector('.chat-composer').getBoundingClientRect();
  const suggestions = document.querySelector('.chat-composer-suggestions');
  return { reader: log.clientHeight, top: log.scrollTop, end: log.scrollHeight - log.clientHeight,
    kind: observation?.dataset.insightKind ?? null, observation: observation?.offsetHeight ?? 0,
    expanded: observation?.querySelector('details')?.open ?? false,
    footerVisible: footer.top >= 0 && footer.bottom <= innerHeight + 1,
    suggestionsWidth: suggestions?.clientWidth ?? 0, suggestionsScroll: suggestions?.scrollWidth ?? 0,
    hasOverflow: document.documentElement.scrollWidth > innerWidth };
});

async function seed(page, withGoalReply = false) {
  return page.evaluate(withGoalReply => {
    const qa = window.__homeQA;
    const day = qa.today;
    const user = qa.store.user.id;
    const previous = new Date(day + 'T12:00:00');
    previous.setDate(previous.getDate() - 1);
    const yesterday = previous.toLocaleDateString('en-CA');
    qa.goals[qa.account] = [{
      id: '00000000-0000-4000-8000-000000000043', type: 'workout_sessions', target: 12, startDate: day,
      endDate: day, status: 'active', version: 1, updatedAt: day + 'T12:00:00Z', createdAt: day + 'T12:00:00Z',
    }];
    qa.goalsGate = new Promise(resolve => { qa.releaseGoals = resolve; });
    localStorage.setItem('calori:assistant:messages:' + user + ':' + day, JSON.stringify(Array.from({ length: 12 }, (_, i) => {
      const id = 'synthetic-' + i;
      if (withGoalReply && i === 11) return { id, role: 'bot', goalProgress: 'all',
        text: 'Tenés 2 de 12 entrenamientos registrados. Podemos pensar el próximo paso con tus registros.' };
      return { id, role: i % 2 ? 'bot' : 'user', text: 'Mensaje sintético ' + i + '.\n\n' +
        'Una respuesta extensa con datos de prueba y texto legible. '.repeat(i % 2 ? 18 : 1) };
    })));
    localStorage.setItem('calori:assistant:messages:' + user + ':' + yesterday,
      JSON.stringify([{ id: 'past', role: 'bot', text: 'Conversación histórica sintética.' }]));
    return yesterday;
  }, withGoalReply);
}
async function checkCounters(page, ai = 0) {
  assert.deepEqual(await page.evaluate(() => {
    const q = window.__homeQA;
    return [q.aiCalls.length, q.writes.length, q.goalWrites.length, q.externalRequests];
  }), [ai, 0, 0, 0]);
}
async function matrix(width, theme) {
  const { context, page, errors } = await open(browser, width, theme, theme, origin);
  try {
    await seed(page);
    await go(page, 'Coach');
    await settle(page);
    const loading = await measure(page);
    if (width === 375 && theme === 'dark') await shot(page, '375-dark-loading');
    await page.evaluate(() => window.__homeQA.releaseGoals());
    await page.locator('.chat-proactive[data-insight-kind="goal"]').waitFor();
    await settle(page);
    const restored = await measure(page);
    assert.equal(await page.locator('.chat-message').count(), 12);
    assert.ok(restored.footerVisible && !restored.hasOverflow);
    if ([375, 1440].includes(width)) await shot(page, width + '-' + theme + '-existing');
    await page.locator('.chat-messages').evaluate(log => { log.scrollTop = 120; });
    await settle(page);
    await page.locator('.chat-textarea').focus();
    await settle(page);
    const focus = await measure(page);
    if (!reference) {
      assert.equal(loading.kind, null);
      assert.equal(restored.expanded, false);
      assert.equal(restored.reader, loading.reader);
      assert.ok(restored.observation <= 48);
      assert.ok(Math.abs(focus.top - 120) <= 2);
      const summary = page.locator('.chat-proactive-heading');
      await summary.focus();
      await page.keyboard.press('Enter');
      await page.locator('.chat-proactive-evidence summary').focus();
      await page.keyboard.press('Enter');
      assert.ok(await page.locator('.chat-proactive-evidence li').first().isVisible());
      assert.ok(Math.abs((await measure(page)).top - 120) <= 2);
      await summary.press('Enter');
      const suggestions = page.locator('.chat-composer-suggestions');
      await suggestions.locator('summary').press('Enter');
      const list = suggestions.locator('.chat-suggestion-list');
      assert.ok(await list.evaluate(e => e.scrollWidth <= e.clientWidth + 1));
      assert.ok(await list.getByRole('button').count());
      assert.ok((await measure(page)).footerVisible);
      if (width === 375 && theme === 'dark') await shot(page, '375-dark-suggestions');
      await suggestions.locator('summary').press('Enter');
    } else if (width === 375) {
      assert.ok(loading.kind && loading.kind !== restored.kind && restored.expanded);
      assert.ok(focus.top > 120);
    }
    await checkCounters(page);
    assert.deepEqual(errors, []);
    return { width, theme, loading, restored, focus, messages: 12, newCalls: 0 };
  } finally {
    await context.close();
  }
}

async function flows() {
  const { context, page, errors } = await open(browser, 375, 'system', 'light', origin);
  try {
    const yesterday = await seed(page);
    if (glass) assert.equal(await page.evaluate(() => window.__homeQA.phase), 'liquid-glass-coach-3a-' + (glassBase ? 'before' : 'after'));
    await page.evaluate(() => { window.__homeQA.goalError = 503; });
    await go(page, 'Coach');
    assert.equal(await page.locator('.chat-message').count(), 12);
    assert.equal(await page.locator('.chat-empty-suggestions').count(), 0);
    assert.equal(await page.locator('.chat-proactive[data-insight-kind]').count(), 0);
    await page.evaluate(() => window.__homeQA.releaseGoals());
    const observation = page.locator('.chat-proactive');
    await observation.locator('.chat-proactive-heading').click();
    await observation.getByText('No pude consultar tus objetivos. Esta observación usa tus registros.').waitFor();
    await page.evaluate(() => { window.__homeQA.goalError = 0; });
    await button(page, 'Reintentar consulta de objetivos').click();
    await page.locator('.chat-proactive[data-insight-kind="goal"]').waitFor();
    await observation.locator('.chat-proactive-heading').click();
    await checkCounters(page);
    await page.evaluate(() => {
      const qa = window.__homeQA;
      qa.goalsGate = new Promise(resolve => { qa.releaseGoals = resolve; });
      window.dispatchEvent(new Event('focus'));
    });
    await page.waitForFunction(() => document.querySelector('.chat-proactive-action')?.disabled);
    assert.equal((await measure(page)).kind, 'goal');
    await page.evaluate(() => window.__homeQA.releaseGoals());
    await page.waitForFunction(() => !document.querySelector('.chat-proactive-action')?.disabled);

    const log = page.locator('.chat-messages');
    const place = async top => { await log.evaluate((e, value) => { e.scrollTop = value; }, top); await settle(page); };
    await place(120);
    await page.locator('.chat-textarea').focus();
    await settle(page);
    const focusedTop = (await measure(page)).top;
    assert.ok(Math.abs(focusedTop - 120) <= 2);
    await page.emulateMedia({ colorScheme: 'dark' });
    await settle(page);
    assert.ok(await page.locator('html').evaluate(e => e.classList.contains('dark')));
    assert.ok(Math.abs((await measure(page)).top - 120) <= 2);
    await go(page, 'Inicio');
    await go(page, 'Coach');
    await settle(page);
    assert.ok(Math.abs((await measure(page)).top - 120) <= 2);
    await button(page, 'Historial').click();
    await page.locator('.chat-history-picker select').selectOption(yesterday);
    await page.getByText('Conversación histórica sintética.').waitFor();
    assert.equal(await page.locator('.chat-composer').count(), 0);
    await button(page, 'Volver a hoy').click();
    await settle(page);
    assert.ok(Math.abs((await measure(page)).top - 120) <= 2);

    const suggestions = page.locator('.chat-composer-suggestions');
    await suggestions.locator('summary').press('Enter');
    const suggestion = suggestions.getByRole('button').first();
    const fullPrompt = glass && !glassBase ? await visiblePrompt(page, suggestion) : await suggestion.getAttribute('aria-description');
    if (!glass || glassBase) assert.ok(fullPrompt.length > (await suggestion.textContent()).length);
    await page.evaluate(() => {
      const qa = window.__homeQA;
      qa.replyDelayMs = 0;
      qa.nextAI = { reply: 'Respuesta tardía sintética.\n\n' + 'Texto completo que debe quedar accesible. '.repeat(100), actions: [] };
    });
    await holdResponse(page);
    await suggestion.click();
    await page.getByRole('status', { name: 'Coach está respondiendo' }).waitFor();
    await place(150);
    await page.evaluate(() => window.__homeQA.releaseResponse());
    await page.getByText('Respuesta tardía sintética.').waitFor();
    const completeText = await page.locator('.chat-message-bot').last().innerText();
    assert.equal(completeText.split('Texto completo que debe quedar accesible.').length - 1, 100);
    const lateTop = (await measure(page)).top;
    assert.ok(Math.abs(lateTop - 150) <= 2);
    assert.equal(await page.evaluate(() => window.__homeQA.aiCalls[0].messages.at(-1).text), fullPrompt);
    await page.evaluate(() => { window.__homeQA.aiError = 503; window.__homeQA.replyDelayMs = 0; });
    const input = page.getByRole('textbox', { name: 'Mensaje para Coach' });
    await input.fill('Consulta sintética para reintento');
    await button(page, 'Enviar mensaje').click();
    await page.locator('.chat-message-bot').filter({ hasText: '❌' }).last().waitFor();
    await settle(page);
    const afterImmediateError = await measure(page);
    await page.evaluate(() => { window.__homeQA.aiError = 0; });
    await input.fill('Consulta sintética para reintento');
    await button(page, 'Enviar mensaje').click();
    await page.getByText('Respuesta sintética de QA', { exact: true }).waitFor();
    await settle(page);
    const last = await measure(page);
    let following;
    if (glass) {
      // Start from a known position. The preceding immediate retry may have
      // resolved before the engine paints a typing indicator.
      await log.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await settle(page);
      const before = await measure(page);
      assert.ok(before.end - before.top <= 2, JSON.stringify(before));
      await holdResponse(page);
      await input.fill('Seguir la respuesta desde el final');
      await button(page, 'Enviar mensaje').click();
      await page.getByRole('status', { name: 'Coach está respondiendo' }).waitFor();
      await settle(page);
      const typing = await measure(page);
      assert.ok(typing.end - typing.top <= 24, JSON.stringify(typing));
      await page.evaluate(() => window.__homeQA.releaseResponse());
      await page.waitForFunction(() => !document.querySelector('.chat-typing'));
      await settle(page);
      const received = await measure(page);
      assert.ok(received.end - received.top <= 24, JSON.stringify(received));
      assert.equal(await page.getByText('Respuesta sintética de QA', { exact: true }).count(), 2);
      following = { before: before.end - before.top, typing: typing.end - typing.top, received: received.end - received.top };
    } else assert.ok(last.end - last.top <= 24);
    const calls = glass ? 4 : 3;
    await checkCounters(page, calls);
    await button(page, 'Nueva conversación').click();
    assert.equal(await page.locator('.chat-message').count(), 0);
    assert.ok((await measure(page)).expanded);
    if (glass && !glassBase) {
      await page.waitForFunction(() => document.activeElement === document.querySelector('.chat-proactive-heading'));
      assert.equal(await page.locator('.app-shell-coach').getAttribute('data-coach-keyboard'), null);
    }
    await checkCounters(page, calls);
    assert.deepEqual(errors, []);
    return { errorAndRetry: true, goalRefresh: true, focusedTop, delayedReplyAnchor: true, delayedReplyTop: lateTop, completeText: true,
      ...(glass && { followingGap: following, immediateErrorGap: afterImmediateError.end - afterImmediateError.top,
        immediateRecoveryGap: last.end - last.top }),
      system: true, navigation: true, exactSuggestion: true, newConversation: true, simulatedCalls: calls };
  } finally {
    await context.close();
  }
}

async function structured() {
  const { page, context, errors } = await open(browser, 375, 'dark', 'dark', origin);
  try {
    await seed(page, true);
    await go(page, 'Coach');
    await page.evaluate(() => window.__homeQA.releaseGoals());
    const stack = page.locator('.chat-coach-stack');
    await stack.locator('.coach-goal-count').getByText('2/12', { exact: true }).waitFor();
    assert.match(await stack.locator('.chat-markdown').innerText(), /Tenés 2 de 12 entrenamientos registrados/);
    assert.equal(await page.locator('.chat-message').count(), 12);
    assert.equal((await measure(page)).expanded, reference);
    await settle(page);
    await shot(page, '375-dark-goal-reply');
    await checkCounters(page);
    assert.deepEqual(errors, []);
    console.log('Structured reply and full text verified');
  } finally {
    await context.close();
  }
}

async function welcomeTransitions() {
  const { context, page, errors } = await open(browser, 375, 'system', 'light', origin);
  try {
    await page.evaluate(() => {
      const q = window.__homeQA;
      q.goalsGate = new Promise(resolve => { q.releaseGoals = resolve; });
    });
    await go(page, 'Coach');
    const editor = page.locator('.chat-textarea');
    await editor.evaluate(el => { window.__homeQA.firstEditor = el; });
    assert.equal(await page.locator('.assistant-view').getAttribute('data-welcome'), 'false');
    assert.equal(await page.locator('.chat-empty-suggestions button').count(), 0);
    await page.evaluate(() => window.__homeQA.releaseGoals());
    await page.locator('.assistant-view[data-welcome="true"]').waitFor();
    const suggestion = page.locator('.chat-empty-suggestions button').first();
    const prompt = await visiblePrompt(page, suggestion);
    await suggestion.click();
    await page.getByText('Respuesta sintética de QA', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.__homeQA.aiCalls[0].messages.at(-1).text), prompt);
    assert.ok(await editor.evaluate(el => el === window.__homeQA.firstEditor && el === document.activeElement));
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 24;
      c.getContext('2d').fillRect(0, 0, 24, 24);
      return c.toDataURL('image/png').split(',')[1];
    });
    await page.locator('.chat-composer input[type=file]').setInputFiles({ name:'fixture.png', mimeType:'image/png', buffer:Buffer.from(png, 'base64') });
    const photo = page.getByAltText('Foto de comida adjunta');
    await photo.waitFor();
    const src = await photo.getAttribute('src');
    await editor.fill('Borrador y foto de prueba');
    await editor.evaluate(el => el.setSelectionRange(4, 9));
    await page.setViewportSize({ width:1024, height:768 });
    await page.emulateMedia({ colorScheme:'dark' });
    await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
    assert.deepEqual(await editor.evaluate(el => [el === window.__homeQA.firstEditor, el === document.activeElement,
      el.selectionStart, el.selectionEnd, el.value]), [true, true, 4, 9, 'Borrador y foto de prueba']);
    assert.equal(await photo.getAttribute('src'), src);
    await checkCounters(page, 1);
    assert.deepEqual(errors, []);
    return { emptyToActiveSameEditor:true, photoDraftSelectionAfterResizeAndTheme:true, unexpectedWrites:0 };
  } finally { await context.close(); }
}

try {
  if (glass) {
    const result = { browser: browser.version(), ...await flows(), ...(!glassBase && await welcomeTransitions()) };
    await writeFile(path.join(directory, 'lectura-' + (webkit ? 'webkit' : 'chrome') + (glassBase ? '-base' : '') + '.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(result);
  } else if (november) {
    await writeFile(path.join(directory, 'recorrido.json'), JSON.stringify(await flows(), null, 2) + '\n');
  } else if (!process.argv.includes('--structured-only')) {
    for (const width of Object.keys(heights).map(Number)) {
      for (const theme of ['light', 'dark']) {
        results.push(await matrix(width, theme));
        await writeFile(path.join(directory, 'matrix.json'), JSON.stringify(results, null, 2) + '\n');
        console.log(width, theme, 'verified');
      }
    }
    if (!reference) await writeFile(path.join(directory, 'flows.json'), JSON.stringify(await flows(), null, 2) + '\n');
  }
  if (!november && !glass) await structured();
} finally {
  await browser.close();
}
