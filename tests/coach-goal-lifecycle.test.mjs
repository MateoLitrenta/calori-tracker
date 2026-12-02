import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildGoalHistory, classifyGoalActivity, evaluateCoachGoal, goalEffectiveToday, goalPresetRange,
  isGoalStartAllowed, parseCoachGoal, parseGoalValues,
} from '../src/utils/coachGoals.ts';

const date = '2026-11-30';
const goal = { id: '00000000-0000-0000-0000-000000000021', status: 'active', type: 'workout_sessions',
  target: 12, stepThreshold: null, startDate: '2026-11-01', endDate: '2026-11-30',
  version: 1, createdAt: '2026-11-01T15:00:00Z', updatedAt: '2026-11-01T15:00:00Z' };

test('goal periods use Argentina midnight and natural calendar boundaries', () => {
  assert.equal(goalEffectiveToday(new Date('2026-12-01T02:59:59Z')), date);
  assert.equal(goalEffectiveToday(new Date('2026-12-01T03:00:00Z')), '2026-12-01');
  assert.deepEqual(goalPresetRange('week', '2026-12-01'), { startDate: date, endDate: '2026-12-06' });
  assert.deepEqual(goalPresetRange('month', date), { startDate: goal.startDate, endDate: goal.endDate });
  assert.deepEqual(goalPresetRange('next_month', '2026-12-01'), { startDate: '2027-01-01', endDate: '2027-01-31' });
  assert.deepEqual(goalPresetRange('month', '2028-02-18'), { startDate: '2028-02-01', endDate: '2028-02-29' });
  assert.equal(isGoalStartAllowed(goalPresetRange('month', date), date), true);
  assert.equal(isGoalStartAllowed(goalPresetRange('next_month', '2026-12-01'), '2026-12-01'), true);
  assert.equal(isGoalStartAllowed(goal, '2026-12-01'), false);
  assert.equal(isGoalStartAllowed({ startDate: '2026-10-01', endDate: date }, date), false);
});

test('specific progress counts each canonical session and excludes ambiguous labels', () => {
  assert.equal(classifyGoalActivity('  MUSCULACIÓN  '), 'gym');
  assert.equal(classifyGoalActivity('  weight\ttraining  '), 'gym');
  assert.equal(classifyGoalActivity('Fútbol'), 'football');
  for (const ambiguous of ['Gimnasio y running', 'football americano', 'Entrenamiento', 'football']) {
    assert.equal(classifyGoalActivity(ambiguous), undefined);
  }
  assert.equal(parseGoalValues({ ...goal, activity: 'unknown' }), undefined);
  assert.equal(parseGoalValues({ ...goal, type: 'step_days', activity: 'gym', stepThreshold: 8000 }), undefined);
  const history = buildGoalHistory({
    [date]: { workouts: [
      { activity: 'Gimnasio' }, { activity: 'Gimnasio' }, { activity: 'Running' },
      { activity: 'Fútbol' }, { activity: 'Gimnasio y running' }, { activity: 'Entrenamiento' },
    ] },
    '2026-12-01': { workouts: [{ activity: 'Running' }] },
  }, date);
  assert.equal(evaluateCoachGoal({ ...goal, activity: 'gym' }, history, date).registered, 2);
  assert.equal(evaluateCoachGoal({ ...goal, activity: 'running' }, history, date).registered, 1);
  assert.equal(evaluateCoachGoal(goal, history, date).registered, 6);
  assert.equal(evaluateCoachGoal({ ...goal, activity: 'gym' }, history.map(({ workoutCategories: _workoutCategories, ...day }) => day), date).registered, null);
});

test('historic result beyond 60 days keeps the verified final count after edits', () => {
  const archived = { ...goal, activity: 'running', status: 'closed', version: 2,
    result: { outcome: 'fulfilled', closedAt: '2026-12-01T14:00:00Z', registered: 14, observedDays: 14, percentage: 117 } };
  const parsed = parseCoachGoal(archived);
  assert.ok(parsed);
  const progress = evaluateCoachGoal(parsed, buildGoalHistory({}, '2027-03-01'), '2027-03-01');
  assert.equal(progress.phase, 'ended');
  assert.equal(progress.registered, 14);
  assert.equal(progress.elapsedDays, 30);
  assert.equal(progress.result.percentage, 117);
  assert.equal(parseCoachGoal({ ...archived, result: { ...archived.result, percentage: 100 } }), undefined);
  assert.equal(parseCoachGoal({ ...archived, result: { ...archived.result, outcome: 'not_reached' } }), undefined);
  const insufficient = parseCoachGoal({ ...archived, result: { ...archived.result, registered: 0, observedDays: 0,
    outcome: 'insufficient_evidence', percentage: 0 } });
  assert.equal(insufficient.result.outcome, 'insufficient_evidence');
});

test('archive validation distinguishes sparse coverage from unresolved entries', () => {
  const archived = { ...goal, status: 'closed', version: 2 };
  const result = { closedAt: '2026-12-01T14:00:00Z', registered: 8, observedDays: 8, percentage: 67 };
  const verified = parseCoachGoal({ ...archived, result: { ...result, outcome: 'not_reached', unresolvedEntries: 0 } });
  assert.equal(verified?.result?.percentage, 67);
  assert.equal(verified?.result?.observedDays, 8);
  assert.equal(parseCoachGoal({ ...archived, result: { ...result, outcome: 'not_reached', unresolvedEntries: 1 } }), undefined);
  const partial = parseCoachGoal({ ...archived, result: { ...result, outcome: 'insufficient_evidence', unresolvedEntries: 1 } });
  assert.equal(partial?.result?.unresolvedEntries, 1);
  assert.equal(parseCoachGoal({ ...archived, result: { ...result, outcome: 'insufficient_evidence', unresolvedEntries: 0 } }), undefined);
  const reached = parseCoachGoal({ ...archived,
    result: { ...result, outcome: 'fulfilled', registered: 14, percentage: 117, unresolvedEntries: 1 } });
  assert.equal(reached?.result?.unresolvedEntries, 1);
});
