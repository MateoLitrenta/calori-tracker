// Run against the standalone loopback lab only. Chrome uses ephemeral contexts.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const {chromium}=createRequire(import.meta.url)(process.env.ONB_PLAYWRIGHT||'playwright-core');
const out=process.env.ONB_EVIDENCE;
const origin='http://127.0.0.1:5188';
const lab=origin+'/onb-lab.html?preview=1';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const errors=[],screens=[];
async function open(width,height,flags=''){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'});
  page.setDefaultTimeout(45000);
  // Chromium animates the internal progress value even in reduced motion.
  // Freeze only that transition in the snapshot context on every navigation.
  if(out)await page.addInitScript(()=>{
    document.addEventListener('DOMContentLoaded',()=>{
      const style=document.createElement('style');
      style.textContent='progress::-webkit-progress-value { transition: none !important }';
      document.head.append(style);
    },{once:true});
  });
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,160));});
  await page.route('**/*',route=>{
    if(new URL(route.request().url()).origin!==origin||route.request().method()!=='GET'){
      errors.push('Unexpected network access');return route.abort();
    }
    return route.continue();
  });
  await page.goto(lab+flags,{waitUntil:'domcontentloaded'});
  return page;
}
// Resize the same form, including the cases on both sides of the breakpoints.
// Reflow at 200% on a 1280 x 960 display leaves 640 x 480 CSS pixels.
const sizes=[[320,568],[375,667],[390,844],[430,932],[568,320],[600,720],[640,480],
  [667,375],[720,600],[768,1024],[820,1180],[844,390],[900,600],[1024,768],
  [1024,500],[1280,600],[1366,768],[1440,900],[1920,1080],[2560,1440]];
const problems=new Set();
let measurements=0;
async function checkSizes(p, name, width, height){
  for(const [w,h] of sizes){
    await p.setViewportSize({width:w,height:h});
    const issues=await p.evaluate(()=>{
      const list=[];
      const nodes=document.querySelectorAll('body,main,section,aside,footer,.onb-plans-body,button,.ob-intro,.ob-stage-scene,.ob-brand,.ob-calendar,.ob-review,.ob-options');
      for(const node of nodes){
        const rect=node.getBoundingClientRect();
        if(!rect.width)continue;
        if(node.scrollWidth>node.clientWidth+2)list.push('overflow '+node.className);
        if(node.matches('main,footer,.ob-stage,.ob-stage-scene')&&node.scrollHeight>node.clientHeight+2&&
          !['auto','scroll'].includes(getComputedStyle(node).overflowY))list.push('clipped '+node.className);
        if(node.matches('footer,button')&&(rect.x< -1||rect.right>innerWidth+1))list.push('off edge '+node.className);
        if(node.matches('footer')&&(rect.y< -1||rect.bottom>innerHeight+1))list.push('off bottom '+node.className);
        if(node.matches('button')&&!node.innerText.trim()&&!node.getAttribute('aria-label'))list.push('missing label '+node.className);
      }
      return list;
    });
    measurements++;
    for(const issue of issues)problems.add(name+' '+w+'x'+h+' '+issue);
  }
  await p.setViewportSize({width,height});
}
async function journey(device,width,height,plan,flags='',record=true){
  const p=await open(width,height,flags);
  const by=id=>p.getByTestId(id);
  const click=id=>by(id).click();
  const screen=s=>p.locator('[data-screen="'+s+'"]').waitFor();
  const snap=async(name,extra=true)=>{
    if(process.env.ONB_MATRIX==='1'&&['escritorio','ingles'].includes(device))await checkSizes(p,name,width,height);
    if(!record||!out)return;
    await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));});
    const capture=async suffix=>{
      const file=device+'/'+name+suffix+'.png';
      await p.screenshot({path:path.join(out,file)});
      screens.push(file);
    };
    const overflow=await p.evaluate(()=>[...document.querySelectorAll('body,main,section,.onb-plans-body,footer')].filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>x.className));
    assert.deepEqual(overflow,[],device+' '+name+' horizontal overflow '+overflow);
    const scroller=p.locator('.ob-shell>section,.onb-plans-body').first();
    const canScroll=extra&&await scroller.count();
    if(canScroll)await scroller.evaluate(e=>{e.scrollTop=0;});
    await capture('');
    if(canScroll){
      const count=await scroller.evaluate(e=>Math.min(6,Math.ceil((e.scrollHeight-e.clientHeight-5)/(e.clientHeight*.9))));
      for(let i=1;i<=count;i++){
        await scroller.evaluate((e,n)=>{e.scrollTop=n*e.clientHeight*.9;},i);
        await capture('-'+(i+1));
      }
      await scroller.evaluate(e=>{e.scrollTop=0;});
    }
  };
  const next=async to=>{await click('next');await screen(to);};
  const choose=async(...ids)=>{for(const id of ids)await click(id);};
  const measure=by('measure').first();
  try{
    await screen('welcome');await snap('01-bienvenida');
    await p.locator('.ob-login').click();await by('login').waitFor();await snap('02-login');
    await click('login');await by('home').waitFor();assert.match(await by('home').innerText(),/Alex/);
    await p.reload();await screen('welcome');
    await next('goal');await click('goal-lose');await snap('03-objetivo');
    await next('personal');await by('name').fill('Valen');
    // Model the native VisualViewport signal, independently of the CSS layout viewport.
    await p.evaluate(()=>document.documentElement.style.setProperty('--native-viewport-height','430px'));
    const cta=await by('next').boundingBox();
    assert.ok(cta.y>=0&&cta.y+cta.height<=430,'CTA stays above keyboard');
    await p.evaluate(()=>document.documentElement.style.removeProperty('--native-viewport-height'));
    await click('sex-Femenino');await snap('04-personal');
    await next('birth');
    for(const [id,v] of [['year','1995'],['month','2'],['day','31']])await by(id).selectOption(v);
    assert.ok(await by('next').isDisabled());
    await by('day').selectOption('18');await snap('05-fecha');
    await next('height');await p.reload();await screen('height');
    await click('back');await screen('birth');assert.equal(await by('year').inputValue(),'1995');
    await next('height');
    await p.getByRole('button',{name:'ft / in'}).click();
    await measure.fill('5');assert.ok(await by('next').isDisabled());
    await by('measure').last().fill('7');await p.getByRole('button',{name:'cm'}).click();
    assert.equal(await measure.inputValue(),'170');await measure.fill('170');
    await p.getByRole('button',{name:'ft / in'}).click();
    assert.equal(await measure.inputValue(),'5');assert.equal(await by('measure').last().inputValue(),'7');
    await snap('06-altura-ft');
    await p.getByRole('button',{name:'cm'}).click();
    assert.equal(await measure.inputValue(),'170');await snap('06-altura');
    await next('weight');await measure.fill('70.3');
    await p.locator('[role=slider]').press('ArrowRight');
    assert.equal((await measure.inputValue()).replace(',','.'),'70.4');
    await p.getByRole('button',{name:'lb',exact:true}).click();
    assert.equal((await measure.inputValue()).replace(',','.'),'155.2');
    await snap('07-peso-lb');await p.getByRole('button',{name:'kg',exact:true}).click();await snap('07-peso');
    await next('target');await measure.fill('80');assert.ok(await by('next').isDisabled());
    await measure.fill('66');await snap('08-meta');
    await next('activity');await click('activity-light');await snap('09-actividad');
    await next('frequency');await click('frequency-regular');await snap('10-frecuencia');
    await next('sports');await choose('sports-gym','sports-running');await snap('11-deportes');
    await next('diet');await choose('diet-mediterranean','extras-quick');await snap('12-alimentacion');
    await next('barriers');await choose('barriers-consistency','barriers-time');await snap('13-dificultades');
    await next('pace');await click('pace-steady');await snap('14-ritmo');
    await next('coach');await choose('coach-motivate','coach-progress');await snap('15-coach');
    if(record&&out){
      // Freeze just the browser clock to photograph the real, one-frame transition.
      const time=Date.now();
      await p.clock.install({time:new Date(time)});
      await p.clock.pauseAt(new Date(time+1000));
      await by('next').evaluate(el=>el.click());
      await screen('prepare');await snap('16-preparacion',false);
      await p.clock.resume();
    }else await click('next');
    await screen('summary');await snap('17-resumen');
    assert.match(await p.locator('.ob-review').innerText(),/Valen/);
    await p.locator('.ob-review button').first().click();await screen('goal');
    await click('goal-maintain');await next('summary');
    assert.doesNotMatch(await p.locator('.ob-review').innerText(),/66 kg/);
    await snap('17-mantenimiento');
    await p.locator('.ob-review button').first().click();await screen('goal');
    await click('goal-lose');await next('target');assert.ok(await by('next').isDisabled());
    await measure.fill('66');await next('summary');
    await next('reminders');await snap('18-recordatorios');
    await click(plan==='ultra'?'remind':'later');await screen('account');
    assert.ok(await by('next').isDisabled());await click('consent');await snap('19-cuenta');
    await click('next');await by('signup').waitFor();await snap('20-correo');
    await click('disconnect');await by('retry').waitFor();await snap('21-sin-conexion');
    await choose('retry','signup');await by('confirm').waitFor();await p.reload();await by('confirm').waitFor();await snap('22-confirmar');
    assert.ok(await p.evaluate(async()=>{
      const r=indexedDB.open('calori-registration-v1');
      await new Promise(resolve=>{r.onsuccess=resolve;});
      const v=r.result.transaction('draft').objectStore('draft').get('current');
      await new Promise(resolve=>{v.onsuccess=resolve;});
      r.result.close();
      return v.result.key.extractable===false&&v.result.payload instanceof ArrayBuffer&&!JSON.stringify(v.result).includes('Valen');
    }));
    await click('confirm');await by('annual').waitFor();
    const wide=await by('choose-free').isVisible();
    assert.equal(await p.locator('input').count(),0);
    await click('monthly');await snap('23-planes-mensual');
    await click('annual');if(!wide)await click('ultra');await snap('24-planes-anual');
    await click('compare');await snap('25-comparar');
    const preview=async id=>{
      await click('back');
      if(wide)await click('choose-'+id);
      else await choose(id,'paid');
    };
    await preview('pro');await snap('26-pro');
    await preview('ultra');await snap('27-ultra');
    if(plan==='free'){
      if(wide)await choose('back','choose-free');
      else await click('free');
    }else if(plan==='pro'){await preview('pro');await click('simulate');}
    else await click('simulate');
    await by('home').waitFor();assert.equal(await by('home').getAttribute('data-plan'),plan);
    assert.match(await by('home').innerText(),/Valen/);await snap('28-inicio-'+plan);
    await click('meal');assert.ok(await by('meal').isDisabled());await snap('29-registro');
    await p.reload();await screen('welcome');
    console.log('PASS',device,plan);
  }catch(e){
    console.error(device,(await p.locator('body').innerText()).slice(0,250),errors);
    throw e;
  }finally{await p.close();}
}
async function keyboardAndZoom(){
  const p=await open(1280,960);
  try {
    const cdp=await p.context().newCDPSession(p);
    const next=p.getByTestId('next');
    await next.focus();
    await p.keyboard.press('Enter');
    await p.getByTestId('goal-lose').waitFor();
    assert.equal(await p.evaluate(()=>document.activeElement?.tagName),'H1');
    await p.keyboard.press('Tab');
    await p.keyboard.press('Space');
    const goal=p.getByTestId('goal-lose');
    assert.equal(await goal.getAttribute('aria-pressed'),'true');
    await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:2});
    assert.equal(await p.evaluate(()=>visualViewport.scale),2);
    await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
    for(const scale of [1.25,1.5,2]){
      await cdp.send('Emulation.setDeviceMetricsOverride',{
        width:Math.round(1280/scale),height:Math.round(960/scale),
        deviceScaleFactor:scale,mobile:false
      });
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.equal(await goal.getAttribute('aria-pressed'),'true');
      await next.focus();
      assert.ok(await next.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
    }
    await p.keyboard.press('Enter');
    await p.getByTestId('name').waitFor();
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    console.log('PASS keyboard, 2x visual zoom and 125/150/200% equivalent layout');
  }finally{await p.close();}
}

async function labControls(){
  const outer=await open(1280,800);
  try{
    await outer.goto(origin+'/onb-lab.html');
    const preview=outer.frameLocator('iframe');
    const selector=outer.locator('select');
    await preview.getByTestId('next').click();
    const goal=preview.getByTestId('goal-habits');
    await goal.click();
    for(const w of [320,375,390,430,768,820,1024,1280,1366,1440,1920,2560]){
      await selector.selectOption(String(w));
      await outer.waitForFunction(v=>document.querySelector('iframe').contentWindow.innerWidth===v,w);
    }
    await outer.getByTestId('lab-window').click();
    await outer.waitForFunction(()=>document.querySelector('iframe').clientHeight===innerHeight);
    assert.equal(await goal.getAttribute('aria-pressed'),'true');
    await goal.focus();
    await outer.keyboard.press('Escape');
    await selector.waitFor();
    assert.equal(await goal.getAttribute('aria-pressed'),'true');
    console.log('PASS lab dimensions, full window, Escape and retained answers');
  }finally{await outer.close();}
}
async function variants(){
  for(const outcome of ['close','failure','cancel']){
    const p=await open(320,568,'&plans=1&lang=en&theme=dark');
    const hit=id=>p.getByTestId(id).click();
    await hit('paid');
    await p.setViewportSize({width:667,height:340});
    await hit(outcome);
    const home=p.getByTestId('home');
    await home.waitFor();assert.equal(await home.getAttribute('data-plan'),'free');
    if(outcome!=='close')assert.ok(await home.getByRole('status').isVisible());
    await p.close();
    console.log('PASS',outcome,'→ free');
  }
}
try{
  if(out)await mkdir(out,{recursive:true});
  await journey('movil',390,844,'free');
  await journey('tablet',768,1024,'free');
  await journey('escritorio',1440,900,'free');
  await journey('compacto',320,568,'pro','&theme=dark&lang=en',false);
  await journey('ingles',430,850,'ultra','&theme=dark&lang=en');
  await variants();
  await keyboardAndZoom();
  await labControls();
  assert.deepEqual(errors,[]);
  if(measurements)console.log('Checked',measurements,'viewport / screen combinations');
  assert.deepEqual([...problems],[]);
  if(out)await writeFile(path.join(out,'index.html'),`<!doctype html><html lang="es"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width"><title>CALORI · ONB.1A</title>
  <style>body{font:16px system-ui;background:#f3f4f0;color:#191917;margin:4vw}section{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,310px),1fr));gap:26px}img{width:100%;border-radius:14px}a{color:inherit;text-decoration:none}h2{margin-top:48px}p{margin:0 0 12px}</style>
  <h1>CALORI · ONB.1A</h1><p>Laboratorio local con datos ficticios. Abrí una captura para verla a tamaño real.</p>`+
    ['movil','tablet','escritorio','ingles'].map((d,i)=>'<h2>'+['Móvil · 390 × 844','Tablet · 768 × 1024','Escritorio · 1440 × 900','English · 430 × 850'][i]+'</h2><section>'+
      screens.filter(s=>s.startsWith(d+'/')).map(s=>'<a href="'+s+'"><p>'+path.basename(s,'.png').replaceAll('-',' ')+'</p><img loading="lazy" src="'+s+'" alt="'+path.basename(s,'.png')+'"></a>').join('')+'</section>').join('')+'</html>');
  console.log('PASS',screens.length,'screenshots. No third-party traffic or JS errors.');
}finally{await browser.close();}
