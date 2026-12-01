import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { before, go, open, repo, start } from './browser.mjs';
import { settle } from './liquid-glass-home-2c-flows.mjs';
import { contrast } from './liquid-glass-home-2c-contrast.mjs';

const webkit = process.argv.includes('--webkit'), engine = webkit ? 'webkit' : 'chrome';
const playwright = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(playwright))).webkit.launch() : await start();
const folder = path.join(repo, 'docs/evidence/liquid-glass-coach-3c');
const report = { engine, version: browser.version(), matrix: [], contrast: [], preferences: [], windowErrors: [] };
const frames = [[320,568],[375,812],[390,844],[430,932],[768,1024],[1024,768],[1440,900]];
const proposal = '.chat-confirmation', receipt = '.chat-message-receipt';
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };
const controls = 'button, input:not([type=hidden]), select, textarea, a[href], summary';
const targets = 'h3,h4,dt,dd,span,p,label,button,input,select,textarea,strong,time,summary';

async function resizeText(page, enlarged) {
  await page.locator('.assistant-view').evaluate((root, double) => {
    for (const el of root.querySelectorAll('[data-qa-font]')) {
      if (el.dataset.qaFont) el.style.fontSize = el.dataset.qaFont;
      else el.style.removeProperty('font-size');
      delete el.dataset.qaFont;
    }
    if (!double) return;
    const elements = [...root.querySelectorAll('*')].filter(el => el instanceof HTMLElement);
    const sizes = elements.map(el => parseFloat(getComputedStyle(el).fontSize));
    elements.forEach((el, i) => {
      el.dataset.qaFont = el.style.fontSize;
      el.style.fontSize = sizes[i] * 2 + 'px';
    });
  }, enlarged);
  await settle(page);
}

async function rows(page, state, selector, theme) {
  for (const [width,height] of frames) {
    await page.setViewportSize({width,height});
    for (const text of [100,200]) {
      await resizeText(page,text === 200);
      const metric = await page.locator(selector).last().evaluate((card, controls) => {
        const reader = card.closest('.chat-messages');
        const footer = document.querySelector('.chat-composer');
        const nav = document.querySelector('.bottom-nav-track');
        const rect = el => el.getBoundingClientRect();
        const buttons = [...card.querySelectorAll(controls)].filter(el => el.getClientRects().length && rect(el).width > 0 && getComputedStyle(el).visibility !== 'hidden');
        const name = el => el.getAttribute('aria-label') || el.labels?.[0]?.textContent.trim() || el.textContent.trim();
        const small = [], clipped = [], overlaps = [];
        const r = rect(reader);
        for (const [i, el] of buttons.entries()) {
          const b = rect(el);
          if (Math.min(b.width,b.height) < 43.99) small.push(name(el));
          if (b.left < r.left - 1 || b.right > r.right + 1 || (el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 1)) clipped.push(name(el));
          for (const other of buttons.slice(i+1)) {
            const q = rect(other);
            if (Math.min(q.right,b.right)-Math.max(q.left,b.left)>1 && Math.min(q.bottom,b.bottom)-Math.max(q.top,b.top)>1) overlaps.push([name(el),name(other)]);
          }
        }
        const bounds = rect(card), gap = nav?.getClientRects().length ? rect(nav).top-rect(footer).bottom : innerHeight - rect(footer).bottom;
        const uncontained = [...card.querySelectorAll('h3,h4,p,dt,dd,span,strong,time')].filter(el => el.getClientRects().length && el.clientWidth &&
          !el.closest('.sr-only, [aria-hidden=true]') && el.scrollWidth > el.clientWidth + 1).map(el=>el.className || el.tagName);
        const recordProposal = card.matches('.chat-record-proposal');
        const radius = parseFloat(getComputedStyle(card).borderTopLeftRadius);
        const scrolledAncestors = [];
        for(let el=reader.parentElement; el; el=el.parentElement) {
          if (Math.abs(el.scrollTop)>1) scrolledAncestors.push([el.classList[0]||el.tagName,Math.round(el.scrollTop)]);
        }
        return { reader:reader.clientHeight, cardHeight:Math.round(bounds.height), recordProposal, radius, buttons:buttons.length, gap:Math.round(gap),
          scrolledAncestors, overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth,reader.scrollWidth-reader.clientWidth),
          small, clipped, overlaps, uncontained };
      },controls);
      report.matrix.push({theme, width, text, state, ...metric});
      if (width===320 && text===200) console.log(theme,state,'lector',metric.reader,'pie',metric.gap,'ancestros',metric.scrolledAncestors);
      if (!before && selector===proposal) check(metric.recordProposal && metric.radius===28,'Radio de propuesta '+JSON.stringify(metric));
      check(!metric.small.length && !metric.clipped.length && !metric.overlaps.length && !metric.uncontained.length &&
        !metric.overflow && metric.gap>=-1 && metric.reader>0, JSON.stringify({theme,width,text,state,...metric}));
    }
  }
  await resizeText(page,false);
}

async function currentContrast(page, selector, theme, state) {
  const card = page.locator(selector).last();
  const measured = new Set();
  for (const element of [card.locator('h4, .chat-save-status, input').first(),card.locator('button').last()]) {
    if (!await element.count()) continue;
    await element.evaluate(el=>{
      const reader=el.closest('.chat-messages');
      const box=el.getBoundingClientRect(), frame=reader.getBoundingClientRect();
      // Only the transcript is scrollable by the user. scrollIntoView can also
      // scroll overflow:hidden ancestors and move the whole Coach in the fixture.
      reader.scrollTop+=box.top+box.height/2-frame.top-frame.height/2;
    });
    await settle(page);
    const position = await page.locator('.chat-messages').evaluate(el=>el.scrollTop);
    if (!measured.has(position)) {
      const result = await contrast(page,card,state+' '+theme,true,{targets,scope:selector});
      report.contrast.push(result);
      check(!result.violations.length,JSON.stringify(result));
    }
    measured.add(position);
  }
}

async function checkPreferences(page, context, theme) {
  const css = () => page.locator('.chat-proposal-confirm').evaluate(el => {
    const cs = getComputedStyle(el);
    return { motion:matchMedia('(prefers-reduced-motion: reduce)').matches, contrast:matchMedia('(prefers-contrast: more)').matches,
      transparency:matchMedia('(prefers-reduced-transparency: reduce)').matches,
      recognizesTransparency:['reduce','no-preference'].some(v=>matchMedia('(prefers-reduced-transparency: '+v+')').matches),
      transition:cs.transitionDuration, image:cs.backgroundImage, filter:cs.backdropFilter || cs.webkitBackdropFilter || 'none' };
  });
  await page.emulateMedia({contrast:'more',reducedMotion:'reduce'});
  const high = await css();
  assert.ok(high.motion && high.contrast);
  check(!high.transition.split(',').some(v=>parseFloat(v)>0),'reduced motion '+JSON.stringify(high));
  await currentContrast(page,proposal,theme,'alto contraste');
  await page.emulateMedia({contrast:'no-preference',reducedMotion:'reduce'});
  let transparency;
  if (!webkit) {
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setEmulatedMedia',{features:[
      {name:'prefers-reduced-transparency',value:'reduce'},{name:'prefers-reduced-motion',value:'reduce'},{name:'prefers-color-scheme',value:theme},
    ]});
    transparency = await css();
    assert.ok(transparency.transparency);
    check(transparency.filter==='none','reduced transparency '+JSON.stringify(transparency));
    await currentContrast(page,proposal,theme,'transparencia reducida');
    await session.detach();
  }
  report.preferences.push({theme,high,transparency});
}

async function run(theme) {
  const {context,page,errors} = await open(browser,375,theme,theme);
  try {
    await page.evaluate(()=>{
      const q=window.__homeQA;
      window.addEventListener('error',event=>(q.geometryErrors??=[]).push({message:event.message,width:innerWidth}));
      const history=Array.from({length:12},(_,i)=>({id:'p-'+i,role:i%2?'bot':'user',
        text:i%2?'Respuesta sintética para revisar en contexto. '.repeat(18):'Quiero revisar mis registros.'}));
      localStorage.setItem('calori:assistant:messages:'+q.store.user.id+':'+q.today,JSON.stringify(history));
      q.nextAI={reply:'Podés revisar los dos registros.',actions:[
        {type:'add_meal',estimated:true,payload:{dateStr:q.today,time:'13:00',type:'Almuerzo',calories:482,
          name:'Arroz integral con calabaza asada, lentejas y verduras de estación',details:'Porción de prueba.'}},
        {type:'add_workout',estimated:true,payload:{dateStr:q.today,time:'17:00',activity:'Carrera continua',duration:24,
          distance:4.2,pace:'5:43',calories:266,details:'Parque de prueba.'}}]};
    });
    await go(page,'Coach');
    await page.getByRole('textbox',{name:'Mensaje para Coach'}).fill('Prepará mis registros de prueba.');
    await page.locator('.chat-send').click();
    await page.locator(proposal).waitFor();
    await rows(page,'propuesta',proposal,theme);
    await currentContrast(page,proposal,theme,'propuesta');
    await checkPreferences(page,context,theme);
    await page.locator(proposal).getByRole('button',{name:'Editar',exact:true}).click();
    await rows(page,'edición',proposal,theme);
    await currentContrast(page,proposal,theme,'edición');
    await page.locator('.chat-proposal-confirm').click();
    await page.locator(receipt).waitFor();
    await rows(page,'recibo',receipt,theme);
    await currentContrast(page,receipt,theme,'recibo');
    if (!before) {
      const link = page.locator(receipt).getByRole('button',{name:/Ver registro/}).first();
      await link.click();
      assert.equal(await link.getAttribute('aria-expanded'),'true');
      await rows(page,'detalle abierto',receipt,theme);
      await currentContrast(page,receipt,theme,'detalle abierto');
    }
    const stats=await page.evaluate(()=>[window.__homeQA.writes.length,window.__homeQA.externalRequests]);
    assert.deepEqual(stats,[1,0]);
    const windowErrors=await page.evaluate(()=>window.__homeQA.geometryErrors || []);
    report.windowErrors.push(...windowErrors.map(e=>({theme,...e})));
    if(!before) check(!windowErrors.length,theme+' window.error '+JSON.stringify(windowErrors));
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
}

try {
  for (const theme of ['light','dark']) await run(theme);
  await mkdir(folder,{recursive:true});
  await writeFile(path.join(folder,'matriz-'+engine+(before?'-base':'')+'.json'),JSON.stringify({...report,failures})+'\n');
  console.log(engine,report.matrix.length,'medidas;',failures.length,'hallazgos',failures.slice(0,5));
  if (!before) assert.deepEqual(failures,[]);
} finally {await browser.close();}
