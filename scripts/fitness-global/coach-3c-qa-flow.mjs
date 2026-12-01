import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { before, go, holdResponse, open, repo, start } from './browser.mjs';
import { settle } from './liquid-glass-home-2c-flows.mjs';
import { observeCoachErrors } from './coach-3c-qa-errors.mjs';

const webkit = process.argv.includes('--webkit'), engine = webkit ? 'webkit' : 'chrome';
const playwright = process.env.PLAYWRIGHT_MODULE || path.resolve(repo, '../qa-tools/node_modules/playwright/index.mjs');
const browser = webkit ? await (await import(pathToFileURL(playwright))).webkit.launch() : await start();
const folder = path.join(repo,'docs/evidence/liquid-glass-coach-3c');
const report = { engine, version:browser.version(), cases:[] };
const button = (scope, name) => scope.getByRole('button',{name,exact:true});
const reader = page => page.locator('.chat-messages');
const setReader = (page, offset) => reader(page).evaluate((el,y)=>{el.scrollTop=y;},offset);
const getReader = page => reader(page).evaluate(el=>el.scrollTop);

async function run(theme) {
  const {page,context,errors} = await open(browser,375,theme,theme,undefined,{isMobile:true,hasTouch:true});
  try {
    await page.evaluate(observeCoachErrors);
    const region=page.locator('.chat-confirmation');
    const receipts=page.locator('.chat-message-receipt');
    const confirm=region.locator('.chat-proposal-confirm');
    const editor=page.getByRole('textbox',{name:'Mensaje para Coach'});
    const sameName='Sopa de calabaza con lentejas';
    await page.evaluate(name=>{
      const q=window.__homeQA, profile=q.store.activeProfile, day=profile.records[q.today];
      const twin={id:'00000000-0000-4000-8000-000000000115',name,calories:510,time:'12:15',type:'Almuerzo',details:'Primer registro, porción A.'};
      q.setProfile({records:{...profile.records,[q.today]:{...day,meals:[...day.meals,twin]}}});
      const history=Array.from({length:16},(_,i)=>({id:'case-'+i,role:i%2?'bot':'user',text:i%2?
        'Respuesta sintética para probar la posición de lectura. '.repeat(12):'Quiero revisar mis registros.'}));
      localStorage.setItem('calori:assistant:messages:'+q.store.user.id+':'+q.today,JSON.stringify(history));
      q.nextAI={reply:'Revisá esta propuesta sintética.',actions:[{type:'add_meal',estimated:true,
        payload:{dateStr:q.today,name:'Sopa con verduras',calories:482,time:'13:15',type:'Almuerzo',details:'Segundo registro, porción B.'}}]};
    },sameName);
    await go(page,'Coach');
    await holdResponse(page);
    await editor.fill('Quiero registrar mi comida.');
    await page.locator('.chat-send').tap();
    await page.waitForFunction(()=>typeof window.__homeQA.releaseResponse==='function');
    await setReader(page,180);
    await settle(page);
    await page.evaluate(()=>window.__homeQA.releaseResponse());
    await region.waitFor();
    await settle(page);
    const incomingReader=await getReader(page);
    assert.ok(Math.abs(incomingReader-180)<=2,'La propuesta nueva conserva la lectura: '+incomingReader);
    assert.deepEqual(await page.evaluate(()=>[window.__homeQA.aiCalls.length,window.__homeQA.writes.length]),[1,0]);
    await button(region,'Editar').tap();
    const calories=region.getByLabel('Calorías (kcal)',{exact:true});
    const nameField=region.getByLabel('Nombre de la comida',{exact:true});
    await calories.fill('510');
    await nameField.fill(sameName);
    await page.evaluate(()=>{window.__homeQA.failed=true;});
    await confirm.tap();
    await page.locator('.chat-message-bot').filter({hasText:/Fallo sintético/}).waitFor();
    await settle(page);
    assert.equal(await receipts.count(),0,'El error no se presenta como guardado');
    assert.equal(await calories.inputValue(),'510');
    assert.equal(await nameField.inputValue(),sameName);
    await go(page,'Datos');
    await go(page,'Coach');
    assert.equal(await nameField.inputValue(),sameName);
    assert.equal(await calories.inputValue(),'510');
    await page.evaluate(()=>{
      const qa=window.__homeQA, write=qa.store.updateRecord;
      qa.failed=false;
      qa.attempts=0;
      qa.store={...qa.store,updateRecord:(...args)=>new Promise(resolve=>{
        qa.attempts++;
        qa.releaseSave=()=>resolve(write(...args));
      })};
      qa.notify();
    });
    await settle(page);
    // Two synchronous clicks also exercise the lock before another render.
    await confirm.evaluate(el=>{el.click();el.click();});
    await page.waitForFunction(()=>window.__homeQA.attempts===1);
    assert.equal(await region.getAttribute('aria-busy'),'true');
    assert.equal(await receipts.count(),0);
    assert.ok(await confirm.isDisabled());
    await go(page,'Perfil');
    await go(page,'Coach');
    assert.equal(await region.getAttribute('aria-busy'),'true');
    assert.equal(await receipts.count(),0);
    await setReader(page,180);
    await settle(page);
    await page.evaluate(()=>{window.__homeQA.releaseSave();});
    await receipts.waitFor();
    await region.waitFor({state:'hidden'});
    await settle(page);
    const confirmedReader=await getReader(page);
    assert.ok(Math.abs(confirmedReader-180)<=2,'El recibo conserva la posición elegida: '+confirmedReader);
    const idProof=await page.evaluate(name=>{
      const q=window.__homeQA, twins=q.store.activeProfile.records[q.today].meals.filter(m=>m.name===name);
      return {twins:twins.map(({id,time,details,calories})=>({id,time,details,calories})),requests:q.aiCalls.length,
        writes:q.writes.map(w=>w.status),confirmAttempts:q.attempts};
    },sameName);
    assert.equal(idProof.requests,1);
    assert.equal(idProof.confirmAttempts,1);
    assert.deepEqual(idProof.writes,['failed','confirmed']);
    assert.equal(idProof.twins.length,2);
    assert.equal(new Set(idProof.twins.map(m=>m.id)).size,2);
    assert.deepEqual(idProof.twins.map(m=>m.calories),[510,510]);
    let readback='no disponible en la base';
    if (!before) {
      const link = receipts.getByRole('button',{name:/Ver registro/});
      await link.scrollIntoViewIfNeeded();
      await settle(page);
      const surface = await link.evaluate(el=>{
        const r=el.getBoundingClientRect();
        return {width:r.width,height:r.height,hit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
      });
      assert.ok(surface.hit && Math.min(surface.width,surface.height)>=43.99,JSON.stringify(surface));
      const beforeTop=await link.evaluate(el=>el.getBoundingClientRect().top);
      const gapToNavigation=()=>page.evaluate(()=>{
        const nav=document.querySelector('.bottom-nav-track').getBoundingClientRect();
        return Math.round(nav.top-document.querySelector('.chat-composer').getBoundingClientRect().bottom);
      });
      const gapBefore=await gapToNavigation();
      await link.tap();
      assert.equal(await link.getAttribute('aria-expanded'),'true');
      const detail = page.locator('.chat-record-detail');
      await detail.waitFor();
      await settle(page);
      const afterTop=await link.evaluate(el=>el.getBoundingClientRect().top);
      const gapAfter=await gapToNavigation();
      assert.ok(Math.abs(gapAfter-gapBefore)<=1,'Abrir el detalle conserva el pie: '+JSON.stringify([gapBefore,gapAfter]));
      assert.ok(Math.abs(afterTop-beforeTop)<=2,'Expansión desplaza la acción: '+JSON.stringify([beforeTop,afterTop]));
      assert.match(await detail.innerText(),/Segundo registro, porción B\./);
      assert.doesNotMatch(await detail.innerText(),/Primer registro/);
      const target = await link.getAttribute('aria-controls');
      assert.equal(target,await detail.getAttribute('id'));
      await link.tap();
      assert.equal(await link.getAttribute('aria-expanded'),'false');
      // Remove only the confirmed fixture record. Its unchanged twin must never open.
      await page.evaluate(id=>{
        const q=window.__homeQA, profile=q.store.activeProfile, day=profile.records[q.today];
        q.setProfile({records:{...profile.records,[q.today]:{...day,meals:day.meals.filter(m=>m.id!==id)}}});
      },idProof.twins.find(x=>x.time==='13:15').id);
      await settle(page);
      assert.equal(await receipts.count(),1);
      assert.equal(await link.count(),0);
      readback={twins:2,idsDistinct:true,confirmedTime:'13:15',earlierTime:'12:15',targetMatched:true,
        earlierErrorVisible:await page.locator('.chat-message-bot').filter({hasText:/Fallo sintético/}).count()===1,
        priorReceiptRemainsAfterDeletion:true,expandShift:Math.round((afterTop-beforeTop)*100)/100,gapBefore,gapAfter};
      assert.ok(readback.earlierErrorVisible);
    }
    await page.evaluate(()=>window.__homeQA.switchAccount('B'));
    await settle(page);
    assert.equal(await receipts.count(),0);
    assert.equal(await region.count(),0);
    assert.equal(await page.locator('.chat-message-bot').filter({hasText:/Fallo sintético/}).count(),0);
    assert.deepEqual(await page.evaluate(()=>[window.__homeQA.externalRequests, window.__homeQA.profileWrites.length, window.__homeQA.goalWrites.length]),[0,0,0]);
    assert.deepEqual(errors,[]);
    const windowErrors=await page.evaluate(()=>window.coachQAErrors);
    if(!before) assert.deepEqual(windowErrors,[],'window.error en el flujo de confirmación');
    report.cases.push({theme,incomingReader,confirmedReader,windowErrors,confirmAttempts:idProof.confirmAttempts,writes:idProof.writes,
      confirmedNames:idProof.twins.length,readback,switchedAccountReceipts:0,externalRequests:0});
  } finally {await context.close();}
}

try {
  for(const theme of ['light','dark']) await run(theme);
  await mkdir(folder,{recursive:true});
  await writeFile(path.join(folder,'flujo-'+engine+(before?'-base':'')+'.json'), JSON.stringify(report,null,2)+'\n');
  console.log(engine,report.cases);
} finally {await browser.close();}
