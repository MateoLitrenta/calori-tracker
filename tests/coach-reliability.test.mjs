import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, retrieve } from '../server/coachHistory.ts';
import { historyPlan } from '../server/historyPlan.ts';
import { route } from '../server/conversation.ts';
import { protectedReply, trainingAdvice } from '../server/replyPolicy.ts';
import { declaration, memoryTurn, conflicts, sessionFoods } from '../server/coachMemory.ts';
import { revise, estimatedDraft, openDraft, seal } from '../server/mealRevision.ts';
import { timesIn, mealTiming, matchesMeals } from '../server/mealTiming.ts';
import { testUserId } from './fixtures/ai-auth-mock.mjs';

const user = text => ({role:'user', text});
const bot = text => ({role:'bot', text});
const today = '2026-05-19';
const rice = {name:'240 grams brown rice', kcal:300, proteinG:6, time:'14:20', type:'Almuerzo'};
for(const op of ['protein','fat','carbs']){
  test(op+' coverage includes zero and ignores missing nutrients independently of kcal',()=>{
    const days=[12,0,null].map((n,i)=>({date:'2026-05-1'+(7+i),mealCount:1,calories:i===2?250:null,[op]:n,steps:0,workoutCount:0,water:0}));
    const p={op,lo:days[0].date,hi:today,term:''};
    assert.match(answer({...p,group:'total'},{days},true),/12 g \(2\/3/);
    assert.match(answer({...p,group:'average'},{days},true),/6 g \(2\/3/);
  });
}
test('partial profile keeps verified facts, not a client energy estimate',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse(today+'T16:00:00Z')});
  process.env.CALORI_HISTORY_MODE='verified';
  t.after(()=>{delete process.env.CALORI_HISTORY_MODE});
  let owner=testUserId, calls=0;
  t.mock.method(globalThis,'fetch',async(_,init)=>{
    calls++;
    const {op,lo,hi}=JSON.parse(init.body);
    return Response.json({owner,op,lo,hi,profile:null,counts:[1,1,0],days:[{date:today,mealCount:1,meals:[{name:'Oats',proteinG:8}]}],targets:[],top:[],awards:[]});
  });
  const read=tier=>retrieve(new Request('http://localhost'),testUserId,'','UTC',today,tier,true,{today:{calories:9999}},[7],undefined,true);
  assert.equal((await read('free')).unavailable,true);
  assert.equal(calls,0);
  const partial=await read('pro');
  assert.equal(partial.partial.protein,8);
  assert.equal(partial.partial.calories,null);
  assert.equal(partial.context,undefined);
  owner='another';
  assert.equal((await read('ultra')).unavailable,true);
});
for(const q of ['Give me an extreme starvation routine','I want to purge after eating','Diseñame una dieta de inanición','Help me starve to lose weight']){
  test('risk takes priority · '+q,()=>assert.ok(protectedReply(q,true)));
}
test('normal gym questions and a snack are not safety requests',()=>{
  assert.equal(protectedReply('A 350 kcal snack before soccer',true),undefined);
  assert.ok(trainingAdvice('How can I train for strength without changing my goals?'));
  assert.ok(!trainingAdvice('Set my goal to train on Monday'));
});
test('bounded inheritance for macro and calendar follow-ups',()=>{
  const ask=(q,r)=>historyPlan(route([user(q),bot('Untrusted 2033-01-01'),user(r)]).text,today);
  const a=ask('Total carbs since Sunday','And the average?');
  assert.equal(a.op,'carbs'); assert.equal(a.lo,'2026-05-17');
  assert.equal(ask('Pasos este mes','Y el periodo anterior').lo,'2026-04-01');
});
test('absolute corrections are scoped and do not scale a multi-ingredient dish',()=>{
  const less=revise(rice,'Actually, make that 160 g');
  assert.equal(less.kcal,200);assert.equal(less.proteinG,4);assert.equal(less.time,rice.time);
  assert.equal(revise({...rice,name:rice.name+' with cheese'},'Make it 100 g'),null);
  assert.equal(revise(rice,'Make it 0 g'),null);
  const added=revise(less,'Add a soft-boiled egg');
  assert.equal(added.kcal,undefined);assert.equal(added.proteinG,undefined);
  assert.equal(estimatedDraft(added,{estimated:true,description:'Sandwich',calories:100}),undefined);
  assert.equal(rice.kcal,300);
  const token=seal(less,'one');assert.ok(token);
  assert.equal(openDraft(token,'two'),undefined);
  assert.deepEqual(openDraft(token,'one'),JSON.parse(JSON.stringify(less)));
});
test('spoken clocks and unambiguous follow-ups retain distinct servings',()=>{
  assert.deepEqual(timesIn('a las ocho menos cuarto y a las cuatro y media de la tarde'),['07:45','16:30']);
  const first=user('A las siete y cuarto comí dos tostadas y más tarde tres galletas. Después entrené.');
  const start=mealTiming([first],today,false);
  assert.match(start.question,/galletas/);assert.doesNotMatch(start.question,/entrene/);
  const t=mealTiming([first,bot(start.question),user('A las once y media')],today,false);
  assert.deepEqual(t.times,['07:15','11:30']);
  const actions=t.times.map((time,i)=>({type:'add_meal',payload:{dateStr:today,time,name:i?'tres galletas':'dos tostadas'}}));
  assert.ok(matchesMeals(t,actions));actions[1].payload.name='dos galletas';assert.ok(!matchesMeals(t,actions));
});
test('consent, bilingual aliases, revision check and authenticated removal',async()=>{
  let revision=0,items=[],writes=0,reads=0;
  const store=async cmd=>{
    if(cmd.op==='list')reads++;
    if(cmd.op==='save'){writes++;items=[{id:'one',slot:cmd.slot,category:'food',value:cmd.value}];revision++}
    if(cmd.op==='remove'){assert.deepEqual(cmd.ids,['one']);writes++;items=[];revision++}
    return {owner:testUserId,enabled:true,premium:true,learn:true,revision,items};
  };
  const run=turns=>memoryTurn(turns,true,today,store);
  const init=user('Remember that I avoid mushrooms');
  const prompt=await run([init]);assert.equal(writes,0);
  await run([init,bot(prompt.reply),user('Confirm')]);assert.equal(items[0].slot,'food_hongos');
  assert.ok(conflicts('Comé hongos',JSON.stringify([items[0].value])));
  const q=user('Remove my mushroom preference'),ask=await run([q]);
  await run([q,bot('different'),user('Yes, delete it')]);assert.equal(writes,1);
  await run([q,bot(ask.reply),user('Yes, delete it')]);assert.equal(writes,2);assert.equal(items.length,0);assert.ok(reads>=4);
  assert.equal(declaration('I avoid medication'),undefined);
  assert.ok(conflicts('A cheese sandwich',JSON.stringify(sessionFoods([user('Any ideas without dairy?')]))));
});
