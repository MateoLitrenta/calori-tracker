import assert from 'node:assert/strict';
import test from 'node:test';
import { profileGoalPeriod, profileGoalSummary } from '../src/utils/profileGoalSummary.ts';
import { buildGoalHistory } from '../src/utils/coachGoals.ts';

const today = '2026-12-22';
const goal = { type: 'workout_sessions', status: 'active', activity: 'gym', startDate: '2026-12-16', endDate: today, target: 3 };
const days = buildGoalHistory(Object.fromEntries([16, 18, 20, 21].map(day =>
  ['2026-12-' + day, { steps: 6000, workouts: [{ activity: 'Gimnasio' }, { activity: 'Fútbol' }] }])), today);
const summary = (changes, history = days, pending = [], language = 'es') =>
  profileGoalSummary({ ...goal, ...changes }, history, today, pending, language);

test('UX.4A.1 labels narrow periods without losing a change of month or year', () => {
  assert.equal(profileGoalPeriod(goal.startDate, today, 'es'), '16–22 dic');
  assert.equal(profileGoalPeriod('2026-11-29', '2026-12-05', 'es'), '29 nov–5 dic');
  assert.equal(profileGoalPeriod('2026-12-29', '2027-01-04', 'es'), '29 dic 2026–4 ene 2027');
  assert.equal(profileGoalPeriod('2026-12-29', '2027-01-04', 'en'), 'Dec 29, 2026–Jan 4, 2027');
  assert.equal(profileGoalPeriod(goal.startDate, today, 'en'), 'Dec 16–22');
  assert.equal(profileGoalPeriod(today, today, 'en'), 'Dec 22');
});

test('UX.4A.1 uses recorded sessions for general, specific, exceeded, reached and still open goals', () => {
  assert.deepEqual(summary({}), { name: 'Gimnasio', count: '4 de 3 sesiones', state: 'Meta superada', reached: true, period: '16–22 dic' });
  assert.equal(summary({ target: 4 }).state, 'Meta alcanzada');
  assert.equal(summary({ activity: undefined, target: 9 }).count, '8 de 9 sesiones');
  assert.equal(summary({ target: 5 }).state, 'En progreso');
  assert.equal(summary({ activity: 'swimming' }).state, 'Sin progreso registrado');
  assert.equal(summary({}, days, [], 'en').count, '4 of 3 sessions');
});

test('UX.4A.1 counts qualifying days, not extra steps, and suppresses unverified totals', () => {
  const steps = { type: 'step_days', stepThreshold: 5000, target: 4, activity: undefined };
  assert.equal(summary(steps).count, '4 de 4 días');
  assert.equal(summary(steps).state, 'Meta alcanzada');
  assert.equal(summary(steps, [], [], 'en').state, 'Insufficient data');
  assert.equal(summary(steps, days, ['2026-12-15']).reached, true);
  for (const pending of [['*'], [today]]) {
    const result = summary(steps, days, pending);
    assert.equal(result.state, 'Sincronización pendiente');
    assert.equal(result.reached, false);
    assert.equal(result.count, 'Meta de 4 días');
  }
});
