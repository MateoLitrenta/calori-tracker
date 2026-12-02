import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { go, open, repo, start } from './browser.mjs';

const webkit = process.argv.includes('--webkit');
const capture = process.argv.includes('--capture') && !webkit;
const historyCapture = process.argv.includes('--history-capture');
const playwright = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const evidence = path.join(repo, 'docs/evidence/coach-3f');
const browser = webkit ? await (await import(pathToFileURL(playwright))).webkit.launch() : await start();
const cases = webkit ? [[375, 'dark']] : [[375, 'dark'], [1440, 'light']];
const shot = (page, file) => capture ? page.screenshot({ path: path.join(evidence, file + '.jpg'), type: 'jpeg', quality: 86 }) : undefined;
const button = (root, name) => root.getByRole('button', { name, exact: true });
const writeCount = page => page.evaluate(() => window.__homeQA.goalWrites.length);

async function prepare(page) {
  await page.evaluate(() => {
    const qa = window.__homeQA;
    if (qa.today !== '2026-12-01') throw new Error('La fixture requiere --coach-3f.');
    const key = number => '00000000-0000-4000-8000-' + String(number).padStart(12, '0');
    const base = {
      type: 'workout_sessions', target: 12, stepThreshold: null, version: 1,
      startDate: '2026-11-01', endDate: '2026-11-30',
      createdAt: '2026-11-01T15:00:00Z', updatedAt: '2026-12-01T15:00:00Z',
    };
    const closedAt = '2026-12-01T15:00:00Z';
    qa.goals[qa.account] = [
      { ...base, id: key(11), status: 'closed', activity: 'gym',
        result: { outcome: 'fulfilled', closedAt, registered: 14, observedDays: 14, percentage: 117 } },
      { ...base, id: key(12), status: 'closed', activity: 'running',
        result: { outcome: 'not_reached', closedAt, registered: 8, observedDays: 30, percentage: 67 } },
      { ...base, id: key(13), status: 'cancelled', activity: 'football', updatedAt: '2026-11-19T15:00:00Z' },
      { ...base, id: key(14), status: 'closed', activity: 'walking', startDate: '2026-08-01', endDate: '2026-08-31',
        result: { outcome: 'insufficient_evidence', closedAt, registered: 0, observedDays: 0, percentage: 0 } },
    ];
    qa.nextAI = {
      reply: 'Preparé un objetivo de gimnasio y otro de running para diciembre. Podés confirmar cada uno.',
      actions: [], presentation: 'none',
      goalProposals: ['gym', 'running'].map((activity, index) => ({
        id: key(101 + index), operation: 'accept', type: 'workout_sessions', activity, target: 12,
        startDate: '2026-12-01', endDate: '2026-12-31', stepThreshold: null,
      })),
    };
  });
}

async function manual(page, stem) {
  await button(page, 'Mis objetivos').click();
  const sheet = page.getByRole('dialog', { name: 'Mis objetivos' });
  await button(sheet, 'Nuevo objetivo').click();
  await sheet.getByLabel('Actividad').selectOption('swimming');
  await sheet.getByLabel('Período').selectOption('month');
  await sheet.getByLabel('Cantidad de sesiones').fill('4');
  await sheet.getByRole('heading', { name: 'Nuevo objetivo' }).scrollIntoViewIfNeeded();
  await shot(page, stem + '-manual');
  await button(sheet, 'Revisar objetivo').click();
  const review = sheet.getByRole('group', { name: 'Confirmación de objetivo' });
  await review.waitFor();
  assert.match(await review.textContent(), /4 sesiones de Natación/);
  assert.match(await review.textContent(), /31 de dic de 2026/);
  assert.equal(await writeCount(page), 0);
  await shot(page, stem + '-revision');
  await button(review, 'Aceptar objetivo').click();
  await sheet.getByText('Objetivo guardado.').waitFor();
  assert.equal(await writeCount(page), 1);
  const saved = await page.evaluate(() => {
    const qa = window.__homeQA;
    return qa.goals[qa.account].find(goal => goal.status === 'active');
  });
  assert.equal(saved.activity, 'swimming');
  assert.equal(saved.target, 4);
  await button(sheet, 'Cerrar formulario').click();
}

async function conversation(page, stem) {
  const input = page.getByRole('textbox', { name: 'Mensaje para Coach' });
  await input.fill('Quiero hacer 12 entrenamientos de gimnasio y 12 sesiones de running durante diciembre');
  await button(page, 'Enviar mensaje').click();
  await page.waitForFunction(() => window.__homeQA.aiCalls.length === 1);
  await page.getByRole('status', { name: 'Coach está respondiendo' }).waitFor({ state: 'hidden' });
  const review = page.getByRole('group', { name: 'Confirmación de objetivo' });
  const gym = review.filter({ hasText: 'sesiones de Gimnasio' });
  const running = review.filter({ hasText: 'sesiones de Correr' });
  assert.equal(await review.count(), 2, await page.locator('.chat-messages').textContent());
  await gym.waitFor(); await running.waitFor();
  assert.equal(await writeCount(page), 1);
  await gym.scrollIntoViewIfNeeded();
  await shot(page, stem + '-conversacion');
  await button(gym, 'Aceptar objetivo').click();
  await gym.waitFor({ state: 'detached' });
  await running.waitFor();
  assert.equal(await writeCount(page), 2);
  await button(running, 'Aceptar objetivo').click();
  await running.waitFor({ state: 'detached' });
  assert.equal(await writeCount(page), 3);
  const goals = await page.evaluate(() => {
    const qa = window.__homeQA;
    return qa.goals[qa.account].filter(goal => goal.status === 'active').map(goal => [goal.activity, goal.target]).sort();
  });
  assert.deepEqual(goals, [['gym', 12], ['running', 12], ['swimming', 4]]);
}

async function achievements(page, stem) {
  await go(page, 'Perfil');
  const section = page.getByRole('region', { name: 'Logros y objetivos' });
  const progress = section.locator('.profile-goal-total');
  await progress.waitFor();
  assert.match(await progress.textContent(), /1\s*objetivo cumplido/);
  await section.locator('.profile-goal-disclosure > summary').click();
  const disclosure = section.locator('.profile-goal-disclosure');
  const accomplished = disclosure.locator('[data-goal-result="fulfilled"]');
  const unfinished = disclosure.locator('[data-goal-result="not_reached"]');
  const insufficient = disclosure.locator('[data-goal-result="insufficient_evidence"]');
  const cancelled = disclosure.locator('[data-goal-result="cancelled"]');
  await accomplished.waitFor();
  assert.match(await accomplished.textContent(), /14\/12.*117 %/);
  assert.match(await insufficient.textContent(), /Evidencia insuficiente/);
  assert.equal(await insufficient.locator('progress').count(), 0);
  assert.match(await cancelled.textContent(), /Cancelado/);
  assert.equal(await section.getByText('noviembre de 2026', { exact: true }).count(), 1);
  assert.equal(await section.getByText('agosto de 2026', { exact: true }).count(), 1);
  assert.equal(await button(section, 'Editar objetivo').count(), 0);
  await section.getByRole('heading', { name: 'Logros y objetivos' }).scrollIntoViewIfNeeded();
  if (!historyCapture) await shot(page, stem + '-historial');
  await button(section, 'No alcanzados').click();
  await unfinished.waitFor();
  assert.equal(await accomplished.count(), 0);
  assert.equal(await insufficient.count(), 0);
  if (!historyCapture) await shot(page, stem + '-filtro');
  await button(section, 'Cumplidos').click();
  await accomplished.waitFor();
  assert.equal(await unfinished.count(), 0);
  await accomplished.scrollIntoViewIfNeeded();
  await shot(page, stem + '-cumplido');
}

try {
  if (capture) await mkdir(evidence, { recursive: true });
  for (const [width, theme] of cases) {
    const video = capture && !historyCapture && width === 375;
    const { page, context, errors } = await open(browser, width, theme, theme, undefined, {
      isMobile: width < 768, hasTouch: width < 768,
      ...(video ? { recordVideo: { dir: evidence, size: { width: 375, height: 812 } } } : {}),
    });
    const recording = video ? page.video() : null;
    try {
      await prepare(page);
      const stem = width === 375 ? '375-oscuro' : '1440-claro';
      if (!historyCapture) {
        await go(page, 'Coach');
        await manual(page, stem);
        await conversation(page, stem);
      }
      await achievements(page, stem);
      const counts = await page.evaluate(() => {
        const qa = window.__homeQA;
        return { goals: qa.goalWrites.length, ai: qa.aiCalls.length, records: qa.writes.length, outside: qa.externalRequests };
      });
      assert.deepEqual(counts, { goals: historyCapture ? 0 : 3, ai: historyCapture ? 0 : 1, records: 0, outside: 0 });
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ engine: webkit ? 'WebKit' : 'Chrome', width, theme, archived: '14/12 · 117%', ...counts }));
    } finally {
      await context.close();
      if (recording) {
        await recording.saveAs(path.join(evidence, 'recorrido.webm'));
        await recording.delete();
      }
    }
  }
} finally {
  await browser.close();
}
