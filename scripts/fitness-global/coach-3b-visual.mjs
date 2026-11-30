import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { before, go, holdResponse, open, repo, start } from './browser.mjs';
import { installMicrophone } from './coach-3b-microphone.mjs';

const study = process.argv.includes('--study');
const recording = process.argv.includes('--video');
const extras = process.argv.includes('--extra');
const threads = process.argv.includes('--threads');
const phase = before ? 'antes' : 'despues';
const root = path.join(repo, 'docs/evidence/liquid-glass-coach-3b');
const target = path.join(root, study ? 'estudio' : phase);
const message = '¿Qué puedo revisar de mis comidas de hoy?';
const draft = 'Quiero revisar mi almuerzo';
const btn = (page, name) => page.getByRole('button', { name, exact: true });
const input = page => page.getByRole('textbox', { name: 'Mensaje para Coach' });
const record = page => btn(page, 'Iniciar dictado por voz');
const recordingBar = page => page.locator('.chat-recording-bar');
const photo = page => page.getByRole('img', { name:'Foto de comida adjunta' });
const cancel = page => recordingBar(page).getByRole('button', { name: /Cancelar/ });
const finish = page => recordingBar(page).getByRole('button', { name: /Finalizar/ });
const pause = ms => new Promise(done => setTimeout(done, ms));
const toastCleared = page => page.locator('[data-rht-toaster] [role="status"]').last().waitFor({state:'hidden'});

async function frames(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}
async function enter(page) {
  await page.evaluate(() => {
    const q = window.__homeQA, key = 'calori:assistant:messages:' + q.store.user.id + ':';
    const messages = [{ id: 'foto-q', role: 'user', text: '¿Qué hay en mis registros de hoy?' },
      { id: 'foto-r', role: 'bot', text: 'En tu registro aparecen **desayuno y almuerzo**. Si querés, podemos mirar los detalles juntos.' }];
    localStorage.setItem(key + q.today, JSON.stringify(messages));
    localStorage.setItem(key + '2026-11-12', JSON.stringify(messages));
  });
  await installMicrophone(page);
  await go(page, 'Coach');
  await page.locator('.chat-message-bot').waitFor();
  await page.locator('.chat-proactive[data-insight-kind]').waitFor();
}
async function addPhoto(page) {
  // A raster fixture constructed in memory; identical file for both revisions.
  const data = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 160; c.height = 120;
    const g = c.getContext('2d');
    g.fillStyle = '#bf936b'; g.fillRect(0,0,c.width,c.height);
    function circle(x,y,r,color) {
      g.fillStyle = color; g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill();
    }
    circle(80,60,54,'#fff7e6'); circle(80,60,46,'#e5cfaa');
    circle(63,57,28,'#f3e0a3'); circle(97,47,15,'#377d52');
    circle(101,63,13,'#579b5a'); circle(85,62,11,'#bc4d30'); circle(72,77,10,'#d06442');
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.locator('input[type=file][aria-label="Elegir foto de galería"]').setInputFiles({
    name:'plato-de-prueba.png', mimeType:'image/png', buffer:Buffer.from(data,'base64'),
  });
  await photo(page).waitFor();
}
const alternatives = {
  a: `
    .assistant-view .chat-composer-form,.assistant-view .chat-recording-bar {border-radius:var(--shape-capsule);border:1px solid var(--fit-control-line);background:var(--fit-page);padding:4px 6px;box-shadow:none}
    .assistant-view .chat-composer-form button {border-radius:var(--shape-capsule);background:transparent}
    .assistant-view .chat-composer-form .chat-send:not(:disabled) {color:var(--fit-accent)}
    .assistant-view .chat-image-preview{border:0;border-radius:var(--shape-control);background:var(--fit-page);border-inline-start:3px solid var(--fit-orange)}
  `,
  b: `
    .assistant-view .chat-composer-form,.assistant-view .chat-recording-bar,.assistant-view .chat-image-preview {border:1px solid var(--glass-nav-rim);border-radius:var(--shape-surface);padding:5px;background:linear-gradient(var(--glass-nav-reflection),transparent 18px),var(--fit-soft);box-shadow:inset 0 1px var(--glass-nav-glint),0 3px 8px var(--glass-nav-contact)}
    .assistant-view .chat-composer-form button,.assistant-view .chat-recording-bar button {border-radius:var(--shape-capsule);background:var(--fit-surface);box-shadow:inset 0 1px var(--glass-nav-glint),0 1px 2px var(--glass-nav-contact)}
    .assistant-view .chat-composer-form .chat-send:not(:disabled),.assistant-view .chat-finish-dictation {background:var(--fit-orange);color:var(--fit-on-orange)}
  `,
  c: `
    .assistant-view .chat-composer-form,.assistant-view .chat-recording-bar {padding:6px;border:1px solid var(--fit-rule);border-radius:var(--shape-surface);background:var(--fit-surface)}
    .assistant-view .chat-composer-form button,.assistant-view .chat-recording-bar button{border-radius:var(--shape-capsule)}
    .assistant-view .chat-composer-form .chat-send:not(:disabled),.assistant-view .chat-recording-bar .chat-finish-dictation{background:var(--fit-orange);color:var(--fit-on-orange)}
    .assistant-view .chat-image-preview {margin:0;padding:8px 12px 0;border-radius:var(--shape-surface) var(--shape-surface) 0 0;border-bottom:0;background:var(--fit-surface)}
    .assistant-view .chat-image-preview + .chat-composer-form {border-top:0;border-radius:0 0 var(--shape-surface) var(--shape-surface)}
    .assistant-view .chat-composer:has(.chat-recording-bar) .chat-composer-form{display:none}
    .assistant-view .chat-recording-bar {margin:0;padding-inline-start:1rem}
  `,
};
async function state(page, prefix, name) {
  await frames(page);
  if (!study) {
    await page.screenshot({ path:path.join(target,prefix+'-'+name+'.jpg'),quality:86,animations:'disabled' });
    if (['escribir','texto-foto','dictar'].includes(name)) {
      await page.locator('.chat-composer').screenshot({path:path.join(target,prefix+'-'+name+'-detalle.png'),animations:'disabled'});
    }
    return;
  }
  // Compare the effective controls on the same app DOM, independently of page width.
  const footer = page.locator('.chat-composer');
  for (const [variant, content] of Object.entries(alternatives)) {
    const style = await page.addStyleTag({content});
    await frames(page);
    await footer.screenshot({ path:path.join(target,prefix+'-'+name+'-'+variant+'.png'),animations:'disabled' });
    await style.evaluate(el => el.remove());
  }
}
async function explore(page, prefix) {
  await input(page).fill(draft);
  await state(page,prefix,'escribir');
  await addPhoto(page);
  await state(page,prefix,'foto');
  await btn(page,'Quitar foto').click();
  await record(page).click();
  await recordingBar(page).waitFor();
  await state(page,prefix,'dictar');
  await cancel(page).click();
  await recordingBar(page).waitFor({state:'hidden'});
}

async function gallery(page, prefix) {
  const snap = name => state(page,prefix,name);
  await snap('vacio');
  await input(page).focus();
  await snap('foco');
  await input(page).fill(draft);
  await snap('escribir');
  await input(page).fill((draft+' y los detalles de mi entrenamiento. ').repeat(14));
  await snap('extenso');
  await input(page).fill('');
  await page.locator('.chat-composer-suggestions summary').click();
  await snap('sugerencias');
  await page.locator('.chat-composer-suggestions summary').click();
  await btn(page,'Adjuntar foto de comida').click();
  await page.getByRole('menu').waitFor();
  await snap('camara-galeria');
  await page.keyboard.press('Escape');
  await addPhoto(page);
  await snap('foto');
  await input(page).fill(draft);
  await snap('texto-foto');
  await btn(page,'Quitar foto').click();
  await page.evaluate(() => { window.__dictationQA.permission='hold'; });
  await record(page).click();
  await page.getByText(/Solicitando acceso al micrófono/).first().waitFor();
  await snap('permiso');
  await page.evaluate(() => window.__dictationQA.releasePermission());
  await recordingBar(page).waitFor();
  await snap('dictar');
  await page.evaluate(() => { window.__dictationQA.holdResponse=true; });
  await finish(page).click();
  await page.waitForFunction(() => !!window.__dictationQA.releaseResponse);
  await snap('transcribiendo');
  await page.evaluate(() => window.__dictationQA.releaseResponse());
  await page.waitForFunction(() => document.querySelector('.chat-textarea').value.includes('Texto de dictado sintético.'));
  await snap('transcripcion');
  await page.evaluate(() => { window.__dictationQA.permission='deny'; });
  await record(page).click();
  await page.getByText(/micrófono/i).filter({visible:true}).last().waitFor();
  await snap('denegado');
  await toastCleared(page);
  await holdResponse(page);
  await input(page).fill(message);
  await page.evaluate(() => { window.__homeQA.nextAI={reply:'Revisemos tus registros.',actions:[],presentation:'none'}; });
  await btn(page,'Enviar mensaje').click();
  await page.waitForFunction(() => !!window.__homeQA.releaseResponse);
  await snap('esperando');
  await page.evaluate(() => window.__homeQA.releaseResponse());
  await page.getByText('Revisemos tus registros.',{exact:true}).waitFor();
  await btn(page,'Historial').click();
  await page.locator('.chat-history-picker select').selectOption('2026-11-12');
  await btn(page,'Volver a hoy').waitFor();
  assert.equal(await input(page).count(),0);
  await snap('historica');
}

async function cameraAndErrors(page, prefix) {
  const snap = name => state(page,prefix,name);
  await page.evaluate(() => {
    const tick = Date.now(), started = performance.now();
    Date.now = () => tick + Math.floor(performance.now() - started);
    const previous = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {configurable:true,value:async constraints => {
      if (!constraints.video) return previous(constraints);
      const c = document.createElement('canvas');
      c.width=320; c.height=240;
      const g = c.getContext('2d');
      function draw() {
        g.fillStyle='#b78d6f'; g.fillRect(0,0,320,240);
        for (const [x,y,r,color] of [[160,120,108,'#fff7e6'],[160,120,92,'#e5cfaa'],[126,114,56,'#f3e0a3'],[194,94,30,'#377d52'],[202,126,26,'#579b5a'],[170,124,22,'#bc4d30'],[144,154,20,'#d06442']]) {
          g.fillStyle=color; g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill();
        }
      }
      draw();
      const stream = c.captureStream(6);
      window.__homeQA.cameraTracks=stream.getTracks();
      await new Promise(done => { window.__homeQA.releaseCamera=done; });
      requestAnimationFrame(draw);
      return stream;
    }});
  });
  await btn(page,'Adjuntar foto de comida').click();
  await page.getByRole('menuitem',{name:'Tomar foto'}).click();
  await page.waitForFunction(() => !!window.__homeQA.releaseCamera);
  await snap('camara-abriendo');
  await page.evaluate(() => window.__homeQA.releaseCamera());
  const capture=btn(page,'Capturar');
  await capture.waitFor();
  await page.waitForFunction(() => !document.querySelector('.chat-camera-capture')?.disabled);
  await snap('camara-lista');
  await capture.click(); await photo(page).waitFor();
  assert.ok(await page.evaluate(() => window.__homeQA.cameraTracks.every(t => t.readyState==='ended')));
  await snap('captura');
  await btn(page,'Quitar foto').click();
  await input(page).fill(draft);
  await page.evaluate(() => { window.__homeQA.aiError=429; });
  await record(page).click(); await recordingBar(page).waitFor(); await finish(page).click();
  await page.getByText(/Alcanzaste el límite de consultas/).first().waitFor();
  await snap('cuota');
  await toastCleared(page);
  await page.evaluate(() => { window.__homeQA.aiError=null; window.__dictationQA.offline=true; });
  await record(page).click(); await recordingBar(page).waitFor(); await finish(page).click();
  await page.getByText(/No pudimos conectar con el asistente/).first().waitFor();
  assert.equal(await input(page).inputValue(),draft);
  await snap('sin-conexion');
  await toastCleared(page);
  await page.evaluate(() => { window.__dictationQA.offline=false; });
  await record(page).click(); await recordingBar(page).waitFor(); await finish(page).click();
  await page.waitForFunction(() => document.querySelector('.chat-textarea').value.includes('Texto de dictado sintético.'));
  await page.evaluate(() => { window.__homeQA.nextAI={reply:'Revisá la merienda.',actions:[{type:'add_meal',estimated:true,payload:{
    dateStr:window.__homeQA.today,name:'Merienda sintética',type:'Merienda',time:'16:00',calories:210,
  }}]}; });
  await input(page).fill('Revisemos mi merienda de prueba.');
  await btn(page,'Enviar mensaje').click();
  await page.getByRole('region',{name:'Propuesta de registros para revisar'}).waitFor();
  assert.ok(await input(page).isDisabled());
  await snap('propuesta');
}

async function film(page, mode) {
  await pause(450);
  if (mode==='foto-y-texto') {
    await input(page).pressSequentially(draft,{delay:40}); await pause(450);
    await btn(page,'Adjuntar foto de comida').click(); await pause(600);
    await page.keyboard.press('Escape');
    await addPhoto(page); await pause(650);
    await btn(page,'Quitar foto').click(); await pause(400);
    await holdResponse(page);
    await btn(page,'Enviar mensaje').click();
    await page.waitForFunction(() => !!window.__homeQA.releaseResponse); await pause(600);
    await page.evaluate(() => window.__homeQA.releaseResponse());
    await page.getByText('Respuesta sintética de QA',{exact:true}).waitFor();
  } else if (mode==='dictado-y-transcripcion') {
    await page.evaluate(() => { window.__dictationQA.permission='hold'; });
    await record(page).click(); await page.waitForFunction(() => !!window.__dictationQA.releasePermission); await pause(450);
    await page.evaluate(() => window.__dictationQA.releasePermission());
    await recordingBar(page).waitFor(); await pause(1600);
    await page.evaluate(() => { window.__dictationQA.holdResponse=true; });
    await finish(page).click();
    await page.waitForFunction(() => !!window.__dictationQA.releaseResponse); await pause(650);
    await page.evaluate(() => window.__dictationQA.releaseResponse());
    await page.waitForFunction(() => document.querySelector('.chat-textarea').value.includes('Texto de dictado sintético.'));
  } else {
    await input(page).fill(draft);
    await page.evaluate(() => { window.__dictationQA.permission='deny'; });
    await record(page).click();
    await page.getByText(/micrófono/i).filter({visible:true}).last().waitFor();
    await pause(1000);
    await page.evaluate(() => { window.__dictationQA.permission='allow'; });
    await record(page).click();
    await recordingBar(page).waitFor(); await pause(1150);
    await finish(page).click();
    await page.waitForFunction(() => document.querySelector('.chat-textarea').value.includes('Texto de dictado sintético.'));
    assert.match(await input(page).inputValue(), /^Quiero revisar mi almuerzo/);
  }
  await pause(750);
}

async function threadExamples(page,prefix) {
  for (const count of [0,18]) {
    await go(page,'Inicio');
    await page.evaluate(count => {
      const q=window.__homeQA;
      const items=Array.from({length:count},(_,i)=>({
        id:'compositor-lectura-'+i,role:i%2?'bot':'user',text:i%2
          ? 'Podemos revisar los detalles de esa comida y los registros del día. '.repeat(5)
          : '¿Qué información aparece en mis registros?',
      }));
      localStorage.setItem('calori:assistant:messages:'+q.store.user.id+':'+q.today,JSON.stringify(items));
    },count);
    await page.reload({waitUntil:'commit'});
    await page.locator('.home-variants').waitFor({timeout:90000});
    await go(page,'Coach');
    await page.locator('.chat-proactive[data-insight-kind]').waitFor();
    assert.equal(await page.locator('.chat-message').count(),count);
    if (count) {
      const reader=page.locator('.chat-messages');
      await reader.evaluate(el=>{el.scrollTop=Math.floor(el.scrollHeight/3);});
      const initial=await reader.evaluate(el=>el.scrollTop);
      await input(page).fill(draft);
      await addPhoto(page);
      await frames(page);
      assert.ok(Math.abs((await reader.evaluate(el=>el.scrollTop))-initial)<=2);
    }
    await state(page,prefix,count?'conversacion-extensa':'bienvenida');
    if (!count) {
      await installMicrophone(page);
      await record(page).focus();
      await page.keyboard.press('Space');
      await recordingBar(page).waitFor();
      if (!before) assert.ok(await finish(page).evaluate(button=>button===document.activeElement));
      await pause(1150);
      await state(page,prefix,'dictado-teclado');
      await cancel(page).click();
    } else {
      await page.evaluate(() => {
        const tick=Date.now(), began=performance.now();
        Date.now=() => tick+Math.floor(performance.now()-began);
        window.__homeQA.aiError=503;
      });
      await btn(page,'Enviar mensaje').click();
      await page.getByText(/No pudimos conectar con el asistente/).last().waitFor();
      assert.equal(await input(page).inputValue(),before?'':draft);
      assert.equal(await photo(page).count(),before?0:1);
      assert.equal(await page.evaluate(() => window.__homeQA.aiCalls.length),1);
      await page.locator('.chat-message-bot').last().scrollIntoViewIfNeeded();
      await state(page,prefix,'envio-fallido');
      if (before) { await input(page).fill(draft); await addPhoto(page); }
      await page.evaluate(() => { window.__homeQA.aiError=0; });
      await btn(page,'Enviar mensaje').click();
      await page.getByText('Respuesta sintética de QA',{exact:true}).waitFor();
      assert.equal(await input(page).inputValue(),'');
      assert.equal(await photo(page).count(),0);
    }
  }
}

async function saveVideo(video, name, seconds) {
  const engines = process.env.PLAYWRIGHT_BROWSERS_PATH || path.resolve(repo,'../qa-tools/browsers');
  const bundle = (await readdir(engines)).find(dir => /^ffmpeg-\d+$/.test(dir));
  const ffmpeg = path.join(engines,bundle,process.platform==='win32'?'ffmpeg-win64.exe':process.platform==='darwin'?'ffmpeg-mac':'ffmpeg-linux');
  const raw = await video.path();
  const trimmed = path.join(path.dirname(raw),name+'.webm');
  execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-y','-sseof','-'+seconds.toFixed(2),'-i',raw,'-an','-c:v','libvpx','-b:v','650k',trimmed]);
  await copyFile(trimmed,path.join(target,name+'.webm'));
  await video.delete();
}

await mkdir(target,{recursive:true});
const browser = await start();
try {
  const cases = recording ? [[375,'light','foto-y-texto'],[375,'dark','dictado-y-transcripcion'],[375,'dark','permiso-y-reintento']] :
    [[375,'light'],[375,'dark'],[1440,'light'],[1440,'dark']];
  for (const [width,theme,mode] of cases) {
    const options = recording ? {recordVideo:{dir:path.resolve(repo,'../coach3b-video-temp'),size:{width,height:812}}} : {};
    const {context,page,errors} = await open(browser,width,'system',theme,undefined,options);
    let video, elapsed;
    try {
      assert.equal(await page.evaluate(() => window.__homeQA.phase),'liquid-glass-coach-3b-'+(before?'before':'after'));
      await enter(page);
      if (recording) {
        await page.emulateMedia({reducedMotion:'no-preference'});
        video = page.video();
        const begin = performance.now();
        await film(page,mode);
        elapsed=(performance.now()-begin)/1000+.2;
      } else if (study) await explore(page,width+'-'+theme);
      else if (threads) await threadExamples(page,width+'-'+theme);
      else if (extras) await cameraAndErrors(page,width+'-'+theme);
      else await gallery(page,width+'-'+theme);
      assert.deepEqual(errors,[]);
      const counts=await page.evaluate(() => [window.__homeQA.externalRequests,window.__homeQA.writes.length,window.__homeQA.goalWrites.length,window.__homeQA.aiCalls.length]);
      assert.deepEqual(counts,[0,0,0,study?0:recording?1:extras?3:2]);
      console.log(phase,width,theme,mode|| (study?'estudio':'galería'),counts);
    } finally { await context.close(); }
    if (recording) await saveVideo(video,mode,elapsed);
  }
} finally { await browser.close(); }
