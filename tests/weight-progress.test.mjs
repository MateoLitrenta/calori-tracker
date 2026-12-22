import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildChartStats } from '../src/utils/chartStats.ts';
import { coachDates } from '../src/utils/coachDates.ts';
import { weightProgress } from '../src/utils/weightProgress.ts';
import { resolveWeight } from '../src/utils/profileWeight.ts';

const today = '2026-12-21';
const rev = (day, kg, version = 1) => ({ day, version, values: kg == null ? {} : { weight: kg } });
const entry = (dateStr, weight) => ({ dateStr, weight, meals: [], workouts: [], steps: 0, water: 0 });
function person(values, goal = 'Déficit', target = 75, end = today) {
  const dates = coachDates(end, values.length);
  const records = Object.fromEntries(dates.map((d, i) => [d, entry(d, values[i])]));
  return { user_id: 'a', weight: 99, goal, targetStatus: 'ready', records,
    targetHistory: dates.length ? [rev(dates[0], target)] : [] };
}
const scan = (user, n = 21, pending = []) => weightProgress(user, coachDates(today, n), new Set(pending));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);

for (const n of [0,1,2,3,7,14,30,60,90,365,400,810]) {
  test('weight-only, ' + n + ' days, across calendar ranges', () => {
    const user = person(Array.from({length:n}, (_,i) => i % 5 === 1 ? undefined : 80 - i / 100 + Math.sin(i)));
    for (const period of ['Semana','Mes','Año']) {
      const { start, weight, summary } = buildChartStats(user, period, today);
      const rows = Object.values(user.records).filter(r => r.weight && r.dateStr >= start);
      assert.equal(summary.energyDays, 0);
      assert.equal(weight.count, rows.length);
      assert.equal(weight.last?.weight, rows.at(-1)?.weight);
      assert.equal(weight.change, rows.length < 2 ? null : rows.at(-1).weight - rows[0].weight);
      if (rows.length) assert.equal(weight.baseline, 80);
      for (const point of weight.days) {
        const samples = Object.values(user.records).filter(r => r.weight && r.dateStr <= point.date &&
          Date.parse(point.date) - Date.parse(r.dateStr) < 7 * 86400000);
        assert.equal(point.coverage, samples.length);
        if (samples.length < 3) assert.equal(point.mean, null);
        else near(point.mean, samples.reduce((s,r) => s+r.weight,0)/samples.length);
      }
    }
  });
}
test('first and last actual values, edit, deletion and undo', () => {
  const user = person([80,79,78.4]);
  const original = scan(user);
  near(original.change, -1.6);
  near(original.ratio, .32);
  near(original.difference, 3.4);
  user.records[today].weight = 77;
  near(scan(user).last.mean, 236/3);
  near(scan(user).ratio,.6);
  delete user.records[today].weight;
  assert.equal(scan(user).last.mean,null);
  assert.equal(scan(user).change,-1);
  user.records[today].weight=78.4;
  assert.deepEqual(scan(user),original);
});
test('two full non-overlapping windows, direction, and daily noise', () => {
  const weeks = (a,b,goal,t) => scan(person([...Array(7).fill(a),...Array(7).fill(b)],goal,t));
  assert.equal(weeks(80,79).trend,'toward');
  assert.equal(weeks(80,81).trend,'away');
  assert.equal(weeks(80,79.95).trend,'stable');
  assert.equal(weeks(80,79.9).trend,'toward');
  const gain = weeks(75,77,'Superávit',80);
  assert.equal(gain.trend,'toward');
  near(gain.ratio,.4);
  assert.equal(gain.difference,-3);
  assert.equal(weeks(75,74,'Superávit',80).trend,'away');
  assert.equal(weeks(80,75).ratio,1);
  assert.equal(weeks(80,82).ratio,-.4);
  for (const beyond of [weeks(80,74),weeks(75,81,'Superávit',80)]) {
    assert.ok(beyond.ratio>1);
    assert.notEqual(beyond.trend,'toward');
  }
  const same = weeks(80,81,'Mantenimiento',80);
  assert.equal(same.ratio,null);
  assert.equal(same.difference,1);
  assert.equal(weeks(80,79,'Déficit',80).ratio,null);
  const irregular = person([80,80,80,null,null,null,null,79,79,null,null,null,null,79]);
  assert.equal(scan(irregular).trend,'toward');
  delete irregular.records['2026-12-09'];
  assert.equal(scan(irregular).trend,'insufficient');
  assert.equal(scan(person([80,79])).trend,'insufficient');
});
test('no unit inferred, no proxy, no imputation or stale data from another user', () => {
  const a=person([80,79,78]);
  const b={...person([0,-1,NaN,Infinity,null,'70','175 lb',undefined]), user_id:'b'};
  assert.equal(scan(a).count,3);
  assert.equal(resolveWeight(b,today),99);
  assert.equal(scan(b).count,0);
  assert.equal(scan(b).prior,undefined);
  assert.equal(scan(b).baseline,null);
  assert.equal(scan(a,1).last.mean,79);
  assert.equal(scan(a,1).last.coverage,3);
  assert.equal(scan(a,1).change,null);
});
test('history by civil date, reset only on new segment, no projection before first revision', () => {
  const a=person(Array.from({length:21},(_,i)=>80-i/10));
  a.targetHistory=[rev('2026-12-15',74,3),rev('2026-12-10',74,2),rev('2026-12-03',75)];
  const r=scan(a);
  assert.deepEqual(r.days.map(d=>d.target),[null,null,...Array(7).fill(75),...Array(12).fill(74)]);
  assert.equal(r.initial,'2026-12-10');
  assert.equal(r.trend,'insufficient');
  assert.equal(scan(a,1).baseline,r.baseline);
  const old=buildChartStats(a,'Semana',today,'2026-12-04').weight;
  assert.equal(old.reference,75);
  assert.equal(old.last.date,'2026-12-06');
  assert.equal(old.baseline,79.8);
  a.targetHistory.unshift(rev(today,74,5),rev(today,null,4));
  assert.equal(scan(a).initial,today);
  delete a.records[today];
  assert.equal(scan(a).baseline,null);
  assert.equal(scan(a).ratio,null);
  for (const status of ['loading','error']) {
    const unavailable=scan({...a,targetStatus:status});
    assert.equal(unavailable.reference,null);
    assert.ok(unavailable.days.every(d=>d.target===null));
  }
  assert.equal(scan({...a,targetHistory:[]}).trend,'neutral');
});
test('unconfirmed local revision, missing history and period without points', () => {
  const a=person(Array(20).fill(78));
  for(const pending of ['*',today,'2026-12-15']){
    assert.equal(scan(a,1,[pending]).trend,'pending');
    assert.equal(scan(a,1,[pending]).ratio,null);
  }
  assert.equal(scan(a,1,['2026-12-22']).trend,'stable');
  const older=person([77],undefined,75,'2026-09-01');
  older.records['2027-01-01']=entry('2027-01-01',91);
  assert.equal(scan(older).prior.dateStr,'2026-09-01');
  assert.equal(scan(older).last,undefined);
  assert.equal(scan(older).change,null);
});
test('leap month, calendar week across years, no future and UTC/DST differences', () => {
  const tz=process.env.TZ;
  try {
    for (const zone of ['America/Argentina/Buenos_Aires','America/New_York','Pacific/Kiritimati']) {
      process.env.TZ=zone;
      const user=person([77,78,79,80],undefined,75,'2024-03-01');
      const leap=buildChartStats(user,'Mes','2024-03-11','2024-02-01').weight;
      assert.equal(leap.days.length,29);
      assert.equal(leap.last.mean,78);
      assert.equal(leap.last.date,'2024-02-29');
      const next=buildChartStats(person(Array(8).fill(76),undefined,75,'2027-01-03'),'Semana','2027-01-01').weight;
      assert.equal(next.days[0].date,'2026-12-28');
      assert.equal(next.days.length,5);
      const dst=buildChartStats(person(Array(8).fill(76),undefined,75,'2024-03-10'),'Semana','2024-03-10').weight;
      assert.equal(dst.last.coverage,7);
    }
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ=tz; }
});
