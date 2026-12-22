import assert from 'node:assert/strict';
import test from 'node:test';
import { categoryValue, preferenceSession, preferenceSnapshot } from '../src/lib/personalPreferences.ts';
import { orderCoachStarters } from '../src/utils/coachStarters.ts';

const initial = { diet:'vegetarian', extras:['quick'], frequency:'regular', sports:['gym','football'],
  pace:'steady', barriers:['time'], coach:['food'], reminders:false };
const server = (patch = {}) => ({ owner:'A', revision:0, initial, overrides:{}, conflict:false, ...patch });
async function start(request) {
  const session = preferenceSession('A', request);
  const stop = session.subscribe(() => {});
  await session.snapshot().reload();
  return { state:session.snapshot, stop };
}

test('UX.4B · distinguishes a legacy account, a partial choice, a negative answer and explicit clears', () => {
  const read = patch => preferenceSnapshot('A',server(patch)).values;
  assert.deepEqual(read({initial:{}}), {});
  assert.deepEqual(read({initial:{}, overrides:{food:{extras:['budget']}}}), {extras:['budget']});
  assert.deepEqual(read({}), initial);
  assert.deepEqual(read({overrides:{food:{}, training:{frequency:'none'}, reminders:{}}}),
    {frequency:'none', pace:'steady', barriers:['time'], coach:['food']});
  assert.deepEqual(read({initial:{frequency:'none',sports:['none'],extras:[],reminders:false}}),
    {frequency:'none',reminders:false});
  assert.deepEqual(read({overrides:{food:{},training:{},pace:{},coach:{},reminders:{}}}), {});
  assert.deepEqual(categoryValue('training',{...initial,frequency:'none'}),{frequency:'none'});
  assert.deepEqual(categoryValue('training',initial),{frequency:'regular',sports:['gym','football']});
});

test('UX.4B · rejects cross-owner and malformed replies without exposing profile fields', () => {
  for (const patch of [{owner:'B'},{revision:-1},{revision:1.2},{initial:null},{overrides:null},
    {conflict:'false'},{overrides:{unknown:{}}},{overrides:{coach:{reminders:false}}},
    {overrides:{training:{frequency:'none',sports:['gym']}}},{overrides:{pace:{barriers:['food','food']}}},
    {overrides:{food:{diet:'secret'}}},{overrides:{reminders:{reminders:1}}}])
    assert.throws(()=>preferenceSnapshot('A',server(patch)));
  assert.deepEqual(preferenceSnapshot('A',server({initial:{...initial, weight:75,activity:'high',name:'N'}})).values, initial);
});

test('UX.4B · saves only a changed category and reranks only eligible Coach starters', async () => {
  const log=[];
  const {state}=await start(async (owner,c)=>{
    log.push({owner,...c});
    return c.op==='read'?server():server({revision:1,overrides:{coach:c.value}});
  });
  const prompts=['Pasos registrados','Revisar mi comida','Ver mi actividad'];
  const ordered=()=>orderCoachStarters(prompts,'training',state().values.coach);
  assert.equal(ordered()[0],prompts[1]);
  await state().save('training',{sports:['football','gym'],frequency:'regular'},0);
  assert.equal(log.length,1);
  assert.equal(await state().save('coach',{...initial, coach:['training']},0),'saved');
  assert.deepEqual(log[1],{op:'save',owner:'A',category:'coach',value:{coach:['training']},revision:0});
  assert.equal(ordered()[0],prompts[2]);
  assert.deepEqual(new Set(ordered()),new Set(prompts));
  assert.deepEqual(orderCoachStarters(prompts,'data_quality',state().values.coach),prompts);
  assert.deepEqual(state().values,{...initial,coach:['training']});
});

test('UX.4B · coalesces duplicate reads, blocks duplicate saves and ignores delayed reads', async () => {
  const delayed=Promise.withResolvers(), saving=Promise.withResolvers();
  let reads=0,writes=0;
  const {state}=await start(async (_,c)=>{
    if(c.op==='read')return ++reads===1?server():delayed.promise;
    writes++;return saving.promise;
  });
  const first=state().reload(),second=state().reload();
  await Promise.resolve();
  const pending=state().save('reminders',{reminders:true},0);
  assert.equal(await state().save('reminders',{reminders:true},0),'error');
  assert.deepEqual([reads,writes],[2,1]);
  saving.resolve(server({revision:1,overrides:{reminders:{reminders:true}}}));
  assert.equal(await pending,'saved');
  delayed.resolve(server());
  await Promise.all([first,second]);
  assert.equal(state().values.reminders,true);
  assert.equal(state().revision,1);
});

test('UX.4B · recovery after lost reply reuses the original revision even if reconnect already refreshed',async()=>{
  let snapshot=server(),attempts=0;
  const {state}=await start(async (_,c)=>{
    if(c.op==='read')return snapshot;
    assert.equal(c.revision,0);
    if(++attempts===1){snapshot=server({revision:1,overrides:{coach:{}}});throw Error('lost reply');}
    return snapshot;
  });
  assert.equal(await state().save('coach',{},0),'error');
  assert.deepEqual(state().values.coach,['food']);
  await state().reload();
  assert.equal(await state().save('coach',{},0),'saved');
  assert.equal(state().values.coach,undefined);
  assert.equal(state().revision,1);
});

test('UX.4B · retains the last confirmed state on a failed read or an unproven write',async()=>{
  let reply=null;
  const {state}=await start(async()=>reply);
  assert.equal(state().status,'error');
  reply=server();await state().reload();
  for(reply of [server(),server({revision:1}),server({owner:'B'}),server({revision:1,overrides:{coach:{coach:['training']}}}),null]){
    assert.equal(await state().save('coach',{},0),'error');
    assert.deepEqual(state().values,initial);
  }
  await state().reload();
  assert.deepEqual(state().values,initial);
});

test('UX.4B · a conflicting device never silently rebases the editing session',async()=>{
  let requests=0;
  const {state}=await start(async(_,c)=>{
    if(c.op==='read')return server();
    requests++;
    return server({revision:1,overrides:{food:{diet:'vegan'}},conflict:true});
  });
  for(let i=0;i<2;i++)assert.equal(await state().save('food',{diet:'any'},0),'conflict');
  assert.equal(requests,1);
  assert.equal(state().values.diet,'vegan');
});

test('UX.4B · invalidated session cannot confirm a late response or issue further writes',async()=>{
  const late=Promise.withResolvers();
  let calls=0;
  const {state,stop}=await start(async (_,c)=>{calls++;return c.op==='read'?server():late.promise;});
  const pending=state().save('food',{},0);
  stop();
  late.resolve(server({revision:1,overrides:{food:{}}}));
  assert.equal(await pending,'error');
  assert.equal(await state().save('pace',{},0),'error');
  assert.equal(calls,2);
  const other=preferenceSession('B',async()=>server({owner:'B',initial:{}}));
  other.subscribe(()=>{});
  await other.snapshot().reload();
  assert.deepEqual(other.snapshot().values,{});
});
