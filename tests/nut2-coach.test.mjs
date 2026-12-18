import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/ai/chat.ts';
import { authorizedAIHandler, testUserId } from './fixtures/ai-auth-mock.mjs';
import { buildCoachContext, sanitizeCoachContext } from '../src/utils/coachContext.ts';
import { summarizeCoachPeriodMacros } from '../src/utils/coachContextContract.ts';
import { dailyEnergy } from '../src/utils/helpers.ts';
import { coachFact } from '../server/coachFacts.ts';
import { answer } from '../server/coachHistory.ts';
import { unsupportedEnergy } from '../server/replyPolicy.ts';
import { historyPlan, localDay } from '../server/historyPlan.ts';

const today = localDay('UTC');
const profile = {name:'Test',age:26,sex:'Masculino',height:175,weight:80,goal:'Mantenimiento',records:{}};
const meal = {name:'Rice',type:'Almuerzo',calories:500,proteinG:10,carbsG:90,fatG:10};
const workout = {id:'a',activity:'Running',duration:40,calories:200};
const record = {dateStr:today,steps:1000,water:0,meals:[meal],workouts:[workout]};
const current = (day=record,edits={}) => buildCoachContext({...profile,records:{[today]:day},...edits},today);
const fact = (q,c) => coachFact(q,'es',c,[],false);
const manual = [{version:1,day:today,values:{calories:2000,proteinG:70}}];

test('no confirmed intake or deficit from missing kcal, empty logs or an unavailable target read',()=>{
  for(const meals of [[],[{...meal,calories:null}],[meal,{name:'Missing'}]]){
    const c=current({...record,meals});
    for(const q of ['¿Cuánto comí hoy?','¿Estoy en déficit?','¿Cuántas calorías me quedan?'])
      assert.match(fact(q,c),/Sin datos/,q);
  }
  const zero=current({...record,meals:[{...meal,calories:0,proteinG:0}]});
  assert.match(fact('¿Cuánto comí hoy?',zero),/^0 kcal/);
  assert.match(fact('¿Cuántas proteínas consumí?',zero),/^0 g/);
  for(const targetStatus of ['error','loading']){
    const c=current(record,{targetStatus,targetHistory:manual});
    assert.equal(c.today.target,null);
    assert.equal(c.targets,undefined);
    assert.match(fact('¿Cuántas calorías me quedan?',c),/Sin datos/);
    assert.match(fact('¿Cuánto comí hoy?',c),/500 kcal/);
  }
  const c=current({...record,steps:0,workouts:[]},{sex:'Femenino',age:25,weight:55,height:160,goal:'Déficit'});
  assert.equal(c.today.target,null);
  const forged=sanitizeCoachContext({...c,today:{...c.today,target:864},targets:{calories:864}},today);
  assert.equal(forged.today.target,null);
  assert.equal(forged.targets?.calories,undefined);
  assert.doesNotMatch(fact('¿Cuál es mi objetivo calórico?',forged),/864/);
});

test('same workout ID counted once even if repeated, omitted workouts still counted, partial macros cannot imply a remainder',()=>{
  const known={...meal,estimatedMacros:['proteinG']};
  const c=current({...record,workouts:[workout,workout,...['b','c','d'].map(id=>({...workout,id}))],
    meals:[known,{...meal,proteinG:null}]},{targetHistory:manual});
  assert.equal(c.today.workouts.length,3);
  assert.equal(c.today.omittedWorkouts,1);
  assert.match(fact('¿Cuánto quemé entrenando?',c),/800 kcal/);
  assert.match(fact('¿Cuántas proteínas consumí?',c),/Aprox.*10 g.*1\/2.*parcial/);
  assert.match(fact('¿Cuántas proteínas me faltan?',c),/incompletos/);
  assert.doesNotMatch(fact('¿Cuántas proteínas me faltan?',c),/60 g/);
  assert.equal(summarizeCoachPeriodMacros(c.recentDays).nutrients.proteinG.estimatedMeals,1);
  assert.match(fact('¿Cuál es mi objetivo calórico hoy?',c),/2000 kcal/);
  assert.match(fact('¿Cuántas calorías me quedan?',c),/1000 kcal/);
  assert.equal(unsupportedEnergy('Tu meta es 350 g de proteína',1000,2000),true);
  assert.equal(unsupportedEnergy('Your goal is 2000 kcal',1000,2000),false);
  assert.equal(unsupportedEnergy('Consumiste 10 g de proteína',1000,2000,null,c.today.macros),true);
});

test('daily answers preserve historical profile and unknown columns in authenticated evidence',()=>{
  const p=historyPlan('¿Cuánto gasté hoy?',today);
  const row={...record,date:today,mealCount:1,calories:500,workoutCount:1};
  const e={days:[row],targets:[{day:'2099-01-01',values:{},priorProfile:{...profile,height:170}}],
    first:today,hi:today,profile};
  assert.match(answer(p,e,false),new RegExp(dailyEnergy({...profile,height:170},record,today).expenditure+' kcal'));
  const bad={...e,days:[{...row,meals:[{name:'Sin datos'}]}]};
  assert.match(answer(historyPlan('¿Cuánto comí hoy?',today),bad,false),/Sin datos/);
  assert.match(answer(historyPlan('¿Cuántas calorías me quedan?',today),bad,false),/Sin datos/);
  assert.match(answer(historyPlan('¿Cuál es mi objetivo calórico hoy?',today),{...e,targets:manual},false),/2000 kcal/);
});

for(const verified of [false,true])test('handler ES/EN, exact shared numbers, no provider · '+(verified?'verified':'local'),async t=>{
  const old={...process.env};
  t.after(()=>{process.env=old});
  delete process.env.GEMINI_API_KEY;
  delete process.env.CALORI_HISTORY_MODE;
  delete process.env.CALORI_MEMORY_ENABLED;
  if(verified)Object.assign(process.env,{NODE_ENV:'test',CALORI_HISTORY_MODE:'lab'});
  const api=authorizedAIHandler(handler);
  t.mock.method(console,'info',()=>{});
  const requested=[];
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    requested.push(String(url));
    const {lo,hi,op}=JSON.parse(opts.body);
    return Response.json({owner:testUserId,profile,counts:[1,1,1],op,lo,hi,first:today,targets:[],top:[],awards:[],
      days:[{...record,date:today,calories:500,mealCount:1,workoutCount:1}]});
  });
  const coachContext=current();
  if(verified)coachContext.today.expenditure=9999;
  for(const [es,en,pattern] of [
    ['¿Cuánto comí hoy?','How much did I eat today?',/500 kcal/],
    ['¿Cuánto gasté hoy?','How much did I burn today?',/2009 kcal/],
    ['¿Cuántas calorías gasté hoy?','How many calories have I burned today?',/2009 kcal/],
    ['¿Cuántas calorías me quedan?','How many calories do I have left?',/1509 kcal/],
    ['¿Cuál es mi objetivo calórico hoy?','What is my calorie target today?',/2009 kcal/],
    ['¿Estoy en déficit?','Am I in a deficit?',/-1509 kcal/],
    ['¿Cuántas proteínas consumí?','How much protein have I consumed?',/10 g/],
    ['¿Cuánto quemé entrenando?','How many calories did I burn working out?',/200 kcal/],
    ['¿Cómo vengo esta semana?','How am I doing this week?',/500 kcal/],
  ])for(const [language,text] of [['es',es],['en',en]]){
    const res=await api.fetch(new Request('http://localhost/api/ai/chat',{method:'POST',body:JSON.stringify({
      today,language,timeZone:'UTC',coachContext,messages:[{role:'user',text}]})}));
    const data=await res.json();
    assert.equal(res.status,200,text+' '+JSON.stringify(data));
    assert.match(data.reply,pattern,text+' · '+data.reply);
    assert.deepEqual(data.actions,[]);
    assert.equal(data.presentation,'none');
  }
  assert.equal(requested.length,verified?18:0);
  assert.ok(requested.every(url=>url.endsWith('/rpc/calori_history_v1')));
});
