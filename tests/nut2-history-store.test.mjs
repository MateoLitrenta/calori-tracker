import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { act, deferred, mount } from './helpers/atomic-store-harness.mjs';
import { dailyEnergy } from '../src/utils/helpers.ts';

const today='2026-12-18';
const metrics={age:25,sex:'Femenino',height:160,weight:55,goal:'Mantenimiento'};
const manual=[{day:today,values:{calories:1700},version:1,currentProfile:metrics}];
const reconnect=()=>act(async()=>{window.dispatchEvent(new window.Event('online'));});
const focus=()=>act(async()=>{window.dispatchEvent(new window.Event('focus'));});

test('NUT.2 · a missing RPC or offline refresh cannot silently substitute an automatic target',async t=>{
  const initial=deferred();
  const s=await mount(t,undefined,{personalTargets:async()=>initial.promise});
  const profile=()=>s.store.activeProfile;
  const target=()=>dailyEnergy({...metrics,...profile()},undefined,today).target;
  assert.equal(profile().targetStatus,'loading');
  assert.equal(target(),null);
  await act(async()=>{initial.resolve(manual);});
  assert.equal(profile().targetStatus,'ready');
  assert.equal(target(),1700);
  s.db.personalTargets=async()=>{throw Error('Offline');};
  await focus();
  assert.equal(profile().targetStatus,'error');
  assert.deepEqual(profile().targetHistory,manual);
  assert.equal(target(),null);
  await assert.rejects(s.store.saveTargets(1,{},today));
  s.db.personalTargets=async()=>[];
  await reconnect();
  assert.equal(profile().targetStatus,'error');
  assert.equal(target(),null);
  const late=deferred();
  s.db.personalTargets=async()=>late.promise;
  await focus();
  s.db.personalTargets=async()=>manual;
  await reconnect();
  await act(async()=>{late.resolve([]);});
  assert.equal(target(),1700);
  s.db.personalTargets=async()=>{throw Error('write response missing');};
  await act(async()=>{await assert.rejects(s.store.saveTargets(1,{water:300},today));});
  assert.equal(profile().targetStatus,'error');
  assert.equal(target(),null);
  const reset=[{day:today,values:{},version:2,currentProfile:metrics},...manual];
  s.db.personalTargets=async()=>reset;
  await reconnect();
  assert.equal(target(),1264);
});

test('NUT.2 · changing users invalidates a pending read and a stale save',async t=>{
  const first=deferred();
  const s=await mount(t,undefined,{personalTargets:async id=>id==='A'?first.promise:[]});
  await act(async()=>{s.emit('SIGNED_IN',{user:{id:'B'}});});
  await act(async()=>{first.resolve(manual);});
  assert.equal(s.store.activeProfile.user_id,'B');
  assert.deepEqual(s.store.activeProfile.targetHistory,[]);
  s.db.personalTargets=async id=>id==='A'?manual:[];
  await act(async()=>{s.emit('SIGNED_IN',{user:{id:'A'}});});
  assert.deepEqual(s.store.activeProfile.targetHistory,manual);
  const gate=deferred();
  s.db.personalTargets=async id=>id==='A'?gate.promise:[];
  const pending=s.store.saveTargets(1,{water:250},today);
  await act(async()=>{s.emit('SIGNED_IN',{user:{id:'B'}});});
  gate.resolve([{day:today,values:{water:250},version:2},...manual]);
  await assert.rejects(pending,/Session changed/);
  assert.equal(s.store.activeProfile.user_id,'B');
  assert.deepEqual(s.store.activeProfile.targetHistory,[]);
});

test('NUT.2 · client rejects malformed, incomplete or stale target reads and unconfirmed profile writes',async t=>{
  const owner='Actor';
  let response;
  globalThis.__nut2History={
    auth:{getSession:async()=>({data:{session:{access_token:'synthetic',user:{id:owner}}}}),
      getUser:async()=>({data:{user:{id:owner}}})},
    rpc:()=>({setHeader(){return this;},abortSignal(){return Promise.resolve(response);}}),
    from(){throw Error('Unversioned profile write attempted');},
  };
  t.after(()=>{delete globalThis.__nut2History;});
  const source=readFileSync(new URL('../src/lib/db.ts',import.meta.url),'utf8')
    .replace("import { supabase } from './supabase';",'const supabase = globalThis.__nut2History;')
    .replace("'../utils/helpers'",JSON.stringify(new URL('../src/utils/helpers.ts',import.meta.url).href))
    .replace("'./mealMacros.ts'",JSON.stringify(new URL('../src/lib/mealMacros.ts',import.meta.url).href));
  const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2023}}).outputText;
  const db=await import('data:text/javascript;base64,'+Buffer.from(output).toString('base64'));
  for(const data of [null,{},[null],[{...manual[0],version:2}],[{...manual[0],day:'2026-02-31'}],
      [{...manual[0],values:{typo:1}}],[{...manual[0],values:{calories:null}}],[{...manual[0],priorProfile:{}}]]) {
    response={data};
    await assert.rejects(db.personalTargets(owner),/Targets unavailable/);
  }
  response={data:[]};
  assert.deepEqual(await db.personalTargets(owner),[]);
  await assert.rejects(db.personalTargets(owner,{expected:0,values:{},day:today}),/not confirmed/);
  const profile={...metrics,id:owner,user_id:owner,records:{[today]:{weight:55}},targetHistory:manual,targetStatus:'ready'};
  await assert.rejects(db.syncProfile({...profile,height:165},profile),/Profile revision unavailable/);
  response={error:{code:'PGRST202'}};
  await assert.rejects(db.syncProfile({...profile,height:165},profile),{code:'PGRST202'});
  await assert.rejects(db.completeOnboarding(owner,{...metrics,name:'Test',age:17}),/datos personales/);
});
