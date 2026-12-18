import assert from 'node:assert/strict';
import test from 'node:test';
import { coachMealMacros, macroReading, MEAL_MACRO_KEYS, readEstimatedMacros,
  summarizeMealMacros, withMacroSources } from '../src/lib/mealMacros.ts';
import { mealMacrosFromDrafts, reviewMealMacroDrafts } from '../src/lib/mealMacroDrafts.ts';
import { buildChartStats } from '../src/utils/chartStats.ts';
import { buildCoachContext, sanitizeCoachContext } from '../src/utils/coachContext.ts';
import { summarizeCoachPeriodMacros } from '../src/utils/coachContextContract.ts';
import { answer } from '../server/coachHistory.ts';
import { coachFact } from '../server/coachFacts.ts';

const today = '2026-12-18';
const profile = { age: 30, weight: 82, height: 177, sex: 'Masculino', name: 'Test', goal: 'Mantenimiento' };
const entry = (dateStr,meals) => ({ dateStr, date: new Date(dateStr+'T12:00:00'), workouts: [], steps: 0, water: 0,
  meals: meals.map((meal,i)=>({ id: String(i), calories: 100, type: 'Snack', name: 'Test', ...meal })) });

test('NUT.2 · preserve amounts, missing values, estimates and explicit manual zero independently', () => {
  const estimated = {proteinG:'25,4',fatG:'6',carbsG:'0'};
  const edits = {proteinG:'0',fatG:''};
  const { changes } = reviewMealMacroDrafts({},estimated,edits);
  const actual = withMacroSources(undefined,mealMacrosFromDrafts(changes),estimated,edits);
  assert.deepEqual(actual,{proteinG:0,carbsG:0,fatG:null,estimatedMacros:['carbsG']});
  const fromCoach = coachMealMacros({...actual,estimatedMacros:['proteinG']},true,edits);
  assert.deepEqual(fromCoach,actual);
  const manual = coachMealMacros(actual,false);
  assert.equal(manual.estimatedMacros,undefined);
  const summary = summarizeMealMacros([actual,manual]);
  assert.deepEqual(macroReading(summary,'proteinG'),{grams:0,knownMeals:2,mealCount:2,state:'complete',estimated:false});
  assert.deepEqual(macroReading(summary,'carbsG'),{grams:0,knownMeals:2,mealCount:2,state:'complete',estimated:true});
  assert.deepEqual(macroReading(summary,'fatG'),{grams:null,knownMeals:0,mealCount:2,state:'unknown',estimated:false});
  assert.equal(macroReading(undefined,'fatG').grams,null);
  assert.equal(macroReading(summarizeMealMacros([]),'proteinG').state,'unknown');
});

test('NUT.2 · editing another nutrient retains source, clearing or correcting that field removes its estimate', () => {
  const meal = {proteinG:0, carbsG:20, fatG:3, estimatedMacros:['proteinG','carbsG']};
  assert.deepEqual(withMacroSources(meal,{fatG:10},{},{fatG:'10'}),{fatG:10,estimatedMacros:meal.estimatedMacros});
  assert.deepEqual(withMacroSources(meal,{proteinG:0},{},{proteinG:'0'}),{proteinG:0,estimatedMacros:['carbsG']});
  assert.deepEqual(withMacroSources(meal,{proteinG:null,carbsG:null},{},{proteinG:'',carbsG:''}),
    {proteinG:null,carbsG:null,estimatedMacros:[]});
  for (const bad of [null,undefined,'proteinG',['calories'],['carbsG','carbsG'],['fatG',null]])
    assert.deepEqual(readEstimatedMacros(bad),{});
  assert.deepEqual(readEstimatedMacros([]),{estimatedMacros:[]});
  assert.deepEqual(readEstimatedMacros(['fatG','proteinG']),{estimatedMacros:['proteinG','fatG']});
});

test('NUT.2 · Inicio, Datos and bounded Coach context agree even when a meal exceeds the display budget', () => {
  const record = entry(today,[{proteinG:10.1,carbsG:0},...Array.from({length:5},()=>({})),
    {proteinG:10.2,fatG:null,estimatedMacros:['proteinG']}]);
  const person = {...profile,records:{[today]:record}};
  const home = summarizeMealMacros(record.meals);
  const chart = buildChartStats(person,'Semana',today).buckets.find(b=>b.start===today).macros;
  const coach = buildCoachContext(person,today);
  assert.equal(coach.today.omittedMeals,1);
  const verified = sanitizeCoachContext(coach,today);
  for (const summary of [home,chart,coach.today.macros,verified.today.macros,summarizeCoachPeriodMacros(verified.recentDays)]) {
    for (const key of MEAL_MACRO_KEYS) assert.deepEqual(macroReading(summary,key),macroReading(home,key));
    assert.deepEqual(macroReading(summary,'proteinG'),{grams:20.3,knownMeals:2,mealCount:7,state:'partial',estimated:true});
    assert.deepEqual(macroReading(summary,'carbsG'),{grams:0,knownMeals:1,mealCount:7,state:'partial',estimated:false});
    assert.equal(macroReading(summary,'fatG').state,'unknown');
  }
});

test('NUT.2 · days with unknown nutrition remain part of the denominator until the missing values are provided', () => {
  const records = {
    '2026-12-16':entry('2026-12-16',[{proteinG:20},{proteinG:15.2,estimatedMacros:['proteinG']}]),
    '2026-12-17':entry('2026-12-17',[{carbsG:0}]),
    [today]:entry(today,[{proteinG:0,estimatedMacros:['proteinG']}]),
    '2026-12-19':entry('2026-12-19',[{proteinG:9999}]),
  };
  const person = {...profile,records};
  const bucket = buildChartStats(person,'Mes',today).buckets.find(b=>b.start<=today&&b.end>=today);
  const period = summarizeCoachPeriodMacros(buildCoachContext(person,today).recentDays);
  assert.equal(period.nutrients.proteinG.estimatedMeals,2);
  assert.deepEqual(period.nutrients,bucket.macros.nutrients);
  assert.equal(bucket.macros.knownDays.proteinG,2);
  assert.equal(bucket.macros.mealDays,3);
  assert.deepEqual(macroReading(period,'proteinG'),{grams:35.2,knownMeals:3,mealCount:4,state:'partial',estimated:true});
});

test('NUT.2 · period replies retain the same partial grams, reported zero, coverage and origin as Datos', () => {
  const days = [
    {date:'2026-12-16',mealCount:2,macroSummary:{grams:35.2,knownMeals:2,estimatedMeals:1}},
    {date:'2026-12-17',mealCount:1,macroSummary:{knownMeals:0,estimatedMeals:0}},
    {date:today,mealCount:1,macroSummary:{grams:0,knownMeals:1,estimatedMeals:1}},
  ];
  const reply = (group,en,rows=days) => answer({lo:'2026-12-16',hi:today,op:'protein',group},{days:rows},en);
  assert.match(reply('total',false),/Aprox. 35\.2 g \(2\/3 días\) · 3\/4 comidas, datos parciales/);
  assert.match(reply('average',true),/Approx. 17\.6 g \(2\/3 days\) · 3\/4 meals, partial data/);
  assert.match(reply('peak',false),/incompletas/);
  assert.match(reply('total',true,[days[1]]),/No recorded evidence/);
  assert.match(reply('total',false,[{date:today,mealCount:1,protein:0}]),/0 g/);
  assert.match(reply('total',false,[{date:today,mealCount:1,macroSummary:{grams:99,knownMeals:3,estimatedMeals:0}}]),/Sin evidencia/);
});

test('NUT.2 · personal target progress in the Coach carries partial estimated amounts without computing a remainder', () => {
  const meals = [{proteinG:20,estimatedMacros:['proteinG']},{carbsG:5}];
  const person = {...profile,records:{[today]:entry(today,meals)},targetHistory:[{day:today,version:1,values:{proteinG:100}}]};
  const context = buildCoachContext(person,today);
  assert.match(coachFact('¿Cómo voy con mis objetivos?','es',context,[],false),/≈ 20 \(1\/2 comidas, parcial\) \/ 100 g/);
  assert.match(coachFact('How am I doing with my goals?','en',context,[],false),/≈ 20 \(1\/2 meals, partial\) \/ 100 g/);
});
