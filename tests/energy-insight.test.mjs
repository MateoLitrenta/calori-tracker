import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChartStats } from '../src/utils/chartStats.ts';
import { energyMessage, foodCoverage, goalDetails } from '../src/i18n/energyInsight.ts';

// Hand references: 800 + 1125 - 150 + 5 = 1780; steps + 200, workout + 520.
const person = { age: 30, height: 180, weight: 80, sex: 'Masculino', goal: 'Mantenimiento' };
const date = n => '2026-12-' + n;
const manual = (calories, start = 14) => ({ day: date(start), values: { calories } });
const snapshot = (goal, start = 21) => ({ day: date(start), values: {}, priorProfile: { ...person, goal } });
const meal = calories => ({ calories });
const row = (n, kcal) => ({ dateStr: date(n), steps: 5000, workouts: [{ calories: 520 }],
  meals: [meal(kcal / 2), meal(kcal / 2)] });
function week(kcal, targets = [manual(2000)], adjust = () => {}, today = date(21)) {
  const data = { ...person, targetHistory: targets, targetStatus: 'ready', records: {} };
  for (let i=14; i<=20; i++) data.records[date(i)] = row(i, kcal);
  adjust(data);
  const before = structuredClone(data);
  const stats = buildChartStats(data, 'Semana', today, date(14));
  assert.deepEqual(data, before);
  return stats;
}

for (const [mode, expected, intake, tone] of [
  ['Déficit',2100,2100,'aligned'], ['Déficit',2100,1550,'considerable'],
  ['Mantenimiento',2500,2500,'aligned'], ['Superávit',2800,2800,'aligned'],
  ['Superávit',2800,2150,'considerable'], ['manual',2200,2200,'aligned'],
]) test(`Meta ${mode} · ${intake} vs ${expected} · ${tone}`, () => {
  const { insight, summary, buckets } = week(intake, [mode === 'manual' ? manual(expected) : snapshot(mode)]);
  assert.deepEqual([summary.consumed,summary.expenditure,summary.balance],[intake,2500,intake-2500]);
  assert.equal(insight.target, expected);
  assert.equal(insight.difference, intake-expected);
  assert.equal(insight.absolute, Math.abs(intake-expected));
  assert.equal(insight.tone, tone);
  assert.ok(buckets.every(b => b.insight.tone === tone));
});

for (const [kcal, expected, tone] of [
  [2000,0,'aligned'],[1900,5,'aligned'],[2100,5,'aligned'],[2100.01,5.0005,'moderate'],
  [1899.99,5.0005,'moderate'],[2200,10,'moderate'],[1800,10,'moderate'],
  [2200.01,10.0005,'considerable'],[1799.99,10.0005,'considerable'],[9000,350,'considerable'],
]) test(`Sin redondeo · ${kcal} vs 2000 · ${expected}% · ${tone}`, () => {
  const { insight } = week(kcal);
  assert.ok(Math.abs(insight.percent-expected) < 1e-8);
  assert.equal(insight.tone,tone);
});

for (const [name, history] of [
  ['sin historial',[]],['perfil vivo sin captura',[{day:date(14),currentProfile:person,values:{}}]],
  ['posterior',[manual(2200,21)]],['cero',[manual(0)]],['inválida',[manual(-100)]],
  ['límite inferior NUT.2',[manual(1200)]],['límite superior NUT.2',[manual(4450)]],
]) test(`Neutral · ${name}`, () => {
  const { insight } = week(2200,history);
  assert.equal(insight.balance,-300);
  assert.deepEqual([insight.reason,insight.target,insight.percent],['noTarget',null,null]);
});

test('Metas manuales desde la fecha efectiva y revisiones del mismo día', () => {
  const { insight } = week(2200,[manual(2350,17),manual(2100,17),manual(2000)]);
  assert.equal(insight.target,2200);
  assert.equal(insight.coverage.within,0);
  assert.match(energyMessage('es',insight),/media en meta/);
});
test('Historial automático · tres modos, variaciones de pasos y peso fechado', () => {
  const { buckets } = week(2200,[snapshot('Superávit'),snapshot('Mantenimiento',19),snapshot('Déficit',16)],p=>{
    p.records[date(15)].steps=7500;
    p.records[date(18)].weight=82;
  });
  assert.deepEqual(buckets.map(b=>b.insight.target),[2100,2200,2500,2500,2520,2820,2820]);
});
test('Diferencias extremas compensadas no reciben verde', () => {
  const { insight } = week(2000,undefined,p=>{
    p.records[date(14)]=row(14,1500);
    p.records[date(15)]=row(15,2500);
  });
  assert.deepEqual([insight.percent,insight.reason,insight.tone,insight.coverage.within],[0,'variable','neutral',5]);
});
test('Una comida por día · 19 de 22 · caso Preview', () => {
  const records = {};
  for (let i=1;i<=19;i++) {
    const day = '2026-12-'+String(i).padStart(2,'0');
    records[day] = {dateStr:day, meals:[meal(610)],steps:0,workouts:[{calories:337}]};
  }
  const {insight,summary} = buildChartStats({...person, records, targetStatus:'ready',
    targetHistory:[{day:'2026-12-01',values:{calories:2100}}]},'Mes',date(22));
  assert.equal(foodCoverage('es',insight),'19 de 22 días con comidas registradas');
  assert.deepEqual([summary.expenditure,summary.balance,insight.tone,insight.reason],[2117,-1507,'neutral','single']);
  assert.equal(insight.coverage.meals,19);
});
test('Una comida diaria suficiente no pierde color por frecuencia',()=>{
  assert.equal(week(2000,undefined,p=>Object.values(p.records).forEach(r=>{r.meals=[meal(2000)];})).insight.tone,'aligned');
});
for (const [name, fields, reason, balance] of [
  ['sin registro',{steps:0,workouts:[],meals:[]},'missing',null],
  ['agua',{steps:0,water:1800,workouts:[],meals:[]},'missing',null],
  ['peso',{steps:0,weight:70,workouts:[],meals:[]},'missing',null],
  ['pasos',{workouts:[],meals:[]},'missing',null],
  ['ejercicio',{steps:0,meals:[]},'missing',null],
  ['consumo cero',{meals:[meal(0)]},'single',-2500],
  ['desconocidas',{meals:[meal(null)]},'unknown',null],
  ['parcial',{meals:[meal(400),meal(undefined)]},'unknown',null],
  ['actividad inválida',{workouts:[{calories:null}]},'activity',null],
  ['consumo bajo en varias comidas',{meals:[meal(200),meal(300)]},'partial',-2000],
]) test(`Cobertura · ${name} · neutral`,()=>{
  const { insight,summary }=week(2000,undefined,p=>Object.values(p.records).forEach(r=>Object.assign(r,fields)));
  assert.deepEqual([insight.reason,insight.tone,summary.balance],[reason,'neutral',balance]);
});
test('Día en curso, sincronización y registro parcial aislado',()=>{
  const current=week(2000,undefined,undefined,date(17));
  assert.equal(current.insight.reason,'aligned');
  assert.equal(current.insight.coverage.elapsed,4);
  assert.equal(current.buckets[0].insight.tone,'aligned');
  assert.equal(current.insight.coverage.goals,3);
  assert.equal(current.buckets[3].insight.reason,'ongoing');
  const mixed=week(2000,undefined,p=>{p.records[date(14)].meals=[meal(null)];});
  assert.deepEqual([mixed.insight.reason,mixed.insight.coverage.food,mixed.summary.mealDays,mixed.summary.consumed],
    ['aligned',7,6,2000]);
});
test('Días discontinuos · no se imputan ceros',()=>{
  const result=week(2000,undefined,p=>{for(let n=15;n<20;n++)delete p.records[date(n)];});
  assert.deepEqual([result.insight.reason,result.summary.mealDays,result.insight.consumed],['sparse',2,2000]);
});
for (const [period,today,selected,start,end,clipped=false] of [
  ['Semana','2026-12-21',null,'2026-12-14','2026-12-14'],
  ['Semana','2026-12-23',null,'2026-12-14','2026-12-16'],
  ['Semana','2026-12-23','2026-12-14','2026-12-07','2026-12-13'],
  ['Mes','2026-12-22',null,'2026-11-01','2026-11-22'],
  ['Mes','2026-03-31',null,'2026-02-01','2026-02-28',true],
  ['Mes','2024-03-30',null,'2024-02-01','2024-02-29',true],
  ['Mes','2026-01-22',null,'2025-12-01','2025-12-22'],
  ['Mes','2026-12-22','2026-03-01','2026-02-01','2026-02-28'],
  ['Mes','2026-12-22','2026-02-01','2026-01-01','2026-01-31'],
  ['Año','2024-02-29',null,'2023-01-01','2023-02-28',true],
  ['Año','2026-12-22',null,'2025-01-01','2025-12-22'],
  ['Año','2026-12-22','2025-03-01','2024-01-01','2024-12-31'],
])test(`${period} · ${selected??today} → ${start} / ${end}`,()=>{
  const data=buildChartStats({...person,records:{}},period,today,selected??today);
  assert.deepEqual([data.previousStart,data.previousEnd,data.clipped,data.comparison],[start,end,clipped,null]);
});
test('Lunes contra lunes sin mezclar el resto de la semana ni redondear primero',()=>{
  const result=week(2000,undefined,p=>{
    p.records[date(14)]=row(14,2000.45);
    p.records[date(21)]=row(21,2100.55);
  });
  assert.equal(result.comparison,null);
  const records={};
  for(const [n,k] of [[14,2000.45],[15,9000],[21,2100.55]])records[date(n)]=row(n,k);
  const data=buildChartStats({...person,records},'Semana',date(21));
  assert.deepEqual(data.comparison,{consumed:100,expenditure:0,balance:100});
});

function periodData(start, end, intake = 2000) {
  const records = {};
  for (let day = start; day <= end; day = new Date(Date.parse(day) + 86400000).toISOString().slice(0,10)) {
    records[day] = {...row(14,intake), dateStr:day};
  }
  return {...person, targetStatus:'ready', targetHistory:[{day:start,values:{calories:2000}}], records};
}
for (const [period,start,end,span] of [
  ['Semana','2026-12-14','2026-12-20',7],
  ['Mes','2024-02-01','2024-02-29',29],
  ['Año','2024-01-01','2024-12-31',366],
]) test(period+' · último día abierto y cerrado, desayuno y medianoche',()=>{
  const data = periodData(start,end);
  const run = today => buildChartStats(data,period,today,start);
  const closed = span-1;
  data.records[end].meals = [meal(400)];
  const open = run(end);
  assert.deepEqual([open.insight.coverage.closed,open.insight.coverage.goals,open.insight.coverage.valid],
    [closed,closed,span]);
  assert.equal(open.summary.balance, Math.round(-500-1600/span));
  assert.equal(open.insight.goalIntake,2000);
  assert.equal(open.insight.tone,'aligned');
  assert.match(foodCoverage('en',open.insight),/Balance incl. today/);
  assert.match(energyMessage('es',open.insight),/días cerrados/);
  const next = run(new Date(Date.parse(end)+86400000).toISOString().slice(0,10));
  assert.equal(next.insight.coverage.goals,span);
  assert.equal(next.insight.coverage.low,1);
  assert.equal(next.summary.balance,open.summary.balance);
  assert.equal(next.insight.tone,span===7?'considerable':'aligned');
  assert.ok(Math.abs(next.insight.percent-80/span)<1e-8);
});

test('Superávit · 20 y 21 días con comidas, mismo cumplimiento hasta ayer',()=>{
  const profile=periodData('2026-12-01',date(21),2800);
  profile.targetHistory=[snapshot('Superávit')];
  for(const n of [21,20]){
    const {insight:i,summary}=buildChartStats(profile,'Mes',date(21));
    assert.deepEqual([i.tone,summary.balance,i.coverage.food,i.coverage.elapsed,i.coverage.goals,i.coverage.closed],
      ['aligned',300,n,21,20,20]);
    delete profile.records[date(21)];
  }
});
test('Hoy solo · sin denominador inventado ni valoraciones de cumplimiento',()=>{
  const data=periodData(date(21),date(21));
  for(const period of ['Semana','Mes','Año']){
    const {insight:i}=buildChartStats(data,period,date(21));
    assert.deepEqual([i.tone,i.reason,i.coverage.goals,i.target,i.percent],['neutral','ongoing',0,null,null]);
    assert.doesNotMatch(energyMessage('en',i)+goalDetails('es',i),/NaN|Infinity|0\/0/);
  }
});
for(const n of [9,10,11])test(`Cobertura cerrada · ${n}/20 con el día abierto`,()=>{
  const data=periodData(date(21-n),date(21));
  const {insight:i}=buildChartStats(data,'Mes',date(21));
  assert.deepEqual([i.coverage.valid,i.coverage.goals,i.coverage.missing,i.tone],
    [n+1,n,20-n,n<10?'neutral':'aligned']);
});
test('20 días completos y uno con calorías desconocidas · nunca se imputa cero',()=>{
  const data=periodData('2026-12-01',date(21));
  data.records[date(15)].meals=[meal(300),meal(null)];
  const {insight:i,summary}=buildChartStats(data,'Mes',date(22));
  assert.deepEqual([i.coverage.goals,i.coverage.unknown,i.coverage.closed,i.coverage.zero,i.tone,summary.consumed],
    [20,1,21,0,'aligned',2000]);
});
test('Historial parcial · solo se comparan las mismas fechas en ambas medias',()=>{
  const {insight:i}=week(2200,[manual(2200,16)],p=>{p.records[date(14)]=row(14,800);});
  assert.deepEqual([i.coverage.goals,i.coverage.withoutGoal,i.goalIntake,i.target,i.tone],[5,2,2200,2200,'aligned']);
  assert.equal(i.consumed,2000);
});
test('Cero y consumo bajo reales · pesan en los desvíos incluso si empeoran la clasificación',()=>{
  for(const [kcal,tone] of [[0,'considerable'],[800,'moderate']]){
    const {insight:i}=week(2000,undefined,p=>{p.records[date(14)]=row(14,kcal);});
    assert.deepEqual([i.coverage.goals,i.coverage.low,i.coverage.zero,i.goalIntake,i.tone],
      [7,1,kcal===0?1:0,(12000+kcal)/7,tone]);
  }
});
test('Pendientes por fecha · separa grupo, resumen, día actual y reinicio general',()=>{
  const profile=periodData(date(14),date(21));
  const run=(...pending)=>buildChartStats(profile,'Semana',date(21),date(14),new Set(pending));
  const {insight:i,buckets}=run(date(14),date(21));
  assert.deepEqual([i.coverage.pending,i.coverage.goals,i.coverage.valid,i.tone],[1,6,7,'aligned']);
  assert.deepEqual(buckets.slice(0,2).map(b=>b.insight.reason),['pending','aligned']);
  assert.equal(run('*').insight.reason,'pending');
  assert.equal(run(date(21)).insight.coverage.goals,7);
  assert.equal(run().insight.coverage.goals,7);
});
