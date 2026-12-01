import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { before, go, holdResponse, open, repo, start } from './browser.mjs';

const webkit = process.argv.includes('--webkit');
const capture = process.argv.includes('--capture') && !webkit;
const refreshLoading = process.argv.includes('--refresh-loading');
const evidence = path.resolve(repo, 'docs/evidence/liquid-glass-coach-3e');
const playwright = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(playwright))).webkit.launch() : await start();
const navigation = page => page.getByRole('navigation', { name: 'Navegación principal' });
const readyCard = page => page.locator('.chat-empty .chat-proactive[data-insight-kind]');
const input = page => page.getByRole('textbox', { name: 'Mensaje para Coach' });
const frames = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
const waitForGoals = page => page.getByText('Consultando tus objetivos…', { exact: true }).waitFor();
const unchanged = (actual, expected, max = 1) => {
  for (const key of Object.keys(expected)) assert.ok(Math.abs(actual[key] - expected[key]) <= max,
    `${key} changed from ${expected[key]} to ${actual[key]}`);
};

async function geometry(page) {
  return page.locator('.assistant-view > .chat-composer .chat-composer-frame').evaluate(element => {
    const view = element.closest('.assistant-view');
    const box = element.getBoundingClientRect();
    const shell = view.getBoundingClientRect();
    return { top: box.top, bottom: box.bottom, gap: shell.bottom - box.bottom, x: box.x, width: box.width };
  });
}

async function screenshot(page, name) {
  if (capture && name) await page.screenshot({ path: path.join(evidence, name + '.jpg'), type: 'jpeg', quality: 84 });
}

async function holdModule(page) {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/src/components/ChatView.tsx*', async route => { await gate; await route.continue(); });
  await page.reload({ waitUntil: 'commit' });
  await page.locator('.home-variants').waitFor();
  return release;
}

async function openFromHome(page) {
  await navigation(page).getByRole('button', { name: 'Coach', exact: true }).click();
  await page.locator('.view-skeleton-chat').waitFor();
}

async function inspectCard(card) {
  const shape = await card.evaluate(element => {
    const style = getComputedStyle(element);
    const title = element.querySelector('.chat-proactive-title');
    const period = element.querySelector('.chat-proactive-observation');
    const action = element.querySelector('.chat-proactive-action');
    const evidence = element.querySelector('.chat-proactive-evidence > summary');
    const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
    const context = canvas.getContext('2d');
    function brightness(color) {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map(value => {
        const channel = value / 255;
        return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
      });
      return .2126 * r + .7152 * g + .0722 * b;
    }
    function contrast(text, background) {
      const colors = [brightness(getComputedStyle(text).color), brightness(background)].sort((a, b) => a - b);
      return (colors[1] + .05) / (colors[0] + .05);
    }
    return {
      radii: [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius],
      edges: [style.borderLeftWidth, style.borderLeftColor, style.borderRightColor],
      contrast: [contrast(title, style.backgroundColor), contrast(period, style.backgroundColor),
        contrast(action, getComputedStyle(action).backgroundColor)].map(value => Number(value.toFixed(2))),
      controls: [action, evidence].map(control => {
        const rect = control.getBoundingClientRect();
        return [rect.width, rect.height];
      }),
      overflow: [element, element.closest('.assistant-view'), document.documentElement]
        .some(node => node.scrollWidth - node.clientWidth > 1),
    };
  });
  assert.deepEqual(shape.radii, ['28px', '28px', '28px', '28px']);
  assert.equal(shape.edges[0], '1px');
  assert.equal(shape.edges[1], shape.edges[2]);
  assert.ok(shape.contrast.every(value => value >= 4.5), JSON.stringify(shape.contrast));
  assert.ok(shape.controls.every(([width, height]) => width >= 44 && height >= 44));
  assert.equal(shape.overflow, false);
  const disclosure = card.locator('.chat-proactive-evidence > summary');
  await disclosure.focus();
  await disclosure.press('Enter');
  assert.equal(await card.locator('.chat-proactive-evidence').getAttribute('open'), '');
  assert.ok(await card.locator('.chat-proactive-evidence ul li').first().isVisible());
  await disclosure.press('Enter');
  assert.equal(await card.locator('.chat-proactive-evidence').getAttribute('open'), null);
  return shape;
}

async function initial(browser, width, theme) {
  const mobile = width < 768;
  const review = width === 1440 && theme === 'dark';
  const recordVideo = capture && !before && review ? { dir: evidence, size: { width: 960, height: 600 } } : undefined;
  const { page, context, errors } = await open(browser, width, theme, theme, undefined,
    { isMobile: mobile, hasTouch: mobile, recordVideo });
  const video = page.video();
  try {
    const releaseModule = await holdModule(page);
    await page.evaluate(() => {
      const qa = window.__homeQA;
      qa.goalsGate = new Promise(resolve => { qa.finishCoachGoals = resolve; });
      const profile = qa.store.activeProfile;
      const day = profile.records[qa.today];
      const sample = day.workouts[0];
      qa.setProfile({ records: { ...profile.records, [qa.today]: { ...day, workouts: [
        ...day.workouts, { ...sample, id: 'opening-synthetic-1', time: '08:20' },
        { ...sample, id: 'opening-synthetic-2', time: '17:10' },
      ] } } });
    });
    await page.evaluate(() => {
      window.coachOpeningFrames = [];
      window.sampleCoachOpening = true;
      function read() {
        if (!window.sampleCoachOpening) return;
        const element = document.querySelector('.assistant-view > .chat-composer .chat-composer-frame');
        if (element) window.coachOpeningFrames.push(element.getBoundingClientRect().top);
        requestAnimationFrame(read);
      }
      requestAnimationFrame(read);
    });
    await openFromHome(page);
    const lazy = await geometry(page);
    const welcomePlate = page.locator('.coach-placeholder-welcome > div');
    const lazyPlate = !before && !mobile ? await welcomePlate.boundingBox() : null;
    await screenshot(page, !before && review && !refreshLoading ? '03-escritorio-skeleton' : null);
    if (video) await page.waitForTimeout(500);

    releaseModule();
    await waitForGoals(page);
    await frames(page);
    const pending = await geometry(page);
    const pendingPlate = await page.locator('.chat-empty .chat-proactive').boundingBox();
    await screenshot(page, review ? before ? '01-antes-pendiente' : '04-escritorio-pendiente' : null);
    if (video) await page.waitForTimeout(700);
    await page.evaluate(() => window.__homeQA.finishCoachGoals());
    const card = readyCard(page);
    await card.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await frames(page);
    const ready = await geometry(page);
    const readyPlate = await card.boundingBox();
    const sampled = await page.evaluate(() => { window.sampleCoachOpening = false; return window.coachOpeningFrames; });
    const title = await card.locator('.chat-proactive-title').innerText();
    assert.match(title, /5 entrenamientos registrados/i);
    const shot = width === 1440 ? (theme === 'dark' ? '05-escritorio-oscuro' : '06-escritorio-claro')
      : width === 375 ? (theme === 'dark' ? '07-movil-oscuro' : '08-movil-claro') : null;
    if (!refreshLoading) await screenshot(page, before ? (review ? '02-antes-bienvenida' : null) : shot);
    if (!before) {
      unchanged(pending, lazy);
      unchanged(ready, lazy);
      assert.ok(sampled.length > 2 && sampled.every(top => Math.abs(top - ready.top) <= 1),
        'The first and later frames should keep the same composer position: ' + JSON.stringify([...new Set(sampled)]));
      if (mobile) assert.ok(ready.gap < 12);
      else assert.ok(ready.gap >= 40);
    }
    if (video) await page.waitForTimeout(1000);
    const shape = !before ? await inspectCard(card) : undefined;
    assert.deepEqual(errors, []);
    const plates = [lazyPlate, pendingPlate, readyPlate].map(box => box ? { y: box.y, height: box.height, width: box.width } : null);
    console.log(JSON.stringify({ width, theme, lazy, pending, ready, plates, firstFrames: [...new Set(sampled)], title, shape }));
  } finally {
    await context.close();
    if (video) {
      await video.saveAs(path.join(evidence, 'apertura-escritorio.webm'));
      await video.delete();
    }
  }
}

async function preserveDraft(browser, theme) {
  const { page, context, errors } = await open(browser, 1440, theme, theme);
  try {
    await page.evaluate(() => {
      const qa = window.__homeQA;
      qa.goalsGate = new Promise(resolve => { qa.finishCoachGoals = resolve; });
    });
    await go(page, 'Coach');
    await waitForGoals(page);
    const draft = 'Consulta breve de prueba';
    await input(page).fill(draft);
    const image = await page.evaluate(() => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 12, height: 12 });
      const context = canvas.getContext('2d');
      context.fillStyle = '#fb9953';
      context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await page.locator('.chat-composer input[type="file"]').setInputFiles({
      name: 'muestra.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64'),
    });
    const photo = page.getByAltText('Foto de comida adjunta');
    await photo.waitFor();
    await input(page).evaluate(editor => {
      window.coachEditor = editor;
      editor.focus({ preventScroll: true });
      editor.setSelectionRange(3, 9, 'forward');
    });
    const imageSource = await photo.getAttribute('src');
    await page.evaluate(() => window.__homeQA.finishCoachGoals());
    await readyCard(page).waitFor();
    assert.equal(await photo.getAttribute('src'), imageSource);
    assert.equal(await input(page).inputValue(), draft);
    assert.deepEqual(await input(page).evaluate(editor => ({
      sameNode: editor === window.coachEditor,
      focused: editor === document.activeElement,
      selection: [editor.selectionStart, editor.selectionEnd],
    })), { sameNode: true, focused: true, selection: [3, 9] });
    await page.getByRole('button', { name: 'Quitar foto' }).click();
    await frames(page);
    const welcome = await geometry(page);

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await frames(page);
    const transition = await page.locator('.assistant-view > .chat-composer').evaluate(footer => ({
      properties: getComputedStyle(footer).transitionProperty,
      duration: getComputedStyle(footer).transitionDuration,
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    }));
    await page.evaluate(() => {
      window.__homeQA.nextAI = {
        reply: Array.from({ length: 32 }, (_, i) => `Párrafo sintético ${i} para comprobar la lectura en la conversación al volver desde Inicio.`).join('\n\n'),
        actions: [], presentation: 'none',
      };
      const composer = document.querySelector('.assistant-view > .chat-composer');
      const footer = composer.querySelector('.chat-composer-frame');
      const editor = composer.querySelector('textarea');
      window.coachDockFrames = [];
      window.coachDockTransition = null;
      composer.addEventListener('transitionend', event => {
        if (event.target === composer && /margin-(block-end|bottom)/.test(event.propertyName)) {
          window.coachDockTransition = { property: event.propertyName, seconds: event.elapsedTime };
        }
      });
      editor.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        const record = () => {
          window.coachDockFrames.push(footer.getBoundingClientRect().bottom);
          if (!window.coachDockTransition && window.coachDockFrames.length < 30) requestAnimationFrame(record);
        };
        requestAnimationFrame(record);
      }, { once: true, capture: true });
    });
    await holdResponse(page);
    await input(page).press('Enter');
    await page.waitForFunction(() => !!window.__homeQA.releaseResponse);
    await page.waitForFunction(() => !!window.coachDockTransition);
    assert.ok(await input(page).evaluate(editor => editor === window.coachEditor && editor === document.activeElement),
      'Sending from the keyboard should keep the same focused textarea');
    const docked = await geometry(page);
    const motion = await page.evaluate(() => ({ frames: window.coachDockFrames, end: window.coachDockTransition }));
    assert.ok(!transition.reduced && motion.end.seconds > 0);
    assert.ok(docked.bottom - welcome.bottom > 120 && docked.gap < 12, JSON.stringify({ welcome, docked, motion }));
    await page.evaluate(() => window.__homeQA.releaseResponse());
    await page.getByText('Párrafo sintético 31 para comprobar la lectura', { exact: false }).waitFor();
    await page.locator('.chat-messages').evaluate(reader => { reader.scrollTop = 220; });
    await frames(page);
    await go(page, 'Inicio');
    await go(page, 'Coach');
    assert.equal(await page.locator('.chat-messages').evaluate(reader => reader.scrollTop), 220);
    unchanged(await geometry(page), docked);

    const release = await holdModule(page);
    await openFromHome(page);
    const activeSkeleton = await geometry(page);
    assert.ok(activeSkeleton.gap < 12);
    release();
    await input(page).waitFor();
    const active = await geometry(page);
    assert.ok(active.gap < 12);
    assert.ok(await page.locator('.chat-messages').evaluate(reader => reader.scrollTop > 220));
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ draft: true, retainedPhoto: true, selection: [3, 9], docked, motion,
      restoredReading: 220, activeSkeleton, active, theme }));
  } finally {
    await context.close();
  }
}

try {
  if (capture) await mkdir(evidence, { recursive: true });
  const flowOnly = process.argv.includes('--flow');
  const cases = process.argv.includes('--reproduce') || refreshLoading ? [[1440, 'dark']]
    : process.argv.includes('--mobile') ? [[375, 'dark'], [375, 'light']]
      : [[1440, 'dark'], [1440, 'light'], [375, 'dark'], [375, 'light']];
  if (!flowOnly) for (const [width, theme] of cases) await initial(browser, width, theme);
  if (!before && !process.argv.includes('--reproduce') && !refreshLoading && !process.argv.includes('--mobile')) await preserveDraft(browser, 'dark');
} finally {
  await browser.close();
}
