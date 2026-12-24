import {readFile} from 'node:fs/promises';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
import ts from 'typescript';
import { createRecordIntent, createResetIntent, RecordPersistenceError, recordIntentDbUrl } from './record-intent-db.mjs';
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const methods=['fetchUserData','syncProfile','syncAvatarPath','completeOnboarding','fetchRecordSnapshot','commitRecordIntent','resolveRecordIntent','createRecordIntent','createResetIntent'];
const imports={'./usePreferences.ts':new URL('../../src/hooks/usePreferences.ts',import.meta.url).href,react:import.meta.resolve('react'),'../utils/helpers':new URL('../../src/utils/helpers.ts',import.meta.url).href,
 '../lib/habitDraft':new URL('../../src/lib/habitDraft.ts',import.meta.url).href,
 '../lib/coachConversation':new URL('../../src/lib/coachConversation.ts',import.meta.url).href,
 '../lib/supabase':url('export const supabase={auth:{getSession:()=>globalThis.__atomicStore.session(),onAuthStateChange:cb=>{globalThis.__atomicStore.emit=cb;return{data:{subscription:{unsubscribe(){}}}}}}};'),
 '../lib/db':url([
  `export { intentHasMealMacros, mealMacrosUnavailableMessage, RecordPersistenceError } from ${JSON.stringify(recordIntentDbUrl)};`,
  ...methods.map(n=>`export const ${n}=(...a)=>globalThis.__atomicStore.db.${n}(...a);`),
 ].join('\n')),
 'react-hot-toast':url('export default {error:(m,o)=>{globalThis.__atomicStore.errors.push(m);globalThis.__atomicStore.notifications.push({message:m,id:o?.id});},success(){}};')};
const source=await readFile(new URL('../../src/hooks/useAppStore.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2023}}).outputText;
const withTargets=url(`export * from ${JSON.stringify(imports['../lib/db'])};
  export const personalTargets=(...args)=>globalThis.__atomicStore.db.personalTargets(...args);`);
export {act};
export const generation='22222222-2222-4222-8222-222222222222';
export const nextGeneration='33333333-3333-4333-8333-333333333333';
export const record={generation,version:null,dateStr:'2026-11-11',date:new Date('2026-11-11T12:00:00'),meals:[],workouts:[],water:0,steps:0};
export const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
export const failure=kind=>new RecordPersistenceError(kind,kind);
export async function mount(t,session=async()=>({data:{session:{user:{id:'A'}}}}),{mealMacrosWritable=false,personalTargets}={}){
 const modules=personalTargets?{...imports,'../lib/db':withTargets}:imports;
 const {AppStoreProvider,useAppStore}=await import(url(code.replace(/from ["']([^"']+)["']/g,
  (_,s)=>'from '+JSON.stringify(modules[s]||import.meta.resolve(s)))));
 const dom=new JSDOM('<div id="root"></div>',{pretendToBeVisual:true});const saved={};
 for(const n of ['window','document','IS_REACT_ACT_ENVIRONMENT'])saved[n]=globalThis[n];
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const state={errors:[],notifications:[],session,calls:[],receipts:new Map(),mutationCount:0,server:{protocol:'atomic',mealMacrosWritable,generation,records:{}}};
 let sequence=0;
 state.db={
  fetchUserData:async id=>({id,user_id:id,name:id,activity:'Activo',...(personalTargets?{targetStatus:'loading'}:{}),recordProtocol:'atomic',mealMacrosWritable:state.server.mealMacrosWritable,recordGeneration:state.server.generation,records:structuredClone(state.server.records)}),
  personalTargets,syncProfile:async()=>{},syncAvatarPath:async()=>{},completeOnboarding:async()=>{},
  fetchRecordSnapshot:async()=>structuredClone(state.server),
  createRecordIntent:(record,...args)=>({...createRecordIntent(record,...args),record:structuredClone(record)}),
  createResetIntent,
  resolveRecordIntent:async(owner,intent,mode)=>{
   const receipt=state.receipts.get(intent.operationId)??null;
   const status=receipt?'confirmed':mode==='discard'||state.server.generation!==intent.generation?'superseded':'unknown';
   return {status,receipt,generation:state.server.generation,snapshot:structuredClone(state.server)};
  },
  commitRecordIntent:async(owner,intent)=>{
   state.calls.push({owner,intent:structuredClone(intent)});
   if(state.receipts.has(intent.operationId))return state.receipts.get(intent.operationId);
   if(intent.generation!==state.server.generation)throw failure('conflict');
   const version=String(++sequence),newGeneration=sequence===1?nextGeneration:crypto.randomUUID();state.mutationCount++;
   state.server={...state.server,generation:newGeneration,records:intent.kind==='reset'?{}:{...state.server.records,
    [intent.date]:{...structuredClone(intent.record),version,generation:newGeneration}}};
   const receipt={operation_id:intent.operationId,generation:newGeneration,version};state.receipts.set(intent.operationId,receipt);return receipt;
  },
 };
 globalThis.__atomicStore=state;
 function Probe(){const store=useAppStore();React.useLayoutEffect(()=>{state.store=store;});return React.createElement('p',null,store.loading?'loading':store.activeProfile?.name??'signed out');}
 const{createRoot}=await import('react-dom/client');const root=createRoot(document.getElementById('root'));
 await act(async()=>root.render(React.createElement(AppStoreProvider,null,React.createElement(Probe))));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();for(const[n,v]of Object.entries(saved))globalThis[n]=v;});return state;
}
