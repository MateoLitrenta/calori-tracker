import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { before, go, open, repo, start } from './browser.mjs';
import { contrast } from './liquid-glass-home-2c-contrast.mjs';
import { settle } from './liquid-glass-home-2c-flows.mjs';
import { installMicrophone } from './coach-3b-microphone.mjs';
import { observeCoachErrors } from './coach-3c-qa-errors.mjs';

const webkit = process.argv.includes('--webkit');
const engine = webkit ? 'webkit' : 'chrome';
const modulePath = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(modulePath))).webkit.launch() : await start();
const folder = path.join(repo, 'docs/evidence', process.argv.includes('--coach-3c') ? 'liquid-glass-coach-3c' : 'liquid-glass-coach-3b');
const report = { engine, version: browser.version(), matrix: [], contrast: [], preferences: [] };
const frames = [[320,568], [375,812], [390,844], [430,932], [768,1024], [1024,768], [1440,900]];
const targets = 'textarea, button, summary, [role="status"]';
const widthOnly = Number(process.argv.find(a => a.startsWith('--width='))?.split('=')[1]);
const toolsOnly = process.argv.includes('--tools');
const reflowOnly = process.argv.includes('--reflow');
const problems = [];

function seed(length) {
  const q = window.__homeQA;
  const messages = Array.from({ length }, (_, i) => ({
    id: 'compositor-' + i, role: i % 2 ? 'bot' : 'user',
    text: i % 2 ? 'Datos de prueba disponibles para leer. '.repeat(18) : 'Quiero revisar mis registros.',
  }));
  localStorage.setItem('calori:assistant:messages:' + q.store.user.id + ':' + q.today, JSON.stringify(messages));
}

// Double fixed pixel copy too, independently of the CSS viewport and safe area.
async function resizeText(page, enlarged) {
  await page.locator('.assistant-view').evaluate((view, double) => {
    for (const el of view.querySelectorAll('[data-test-doubled]')) {
      el.style.removeProperty('font-size');
      delete el.dataset.testDoubled;
    }
    if (!double) return;
    const elements = [...view.querySelectorAll('*')].filter(el => el instanceof HTMLElement);
    const sizes = elements.map(el => parseFloat(getComputedStyle(el).fontSize));
    elements.forEach((el, i) => {
      el.style.fontSize = sizes[i] * 2 + 'px';
      el.dataset.testDoubled = 'true';
    });
  }, enlarged);
  await settle(page);
}

async function measure(page, width, theme, text, turns, state) {
  const metric = await page.locator('.chat-composer').evaluate(footer => {
    const view = footer.closest('.assistant-view');
    const reader = view.querySelector('.chat-messages');
    const editor = footer.querySelector('textarea');
    const rect = n => n.getBoundingClientRect();
    const controls = [...footer.querySelectorAll('button, summary, textarea')].filter(n =>
      n.getClientRects().length && rect(n).height && getComputedStyle(n).visibility !== 'hidden' &&
      (!n.closest('details:not([open])') || n.tagName === 'SUMMARY'));
    const small = [], overlaps = [], clipped = [];
    const visibleBox = n => {
      const b=rect(n), list=n.closest('.chat-suggestion-list');
      if (!list) return b;
      const r=rect(list);
      return {left:Math.max(r.left,b.left),right:Math.min(r.right,b.right),top:Math.max(r.top,b.top),bottom:Math.min(r.bottom,b.bottom)};
    };
    for (const [i, n] of controls.entries()) {
      const b = rect(n), name = n.getAttribute('aria-label') || n.textContent.trim();
      const visible = visibleBox(n);
      if (Math.min(b.height,b.width) < 43.99) small.push(name);
      if (b.left < -1 || b.right > innerWidth + 1 || visible.bottom > innerHeight + 1 ||
        n !== editor && n.scrollWidth > n.clientWidth + 1) clipped.push(name);
      for (const other of controls.slice(i + 1)) {
        const r = visibleBox(other);
        if (Math.min(visible.right,r.right) - Math.max(visible.left,r.left) > 1 &&
            Math.min(visible.bottom,r.bottom) - Math.max(visible.top,r.top) > 1) overlaps.push(name);
      }
    }
    const nav = document.querySelector('.app-bottom-nav .bottom-nav-track');
    const edge = nav?.getClientRects().length ? rect(nav).top : innerHeight;
    return {
      reader: reader.clientHeight, footer: Math.round(rect(footer).height),
      editor: [Math.round(rect(editor).width), Math.round(rect(editor).height)],
      internalScroll: editor.scrollHeight - editor.clientHeight,
      horizontalOverflow: Math.max(0, document.documentElement.scrollWidth - innerWidth,
        footer.scrollWidth - footer.clientWidth, reader.scrollWidth - reader.clientWidth),
      gapToNavigation: Math.round(edge - rect(footer).bottom),
      small, overlaps, clipped,
    };
  });
  if (!before) {
    const label = [engine, width, theme, text, turns, JSON.stringify(metric)].join(' ');
    if (metric.reader <= 0 || metric.horizontalOverflow > 1 || metric.gapToNavigation < -1) problems.push(label);
    assert.deepEqual([metric.small,metric.overlaps,metric.clipped], [[],[],[]], label);
    if (turns === 18) assert.ok(metric.internalScroll > 0, label);
    else if (!state) assert.ok(metric.internalScroll <= 1, 'Una primera línea legible: ' + label);
  }
  if (state) console.log(engine,theme,state, 'lector',metric.reader,'campo',metric.editor,'scroll interno',metric.internalScroll);
  report.matrix.push({ width, theme, text, turns, ...(state && {state}), ...metric });
}

async function toolStates(theme) {
  const {page,context,errors} = await open(browser,320,theme,theme,undefined,{isMobile:true,hasTouch:true});
  try {
    if(process.argv.includes('--coach-3c')) await page.evaluate(observeCoachErrors);
    await page.evaluate(seed,2);
    await installMicrophone(page);
    await go(page,'Coach');
    await page.locator('.chat-proactive[data-insight-kind]').waitFor();
    const editor = page.locator('.chat-textarea');
    const inspect = async state => {
      if(process.argv.includes('--coach-3c')) await page.evaluate(s=>{window.coachQAStep=s},state);
      await resizeText(page,true);
      await measure(page,320,theme,200,2,state);
      const controls = page.locator('.chat-composer');
      report.contrast.push(await contrast(page, controls, '320/200 ' + theme + ' ' + state,
        before, {targets, scope: '.chat-composer'}));
    };
    const suggestions = page.locator('.chat-composer-suggestions');
    await suggestions.locator('summary').tap();
    const choices = suggestions.locator('button');
    assert.ok(await choices.count()>0);
    await inspect('sugerencias');
    for (const choice of await choices.all()) {
      await choice.scrollIntoViewIfNeeded();
      const hit = await choice.evaluate(el=>{
        const box=el.getBoundingClientRect(),clip=el.parentElement.getBoundingClientRect();
        const top=Math.max(clip.top,box.top),bottom=Math.min(clip.bottom,box.bottom);
        return bottom>top && el.contains(document.elementFromPoint(box.x+box.width/2,(top+bottom)/2));
      });
      if (!before) assert.ok(hit,'Debe poder explorarse cada pregunta al 200 %');
    }
    await suggestions.locator('summary').tap();
    const png = await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=c.height=32;
      c.getContext('2d').fillRect(0,0,32,32);
      return c.toDataURL('image/png').split(',')[1];
    });
    await page.locator('.chat-composer input[type=file]').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await page.getByAltText('Foto de comida adjunta').waitFor();
    const longDraft='Texto con más de una línea.\n'.repeat(15);
    await editor.fill(longDraft);
    await inspect('foto y texto');
    await page.getByRole('button',{name:'Quitar foto'}).tap();
    await page.getByRole('button',{name:'Iniciar dictado por voz'}).tap();
    await page.locator('.chat-finish-dictation').waitFor();
    await inspect('grabando');
    await page.locator('.chat-recording-bar').getByRole('button',{name:'Cancelar'}).tap();
    assert.equal(await editor.inputValue(),longDraft);
    assert.deepEqual(await page.evaluate(()=>[window.__homeQA.aiCalls.length,window.__homeQA.writes.length,window.__homeQA.externalRequests]),[0,0,0]);
    checkBrowserErrors(errors);
    if(process.argv.includes('--coach-3c')) {
      (report.windowErrors??=[]).push(...await page.evaluate(()=>window.coachQAErrors));
      assert.deepEqual(report.windowErrors,[],'window.error en las herramientas del compositor');
    }
  } finally { await context.close(); }
}

async function preferences(page, context, theme) {
  const read = () => page.evaluate(() => {
    const surface = document.querySelector('.chat-composer-frame') || document.querySelector('.chat-composer-form');
    const css = getComputedStyle(surface);
    return {
      motion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      contrast: matchMedia('(prefers-contrast: more)').matches,
      transparency: matchMedia('(prefers-reduced-transparency: reduce)').matches,
      transparencyRecognized: ['reduce','no-preference'].some(x => matchMedia('(prefers-reduced-transparency: ' + x + ')').matches),
      image: css.backgroundImage, filter: css.backdropFilter || css.webkitBackdropFilter || 'none',
      transition: getComputedStyle(document.querySelector('.chat-send')).transitionDuration,
    };
  });
  const samples = async name => report.contrast.push(await contrast(page, page.locator('.chat-composer'),
    theme + ' ' + name, before, { targets, scope: '.chat-composer' }));
  await page.emulateMedia({ contrast: 'more', reducedMotion: 'reduce' });
  const high = await read();
  assert.ok(high.contrast && high.motion);
  if (!before) assert.deepEqual([high.filter, high.image, high.transition], ['none','none','0s']);
  await samples('contraste elevado');
  await page.emulateMedia({ contrast: 'no-preference', reducedMotion:'reduce' });
  let reduced;
  if (!webkit) {
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setEmulatedMedia', { features: [
      { name:'prefers-reduced-transparency', value:'reduce' }, { name:'prefers-reduced-motion', value:'reduce' },
      { name:'prefers-color-scheme', value:theme },
    ] });
    reduced = await read();
    assert.ok(reduced.transparency);
    if (!before) assert.deepEqual([reduced.filter,reduced.image], ['none','none']);
    await samples('transparencia reducida');
    await session.detach();
  }
  report.preferences.push({ theme, high, reduced });
}

async function run(theme, turns) {
  const { page, context, errors } = await open(browser,375,theme,theme);
  try {
    assert.equal(await page.evaluate(() => window.__homeQA.phase), 'liquid-glass-coach-3b-' + (before ? 'before' : 'after'));
    if (turns) await page.evaluate(seed, turns);
    await go(page, 'Coach');
    await page.locator('.chat-proactive[data-insight-kind]').waitFor();
    assert.equal(await page.locator('.chat-message').count(), turns);
    const editor = page.getByRole('textbox', { name: 'Mensaje para Coach' });
    const draft = turns === 18 ? 'Borrador de prueba con varias líneas.\n'.repeat(24) : turns ? 'Mi consulta' : '';
    if (draft) await editor.fill(draft);
    for (const [width,height] of frames.filter(([w]) => !widthOnly || widthOnly === w)) {
      await resizeText(page, false);
      await page.setViewportSize({ width, height });
      for (const text of [100,200]) {
        await resizeText(page, text === 200);
        await measure(page, width, theme, text, turns);
        if (text === 100 && [375,1440].includes(width)) {
          report.contrast.push(await contrast(page, page.locator('.chat-composer'), [width,theme,turns].join(' '),
            before, {targets, scope: '.chat-composer'}));
        }
        assert.equal(await editor.inputValue(), draft);
      }
    }
    if (turns === 2) {
      await resizeText(page, false);
      await preferences(page, context, theme);
    }
    assert.deepEqual(await page.evaluate(() => {
      const q = window.__homeQA;
      return [q.aiCalls.length, q.writes.length, q.goalWrites.length, q.profileWrites.length, q.externalRequests];
    }), [0,0,0,0,0]);
    checkBrowserErrors(errors);
    console.log(engine, theme, turns, 'compositor verificado');
  } finally { await context.close(); }
}

function checkBrowserErrors(errors) {
  const observerNotice = 'ResizeObserver loop completed with undelivered notifications.';
  const notices = errors.filter(message => webkit && message === observerNotice);
  if (notices.length) report.resizeNotifications = (report.resizeNotifications || 0) + notices.length;
  assert.deepEqual(errors.filter(message => !(webkit && message === observerNotice)),[]);
}

async function checkReflow() {
  const {page,context,errors} = await open(browser,375,'system','light');
  try {
    await page.evaluate(()=>{
      window.reflowQA={stage:'inicio',notifications:[],requests:0};
      window.addEventListener('error', event=>{
        if (/ResizeObserver/i.test(event.message)) window.reflowQA.notifications.push({stage:window.reflowQA.stage,message:event.message});
      },true);
    });
    await page.evaluate(seed,18);
    await go(page,'Coach');
    const field=page.locator('.chat-textarea'), reader=page.locator('.chat-messages');
    await reader.evaluate(el=>{el.scrollTop=160;});
    const steps=[];
    const step=async (name,action)=>{
      await page.evaluate(name=>{window.reflowQA.stage=name;},name);
      await action();
      await settle(page);
      await settle(page);
      const data=await field.evaluate(el=>({
        width:innerWidth,height:Math.round(el.getBoundingClientRect().height),
        focus:el===document.activeElement,reader:document.querySelector('.chat-messages').scrollTop,
        notices:window.reflowQA.notifications.length,
      }));
      steps.push({name,...data});
      if (data.notices) console.log(engine,name,'notificaciones',data.notices);
    };
    await step('escribir',async()=>{
      await field.focus();
      await page.keyboard.type('Consulta sintetica con varias palabras para cambiar la altura del compositor.',{delay:15});
      await page.keyboard.press('Shift+Enter');
      await page.keyboard.type('Otra linea.',{delay:15});
    });
    const draft=await field.inputValue();
    await field.evaluate(el=>el.setSelectionRange(6,12));
    for(const width of [320,768,1024,375]) await step('ancho '+width,async()=>{
      await page.setViewportSize({width,height:width>375?768:812});
    });
    await step('texto 200 %',()=>resizeText(page,true));
    await step('texto 100 %',()=>resizeText(page,false));
    await step('desenfocar',()=>page.locator('.chat-audio-button').focus());
    await step('reenfocar',()=>field.focus());
    assert.deepEqual(await field.evaluate(el=>[el.value,el.selectionStart,el.selectionEnd]),[draft,6,12]);
    await step('volver desde Datos',async()=>{await go(page,'Datos');await go(page,'Coach');});
    assert.equal(await field.inputValue(),draft);
    assert.ok(Math.abs((await reader.evaluate(n=>n.scrollTop))-160)<=2);
    await page.evaluate(()=>{
      const local=window.fetch.bind(window);
      window.fetch=(input,init)=>{
        const url=new URL(typeof input==='string'?input:input.url,location.href);
        if(url.origin===location.origin && url.pathname==='/api/ai/chat') {
          window.reflowQA.requests++;
          if(window.reflowQA.requests===1) return Promise.reject(new TypeError('Synthetic connection lost'));
        }
        return local(input,init);
      };
    });
    await step('rechazo',async()=>{
      await page.locator('button.chat-send').click();
      await page.locator('.chat-message-bot').filter({hasText:'No pudimos conectar'}).waitFor();
    });
    assert.equal(await field.inputValue(),draft);
    await step('reintento',async()=>{
      await page.locator('button.chat-send').click();
      await page.getByText('Respuesta sintética de QA',{exact:true}).waitFor();
    });
    assert.equal(await field.inputValue(),'');
    const outcome=await page.evaluate(()=>({
      notifications:window.reflowQA.notifications,attempts:window.reflowQA.requests,
      completed:window.__homeQA.aiCalls.length,writes:window.__homeQA.writes.length,external:window.__homeQA.externalRequests,
    }));
    assert.deepEqual([outcome.attempts,outcome.completed,outcome.writes,outcome.external],[2,1,0,0]);
    report.reflow={steps,...outcome,pageNotices:errors.filter(m=>/ResizeObserver/i.test(m))};
    assert.deepEqual(errors.filter(m=>!/ResizeObserver/i.test(m)),[]);
    assert.deepEqual([...outcome.notifications,...report.reflow.pageNotices],[],engine+' reflow');
    console.log(engine,JSON.stringify(outcome));
  } finally {await context.close();}
}

try {
  if(reflowOnly) await checkReflow();
  else for (const theme of ['light','dark']) {
    if (toolsOnly) await toolStates(theme);
    else for (const turns of [0,2,18]) await run(theme, turns);
  }
  assert.deepEqual(problems,[]);
  if (!widthOnly) {
    await mkdir(folder, { recursive:true });
    const kind=reflowOnly?'reflow-':toolsOnly?'controles-':'matriz-';
    await writeFile(path.join(folder,kind + engine + (before ? '-base' : '') + '.json'), JSON.stringify(report) + '\n');
  }
  console.log(reflowOnly ? report.reflow.steps.length : report.matrix.length, 'estados medidos');
} finally { await browser.close(); }
