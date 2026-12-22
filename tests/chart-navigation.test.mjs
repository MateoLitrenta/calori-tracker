import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { buildChartStats } from '../src/utils/chartStats.ts';
import { chartHistory, chooseChartMonth, shiftChartDate } from '../src/utils/chartDates.ts';
import { dailyEnergy } from '../src/utils/helpers.ts';

const today = '2026-12-21';
const row = (dateStr, props = {}) => ({ dateStr, steps: 0, water: 0, meals: [], workouts: [], ...props });
const make = rows => ({ age: 30, weight: 80, height: 180, sex: 'Masculino', goal: 'Mantenimiento',
  records: Object.fromEntries(rows.map(day => [day.dateStr, day])) });
const dayAt = n => new Date(Date.UTC(2026, 11, 20 - n)).toISOString().slice(0, 10);
const mean = numbers => numbers.length ? Math.round(numbers.reduce((a, b) => a + b, 0) / numbers.length) : null;

for (const size of [0, 1, 7, 30, 60, 90, 365, 400, 810]) {
  test('independent calendar totals and read-only history over ' + size + ' days', () => {
    const rows = Array.from({ length: size }, (_, n) => row(dayAt(n), {
      meals: [{ calories: 1600 + n, proteinG: n % 100 }], workouts: [{ calories: n % 300 }],
      steps: 1000 + n * 25, water: 1000 + n,
    }));
    const user = make(rows);
    const before = structuredClone(user);
    assert.equal(chartHistory(user.records, today).latest, size ? dayAt(0) : undefined);
    assert.equal(buildChartStats(user, 'Semana', today).lastRecorded, undefined);
    for (const [period, begin, end] of [
      ['Semana', '2026-12-14', '2026-12-20'], ['Mes', '2026-12-01', '2026-12-31'],
      ['Año', '2026-01-01', '2026-12-31'], ['Año', '2025-01-01', '2025-12-31'],
      ['Mes', '2024-11-01', '2024-11-30'],
    ]) {
      const result = buildChartStats(user, period, today, begin);
      assert.deepEqual([result.start, result.end], [begin, end]);
      const days = rows.filter(r => r.dateStr >= begin && r.dateStr <= end);
      const kcal = days.map(r => r.meals[0].calories);
      // Independent fixed-profile reference. Rest = 10*80 + 6.25*180 - 5*30 + 5.
      const spend = days.map(r => 1780 + r.steps / 25 + r.workouts[0].calories);
      assert.deepEqual(result.summary, {
        consumed: mean(kcal), expenditure: mean(spend), energyExpenditure: mean(spend),
        mealDays: days.length, energyDays: days.length, balance: mean(kcal.map((v, i) => v - spend[i])),
        stepDays: days.length, steps: mean(days.map(r => r.steps)), workoutCount: days.length,
        workoutCalories: days.length ? days.reduce((n, r) => n + r.workouts[0].calories, 0) : null,
      });
      assert.equal(result.observations.averageWater, mean(days.map(r => r.water)));
      assert.equal(result.buckets.reduce((n, b) => n + b.macros.knownDays.proteinG, 0), days.length);
    }
    assert.deepEqual(user, before);
  });
}

test('historical cut-off includes the end of the week, rewinds goals and never borrows a later weight', () => {
  const meal = calories => ({ meals: [{ calories }] });
  const p = make([row('2026-12-07', meal(1800)), row('2026-12-08', meal(1800)),
    row('2026-12-14', { weight: 70, ...meal(2000) }), row('2026-12-20', { weight: 72, ...meal(2100) }),
    row(today, { weight: 92 }), row('2026-12-22', { weight: 100, ...meal(9000) })]);
  p.targetHistory = [{ day: today, values: { weight: 85 } }, { day: '2026-12-15', values: { weight: 68 } }];
  const week = buildChartStats(p, 'Semana', today, '2026-12-14');
  assert.equal(week.cutoff, '2026-12-20');
  assert.equal(week.lastRecorded, week.cutoff);
  assert.equal(week.observations.weightChange, 2);
  assert.equal(week.targets.weight, 68);
  assert.equal(week.summary.expenditure, 1690);
  assert.deepEqual(week.comparison, { consumed: 250, expenditure: -90, balance: 340 });
  assert.equal(week.buckets[6].summary.balance, dailyEnergy(p, p.records[week.cutoff]).balance);
  assert.equal(week.currentStreak, 1);
  assert.deepEqual(buildChartStats(p, 'Semana', today, '2026-12-07').targets, {});
  const current = buildChartStats(p, 'Semana', today, '2027-01-03');
  assert.equal(current.referenceDate, today);
  assert.equal(current.buckets[1].macros.mealCount, 0);
  assert.equal(current.summary.consumed, null);
  assert.equal(chartHistory(p.records, today).latest, today);
});

test('technical days, sparse activity, zero, unknown and two independent owners', () => {
  const blank = make([row(today), row('2026-02-29', { steps: 9000 })]);
  assert.equal(chartHistory(blank.records, today).latest, undefined);
  const one = props => buildChartStats(make([row(today, props)]), 'Semana', today);
  for (const data of [{ weight: 80 }, { water: 500 }, { steps: 5 }, { workouts: [{ calories: 0 }] }]) {
    assert.equal(one(data).lastRecorded, today);
    assert.equal(one(data).summary.consumed, null);
  }
  assert.equal(one({ meals: [{ calories: 0 }] }).summary.consumed, 0);
  assert.equal(one({ workouts: [{ calories: 0 }] }).summary.workoutCalories, 0);
  const unknown = one({ workouts: [{ calories: null }] });
  assert.equal(unknown.summary.workoutCalories, null);
  assert.equal(unknown.summary.energyExpenditure, null);
  assert.equal(unknown.summary.workoutCount, 1);
  assert.equal(buildChartStats(blank, 'Semana', today).lastRecorded, undefined);
  assert.equal(chartHistory(make([row('2017-05-01', { water: 20 })]).records, today).min, '2017-01-01');
});

test('calendar clamping, Monday/Sunday rollover and leap years', () => {
  const shift = (date, period, n) => shiftChartDate(date, period, n, '2023-01-01', today);
  assert.equal(shift('2024-01-31', 'Mes', 1), '2024-02-29');
  assert.equal(shift('2024-02-29', 'Año', 1), '2025-02-28');
  assert.equal(shift('2025-12-31', 'Mes', 1), '2026-01-31');
  assert.equal(shift('2026-05-31', 'Mes', -1), '2026-04-30');
  assert.equal(shift('2026-12-20', 'Semana', 1), today);
  assert.equal(shift('2023-01-02', 'Semana', -1), '2023-01-01');
  assert.equal(chooseChartMonth('2025-12-31', 2024, 1, '2023-01-01', today), '2024-02-29');
  for (const cursor of ['2025-12-29', '2026-01-04']) {
    const week = buildChartStats(make([]), 'Semana', today, cursor);
    assert.deepEqual([week.start, week.end], ['2025-12-29', '2026-01-04']);
  }
});

for (const TZ of ['America/Argentina/Buenos_Aires', 'America/New_York', 'Pacific/Kiritimati']) {
  test('civil dates across DST and midnight in ' + TZ, () => {
    const script = `import { shiftChartDate } from './src/utils/chartDates.ts';
      import { formatDateStr } from './src/utils/helpers.ts';
      console.log(formatDateStr(new Date(2026, 2, 9, 0, 1)),
        shiftChartDate('2026-03-09', 'Semana', -1, '2024-01-01', '2026-12-21'));`;
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', script],
      { env: { ...process.env, TZ }, encoding: 'utf8' });
    assert.equal(child.status, 0, child.stderr);
    assert.equal(child.stdout.trim(), '2026-03-09 2026-03-02');
  });
}
