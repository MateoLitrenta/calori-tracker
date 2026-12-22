import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyWeights } from '../src/utils/weightProgress.ts';
import { buildChartStats } from '../src/utils/chartStats.ts';
import { summarizeMealMacroDays } from '../src/lib/mealMacros.ts';
import { coachDates } from '../src/utils/coachDates.ts';

const profile = { age:30, height:180, weight:80, goal:'Déficit', sex:'Masculino', targetStatus:'ready' };
const row = (dateStr, weight) => ({ dateStr, weight, water:0, steps:0, workouts:[], meals:[] });
for (const n of [0,1,2,3,7,14,30,60,90,365,400,810,1100]) {
  test('Annual monthly means preserve original daily statistics · ' + n, () => {
    const today = '2024-03-05', dates = n ? coachDates(today, n) : [];
    const records = Object.fromEntries(dates.map((d,i)=>[d,row(d,70+i%7)]));
    records['2024-03-06'] = row('2024-03-06', 150);
    const stats = buildChartStats({ ...profile, records },'Año',today).weight;
    const copy = structuredClone(stats);
    const result = monthlyWeights(stats.days);
    assert.deepEqual(stats,copy);
    assert.deepEqual(result.map(m=>m.elapsed),[31,29,5]);
    for (const [i,m] of result.entries()) {
      const keys = dates.filter(d=>d.startsWith('2024-0'+(i+1)));
      assert.equal(m.coverage,keys.length);
      assert.equal(m.weight,keys.length ? keys.reduce((a,d)=>a+records[d].weight,0)/keys.length : null);
    }
    assert.equal(stats.count,Math.min(n,65));
    assert.equal(stats.last?.weight,records[today]?.weight);
  });
}
test('Missing and single measurements, invalid rows and a changed historical goal',()=>{
  const records = Object.fromEntries(['2024-01-22','2024-01-31','2024-02-01','2024-03-05'].map((d,i)=>[d,row(d,[60,64,0,67][i])]));
  records['2024-02-09']=row('2024-02-10',88);
  const targetHistory = [{day:'2024-03-04',values:{weight:69}},{day:'2024-01-01',values:{weight:68}}];
  const stats = buildChartStats({...profile,records,targetHistory},'Año','2024-03-05').weight;
  assert.deepEqual(monthlyWeights(stats.days).map(m=>[m.weight,m.coverage,m.target,m.changed]),
    [[62,2,68,false],[null,0,68,false],[67,1,69,true]]);
  assert.equal(stats.change,7);
});
test('Shared macro coverage needs the same meals, days and validity masks',()=>{
  const full={proteinG:0,carbsG:5,fatG:0,estimatedMacros:['carbsG']};
  const shared=summarizeMealMacroDays([[{},full],[],[full]]);
  assert.equal(shared.sharedCoverage,true);
  assert.equal(shared.knownDays.proteinG,2);
  assert.equal(shared.nutrients.proteinG.grams,0);
  for(const days of [[[{proteinG:1},{carbsG:2,fatG:0}]],[[{proteinG:0}],[{carbsG:0,fatG:3}]],[[full,{fatG:null,proteinG:0}]]]){
    assert.equal(summarizeMealMacroDays(days).sharedCoverage,false);
  }
});
test('Equivalent cutoffs and signed differences use the unrounded averages',()=>{
  const records={};
  for(const [month,values] of [['11',[364,364,364,363,363]],['12',[337,337,338]]]){
    values.forEach((calories,i)=>{
      const d='2026-'+month+'-0'+(i+1);
      records[d]={...row(d),meals:[{calories:610}],workouts:[{calories}]};
    });
  }
  const s=buildChartStats({...profile,records},'Mes','2026-12-05');
  assert.equal(s.previousEnd,'2026-11-05');
  assert.deepEqual([s.summary.expenditure,s.previousSummary.expenditure,s.summary.balance,s.previousSummary.balance],[2117,2144,-1507,-1534]);
  assert.deepEqual(s.comparison,{expenditure:-26,balance:26,consumed:0});
});
