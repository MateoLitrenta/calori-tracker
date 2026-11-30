import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { before, go, holdResponse, open, repo, start } from './browser.mjs';

const folder = path.join(repo, 'docs/evidence/liquid-glass-coach-3a');
const study = process.argv.includes('--study');
const videos = process.argv.includes('--video');
const loading = process.argv.includes('--loading');
const target = path.join(folder, study ? 'estudio' : videos ? 'videos' : before ? 'antes' : 'despues');
const date = '2026-11-12';
const question = '¿Cómo se reparten las comidas que anoté?';
const reply = 'En tus registros aparecen **dos comidas**. Se pueden comparar por su horario y revisar los detalles de cada una.';
const markdown = '## Lectura del día\n\nEl resumen usa **las comidas registradas** y separa la actividad anotada. Un día puede estar incompleto.\n\n- Desayuno: **380 kcal** registradas.\n- Almuerzo: **650 kcal** registradas.\n- Actividad: 30 minutos anotados.\n\n### Para conversar\n\nPodemos revisar la descripción de una comida y sus detalles. La cifra **1.234.567** es un ejemplo de formato. [Ver el resumen del día](#inicio).';
const conversation = n => Array.from({ length: n }, (_, i) => ({
  id: 'qa-lectura-' + i, role: i % 2 ? 'bot' : 'user',
  text: i % 2 ? (i % 4 === 1 ? markdown : reply) : (i % 4 === 0 ? question : 'Quisiera mirar mis registros de alimentación, actividad y pasos. ¿Qué puedo leer de lo que anoté hasta hoy?'),
}));
const waitFrames = page => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
});
async function seed(page, messages, previous = [], freshPage = false) {
  await page.evaluate(({ messages, previous, date }) => {
    const q = window.__homeQA;
    const prefix = 'calori:assistant:messages:' + q.store.user.id + ':';
    localStorage.setItem(prefix + q.today, JSON.stringify(messages));
    localStorage.setItem(prefix + date, JSON.stringify(previous));
  }, { messages, previous, date });
  // A reload starts a fresh owner. Tab navigation alone deliberately keeps
  // today's live conversation, including drafts and pending proposals.
  if (!freshPage) {
    await page.reload({ waitUntil: 'commit', timeout: 90000 });
    await page.locator('.home-variants').waitFor({ timeout: 90000 });
  }
}
const btn = (page, name) => page.getByRole('button', { name, exact: true });
const reader = page => page.locator('.chat-messages');
const control = page => page.getByRole('textbox', { name: 'Mensaje para Coach' });
async function send(page, text, response) {
  await page.evaluate(payload => { window.__homeQA.nextAI = payload; }, response);
  await control(page).fill(text);
  await btn(page, 'Enviar mensaje').click();
}
async function shoot(page, name) {
  await waitFrames(page);
  await page.screenshot({ path: path.join(target, name + '.jpg'), quality: 86, animations: 'disabled' });
}

// Each temporary stylesheet uses the same DOM, copy, data, viewport and theme.
const editorial = `
  .assistant-view .chat-heading {border-bottom:1px solid var(--fit-rule);background:var(--fit-page)}
  .assistant-view .chat-heading-actions button {border:0;background:transparent;box-shadow:none}
  .assistant-view .chat-empty {padding:16px 0;border:0;background:transparent;box-shadow:none}
  .assistant-view .chat-proactive {border:0;background:transparent;box-shadow:none;padding-inline:0}
  .assistant-view .chat-empty .chat-proactive-title {font:700 clamp(28px,4vw,46px)/1.08 var(--fit-face)}
  .assistant-view .chat-empty .chat-suggestion {border:0;border-radius:0;border-bottom:1px solid var(--fit-rule);background:transparent}
  .assistant-view .chat-message-bot .chat-bubble {border:0;background:transparent;box-shadow:none;padding-inline:0}
  .assistant-view .chat-markdown {max-width:62ch;line-height:1.65}
`;
const glass = `
  .assistant-view .chat-heading {padding:10px;border:1px solid var(--glass-nav-rim);border-radius:var(--shape-card);background:linear-gradient(var(--glass-nav-reflection),transparent 55%),var(--fit-soft);box-shadow:inset 0 1px 0 var(--glass-nav-glint),0 2px 4px var(--glass-nav-contact)}
  .assistant-view .chat-heading-actions button,.assistant-view .chat-empty .chat-suggestion {border-radius:var(--shape-capsule);border:1px solid var(--glass-nav-rim);background:linear-gradient(var(--glass-nav-reflection),transparent 50%),var(--fit-surface);box-shadow:inset 0 1px 0 var(--glass-nav-glint)}
  .assistant-view .chat-empty {padding:14px;border:1px solid var(--glass-nav-rim);border-radius:var(--shape-surface);background:var(--fit-soft)}
  .assistant-view .chat-message-bot .chat-bubble {border-radius:var(--shape-card);background:var(--fit-surface);border:1px solid var(--fit-rule)}
  .assistant-view .chat-user {border-radius:var(--shape-card);background:var(--fit-soft)}
`;
const calori = `
  .assistant-view .chat-heading {border:0;border-bottom:1px solid var(--fit-rule);background:var(--fit-page)}
  .assistant-view .chat-heading-actions {padding:3px;border:1px solid var(--glass-nav-rim);border-radius:var(--shape-card);background:linear-gradient(var(--glass-nav-reflection),transparent 36%),var(--fit-soft);box-shadow:inset 0 1px 0 var(--glass-nav-glint)}
  .assistant-view .chat-heading-actions button {border:0;border-radius:16px;background:transparent}
  .assistant-view .chat-heading-actions button:last-child {background:var(--fit-surface);color:var(--fit-accent)}
  .assistant-view .chat-empty {border:0;border-radius:0;padding:12px 0;background:transparent;box-shadow:none}
  .assistant-view .chat-empty .chat-proactive {padding:14px 16px;border:0;border-left:3px solid var(--fit-orange);background:var(--fit-surface);border-radius:0 var(--shape-card) var(--shape-card) 0}
  .assistant-view .chat-empty .chat-proactive-title {font:700 clamp(26px,3.3vw,40px)/1.1 var(--fit-face)}
  .assistant-view .chat-empty .chat-suggestion {border:1px solid var(--fit-rule);border-radius:var(--shape-control);background:var(--fit-surface)}
  .assistant-view .chat-message-bot .chat-bubble {border:0;background:transparent;box-shadow:none;padding-inline:0}
  .assistant-view .chat-user {border:0;border-radius:var(--shape-card) var(--shape-card) var(--shape-small) var(--shape-card);background:color-mix(in srgb,var(--fit-orange) 9%,var(--fit-surface));color:var(--fit-ink)}
  .assistant-view .chat-markdown {max-width:63ch;line-height:1.55}
`;

async function explorations(page, prefix) {
  assert.ok(before, 'Explorar sobre el merge integrado.');
  for (const [state, messages] of [['vacio', []], ['activo', conversation(2)]]) {
    await seed(page, messages);
    await go(page, 'Coach');
    await page.locator(state === 'vacio' ? '.chat-empty-suggestions button' : '.chat-message-bot').first().waitFor();
    await shoot(page, prefix + '-' + state + '-base');
    for (const [label, content] of [['a', editorial], ['b', glass], ['c', calori]]) {
      const style = await page.addStyleTag({ content });
      await shoot(page, prefix + '-' + state + '-' + label);
      await style.evaluate(node => node.remove());
    }
    await go(page, 'Inicio');
  }
}

async function closeup(page, locator, name, maxWidth) {
  const box = await locator.first().boundingBox();
  assert.ok(box, name);
  const viewport = page.viewportSize();
  const x = Math.max(0, Math.floor(box.x) - 3);
  const y = Math.max(0, Math.floor(box.y) - 3);
  const width = Math.min(viewport.width - x, Math.ceil(box.width + 6), maxWidth);
  const height = Math.min(viewport.height - y, Math.ceil(box.height + 6), 160);
  const screenshot = await page.screenshot({ clip: { x, y, width, height } });
  const large = await page.evaluate(async source => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + source;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width * 2;
    canvas.height = img.height * 2;
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  }, screenshot.toString('base64'));
  await writeFile(path.join(target, name + '.png'), Buffer.from(large, 'base64'));
}

async function gallery(page, prefix) {
  const snap = label => shoot(page, prefix + '-' + label);
  const today = await page.evaluate(() => window.__homeQA.today);
  await page.evaluate(() => {
    const q = window.__homeQA;
    q.referenceRecords = q.store.activeProfile.records;
    q.setProfile({ records: {} });
  });
  await go(page, 'Coach');
  await page.locator('[data-insight-kind="getting_started"]').waitFor();
  await snap('nuevo');
  await go(page, 'Inicio');
  await page.evaluate(() => {
    const q = window.__homeQA;
    q.setProfile({ records: q.referenceRecords });
    q.goalsGate = new Promise(resolve => { q.releaseGoals = resolve; });
  });
  await go(page, 'Coach');
  await page.locator('.chat-observation-loading, .chat-observation-feedback [role=status], .chat-observation-feedback[role=status]').first().waitFor();
  await snap('cargando');
  await page.evaluate(() => { const q = window.__homeQA; q.goalError = 503; q.releaseGoals(); });
  const retry = btn(page, 'Reintentar consulta de objetivos');
  await retry.waitFor();
  await snap('error');
  await page.evaluate(() => { window.__homeQA.goalError = null; });
  await retry.click();
  await retry.waitFor({ state: 'hidden' });
  await snap('registros');
  await closeup(page, page.locator('.chat-heading'), prefix + '-encabezado', 540);
  await closeup(page, page.locator('.chat-heading-actions'), prefix + '-controles', 450);
  const evidence = page.locator('.chat-proactive-evidence summary');
  await evidence.click();
  await page.locator('.chat-proactive-evidence[open] li').first().waitFor();
  await snap('evidencia');
  await evidence.click();
  await go(page, 'Inicio');
  await seed(page, [], conversation(2));
  await page.evaluate(() => {
    const q = window.__homeQA;
    q.goals[q.account] = [{ id: '00000000-0000-4000-8000-000000000043', type: 'workout_sessions', target: 12,
      startDate: q.today, endDate: q.today, status: 'active', version: 1, updatedAt: q.today + 'T12:00:00Z', createdAt: q.today + 'T12:00:00Z' }];
  });
  await go(page, 'Coach');
  await page.locator('[data-insight-kind="goal"]').waitFor();
  await snap('objetivo');
  await holdResponse(page);
  await send(page, question, { reply, actions: [], presentation: 'none' });
  await page.getByRole('status', { name: 'Coach está respondiendo' }).waitFor();
  await snap('respondiendo');
  await page.waitForFunction(() => !!window.__homeQA.releaseResponse);
  await page.evaluate(() => window.__homeQA.releaseResponse());
  await page.locator('.chat-message-bot').waitFor();
  await snap('breve');
  await closeup(page, page.locator('.chat-message-user'), prefix + '-mensaje-usuario', 480);
  await closeup(page, page.locator('.chat-message-bot'), prefix + '-respuesta', 540);
  await send(page, 'Quiero revisar una merienda de prueba.', { reply: 'Podés revisar esta merienda antes de guardarla.',
    actions: [{ type: 'add_meal', estimated: true, payload: { dateStr: today, name: 'Fruta con yogur', type: 'Merienda', calories: 210, time: '16:20' } }] });
  const proposal = page.getByRole('region', { name: 'Propuesta de registros para revisar' });
  await proposal.waitFor();
  await snap('propuesta');
  await btn(proposal, 'Confirmar').click();
  await page.getByText('Guardado confirmado', { exact: true }).waitFor();
  await snap('recibo');
  assert.deepEqual(await page.evaluate(() => [window.__homeQA.aiCalls.length, window.__homeQA.writes.map(w => w.status)]), [2, ['confirmed']]);
  await go(page, 'Inicio');
  await seed(page, conversation(18), conversation(2));
  await go(page, 'Coach');
  await page.waitForFunction(() => document.querySelectorAll('.chat-message').length === 18);
  await reader(page).evaluate(node => { node.scrollTop = node.scrollHeight / 2; });
  await snap('lectura');
  const article = page.locator('.chat-markdown').last();
  await article.evaluate(node => node.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await snap('markdown');
  await btn(page, 'Historial').click();
  const picker = page.locator('.chat-history-picker select');
  await picker.waitFor();
  await snap('historial');
  await picker.selectOption(date);
  const back = btn(page, 'Volver a hoy');
  await back.waitFor();
  assert.equal(await control(page).count(), 0);
  await snap('anterior');
  await back.click();
  await reader(page).waitFor();
  // An archived date can disappear after its option was already rendered.
  const expired = '2026-11-11';
  await page.evaluate(({ expired }) => {
    const q = window.__homeQA;
    localStorage.setItem('calori:assistant:messages:' + q.store.user.id + ':' + expired, JSON.stringify([{ id: 'qa-prev', role: 'user', text: 'Registro sintético' }]));
  }, { expired });
  await btn(page, 'Historial').click();
  await picker.waitFor();
  await page.evaluate(expired => localStorage.removeItem('calori:assistant:messages:' + window.__homeQA.store.user.id + ':' + expired), expired);
  await picker.selectOption(expired);
  await page.getByText('No hay mensajes en esta conversación.', { exact: true }).waitFor();
  await snap('anterior-vacia');
}

async function initialLoad(page, prefix) {
  // Hold the real lazy import through a fresh navigation, including prefetch.
  const moduleURL = /\/src\/components\/ChatView\.tsx(?:\?|$)/;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(moduleURL, async route => { await gate; await route.continue(); });
  try {
    await seed(page, conversation(2));
    await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('button', { name: 'Coach', exact: true }).click();
    await page.locator('.view-skeleton-chat').waitFor();
    assert.equal(await page.locator('.chat-empty').count(), 0);
    await shoot(page, prefix + '-carga-inicial');
    release();
    await page.waitForFunction(() => document.querySelectorAll('.chat-message').length === 2);
    assert.deepEqual(await page.evaluate(() => [window.__homeQA.aiCalls.length, window.__homeQA.writes.length]), [0, 0]);
  } finally {
    release();
    await page.unroute(moduleURL);
  }
}

async function video(page, name) {
  const pause = () => page.waitForTimeout(650);
  if (name === 'entrada-y-consulta') {
    await pause();
    await go(page, 'Coach');
    await page.locator('.chat-empty-suggestions button').first().waitFor();
    await pause();
    await holdResponse(page);
    await send(page, question, { reply, actions: [], presentation: 'none' });
    await page.waitForFunction(() => !!window.__homeQA.releaseResponse);
    await pause();
    await page.evaluate(() => window.__homeQA.releaseResponse());
    await page.locator('.chat-message-bot').waitFor();
  } else if (name === 'historial-y-tema') {
    await seed(page, conversation(2), conversation(4), true);
    await go(page, 'Coach');
    await pause();
    await btn(page, 'Historial').click();
    await pause();
    await page.locator('.chat-history-picker select').selectOption(date);
    await btn(page, 'Volver a hoy').waitFor();
    await pause();
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForFunction(() => !document.documentElement.classList.contains('dark'));
    await pause();
    await btn(page, 'Volver a hoy').click();
    await control(page).waitFor();
  } else {
    await seed(page, conversation(18), [], true);
    await go(page, 'Coach');
    await holdResponse(page);
    await send(page, 'Veamos los registros anteriores.', { reply, actions: [], presentation: 'none' });
    await page.waitForFunction(() => !!window.__homeQA.releaseResponse);
    await reader(page).evaluate(node => { node.scrollTop = Math.floor(node.scrollHeight / 3); });
    await pause();
    const anchor = await reader(page).evaluate(node => node.scrollTop);
    await page.evaluate(() => window.__homeQA.releaseResponse());
    await page.waitForFunction(() => document.querySelectorAll('.chat-message').length === 20);
    await waitFrames(page);
    assert.ok(Math.abs(await reader(page).evaluate(node => node.scrollTop) - anchor) <= 2);
  }
  await pause();
}

async function saveInteraction(recording, name, seconds) {
  // Playwright starts recording before the synthetic Vite page has loaded.
  // Keep the interaction at its original speed and omit this setup time.
  const engines = process.env.PLAYWRIGHT_BROWSERS_PATH || path.resolve(repo, '../qa-tools/browsers');
  const ffmpegDir = (await readdir(engines)).find(entry => /^ffmpeg-\d+$/.test(entry));
  assert.ok(ffmpegDir, 'Instalar FFmpeg de Playwright para exportar vídeos.');
  const ffmpeg = path.join(engines, ffmpegDir, process.platform === 'win32' ? 'ffmpeg-win64.exe' :
    process.platform === 'darwin' ? 'ffmpeg-mac' : 'ffmpeg-linux');
  const original = await recording.path();
  const trimmed = path.join(path.dirname(original), name + '-recorrido.webm');
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-sseof', '-' + seconds.toFixed(2),
    '-i', original, '-an', '-c:v', 'libvpx', '-b:v', '600k', trimmed]);
  await copyFile(trimmed, path.join(target, name + '.webm'));
  await recording.delete();
}

await mkdir(target, { recursive: true });
const browser = await start();
try {
  if (videos) {
    assert.ok(!before && !study);
    for (const name of ['entrada-y-consulta', 'historial-y-tema', 'respuesta-tardia']) {
      const { page, context, errors } = await open(browser, 375, 'system', 'dark', undefined, {
        recordVideo: { dir: path.resolve(repo, '../coach3-video-temp'), size: { width: 375, height: 812 } },
      });
      const recording = page.video();
      const started = performance.now();
      try {
        assert.equal(await page.evaluate(() => window.__homeQA.phase), 'liquid-glass-coach-3a-after');
        await video(page, name);
        const expectedCalls = name === 'historial-y-tema' ? 0 : 1;
        assert.deepEqual(await page.evaluate(() => {
          const q = window.__homeQA;
          return [q.aiCalls.length, q.writes.length, q.goalWrites.length, q.externalRequests];
        }), [expectedCalls, 0, 0, 0]);
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
      await saveInteraction(recording, name, (performance.now() - started) / 1000 + .2);
      console.log(name + '.webm');
    }
  } else {
    for (const width of [375, 1440]) for (const theme of ['light', 'dark']) {
      const { page, context, errors } = await open(browser, width, 'system', theme);
      try {
        assert.equal(await page.evaluate(() => window.__homeQA.phase), 'liquid-glass-coach-3a-' + (before ? 'before' : 'after'));
        const prefix = width + '-' + theme;
        if (study) await explorations(page, prefix);
        else if (loading) await initialLoad(page, prefix);
        else await gallery(page, prefix);
        assert.deepEqual(errors, []);
        assert.equal(await page.evaluate(() => window.__homeQA.externalRequests), 0);
        console.log(prefix, path.basename(target));
      } finally { await context.close(); }
    }
  }
} finally { await browser.close(); }
