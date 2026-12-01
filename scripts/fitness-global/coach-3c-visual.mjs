import assert from 'node:assert/strict';
import path from 'node:path';
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { before, go, open, repo, start } from './browser.mjs';

const study = process.argv.includes('--study');
const extended = process.argv.includes('--extended');
const video = process.argv.includes('--video');
const root = path.join(repo,'docs/evidence/liquid-glass-coach-3c');
const phase = before ? 'antes' : 'despues';
const target = path.join(root, study ? 'estudio' : phase);
const area = page => page.getByRole('region',{name:'Propuesta de registros para revisar'});
const choose = (host,name) => host.getByRole('button',{name,exact:true});
const editor = page => page.getByRole('textbox',{name:'Mensaje para Coach'});
const receipt = page => page.locator('.chat-message-receipt').last();
const meal = {type:'add_meal',estimated:true,payload:{name:'Bowl de arroz y garbanzos',type:'Almuerzo',calories:490,time:'13:15',details:'Con tomate asado y limón.'}};
const sport = {type:'add_workout',estimated:true,payload:{activity:'Fútbol cinco',duration:55,calories:385,time:'18:30',details:'Partido con el equipo.'}};
const label = 'Sumá el bowl de arroz y garbanzos de mi almuerzo.';
const wait = duration => new Promise(done=>setTimeout(done,duration));
const frames = page => page.evaluate(async()=>{await document.fonts.ready;await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));});
const alternatives = {
  a: `
    .assistant-view .chat-confirmation{border:1px solid var(--fit-rule);border-radius:var(--shape-card);background:var(--fit-surface);box-shadow:none}
    .assistant-view .chat-proposal-heading,.assistant-view .chat-proposal-item{background:none;border:0;border-radius:0}
    .assistant-view .chat-proposal-heading h3{font:600 .9rem/1.25 system-ui,sans-serif}
    .assistant-view .chat-proposal-item{border-block:1px solid var(--fit-rule);padding-block:.7rem}
    .assistant-view .chat-proposal-name{font-size:clamp(1.4rem,4vw,1.8rem);line-height:1.1}
    .assistant-view .chat-proposal-metrics{align-items:end;gap:1.6rem}
    .assistant-view .chat-proposal-metrics div:first-child dd{font:700 2.6rem/1 'Barlow Condensed',sans-serif;letter-spacing:-.03em}
    .assistant-view .chat-proposal-metrics dd span{font:600 .85rem/1 system-ui,sans-serif}
  `,
  b: `
    .assistant-view .chat-confirmation{background:var(--fit-surface);border:1px solid var(--glass-nav-rim);border-radius:var(--shape-surface);box-shadow:0 2px 5px var(--glass-nav-contact)}
    .assistant-view .chat-proposal-item{background:var(--fit-page);border-radius:var(--shape-control);padding:.8rem}
    .assistant-view .chat-proposal-actions{border-radius:var(--shape-card);background:linear-gradient(var(--glass-nav-reflection),transparent 12px),var(--fit-soft);border:1px solid var(--glass-nav-rim);box-shadow:inset 0 1px var(--glass-nav-glint);padding:4px}
    .assistant-view .chat-proposal-actions button{border-radius:var(--shape-capsule);box-shadow:inset 0 1px var(--glass-nav-glint),0 2px 3px var(--glass-nav-contact)}
  `,
  c: `
    .assistant-view .chat-confirmation{border-radius:var(--shape-card);border:1px solid var(--fit-rule);background:var(--fit-surface);padding:0;gap:0;overflow:hidden}
    .assistant-view .chat-proposal-heading{display:grid;grid-template-columns:1fr auto;gap:.25rem;background:var(--fit-soft);padding:.65rem .9rem;border-bottom:1px solid var(--fit-rule)}
    .assistant-view .chat-proposal-heading h3{grid-row:2;grid-column:1/-1;font-size:1rem}
    .assistant-view .chat-proposal-item{border:0;border-radius:0;padding:.9rem;background:transparent}
    .assistant-view .chat-proposal-name{font-size:1.4rem}
    .assistant-view .chat-proposal-footnote{padding:0 .9rem .5rem}
    .assistant-view .chat-proposal-actions{background:var(--fit-soft);border-top:1px solid var(--fit-rule);padding:.45rem}
    .assistant-view .chat-proposal-actions button{border-radius:var(--shape-control)}
  `,
};

async function seed(page) {
  await page.evaluate(()=>{
    const qa=window.__homeQA;
    const key='calori:assistant:messages:'+qa.store.user.id+':';
    localStorage.setItem(key+'2026-11-12',JSON.stringify([
      {id:'ayer-user',role:'user',text:'¿Qué entrenamiento aparece en mis registros?'},
      {id:'ayer-reply',role:'bot',text:'Ayer registraste fútbol. Podés revisar los detalles en el día correspondiente.'}]));
    // Only the isolated writer waits; the pending button still calls the product handler.
    const update=qa.store.updateRecord.bind(qa.store);
    qa.store={...qa.store,updateRecord:async(...args)=>{
      if(qa.holdVisualWrite) await new Promise(done=>{qa.releaseVisualWrite=done;});
      return update(...args);
    }};
    qa.notify();
  });
  await go(page,'Coach');
  await page.locator('.chat-proactive').first().waitFor();
}

async function ask(page,actions,summary=label,photo=false){
  await page.evaluate(actions=>{
    const q=window.__homeQA;
    q.nextAI={reply:'Preparé los datos para que los revises.',presentation:'none',
      actions:actions.map(a=>({...a,payload:{...a.payload,dateStr:q.today}}))};
  },actions);
  await editor(page).fill(summary);
  if(photo){
    const data=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=160;c.height=120;const g=c.getContext('2d');
      g.fillStyle='#b88859';g.fillRect(0,0,160,120);
      for(const [x,y,r,fill] of [[80,60,54,'#fff4de'],[80,60,44,'#dcc39b'],[60,60,25,'#f9e4ae'],[99,53,15,'#699454'],[91,74,12,'#ba5a3f']]){
        g.fillStyle=fill;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
      }
      return c.toDataURL('image/png').split(',')[1];
    });
    await page.locator('input[type=file][aria-label="Elegir foto de galería"]').setInputFiles({name:'bowl-fixture.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
    await page.getByRole('img',{name:'Foto de comida adjunta'}).waitFor();
  }
  await choose(page,'Enviar mensaje').click();
  await area(page).waitFor();
  if(!before){
    await frames(page);
    assert.equal(await area(page).evaluate(el=>el.classList.contains('chat-record-proposal') && getComputedStyle(el).borderTopLeftRadius),'28px');
  }
}
async function position(page,el){
  await el.evaluate(node=>{
    const reader=node.closest('.chat-messages'); if(!reader)return;
    const rect=node.getBoundingClientRect();
    const y=rect.top-reader.getBoundingClientRect().top;
    // Frame compact receipts with the preceding review and error message in view.
    const inset=node.closest('.chat-message-receipt') ? Math.max(7,reader.clientHeight-rect.height-10) : 7;
    reader.scrollTop+=y-inset;
  });
  await frames(page);
}
async function shot(page,prefix,name,el=area(page)){
  if(!before && await area(page).count()) {
    assert.equal(await area(page).evaluate(node=>node.matches('.chat-record-proposal') && getComputedStyle(node).borderTopLeftRadius),'28px');
  }
  if(video){await wait(620);return;}
  await position(page,el);
  if(study) {
    for(const [variant,content] of Object.entries(alternatives)){
      const sheet=await page.addStyleTag({content});
      await position(page,el);
      await page.screenshot({path:path.join(target,prefix+'-'+name+'-'+variant+'.jpg'),quality:87,animations:'disabled'});
      await sheet.evaluate(node=>node.remove());
    }
  }else {
    await page.screenshot({path:path.join(target,prefix+'-'+name+'.jpg'),quality:87,animations:'disabled'});
  }
}
async function flow(page,prefix){
  if(video){await editor(page).fill(label);await wait(650);}
  await ask(page,[meal]);
  await shot(page,prefix,'comida');
  await choose(area(page),'Editar').click();
  const name=area(page).getByLabel('Nombre de la comida',{exact:false}).first();
  if(video){
    await name.fill('');
    await name.pressSequentially('Bowl de arroz integral y garbanzos',{delay:45});
    await wait(420);
  }else await name.fill('Bowl de arroz integral y garbanzos');
  await area(page).getByLabel('Calorías (kcal)').fill('525');
  await shot(page,prefix,'edicion');
  if(study)return;
  if(!before){
    await choose(area(page),'Revisar cambios').click();
    assert.match(await area(page).innerText(),/525/);
    await shot(page,prefix,'revisada');
  }
  await page.evaluate(()=>{window.__homeQA.holdVisualWrite=true;});
  await choose(area(page),'Confirmar').click();
  await page.waitForFunction(()=>!!window.__homeQA.releaseVisualWrite);
  assert.equal(await receipt(page).count(),0);
  await shot(page,prefix,'procesando');
  await page.evaluate(()=>window.__homeQA.releaseVisualWrite());
  await receipt(page).waitFor();
  await shot(page,prefix,'recibo',receipt(page));
  const record=await page.evaluate(()=>window.__homeQA.writes.filter(w=>w.status==='confirmed').at(-1).record.meals.at(-1));
  assert.equal(record.name,'Bowl de arroz integral y garbanzos');assert.equal(record.calories,525);
  const view=receipt(page).getByRole('button',{name:/Ver registro/}).first();
  if(!before){
    await view.click();
    const detail=receipt(page).locator('.chat-record-detail').last();
    await detail.waitFor();
    assert.match(await detail.innerText(),/Bowl de arroz integral y garbanzos/);
    await shot(page,prefix,'ver-registro',detail);
  }else assert.equal(await view.count(),0);
}
async function dismiss(page){
  await choose(area(page),'Cancelar').click();
  await area(page).waitFor({state:'hidden'});
}
async function additional(page,prefix){
  await ask(page,[sport],'Anotá mi partido de fútbol cinco.');
  await shot(page,prefix,'entrenamiento');
  await dismiss(page);
  const discarded=page.getByText('Registro cancelado.',{exact:true}).last();
  await discarded.waitFor();
  await shot(page,prefix,'descartada',discarded);

  const longName='Ensalada tibia de lentejas, calabaza asada, arroz integral y semillas de girasol';
  await ask(page,[{...meal,payload:{...meal.payload,name:longName}}],'Anotá mi ensalada de lentejas con calabaza.');
  await shot(page,prefix,'nombre-largo');
  await dismiss(page);
  const partial={...meal,estimated:false,payload:{...meal.payload,name:'Tostadas de centeno',details:undefined}};
  await ask(page,[partial],'Sumá tostadas de centeno a mi almuerzo.');
  await shot(page,prefix,'parcial');
  await dismiss(page);

  await ask(page,[meal],'Revisá la foto de mi bowl.',true);
  const photoCall=await page.evaluate(()=>window.__homeQA.aiCalls.at(-1));
  assert.ok(photoCall.attachment?.kind==='image');
  if(!before) await area(page).getByRole('img',{name:'Foto de la consulta'}).waitFor();
  await shot(page,prefix,'consulta-con-foto');
  await dismiss(page);
  await ask(page,[meal,sport],'Anotá mi almuerzo y el partido de hoy.');
  await shot(page,prefix,'multiple');
  await dismiss(page);

  await ask(page,[meal]);
  await page.evaluate(()=>{window.__homeQA.failed=true;});
  await choose(area(page),'Confirmar').click();
  await page.waitForFunction(()=>window.__homeQA.writes.at(-1)?.status==='failed');
  const error=page.getByText(/Fallo sintético de QA/).last();
  await error.waitFor();
  await shot(page,prefix,'error',error);
  assert.equal(await receipt(page).count(),0);
  await page.evaluate(()=>{window.__homeQA.failed=false;});
  await choose(area(page),'Confirmar').click();
  await receipt(page).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.__homeQA.writes.map(w=>w.status)),['failed','confirmed']);
  await shot(page,prefix,'reintento',receipt(page));
  if(!before){
    const view=receipt(page).getByRole('button',{name:/Ver registro/});
    await view.click();
    const detail=receipt(page).locator('.chat-record-detail');
    await detail.waitFor();
    assert.match(await detail.innerText(),/Bowl de arroz y garbanzos/);
    await view.click();
    await detail.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>window.__homeQA.writes.length),2);
  }
  await choose(page,'Historial').click();
  await page.locator('.chat-history-picker select').selectOption('2026-11-12');
  await choose(page,'Volver a hoy').waitFor();
  assert.equal(await editor(page).count(),0);
  await shot(page,prefix,'historica',page.locator('.chat-message-bot').last());
  await choose(page,'Volver a hoy').click();
  await ask(page,[sport],'Sumá el ejercicio de hoy.');
  await page.locator('.chat-messages').evaluate(reader=>{reader.scrollTop=reader.scrollHeight/3;});
  await frames(page);
  await page.screenshot({path:path.join(target,prefix+'-lectura.jpg'),quality:87,animations:'disabled'});
  // Keep the reference's validation toast out of unrelated comparison frames.
  await dismiss(page);
  await invalidValue(page,prefix);
}

async function invalidValue(page,prefix){
  await ask(page,[{...meal,estimated:false,payload:{...meal.payload,name:'Tostadas de centeno',details:undefined}}],'Revisá estas tostadas de centeno.');
  await choose(area(page),'Editar').click();
  await area(page).getByLabel('Calorías (kcal)').fill('0');
  const previousWrites=await page.evaluate(()=>window.__homeQA.writes.length);
  const confirm=choose(area(page),'Confirmar');
  if(await confirm.isEnabled()) await confirm.click();
  assert.equal(await page.evaluate(()=>window.__homeQA.writes.length),previousWrites);
  await shot(page,prefix,'invalida',area(page).getByLabel('Calorías (kcal)'));
  if(!before){
    await area(page).getByRole('alert').first().waitFor();
    const invalid=area(page).getByLabel('Calorías (kcal)');
    assert.ok(await invalid.evaluate(field=>field===document.activeElement && field.getAttribute('aria-invalid')==='true'));
    assert.equal(await page.locator('[data-rht-toaster] [role="status"]').filter({visible:true}).count(),0);
    await choose(area(page),'Cancelar').click({timeout:3000});
    await area(page).waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>window.__homeQA.writes.length),previousWrites);
  }
}

async function saveFilm(pageVideo,prefix,seconds){
  const engines=process.env.PLAYWRIGHT_BROWSERS_PATH||path.resolve(repo,'../qa-tools/browsers');
  const bundle=(await readdir(engines)).find(dir=>/^ffmpeg-\d+$/.test(dir));
  const ff=path.join(engines,bundle,process.platform==='win32'?'ffmpeg-win64.exe':process.platform==='darwin'?'ffmpeg-mac':'ffmpeg-linux');
  const raw=await pageVideo.path();
  const out=path.join(path.dirname(raw),phase+'-'+prefix+'.webm');
  execFileSync(ff,['-hide_banner','-loglevel','error','-y','-sseof','-'+seconds.toFixed(2),'-i',raw,'-an','-c:v','libvpx','-deadline','realtime','-cpu-used','8','-threads','1','-b:v','850k',out]);
  await copyFile(out,path.join(target,prefix+'-recorrido.webm'));
  await pageVideo.delete();
}

await mkdir(target,{recursive:true});
const browser=await start();
try{
  for(const [width,theme] of [[375,'light'],[375,'dark'],[1440,'light'],[1440,'dark']]){
    const prefix=width+'-'+theme;
    const options=video?{recordVideo:{dir:path.resolve(repo,'../coach3c-film'),size:{width:Math.min(width,960),height:width===375?812:600}}}:{};
    const {context,page,errors}=await open(browser,width,'system',theme,undefined,options);
    let film,elapsed;
    try{
      assert.equal(await page.evaluate(()=>window.__homeQA.phase),'liquid-glass-coach-3c-'+(before?'before':'after'));
      await seed(page);
      if(video){await page.emulateMedia({reducedMotion:'no-preference'});film=page.video();}
      const begin=performance.now();
      if(process.argv.includes('--invalid')) await invalidValue(page,prefix);
      else if(extended) await additional(page,prefix);
      else {
        await flow(page,prefix);
        // Check recovery after the successful receipt is already present.
        if(!before && !study && !video) await invalidValue(page,prefix);
      }
      elapsed=(performance.now()-begin)/1000+.2;
      assert.deepEqual(errors,[]);
      assert.equal(await page.evaluate(()=>window.__homeQA.externalRequests),0);
      console.log(phase,prefix,study?'alternativas':video?'video':extended?'casos':'recorrido');
    }finally{await context.close();}
    if(video)await saveFilm(film,prefix,elapsed);
  }
}finally{await browser.close();}
