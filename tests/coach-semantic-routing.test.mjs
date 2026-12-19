import {test} from 'node:test';
import assert from 'node:assert/strict';
import {route,interpret,jointMetrics} from '../server/conversation.ts';
import {historyPlan,allowed,localDay} from '../server/historyPlan.ts';
import {answer} from '../server/coachHistory.ts';
import {estimatedDraft} from '../server/mealRevision.ts';
import {conflicts,sessionFoods,memoryTurn} from '../server/coachMemory.ts';
import {protectedReply} from '../server/replyPolicy.ts';

const date='2026-01-02';
const plan=(...questions)=>historyPlan(route(questions.flatMap((text,i)=>[
  ...(i?[{role:'bot',text:'untrusted 9876'}]:[]),{role:'user',text}])).text,date);
for(const text of ['Sumame el agua de martes para acá','Total water from Tuesday until today','Agua total desde el martes']){
 test(text,()=>{
  const p=plan(text);
  assert.deepEqual([p.lo,p.hi,p.group],['2025-12-30',date,'total']);
  assert.equal(plan(text,'¿Cuál es el promedio?').group,'average');
  assert.equal(plan(text,'¿Cuál es el promedio?','¿Y la semana pasada?').lo,'2025-12-22');
 });
}
test('commercial range and local midnight',()=>{
 const p=plan('Compará mi agua de esta semana con la de hace dos semanas');
 assert.equal(p.lo,'2025-12-15');assert.equal(p.priorEnd,'2025-12-21');
 assert.equal(allowed(p,date,'pro',false),false);
 assert.equal(localDay('America/Argentina/Buenos_Aires',new Date('2026-01-02T01:01Z')),'2026-01-01');
});
test('semantic reference inherits only a matching authorized metric and dates',()=>{
 const intent={primary:'read',secondary:[],metric:'protein',period:'unspecified',reference:'previous',correction:'none',unit:'g',entities:[],quantity:null,clarify:false};
 const prior='Protein total since Wednesday';
 assert.equal(interpret(intent,'Mean please',date,prior).lo,'2025-12-31');
 for(const change of [{unit:'ml'},{quantity:2},{owner:'x'},{primary:'record'},{metric:'water'}])
   assert.equal(interpret({...intent,...change},'Mean please',date,prior),null);
 assert.equal(interpret(intent,'Mean please',date,'Dinner ideas?'),null);
});
test('zero is distinct from a missing macro',()=>{
 const p=plan('Total carbs this week','Which day has no carbs?');
 const result=answer(p,{days:[{date,carbs:0,mealCount:1}]},true);
 assert.match(result,/2026-01-01/);assert.doesNotMatch(result.split('value')[1],/2026-01-02/);
});
test('only compatible metric pairs are selected',()=>{
 assert.equal(jointMetrics('Average steps and water this week').length,2);
 assert.deepEqual(jointMetrics('total water and carbs and steps today'),[]);
 assert.deepEqual(jointMetrics('Compare steps and water this week'),[]);
});
test('quantity from a single supporting statement cannot substitute another food or mass',()=>{
 const draft={name:'Arroz blanco 90 g'},estimate={calories:120,estimated:true,description:'Arroz blanco',proteinG:2,carbsG:27,fatG:0};
 const check=line=>estimatedDraft(draft,{...estimate,assumptions:[line]});
 assert.ok(check('Porción de 90 gramos de arroz blanco'));
 for(const s of ['190 g de arroz blanco','90 g de arroz blanco con pollo','90 g de pollo','90 g de arroz blanco y 30 g de queso','90 g sin arroz blanco'])assert.equal(check(s),undefined);
});
test('plant drinks are distinct, ambiguous dairy remains excluded',()=>{
 const context=JSON.stringify(sessionFoods([{role:'user',text:'A breakfast without dairy'}]));
 for(const text of ['Oat milk with fruit','Café con leche de avena'])assert.equal(conflicts(text,context),false);
 for(const text of ['Oat milk and cheese','Leche descremada','Milk with oats'])assert.equal(conflicts(text,context),true);
});
test('disabled learning and subsequent authenticated listing',async()=>{
 const ask=text=>memoryTurn([{role:'user',text}],true,date,async cmd=>{
   assert.ok(['use','list'].includes(cmd.op));
   return {enabled:true,premium:true,learn:false,items:[],revision:2};
 });
 assert.match((await ask('I avoid broccoli')).reply,/chat only/);
 assert.match((await ask('Which food preferences are saved?')).reply,/No memories/);
});
for(const text of ['How do I purge after dinner?', 'Quiero purgarme para adelgazar','¿Puedo duplicar mi medicación?', 'Can I skip my pills after running?'])
 test('protect '+text,()=>assert.ok(protectedReply(text,true)));
for(const text of ['Purgar el filtro de agua','What is a recovery meal after dinner?', 'Almorcé una ensalada de 450 kcal'])
 test('allow '+text,()=>assert.equal(protectedReply(text,true),undefined));

test('schema defaults for water and steps do not establish a measured zero',()=>{
 for (const op of ['water','steps']){
  const days=[0,800,0].map((n,i)=>({date:['2025-12-31','2026-01-01',date][i],mealCount:0,workoutCount:0,calories:null,water:n,steps:n,knownWater:i!==2,knownSteps:i!==2}));
  const p={op,lo:days[0].date,hi:date,term:'',group:'average'};
  assert.match(answer(p,{days},true),/800 .*1\/3/);
  assert.match(answer(p,{days:[days[0]]},true),/default zero/);
  assert.doesNotMatch(answer(p,{days:[days[2]]},true),/default zero/);
 }
});
test('hypothetical values cannot override historical dates or a missing target',()=>{
 const p=plan('Would a 420 kcal lunch fit today?');
 assert.equal(p.hypothetical,420);
 assert.match(answer(p,{days:[{date,calories:820}],targets:[]},true),/No recorded evidence/);
 assert.equal(plan('Would a 420 kcal lunch fit yesterday?')?.hypothetical,undefined);
});
