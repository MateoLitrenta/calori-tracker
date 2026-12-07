// Record an unretimed walkthrough of Calori's local synthetic fixture.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const [label, origin, directory] = process.argv.slice(2);
assert.ok(['antes', 'despues'].includes(label));
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(directory);
await mkdir(directory,{recursive:true});
const { chromium } = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE))) : await import('playwright');
const viewport={width:1420,height:730};
const browser=await chromium.launch({channel:process.env.QA_BROWSER_CHANNEL||'chrome',headless:true});
const context=await browser.newContext({viewport,recordVideo:{dir:directory,size:viewport},locale:'es-AR',
  timezoneId:'America/Argentina/Buenos_Aires',reducedMotion:'no-preference',serviceWorkers:'block'});
try {
  // Grant GPU rendering to the local fixture while blocking any external requests.
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const page=await context.newPage();
  page.setDefaultTimeout(16000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const video=page.video();
  const captureUrl=origin+'/__comparison';
  await page.route(captureUrl,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Calori · Comparativa</title>'}));
  await page.goto(captureUrl);
  await page.setContent(`
    <style>body{margin:0;background:#161d19;color:#f1eee6;font:600 16px system-ui}header{height:44px;display:flex;align-items:center;justify-content:space-between;padding:0 12px}
    main{display:grid;grid-template-columns:1000px 390px;justify-content:center;gap:12px}
    iframe{width:100%;height:680px;border:0;border-radius:8px;background:#f6f5ef}#pointer{position:fixed;display:none;z-index:9999;pointer-events:none;
    width:12px;height:12px;border:2px solid white;border-radius:50%;box-shadow:0 0 0 1px #1b241f;background:#fff4;transform:translate(-50%,-50%)}</style>
    <header><strong>${label==='antes'?'Antes':'Después'} · PR #124</strong><span id="caption">Escritorio · Móvil</span></header>
    <main><iframe title="Escritorio" src="${origin}/qa?controls=0&theme=light&reset=1"></iframe>
    <iframe title="Móvil" src="${origin}/qa?controls=0&theme=light&reset=1"></iframe></main><span id="pointer"></span>`);
  const desktop=page.frameLocator('iframe[title="Escritorio"]');
  const mobile=page.frameLocator('iframe[title="Móvil"]');
  for(const frame of [desktop,mobile]) {
    await frame.locator('.home-variants:not(.view-skeleton)').waitFor();
    await frame.locator('html').evaluate(()=>document.fonts.ready);
  }
  const caption=text=>page.locator('#caption').evaluate((el,text)=>{el.textContent=text;},text);
  async function point(x,y) {
    await page.locator('#pointer').evaluate((el,point)=>{el.style.cssText=`display:block;left:${point.x}px;top:${point.y}px`;},{x,y});
    await page.mouse.move(x,y);
  }
  async function center(locator) {
    await locator.scrollIntoViewIfNeeded();
    const box=await locator.boundingBox();
    assert.ok(box);
    return {x:box.x+box.width/2,y:box.y+box.height/2};
  }
  async function click(locator) {
    const {x,y}=await center(locator);
    await point(x,y);
    await page.mouse.click(x,y);
  }
  async function drag(from,to,cancel) {
    const a=await center(from), b=await center(to);
    if(cancel) {
      await point(a.x,a.y);
      const cdp=await context.newCDPSession(page);
      const touch=(type,point)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:point?[point]:[]});
      try{
        await touch('touchStart',a);
        for(let i=1;i<=7;i++) {
          await touch('touchMove',{x:a.x+(b.x-a.x)*i/7,y:a.y+(b.y-a.y)*i/7});
          await page.waitForTimeout(19);
        }
        await touch('touchCancel');
      } finally {await cdp.detach();}
      return;
    }
    await point(a.x,a.y);
    await page.mouse.down();
    try {
      for(let i=1;i<=12;i++) {
        await point(a.x+(b.x-a.x)*i/12,a.y+(b.y-a.y)*i/12);
        await page.waitForTimeout(18);
      }
    } finally { await page.mouse.up(); }
  }
  const nav=(frame,name)=>frame.getByRole('navigation').getByRole('button',{name,exact:true});
  const option=(frame,selector,n)=>frame.locator(selector).getByRole('radio').nth(n);
  const pause=ms=>page.waitForTimeout(ms);
  await pause(400);
  const go=(frame,name)=>click(nav(frame,name));
  await caption('Escritorio · Período en tema claro');
  await go(desktop,'Datos');
  await click(option(desktop,'.charts-period',1));
  await pause(230);
  await click(option(desktop,'.charts-period',0));
  await pause(420);
  await caption('Escritorio · Perfil y Apariencia');
  await go(desktop,'Perfil');
  await pause(500);
  await click(option(desktop,'.profile-theme-control',2));
  await pause(550);
  await click(option(desktop,'.profile-theme-control',1));
  await pause(420);
  await click(option(desktop,'.profile-theme-control',2));
  await pause(500);
  assert.equal(await desktop.locator('html').evaluate(e=>e.classList.contains('dark')),true);
  await caption('Escritorio · Semana, Mes, Año y regreso');
  await go(desktop,'Datos');
  const chart=n=>option(desktop,'.charts-period',n);
  for (const n of [1,2,1,0]) {await click(chart(n)); await pause(120);}
  await pause(500);
  await drag(chart(0),chart(2),false);
  await pause(550);
  await click(chart(0));
  await pause(420);
  assert.equal(await chart(0).getAttribute('aria-checked'),'true');
  await caption('Escritorio · Actividad y selector de período');
  await go(desktop,'Inicio');
  const activity=n=>option(desktop,'.ah-view-switch',n);
  for(const n of [0,2,1]){await click(activity(n));await pause(150);}
  await pause(450);
  await caption('Móvil · Pulsaciones y cambio de destino');
  for(const name of ['Coach','Datos','Perfil','Inicio']){
    await go(mobile,name);
    await pause(180);
  }
  await pause(480);
  await caption('Móvil · Arrastre y cancelación');
  await drag(nav(mobile,'Inicio'),nav(mobile,'Datos'),false);
  await pause(500);
  assert.equal(await nav(mobile,'Datos').getAttribute('aria-current'),'page');
  await drag(nav(mobile,'Datos'),nav(mobile,'Inicio'),true);
  await pause(450);
  assert.equal(await nav(mobile,'Datos').getAttribute('aria-current'),'page');
  await caption('Móvil · Apariencia oscura y regreso a Inicio');
  await go(mobile,'Perfil');
  await click(option(mobile,'.profile-theme-control',2));
  await pause(500);
  assert.equal(await mobile.locator('html').evaluate(e=>e.classList.contains('dark')),true);
  await go(mobile,'Inicio');
  await pause(400);
  await caption('Móvil · Arrastre en oscuro y regreso');
  await drag(nav(mobile,'Inicio'),nav(mobile,'Datos'),false);
  await pause(440);
  assert.equal(await nav(mobile,'Datos').getAttribute('aria-current'),'page');
  await go(mobile,'Inicio');
  await pause(700);
  assert.equal(await nav(mobile,'Inicio').getAttribute('aria-current'),'page');
  assert.deepEqual(errors,[]);
  await page.close();
  await video.saveAs(resolve(directory,label+'.webm'));
  const raw=await video.path();
  if (raw!==resolve(directory,label+'.webm')) await video.delete();
} finally {
  await context.close();
  await browser.close();
}
