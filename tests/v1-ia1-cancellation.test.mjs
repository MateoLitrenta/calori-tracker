import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { act, mount, record } from './helpers/atomic-store-harness.mjs';
import { recordIntentDbUrl } from './helpers/record-intent-db.mjs';

// Real React controller and retry loop. Replace only the authenticated transport.
const code = Buffer.from(recordIntentDbUrl.split(',')[1], 'base64').toString();

const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
const meal = name => ({id:crypto.randomUUID(),name,type:'Cena',calories:300,time:'21:00'});
const withMeal = (base,name) => ({...base,meals:[...base.meals,meal(name)]});
const makeB = (base, i) => i%3 ? withMeal(base,'B') :
 {...base, workouts:[{id:crypto.randomUUID(),activity:'B',duration:30,calories:123,muscles:[]}]};

test('IA.1 · A → cancel → B cannot deliver A, even for a different day or activity', async t=>{
 const s=await mount(t), commit=s.db.commitRecordIntent, rows=[];
 let active, trace, persisted, index;
 const transport={
  auth:{getSession:async()=>({data:{session:{access_token:'mock',user:{id:'A'}}}}),
   getUser:async()=>({data:{user:{id:'A'}}})},
  rpc(name,args){
   return {setHeader(){return this;},async abortSignal(){
    const i=trace.length;
    const label=args.p_day.workouts.length||args.p_day.meals.some(m=>m.description==='B')?'B':'A';
    trace.push({label,id:args.p_operation_id,delay:(index*(i+1)+i)%5});
    assert.equal(name,'calori_save_daily_record_v1');
    await pause(trace[i].delay);
    const receipt=(i>=2 || persisted && (i===1 || index%4===1)) ? await commit('A',active) : null;
    if(i<2)return {status:0,error:{code:''}};
    return {data:{...receipt,day_id:crypto.randomUUID()},status:200};
   }};
  },
 };
 globalThis.__ia1=transport;
 const db=await import('data:text/javascript;base64,'+Buffer.from(code.replace('const supabase = {};', 'const supabase = globalThis.__ia1;')).toString('base64')+'#ia1');
 t.after(()=>{delete globalThis.__ia1;});
 s.db.commitRecordIntent=(owner,intent)=>{active=intent;return db.commitRecordIntent(owner,intent);};
 const save=async (rec,options)=>{let result;await act(async()=>{result=await s.store.updateRecord(rec.dateStr,rec,options);});return result;};
 for(index=0;index<100;index++){
  persisted=index%2===1; trace=[];
  const offset=n=>new Date(Date.UTC(2026,0,1+index*2+n)).toISOString().slice(0,10);
  const day=offset(0),next=index%4<2?day:offset(1);
  const base=d=>({...record,dateStr:d,...s.store.activeProfile.records[d],generation:s.store.activeProfile.recordGeneration});
  const prior=s.mutationCount;
  let op;
  assert.equal(await save(withMeal(base(day),'A'),{proposalId:crypto.randomUUID(),onUncertain:id=>{op=id;}}),false);
  assert.equal(trace.length,2);assert.equal(trace[0].id,trace[1].id);
  // Before IA.1 Cancel removed the chat card without communicating with the controller.
  let result='card-only';
  if(s.store.resolveRecord){
    assert.equal(op,trace[0].id);
    await act(async()=>{result=await s.store.resolveRecord(op,'discard');});
    assert.equal(result,persisted?'confirmed':'discarded');
    assert.equal(trace.length,2);
  }
  const b=makeB(base(next),index),accepted=await save(b);
  const last=s.server.records[next];
  const found=(index%3?last?.meals:last?.workouts)?.some(x=>x.id===(index%3?b.meals.at(-1):b.workouts[0]).id);
  const countA=s.server.records[day]?.meals.filter(m=>m.name==='A').length??0;
  rows.push({index,countA,persisted,next,kind:index%3?'meal':'workout',result,trace,accepted,found:!!found,delta:s.mutationCount-prior});
 }
 if(process.env.CALORI_IA1_TRACES)await writeFile(process.env.CALORI_IA1_TRACES,JSON.stringify(rows,null,2));
 assert.equal(rows.filter(r=>r.trace.map(x=>x.label).join('')==='AAB'&&r.trace[0].id!==r.trace[2].id&&r.countA===Number(r.persisted)&&r.found&&r.accepted&&r.delta===(r.persisted?2:1)).length,100);
});

for (const kind of ['edit','delete','reset']) {
 test('IA.1 · a verified earlier save never resurrects data after a concurrent '+kind, async t=>{
  const s=await mount(t),commit=s.db.commitRecordIntent;
  let id;
  s.db.commitRecordIntent=async (owner,intent)=>{
   await commit(owner,intent);
   throw Object.assign(Error('lost'),{kind:'ambiguous'});
  };
  const mealA=withMeal(record,'A');
  await act(async()=>assert.equal(await s.store.updateRecord(record.dateStr,mealA,{proposalId:'A',onUncertain:op=>{id=op;}}),false));
  const generation=crypto.randomUUID();
  const later=kind==='edit'?[{...mealA.meals[0],name:'Later'}]:[];
  const records=kind==='reset'?{}:{[record.dateStr]:{...record,meals:later,version:'2',generation}};
  s.server={...s.server,records,generation};
  s.db.fetchRecordSnapshot=()=>assert.fail('no provisioning snapshot RPC in verification');
  await act(async()=>assert.equal(await s.store.resolveRecord(id,'verify'),'changed'));
  assert.equal(s.calls.length,1);
  assert.deepEqual(s.store.activeProfile.records,records);
  assert.equal(await s.store.resolveRecord(id,'verify'),'unknown');
  assert.equal(s.mutationCount,1);
 });
}

test('IA.1 · a reset or another proposal with the same payload never replays a previous save',async t=>{
 const s=await mount(t);
 let id,count=0;
 s.db.commitRecordIntent=async()=>{count++;throw Object.assign(Error('timeout'),{kind:'ambiguous'});};
 const a=withMeal(record,'A');
 await act(async()=>assert.equal(await s.store.updateRecord(record.dateStr,a,{proposalId:'A',onUncertain:op=>{id=op;}}),false));
 await act(async()=>assert.equal(await s.store.updateRecord(record.dateStr,a,{proposalId:'B'}),false));
 await act(async()=>await assert.rejects(s.store.resetData(),/guardado anterior/));
 assert.equal(count,1);
 assert.equal(await s.store.resolveRecord(id,'verify'),'unknown');
 assert.equal(s.mutationCount,0);
 const event=new window.Event('beforeunload',{cancelable:true});
 window.dispatchEvent(event);
 assert.equal(event.defaultPrevented,true);
 await act(async()=>assert.equal(await s.store.resolveRecord(id,'discard'),'discarded'));
 assert.equal(count,1);
 const settled=new window.Event('beforeunload',{cancelable:true});
 window.dispatchEvent(settled);
 assert.equal(settled.defaultPrevented,false);
});

test('IA.1 · a lost discard reply disables replay even with the exact earlier parameters',async t=>{
 const s=await mount(t);let attempts=0;
 s.db.commitRecordIntent=async()=>{attempts++;throw Object.assign(Error('timeout'),{kind:'ambiguous'});};
 await act(async()=>assert.equal(await s.store.updateRecord(record.dateStr,record),false));
 const {operationId}=s.store.recovery;
 const settle=s.db.resolveRecordIntent;
 s.db.resolveRecordIntent=async()=>{throw Error('offline');};
 await act(async()=>assert.equal(await s.store.resolveRecord(operationId,'discard'),'unknown'));
 await act(async()=>assert.equal(await s.store.updateRecord(record.dateStr,record),false));
 assert.equal(attempts,1);
 s.db.resolveRecordIntent=settle;
 await act(async()=>assert.equal(await s.store.resolveRecord(operationId,'discard'),'discarded'));
 assert.equal(s.store.recovery,null);
});

test('IA.1 · a late read cannot publish the previous account or trigger a write on reconnect',async t=>{
 const s=await mount(t);
 let release,checking;
 s.db.commitRecordIntent=async()=>{throw Object.assign(Error('lost'),{kind:'ambiguous'});};
 await act(async()=>assert.equal(await s.store.updateRecord(record.dateStr,record),false));
 const old=s.store, {operationId}=old.recovery;
 const settle=s.db.resolveRecordIntent;
 s.db.resolveRecordIntent=async(...args)=>{await new Promise(r=>{release=r;});return settle(...args);};
 await act(()=>{checking=old.resolveRecord(operationId,'discard');});
 assert.equal(await old.resolveRecord(operationId,'discard'),'busy');
 await act(()=>s.emit('SIGNED_OUT',null));
 await act(()=>s.emit('SIGNED_IN',{user:{id:'A'}}));
 await act(async()=>{
  window.dispatchEvent(new window.Event('online'));
  release();
  assert.equal(await checking,'unknown');
 });
 assert.equal(await old.updateRecord(record.dateStr,record),false);
 assert.equal(s.store.recovery,null);
 assert.equal(s.mutationCount,0);
 assert.deepEqual(s.store.activeProfile.records,{});
});

test('IA.1 · a reset response can be checked independently and never replayed by another save',async t=>{
 const s=await mount(t),commit=s.db.commitRecordIntent;
 s.db.commitRecordIntent=async(...args)=>{await commit(...args);throw Object.assign(Error('lost'),{kind:'ambiguous'});};
 await act(async()=>await assert.rejects(s.store.resetData()));
 assert.equal(s.calls.length,1);
 const id=s.store.recovery.operationId;
 await act(async()=>assert.equal(await s.store.updateRecord(record.dateStr,record),false));
 await act(async()=>assert.equal(await s.store.resolveRecord(id,'verify'),'confirmed'));
 assert.equal(s.calls.length,1);
 assert.equal(s.calls[0].intent.kind,'reset');
 assert.equal(s.store.activeProfile.recordGeneration,s.server.generation);
});
