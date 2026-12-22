import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChartStats } from '../src/utils/chartStats.ts';
import { confirmedInsight } from '../src/utils/energyInsight.ts';
import { energyMessage, foodCoverage } from '../src/i18n/energyInsight.ts';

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
  ['historial parcial',[manual(2200,16)]],
]) test(`Neutral · ${name}`, () => {
  const { insight } = week(2200,history);
  assert.equal(insight.balance,-300);
  assert.deepEqual([insight.reason,insight.target,insight.percent],['noTarget',null,null]);
});

test('Metas manuales desde la fecha efectiva y revisiones del mismo día', () => {
  const { insight } = week(2200,[manual(2350,17),manual(2100,17),manual(2000)]);
  assert.equal(insight.target,2200);
  assert.equal(insight.coverage.within,0);
  assert.match(energyMessage('es',insight),/fuera del rango/);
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
  assert.equal(current.insight.reason,'ongoing');
  assert.equal(current.insight.coverage.elapsed,4);
  assert.equal(current.buckets[0].insight.tone,'aligned');
  assert.equal(confirmedInsight(current.buckets[0].insight,true).tone,'neutral');
  const mixed=week(2000,undefined,p=>{p.records[date(14)].meals=[meal(null)];});
  assert.deepEqual([mixed.insight.reason,mixed.insight.coverage.food,mixed.summary.mealDays,mixed.summary.consumed],
    ['unknown',7,6,2000]);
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
