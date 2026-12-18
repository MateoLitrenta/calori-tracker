import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aggregateEnergy, calculateDailyCalorieTarget, calculateBMR, calculateTDEE, dailyEnergy,
  canSaveTargets, getStepCalories, getWorkoutCalories, getRemainingCalories, getEstimatedEnergyBalance,
  getCaloriesIngested } from '../src/utils/helpers.ts';
import { summarize } from '../src/lib/onbDraft.ts';
import { calculateMealStats } from '../src/utils/mealStats.ts';

const date = '2026-12-18';
const user = { age:25, weight:55, height:160, sex:'Femenino', records:{}, goal:'Déficit' };
const row = { dateStr:date, meals:[], steps:0, workouts:[] };
const revision = values => [{ version:1, day:date, values }];

test('NUT.2 · preserve the 346 synthetic NUT.1 cases, raw arithmetic, projection gates and overlap evidence', () => {
  const cases = JSON.parse(readFileSync(new URL('fixtures/nut2-profiles.json',import.meta.url),'utf8'));
  assert.equal(new Set(cases.map(x=>x[0])).size,346);
  for(const [id,age,sex,weight,height,level,goal,desired,manual,steps,sessions,rest,base,oldTarget,expected,target,initial] of cases){
    const activity = ['Sedentario','Moderado','Activo','Activo'][level];
    const values = desired === null ? {} : {weight:desired};
    const profile = {age,sex:sex==='M'?'Masculino':'Femenino',weight,height,activity,
      goal:['Déficit','Mantenimiento','Superávit','Mantenimiento'][goal],records:{},targetHistory:revision(values)};
    const record = { ...row,steps:steps??0, workouts:sessions.map(([key,calories,overlap],i)=>({
      id:key || 'w'+i, calories,...overlap===null?{}:{includedSteps:overlap}
    })) };
    const snapshot = structuredClone(record);
    assert.equal(calculateDailyCalorieTarget(profile,undefined,weight,date),initial,id);
    if(manual!==null)profile.targetHistory=revision({...values,calories:manual});
    assert.equal(calculateBMR(profile),rest,id);
    assert.equal(calculateTDEE(profile),Math.round(rest*[1.2,1.375,1.55,1.55][level]),id);
    const day=dailyEnergy(profile,record);
    assert.equal(day.expenditure,expected,id);
    assert.equal(day.target,target,id);
    assert.equal(day.remaining,null,id);
    const legacy = dailyEnergy(profile,{...record,workouts:record.workouts.map(({id,calories})=>({id,calories}))});
    if(id!=='L' && id!=='M')assert.equal(legacy.expenditure,base,id);
    if(legacy.target!==null && id!=='L')assert.equal(legacy.target,oldTarget,id);
    assert.deepEqual(record,snapshot);
  }
});

test('NUT.2 · 864 is withheld at registration and in the day without substituting a new dose', () => {
  const birth = (new Date().getFullYear()-25)+'-01-01';
  assert.equal(summarize({...user,birth,goal:'lose',target:52,activity:'low'}).target,null);
  const day=dailyEnergy(user,row);
  assert.equal(day.rest,1264);
  assert.equal(day.expenditure,1264);
  assert.equal(day.target,null);
  assert.equal(dailyEnergy({...user,goal:'Mantenimiento'},row).target,1264);
  for(const bad of [{age:17},{age:18},{age:79},{height:0},{sex:''},{weight:NaN},{weight:39},
    {targetHistory:revision({weight:42})},{targetHistory:revision({calories:1})},{targetHistory:revision({calories:100000})}])
    assert.equal(dailyEnergy({...user,goal:'Mantenimiento',...bad},row).target,null);
  assert.equal(summarize({...user,birth,goal:'gain',target:250,activity:'low'}).target,null);
});

test('NUT.2 · custom target, read failure and legacy unsafe target remain different states', () => {
  const valid={...user,targetHistory:revision({calories:1800})};
  assert.equal(dailyEnergy(valid,row).target,1800);
  for(const targetStatus of ['loading','error']){
    const p={...valid,targetStatus};
    assert.equal(dailyEnergy(p,row).target,null);
    assert.equal(canSaveTargets(p,{},date),false);
  }
  const unsafe={...valid,targetHistory:revision({calories:1})};
  assert.equal(dailyEnergy(unsafe,row).target,null);
  assert.equal(canSaveTargets(valid,{calories:1},date),false);
  assert.equal(canSaveTargets(valid,{weight:42},date),false);
  assert.equal(canSaveTargets(unsafe,{calories:1,water:2000},date),true);
  assert.equal(canSaveTargets(unsafe,{},date),true);
  assert.equal(unsafe.targetHistory[0].values.calories,1);
  const meal = { ...row, meals: [{ calories: 500 }] };
  const unavailable = aggregateEnergy({[date]:meal},[date],{...valid,targetStatus:'error'},date);
  assert.equal(unavailable.target, null);
  assert.equal(unavailable.balance,-764);
  assert.equal(aggregateEnergy({},[date],valid,date).target,0);
});

test('NUT.2 · unknown food energy never creates balance, remaining kcal or a fake average', () => {
  const incomplete={...row,meals:[{calories:500},{calories:null}]};
  for(const record of [row,incomplete,{...row,meals:[{}]}]){
    assert.equal(getCaloriesIngested(record),null);
    assert.equal(getRemainingCalories(record,1900),null);
    assert.equal(getEstimatedEnergyBalance(record,user),null);
    assert.equal(aggregateEnergy({[date]:record},[date],user,date).balance,null);
  }
  assert.equal(calculateMealStats({[date]:incomplete},date).avgCalories,null);
  const zero={...row,meals:[{calories:0}]};
  assert.equal(getEstimatedEnergyBalance(zero,user),-1264);
  assert.equal(getRemainingCalories(zero,1900),1900);
});

test('NUT.2 · exact replay, same-looking distinct sessions, missing evidence and inconsistent counters', () => {
  for(const activity of ['Running','Fútbol','Caminata','Gimnasio']){
    const event={id:'original',activity,calories:300};
    const day={...row,steps:10000,workouts:[event,{...event}]};
    assert.equal(getStepCalories(day),400);
    assert.equal(getWorkoutCalories(day),300);
    assert.equal(getWorkoutCalories({...day,workouts:[event,{...event,id:'other'}]}),600);
    assert.equal(getStepCalories({...day,workouts:[{...event,includedSteps:7000}]}),120);
    const conflict={...day,workouts:[{...event,includedSteps:10001}]};
    assert.equal(getStepCalories(conflict),400);
    assert.equal(dailyEnergy(user,conflict).target,null);
  }
});
