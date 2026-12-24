import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

const owner='11111111-1111-4111-8111-111111111111', generation='22222222-2222-4222-8222-222222222222';
const nextGeneration='33333333-3333-4333-8333-333333333333', id='44444444-4444-4444-8444-444444444444';
let state;
globalThis.__atomicDb={auth:{
  getSession:async()=>({data:{session:{access_token:state.token,user:{id:state.owner}}},error:null}),
  getUser:async token=>{assert.equal(token,state.token);return{data:{user:{id:state.owner}},error:state.authError};},
},rpc(name,args){const call={name,args:structuredClone(args)};state.calls.push(call);return{
  setHeader(k,v){call[k]=v;return this;},abortSignal(){return Promise.resolve(state.respond(call));},
};},from(){throw Error('Legacy writes/read fallback not expected');}};
const source=(await readFile(new URL('../src/lib/db.ts',import.meta.url),'utf8'))
 .replace("import { supabase } from './supabase';",'const supabase=globalThis.__atomicDb;')
 .replace("'../utils/helpers'",JSON.stringify(new URL('../src/utils/helpers.ts',import.meta.url).href))
 .replace("'./mealMacros.ts'",JSON.stringify(new URL('../src/lib/mealMacros.ts',import.meta.url).href));
const db=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2023}}).outputText).toString('base64'));
const draft=()=>({dateStr:'2026-11-11',date:new Date('2026-11-11T12:00:00'),version:'9007199254740993',generation,
 steps:123,water:500,weight:70.5,meals:[{id,name:'Long\nmeal description',type:'Cena',calories:400,details:'Notes\nkept',photo_path:owner+'/meal.jpg'}],workouts:[]});
const reset=()=>{state={owner,token:'synthetic-token-A',calls:[],respond:({args})=>({data:{operation_id:args.p_operation_id,day_id:id,version:'9007199254740994',generation:nextGeneration},error:null,status:200})};};

test('atomic client sends a full owner-free payload and preserves bigint tokens as strings',async()=>{
 reset();const intent=db.createRecordIntent(draft());const receipt=await db.commitRecordIntent(owner,intent);
 assert.equal(receipt.version,'9007199254740994');assert.equal(state.calls.length,1);
 const c=state.calls[0];assert.equal(c.name,'calori_save_daily_record_v1');assert.equal(c.Authorization,'Bearer synthetic-token-A');
 assert.equal(c.args.p_expected_version,'9007199254740993');assert.equal(c.args.p_generation,generation);
 assert.deepEqual(c.args.p_day,{steps:123,water_ml:500,weight:70.5,
  meals:[{id,description:'Long\nmeal description',meal_type:'Cena',calories:400,time_str:null,meal_details:'Notes\nkept',photo_path:owner+'/meal.jpg'}],workouts:[]});
 assert.ok(!('user_id'in c.args)&&!('user_id'in c.args.p_day.meals[0]));
});
test('a lost response replays exactly one identical operation, without another intention or entry ID',async()=>{
 reset();let n=0;const reply=state.respond;state.respond=c=>++n===1?{data:null,error:{code:'',message:'lost after commit'},status:0}:reply(c);
 const intent=db.createRecordIntent(draft());await db.commitRecordIntent(owner,intent);
 assert.equal(state.calls.length,2);assert.deepEqual(state.calls[0],state.calls[1]);
});
test('network retries are bounded and an explicit retry retains the original operation',async()=>{
 reset();state.respond=()=>({data:null,error:{code:''},status:0});const intent=db.createRecordIntent(draft());
 await assert.rejects(db.commitRecordIntent(owner,intent),e=>e.kind==='ambiguous');assert.equal(state.calls.length,2);
 await assert.rejects(db.commitRecordIntent(owner,intent),e=>e.kind==='ambiguous');assert.equal(state.calls.length,4);
 assert.ok(state.calls.every(c=>c.args.p_operation_id===intent.operationId));
});
test('an authentication failure after an uncertain first write cannot discard its ambiguous intention',async()=>{
 reset();const intent=db.createRecordIntent(draft());state.respond=()=>{state.authError={status:0};return{data:null,error:{code:''},status:0};};
 await assert.rejects(db.commitRecordIntent(owner,intent),e=>e.kind==='ambiguous');assert.equal(state.calls.length,1);
 state.authError=null;state.respond=({args})=>({data:{operation_id:args.p_operation_id,day_id:id,version:'2',generation:nextGeneration},error:null,status:200});
 await db.commitRecordIntent(owner,intent);assert.equal(state.calls[1].args.p_operation_id,state.calls[0].args.p_operation_id);
});
test('a retry rejected by JWT validation before ledger lookup preserves uncertainty',async()=>{
 reset();let n=0;state.respond=()=>++n===1?{data:null,error:{code:''},status:0}:{data:null,error:{code:'PGRST301'},status:401};
 await assert.rejects(db.commitRecordIntent(owner,db.createRecordIntent(draft())),e=>e.kind==='ambiguous');assert.equal(state.calls.length,2);
});
test('uncertainty survives a later explicit click whose authentication fails before dispatch',async()=>{
 reset();const intent=db.createRecordIntent(draft());state.respond=()=>({data:null,error:{code:''},status:0});
 await assert.rejects(db.commitRecordIntent(owner,intent),e=>e.kind==='ambiguous');const original=state.calls[0].args.p_operation_id;
 state.authError={status:0};await assert.rejects(db.commitRecordIntent(owner,intent),e=>e.kind==='ambiguous');assert.equal(state.calls.length,2);
 state.authError=null;state.respond=({args})=>({data:{operation_id:args.p_operation_id,day_id:id,version:'2',generation:nextGeneration},error:null,status:200});
 await db.commitRecordIntent(owner,intent);assert.equal(state.calls[2].args.p_operation_id,original);
});
test('conflicts, inactive protocol and invalid input never trigger an automatic replay',async()=>{
 for(const[code,status,kind]of[['PT409',409,'conflict'],['PT503',503,'inactive'],['22023',400,'invalid']]){
  reset();state.respond=()=>({data:null,error:{code},status});await assert.rejects(db.commitRecordIntent(owner,db.createRecordIntent(draft())),e=>e.kind===kind);assert.equal(state.calls.length,1);
 }
});
test('account change or expired authentication stops before any RPC',async()=>{
 reset();state.owner='other-account';await assert.rejects(db.commitRecordIntent(owner,db.createRecordIntent(draft())),e=>e.kind==='session');assert.equal(state.calls.length,0);
 reset();state.authError={status:401};await assert.rejects(db.commitRecordIntent(owner,db.createRecordIntent(draft())),e=>e.kind==='session');assert.equal(state.calls.length,0);
});
test('malformed receipts never confirm success; original intention remains usable',async()=>{
 reset();state.respond=()=>({data:{operation_id:'different',generation:nextGeneration},error:null,status:200});
 await assert.rejects(db.commitRecordIntent(owner,db.createRecordIntent(draft())),e=>e.kind==='ambiguous');
});
test('snapshot validates ownership and maps versions and generation without losing details',async()=>{
 reset();const row={id,user_id:owner,date:'2026-11-11',version:'9007199254740994',steps:123,water_ml:500,weight:70.5,
 meals:[{id,user_id:owner,daily_log_id:id,description:'Long\ntext',meal_type:'Cena',calories:400,meal_details:'Notes',photo_path:owner+'/meal.jpg'}],workouts:[]};
 state.respond=()=>({data:{protocol:'atomic',generation:nextGeneration,records:[row]},error:null,status:200});
 const s=await db.fetchRecordSnapshot(owner);assert.equal(s.records['2026-11-11'].version,row.version);assert.equal(s.records['2026-11-11'].generation,nextGeneration);assert.equal(s.records['2026-11-11'].meals[0].details,'Notes');
 row.meals[0].user_id='foreign';await assert.rejects(db.fetchRecordSnapshot(owner),e=>e.kind==='invalid');
});
test('reset has its own durable intention and does not use the legacy delete RPC',async()=>{
 reset();const intent=db.createResetIntent(generation);
 state.respond=()=>({status:200,data:{operation_id:intent.operationId,generation:nextGeneration,deleted_days:0}});
 await db.commitRecordIntent(owner,intent);
 assert.equal(state.calls[0].name,'calori_reset_daily_records_v1');assert.deepEqual(state.calls[0].args,{p_operation_id:intent.operationId,p_generation:generation});
});
test('modern RPC versions must be decimal strings, never already-rounded JavaScript numbers or arrays',async()=>{
 for(const version of [9007199254740993,['1']]){
  reset();state.respond=()=>({data:{protocol:'atomic',generation,records:[{id,user_id:owner,date:'2026-11-11',version,meals:[],workouts:[]}]},error:null,status:200});
  await assert.rejects(db.fetchRecordSnapshot(owner),e=>e.kind==='invalid');
  const intent=db.createRecordIntent(draft());state.respond=()=>({data:{operation_id:intent.operationId,day_id:id,version,generation},error:null,status:200});
  await assert.rejects(db.commitRecordIntent(owner,intent),e=>e.kind==='ambiguous');
 }
});
test('saving another day field preserves empty strings and nullable legacy child fields',()=>{
 const r={...draft(),water:777,meals:[{id,name:'',type:'Cena',calories:null,time:'',details:'',photo_path:null}],
  workouts:[{id,activity:null,duration:null,calories:null,muscles:[],details:'',time:'',distance:0,pace:''}]};
 const p=db.recordPayload(r);assert.equal(p.meals[0].description,'');assert.equal(p.meals[0].time_str,'');assert.equal(p.meals[0].meal_details,'');
 assert.equal(p.meals[0].calories,null);assert.equal(p.workouts[0].time_str,'');assert.equal(p.workouts[0].workout_details,'');assert.equal(p.workouts[0].pace_str,'');assert.equal(p.workouts[0].distance_km,0);
});

test('record intents and snapshots preserve zero, explicit unknown and omitted meal macros', async () => {
 reset();
 const record=draft();
 Object.assign(record.meals[0],{proteinG:0,carbsG:22.1,fatG:null});
 const intent=db.createRecordIntent(record,true);
 await db.commitRecordIntent(owner,intent);
 const sent=state.calls[0].args.p_day.meals[0];
 assert.equal(sent.protein_g,0);assert.equal(sent.carbs_g,22.1);assert.equal(sent.fat_g,null);
 const legacy=db.recordPayload(draft()).meals[0];
 assert.ok(!('protein_g' in legacy)&&!('carbs_g' in legacy)&&!('fat_g' in legacy));
 const row={id,user_id:owner,date:record.dateStr,version:'2',
  meals:[{...sent,user_id:owner,daily_log_id:id}],workouts:[]};
 state.respond=()=>({data:{protocol:'atomic',mealMacrosWritable:true,generation,records:[row]},error:null,status:200});
 const snapshot=await db.fetchRecordSnapshot(owner);
 assert.equal(snapshot.mealMacrosWritable,true);
 const meal=snapshot.records[record.dateStr].meals[0];
 assert.equal(meal.proteinG,0);assert.equal(meal.carbsG,22.1);assert.equal(meal.fatG,null);
 delete row.meals[0].protein_g;
 assert.equal((await db.fetchRecordSnapshot(owner)).records[record.dateStr].meals[0].proteinG,undefined);
});

test('invalid meal macros cannot be serialized as a clear or dispatched to PostgREST', () => {
 for(const proteinG of [NaN,Infinity,-0.01,1.25,100000.1]){
  reset();const record=draft();record.meals[0].proteinG=proteinG;
  assert.throws(()=>db.createRecordIntent(record,true),e=>e.kind==='invalid');
  assert.equal(state.calls.length,0);
 }
});

test('only the current atomic writer can advertise macro writes on an empty account', async () => {
 for(const [protocol,marker,expected] of [
  ['atomic',undefined,false],['atomic','true',false],['atomic',false,false],
  ['prepared',true,false],['read_only',true,false],['atomic',true,true]
 ]){
  reset();
  state.respond=()=>({data:{protocol,mealMacrosWritable:marker,generation,records:[]},error:null,status:200});
  assert.equal((await db.fetchRecordSnapshot(owner)).mealMacrosWritable,expected);
 }
});

test('without the writer contract, compatible edits omit old macro keys and new values cannot dispatch', async () => {
 reset();
 const record=draft();
 Object.assign(record.meals[0],{proteinG:0,carbsG:12.3,fatG:null});
 const baseline=structuredClone(record.meals);
 record.steps=900;
 const compatible=db.createRecordIntent(record,false,baseline);
 assert.equal(db.intentHasMealMacros(compatible),false);
 await db.commitRecordIntent(owner,compatible);
 const sent=state.calls[0].args.p_day.meals[0];
 assert.equal(sent.calories,400);
 assert.ok(!('protein_g' in sent)&&!('carbs_g' in sent)&&!('fat_g' in sent));
 assert.equal(state.calls[0].args.p_day.steps,900);
 assert.equal(db.intentHasMealMacros(db.createRecordIntent(record,true)),true);
 for(const [key,value] of [['carbsG',null],['carbsG',12.4],['fatG',0]]){
  const changed=structuredClone(record);
  changed.meals[0][key]=value;
  assert.throws(()=>db.createRecordIntent(changed,false,baseline),e=>e.kind==='inactive');
 }
 assert.throws(()=>db.createRecordIntent(record),e=>e.kind==='inactive');
 assert.equal(state.calls.length,1);
 assert.deepEqual(record.meals,baseline);
});

test('a stale macro form gets a definite contract rejection without legacy fallback or replay', async () => {
 reset();
 const record=draft();
 record.meals[0].proteinG=0;
 const intent=db.createRecordIntent(record,true);
 state.respond=()=>({data:null,error:{code:'PT503',message:'MEAL_MACRO_WRITE_UNAVAILABLE'},status:503});
 await assert.rejects(db.commitRecordIntent(owner,intent),e=>e.kind==='inactive'&&e.message===db.mealMacrosUnavailableMessage);
 assert.equal(state.calls.length,1);
 assert.equal(state.calls[0].args.p_day.meals[0].protein_g,0);
});

test('IA.1 · verification and discard use separate authenticated endpoints with the exact original parameters', async()=>{
 reset(); const intent=db.createRecordIntent(draft());
 const snapshot={protocol:'atomic',generation:nextGeneration,records:[{id,user_id:owner,date:intent.date,version:'9007199254740994',meals:[],workouts:[]}]};
 const reply=(status,receipt=null)=>({status:200,data:{operation_id:intent.operationId,generation:nextGeneration,status,receipt,snapshot}});
 const receipt=state.respond({args:{p_operation_id:intent.operationId}}).data;
 state.respond=()=>reply('confirmed',receipt);
 assert.deepEqual((await db.resolveRecordIntent(owner,intent,'verify')).receipt,receipt);
 state.respond=()=>reply('superseded');
 assert.equal((await db.resolveRecordIntent(owner,intent,'discard')).status,'superseded');
 assert.deepEqual(state.calls.map(c=>c.name),['calori_record_receipt_v1','calori_record_discard_v1']);
 assert.deepEqual(state.calls[0].args,state.calls[1].args);
 assert.deepEqual(state.calls[0].args.p_day,intent.payload);
 assert.equal(state.calls[0].Authorization,'Bearer synthetic-token-A');
 for(const bad of [reply('confirmed',null),reply('confirmed',{...receipt,operation_id:id}),
  reply('unknown',receipt),reply('not_found'),reply('confirmed',{...receipt,generation}),{data:null,status:204}]){
  state.respond=()=>bad;
  await assert.rejects(db.resolveRecordIntent(owner,intent,'verify'),e=>e.kind==='ambiguous');
 }
 for(const wrong of [{...snapshot,generation},{...snapshot,records:[]},{...snapshot,records:[{...snapshot.records[0],id:owner}]}]){
  state.respond=()=>({status:200,data:{...reply('confirmed',receipt).data,snapshot:wrong}});
  await assert.rejects(db.resolveRecordIntent(owner,intent,'verify'),e=>e.kind==='ambiguous');
 }
 const before=state.calls.length;
 state.owner=id;
 await assert.rejects(db.resolveRecordIntent(owner,intent,'discard'));
 assert.equal(state.calls.length,before);
});
test('IA.1 · a reset needs a new generation and a valid deleted day count',async()=>{
 reset();const intent=db.createResetIntent(generation);
 for(const deleted_days of [undefined,null,1.25,-1,'0']){
  state.respond=()=>({status:200,data:{operation_id:intent.operationId,generation:nextGeneration,deleted_days}});
  await assert.rejects(db.commitRecordIntent(owner,intent),e=>e.kind==='ambiguous');
 }
});

test('IA.1 · logging back into the same account cannot authorize a retry from a previous epoch', async()=>{
 reset();let epoch=1;
 state.respond=()=>{epoch++;state.token='new-epoch';return {status:0,error:{code:''}};};
 const intent=db.createRecordIntent(draft());
 await assert.rejects(db.commitRecordIntent(owner,intent,()=>epoch===1),e=>e.kind==='ambiguous');
 assert.equal(state.calls.length,1);
 await assert.rejects(db.resolveRecordIntent(owner,intent,'discard',()=>epoch===1),e=>e.kind==='session');
 assert.equal(state.calls.length,1);
});
test('IA.1 · an epoch invalidated while validating identity cannot send a write or a fence',async t=>{
 reset();let epoch=1;
 t.mock.method(globalThis.__atomicDb.auth,'getUser',async()=>{epoch++;return {data:{user:{id:owner}}};});
 const intent=db.createRecordIntent(draft());
 await assert.rejects(db.commitRecordIntent(owner,intent,()=>epoch===1),e=>e.kind==='session');
 await assert.rejects(db.resolveRecordIntent(owner,intent,'discard',()=>epoch===2),e=>e.kind==='session');
 assert.equal(state.calls.length,0);
});
