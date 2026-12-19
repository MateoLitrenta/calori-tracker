import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderCoachStarters } from '../src/utils/coachStarters.ts';

const food = '¿Cómo puedo empezar a registrar mis comidas sin complicarme?';
const activity = '¿Qué datos necesitás para orientarme con mi actividad?';
const help = '¿Cómo funciona Calori?';
const goal = '¿Qué próximo paso puedo dar con mi objetivo confirmado?';
const steps = '¿Qué puedo aprender de mi día con pasos registrados?';
const initial = Object.freeze([food, activity, help]);

test('Coach orders only optional canonical prompts without mutating the source or another user’s order', () => {
  assert.deepEqual(orderCoachStarters(initial, 'getting_started', ['training']), [activity, food, help]);
  assert.deepEqual(orderCoachStarters(initial, 'getting_started', ['food', 'training']), [food, activity, help]);
  assert.deepEqual(orderCoachStarters(initial, 'getting_started'), [food, activity, help]);
  assert.deepEqual(orderCoachStarters(initial, 'getting_started', ['untrusted prompt']), [food, activity, help]);
});

test('Coach keeps data quality checks first and never creates prompts from preferences', () => {
  const checks = ['¿Qué datos conviene revisar antes de comparar mis registros?', food, help];
  assert.deepEqual(orderCoachStarters(checks, 'data_quality', ['food']), checks);
  for (const key of ['goals', 'motivate']) {
    assert.deepEqual(orderCoachStarters([help, goal, steps], 'training', [key]), [goal, help, steps]);
  }
  assert.deepEqual(orderCoachStarters([help, goal, steps], 'training', ['progress']), [steps, help, goal]);
});
