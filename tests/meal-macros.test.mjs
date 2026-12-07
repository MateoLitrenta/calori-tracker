import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeMacroGrams, readMealMacros, summarizeMealMacroDays, summarizeMealMacros } from '../src/lib/mealMacros.ts';
import { buildChartStats } from '../src/utils/chartStats.ts';

test('meal macros preserve omitted data and real zero, validating and rounding grams', () => {
  assert.deepEqual(readMealMacros({ calories: 693 }), {});
  assert.deepEqual(readMealMacros({ calories: 693, proteinG: 12.46, fatG: -0, carbsG: null }),
    { proteinG: 12.5, fatG: 0, carbsG: null });
  for (const value of [-.01, 100000.01, Infinity, NaN, '20', null, undefined]) assert.equal(normalizeMacroGrams(value), null);
  assert.equal(normalizeMacroGrams(100000), 100000);
});

test('partial meals are summed without treating unknown grams as zero', () => {
  const meals = [{ proteinG: 10.1, carbsG: 0 }, { proteinG: 20.2, fatG: null, calories: 500 }, { calories: 650 }];
  assert.deepEqual(summarizeMealMacros(meals), {
    mealCount: 3,
    nutrients: {
      proteinG: { grams: 30.3, knownMeals: 2 },
      carbsG: { grams: 0, knownMeals: 1 },
      fatG: { grams: null, knownMeals: 0 },
    },
  });
  const period = summarizeMealMacroDays([meals, [], [{ proteinG: 40, fatG: 6.9 }], [{ calories: 120 }]]);
  assert.equal(period.mealDays, 3);
  assert.equal(period.mealCount, 5);
  assert.deepEqual(period.knownDays, { proteinG: 2, carbsG: 1, fatG: 1 });
  assert.equal(period.nutrients.proteinG.grams, 70.3);
});

test('week, month and year retain recorded kcal and exclude future meals from macro coverage', () => {
  const profile = { age: 32, sex: 'Femenino', height: 168, weight: 67, goal: 'Mantenimiento', records: {} };
  const days = [['2026-12-14', { calories: 610, proteinG: 22.4, carbsG: 0 }],
    ['2026-12-15', { calories: 520, fatG: null }], ['2026-12-16', { calories: 800, proteinG: 98.2 }]];
  for (const [date, meal] of days) {
    profile.records[date] = { dateStr: date, date: new Date(date + 'T12:00:00'), meals: [meal], workouts: [], steps: 0, water: 0 };
  }
  for (const period of ['Semana', 'Mes', 'Año']) {
    const stats = buildChartStats(profile, period, '2026-12-15');
    assert.equal(stats.summary.consumed, 565);
    assert.equal(stats.summary.mealDays, 2);
    const bucket = stats.buckets.find(item => item.start <= '2026-12-14' && item.end >= '2026-12-14');
    assert.equal(bucket.macros.nutrients.proteinG.grams, 22.4);
    assert.equal(bucket.macros.nutrients.carbsG.grams, 0);
    assert.equal(bucket.macros.nutrients.fatG.grams, null);
    assert.equal(bucket.macros.knownDays.proteinG, 1);
    assert.equal(stats.buckets.reduce((sum, item) => sum + item.macros.mealCount, 0), 2);
  }
});
