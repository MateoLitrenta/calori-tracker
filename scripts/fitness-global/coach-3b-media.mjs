import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { before, go, holdResponse, open, repo, start } from './browser.mjs';
import { installMicrophone } from './coach-3b-microphone.mjs';
import { settle } from './liquid-glass-home-2c-flows.mjs';

const webkit = process.argv.includes('--webkit');
const engine = webkit ? 'webkit' : 'chrome';
const pw = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(pw))).webkit.launch() : await start();
const out = path.join(repo, 'docs/evidence/liquid-glass-coach-3b');
const report = { engine, version: browser.version(), synthetic: true };
const button = (page,name) => page.getByRole('button',{name,exact:true});
const editor = page => page.getByRole('textbox', { name:'Mensaje para Coach' });
const record = page => button(page, 'Iniciar dictado por voz');
const end = page => page.locator('.chat-finish-dictation');
const photo = page => page.getByAltText('Foto de comida adjunta');
const counts = page => page.evaluate(() => {
  const q = window.__homeQA;
  return { modes:q.aiCalls.map(x => x.mode || 'chat'), records:q.writes.length, goals:q.goalWrites.length,
    profiles:q.profileWrites.length, external:q.externalRequests };
});
const waitReady = page => page.waitForFunction(() => !document.querySelector('.chat-textarea')?.disabled &&
  !document.querySelector('.chat-audio-button')?.disabled);
const modes = async page => (await counts(page)).modes;
const waitText = (page, matcher) => page.getByText(matcher).last().waitFor();

async function session() {
  const test = await open(browser,375,'system','light',undefined,{isMobile:true,hasTouch:true});
  assert.equal(await test.page.evaluate(() => window.__homeQA.phase), 'liquid-glass-coach-3b-' + (before ? 'before' : 'after'));
  await installMicrophone(test.page);
  return test;
}

async function voice() {
  const {context,page,errors} = await session();
  try {
    await go(page,'Coach');
    const draft = 'Borrador previo';
    await editor(page).fill(draft);
    await page.evaluate(() => { window.__dictationQA.permission = 'deny'; });
    await record(page).tap();
    await waitText(page,/micrófono/i);
    await waitReady(page);
    assert.equal(await editor(page).inputValue(),draft);
    assert.deepEqual(await modes(page),[]);
    await page.evaluate(() => { window.__dictationQA.permission = 'hold'; });
    await record(page).tap();
    await page.getByText(/Solicitando.*micrófono/i).waitFor();
    assert.ok(await page.locator('.chat-audio-button').isDisabled());
    await page.evaluate(() => window.__dictationQA.releasePermission());
    await end(page).waitFor();
    await button(page.locator('.chat-recording-bar'),'Cancelar').tap();
    await waitReady(page);
    assert.equal(await editor(page).inputValue(), draft);
    assert.deepEqual(await modes(page),[]);
    await page.evaluate(() => { window.__dictationQA.permission = 'allow'; });
    const responses = [];
    for (const [name,status,pattern] of [
      ['red',0,/No pudimos conectar/], ['cuota',429,/límite de consultas/],
      ['sesión',401,/sesión expiró/], ['servicio',502,/No pudimos conectar/],
    ]) {
      await page.evaluate(({name,status}) => {
        window.__dictationQA.offline = name === 'red';
        window.__homeQA.aiError = status;
      }, {name,status});
      await record(page).tap();
      await end(page).tap();
      await waitText(page,pattern);
      await waitReady(page);
      assert.equal(await editor(page).inputValue(),draft);
      responses.push(name);
    }
    await page.evaluate(() => {
      window.__homeQA.aiError = 0;
      window.__dictationQA.holdResponse = true;
    });
    await record(page).tap();
    await end(page).tap();
    await page.getByText(/Transcribiendo/).last().waitFor();
    assert.ok(await page.locator('.chat-send').isDisabled());
    await page.waitForFunction(() => !!window.__dictationQA.releaseResponse);
    await page.evaluate(() => window.__dictationQA.releaseResponse());
    await page.waitForFunction(() => document.querySelector('.chat-textarea').value.endsWith('Texto de dictado sintético.'));
    assert.equal(await editor(page).inputValue(), draft + ' Texto de dictado sintético.');
    const beforeFault = await modes(page);
    assert.deepEqual(beforeFault,Array(4).fill('transcribe'));
    await record(page).tap();
    await end(page).waitFor();
    await page.evaluate(() => window.__dictationQA.interrupt());
    await settle(page);
    const disconnectRecovered = !(await end(page).isVisible()) && await record(page).isEnabled();
    if (!before) assert.ok(disconnectRecovered, 'Un track terminado debe devolver el control del borrador');
    if (!disconnectRecovered) await button(page.locator('.chat-recording-bar'),'Cancelar').tap();
    await record(page).tap();
    await end(page).waitFor();
    await page.evaluate(() => window.__dictationQA.recorderError());
    await settle(page);
    const recorderRecovered = !(await end(page).isVisible()) && await record(page).isEnabled();
    if (!before) assert.ok(recorderRecovered, 'Un recorder inactivo puede fallar sin un evento stop posterior');
    assert.deepEqual(await modes(page),beforeFault);
    const devices = await page.evaluate(() => ({
      requests:window.__dictationQA.requests, recorders:window.__dictationQA.recorders,
      openTracks:window.__dictationQA.tracks.filter(t=>t.readyState!=='ended').length,
      networkDisconnects:window.__dictationQA.rejectedFetches,
    }));
    assert.equal(devices.openTracks,0);
    assert.equal(devices.networkDisconnects,1);
    assert.deepEqual(errors,[]);
    return { permissionDenied:true,cancelled:true,responses,appendOnly:true,disconnectRecovered,
      recorderRecovered,devices,counts:await counts(page) };
  } finally { await context.close(); }
}

async function pictures() {
  const {page,context,errors} = await session();
  try {
    await page.evaluate(() => {
      const q=window.__homeQA, messages=Array.from({length:18},(_,i)=>({
        id:'lectura-'+i,role:i%2?'bot':'user',text:'Texto de lectura sintético. '.repeat(12),
      }));
      localStorage.setItem('calori:assistant:messages:'+q.store.user.id+':'+q.today,JSON.stringify(messages));
      const day=new Date(q.today+'T12:00:00'); day.setDate(day.getDate()-1);
      const previous=[day.getFullYear(),String(day.getMonth()+1).padStart(2,'0'),String(day.getDate()).padStart(2,'0')].join('-');
      localStorage.setItem('calori:assistant:messages:'+q.store.user.id+':'+previous,JSON.stringify(messages.slice(0,2)));
      q.previousTestDay=previous;
    });
    await go(page,'Coach');
    const input = page.locator('.chat-composer input[type=file]');
    const attach = page.locator('.chat-image-button');
    await attach.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu');
    await menu.waitFor();
    assert.ok(await menu.getByRole('menuitem',{name:'Tomar foto'}).evaluate(n=>n===document.activeElement));
    await page.keyboard.press('End');
    assert.ok(await menu.getByRole('menuitem',{name:'Elegir de galería'}).evaluate(n=>n===document.activeElement));
    await page.keyboard.press('Escape');
    assert.ok(await attach.evaluate(n=>n===document.activeElement));
    await attach.tap();
    await menu.getByRole('menuitem',{name:'Tomar foto'}).tap();
    await waitText(page,/acceder a la cámara/i);
    const png = await page.evaluate(() => {
      const c=document.createElement('canvas'); c.width=c.height=24;
      c.getContext('2d').fillRect(0,0,24,24);
      return c.toDataURL('image/png').split(',')[1];
    });
    const file={name:'entrada.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')};
    const draft='Consulta de prueba con foto';
    await editor(page).fill(draft);
    const reader=page.locator('.chat-messages');
    await reader.evaluate(el=>{el.scrollTop=160;});
    await input.setInputFiles({name:'formato.heic',mimeType:'image/heic',buffer:Buffer.from([1,2])});
    await waitText(page,/no es compatible/i);
    await input.setInputFiles(file);
    await photo(page).waitFor();
    await settle(page);
    const addedTop = await reader.evaluate(el=>el.scrollTop);
    await button(page,'Quitar foto').tap();
    await photo(page).waitFor({state:'hidden'});
    await settle(page);
    const removedTop = await reader.evaluate(el=>el.scrollTop);
    assert.ok(Math.abs(160-addedTop)<=2 && Math.abs(160-removedTop)<=2);
    await input.setInputFiles(file);
    await photo(page).waitFor();
    const pendingUrl = await photo(page).getAttribute('src');
    await input.setInputFiles({name:'no-admitido.heic',mimeType:'image/heic',buffer:Buffer.from([5,4])});
    await settle(page);
    const keptImageAfterInvalidReplacement = !!await photo(page).count() && await photo(page).getAttribute('src') === pendingUrl;
    if (!before) assert.ok(keptImageAfterInvalidReplacement,'Reemplazar con un formato no admitido conserva el adjunto pendiente');
    if (!keptImageAfterInvalidReplacement) { await input.setInputFiles(file); await photo(page).waitFor(); }
    await editor(page).focus();
    await editor(page).evaluate(el=>{window.__homeQA.originalEditor=el;el.setSelectionRange(3,8);});
    await page.setViewportSize({width:1024,height:768});
    await page.emulateMedia({colorScheme:'dark'});
    await page.waitForFunction(()=>document.documentElement.classList.contains('dark'));
    assert.deepEqual(await editor(page).evaluate(el=>[el===window.__homeQA.originalEditor,el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,true,3,8]);
    await go(page,'Datos');
    await go(page,'Coach');
    const restored = await editor(page).evaluate(el=>({value:el.value,range:[el.selectionStart,el.selectionEnd],focus:el===document.activeElement}));
    const restoredPhoto = await photo(page).count();
    if (!before) {
      assert.equal(restored.value,draft);
      assert.deepEqual(restored.range,[3,8]);
      assert.equal(restoredPhoto,1);
      assert.equal(restored.focus,false);
    }
    const previous = await page.evaluate(()=>window.__homeQA.previousTestDay);
    await button(page,'Historial').click();
    await page.locator('.chat-history-picker select').selectOption(previous);
    await button(page,'Volver a hoy').waitFor();
    assert.equal(await editor(page).count(),0);
    await button(page,'Volver a hoy').click();
    if (!before) { assert.equal(await editor(page).inputValue(),draft); await photo(page).waitFor(); }
    if (!await photo(page).count()) await input.setInputFiles(file);
    await editor(page).fill(draft);
    const firstCount=await modes(page);
    await page.evaluate(()=>{window.__homeQA.aiError=503;});
    await button(page,'Enviar mensaje').tap();
    await page.locator('.chat-message-bot').filter({hasText:'No pudimos conectar'}).last().waitFor();
    const keptDraftAfterError = await editor(page).inputValue()===draft && !!await photo(page).count();
    if (!before) assert.ok(keptDraftAfterError,'El error permite reintentar con el mismo texto y la misma imagen');
    await page.evaluate(()=>{window.__homeQA.aiError=0;});
    if (!keptDraftAfterError) {
      if (!await photo(page).count()) await input.setInputFiles(file);
      await editor(page).fill(draft);
    }
    await holdResponse(page);
    await button(page,'Enviar mensaje').tap();
    await page.waitForFunction(()=>!!window.__homeQA.releaseResponse);
    assert.ok(await button(page,'Enviar mensaje').isDisabled());
    await reader.evaluate(el=>{el.scrollTop=160;});
    await page.evaluate(()=>window.__homeQA.releaseResponse());
    await waitText(page,'Respuesta sintética de QA');
    await settle(page);
    assert.equal(await editor(page).inputValue(),'');
    const after=await modes(page);
    assert.equal(after.length,firstCount.length+2);
    assert.ok(await page.evaluate(()=>window.__homeQA.aiCalls.at(-1).attachment?.kind === 'image'));
    const lateTop=await reader.evaluate(el=>el.scrollTop);
    assert.ok(Math.abs(lateTop-160)<=2);
    await photo(page).waitFor({state:'hidden'});
    await editor(page).fill('Borrador independiente de la sugerencia');
    const shortcuts=page.locator('.chat-composer-suggestions');
    await shortcuts.locator('summary').click();
    const shortcut=shortcuts.locator('.chat-suggestion').first();
    const full=await shortcut.innerText();
    await shortcut.click();
    await page.waitForFunction(n=>window.__homeQA.aiCalls.length===n,after.length+1);
    await page.waitForFunction(()=>!document.querySelector('.chat-textarea')?.readOnly);
    const keptDraftAfterSuggestion = await editor(page).inputValue()==='Borrador independiente de la sugerencia';
    if (!before) assert.ok(keptDraftAfterSuggestion);
    assert.equal(await page.evaluate(()=>window.__homeQA.aiCalls.at(-1).messages.at(-1).text),full);
    const totals=await counts(page);
    assert.deepEqual([totals.records,totals.goals,totals.profiles,totals.external],[0,0,0,0]);
    assert.deepEqual(errors,[]);
    return { menuKeyboard:true,cameraDenied:true,invalidFormat:true,keptImageAfterInvalidReplacement,
      keptDraftAfterError,keptDraftAfterSuggestion,addedTop,removedTop,lateTop,
      restoredText:restored.value===draft,restoredRange:restored.range,restoredPhoto,restoredFocus:restored.focus,
      historicalReadonly:true,counts:totals };
  } finally { await context.close(); }
}

async function interruptedTranscription() {
  const {page,context,errors} = await session();
  try {
    await go(page,'Coach');
    await editor(page).fill('Borrador sintético al cambiar de vista');
    await page.evaluate(()=>{window.__dictationQA.holdResponse=true;});
    await record(page).tap();
    await end(page).tap();
    await page.waitForFunction(()=>!!window.__dictationQA.releaseResponse);
    await go(page,'Perfil');
    await go(page,'Coach');
    await editor(page).fill('Texto de la vista recuperada');
    const send = button(page,'Enviar mensaje');
    await send.focus();
    await page.evaluate(()=>window.__dictationQA.releaseResponse());
    await settle(page);
    assert.equal(await editor(page).inputValue(),'Texto de la vista recuperada');
    assert.ok(await send.evaluate(el=>el===document.activeElement));
    await page.evaluate(()=>window.__homeQA.switchAccount('B'));
    await page.waitForFunction(()=>window.__homeQA.account==='B' && !document.querySelector('.chat-textarea')?.value);
    await go(page,'Coach');
    assert.equal(await editor(page).inputValue(),'');
    assert.equal(await photo(page).count(),0);
    await editor(page).fill('Borrador de la segunda cuenta');
    await button(page,'Nueva conversación').click();
    await go(page,'Inicio');
    await go(page,'Coach');
    assert.equal(await editor(page).inputValue(),'');
    const totals = await counts(page);
    assert.deepEqual(totals,{modes:['transcribe'],records:0,goals:0,profiles:0,external:0});
    assert.deepEqual(errors,[]);
    return {lateTranscriptIgnored:true,focusPreserved:true,accountIsolated:true,newClearsDraft:true,counts:totals};
  } finally {await context.close();}
}

try {
  report.voice = await voice();
  console.log('Voz',engine,report.voice);
  report.pictures = await pictures();
  console.log('Imágenes',engine,report.pictures);
  report.restoration = await interruptedTranscription();
  console.log('Restauración',engine,report.restoration);
  await mkdir(out,{recursive:true});
  await writeFile(path.join(out,'multimodal-'+engine+(before?'-base':'')+'.json'), JSON.stringify(report,null,2)+'\n');
} finally { await browser.close(); }
