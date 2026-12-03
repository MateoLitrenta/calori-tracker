import assert from 'node:assert/strict';
import { test } from 'node:test';
import { common } from '../src/i18n/common.ts';
import { goalPresentation } from '../src/i18n/goalPresentation.ts';
import { profileMessages } from '../src/i18n/profile.ts';
import { AvatarPreparationError, prepareAvatar } from '../src/lib/avatar.ts';
import { coachGoalDateLabel, goalLabel } from '../src/utils/coachGoalPresentation.ts';

test('profile goals localize counts, activity labels and dates while retaining canonical values', () => {
  const workout = Object.freeze({ type: 'workout_sessions', target: 12, stepThreshold: null, activity: 'gym' });
  const steps = Object.freeze({ type: 'step_days', target: 1, stepThreshold: 10_000 });
  assert.equal(goalLabel(workout), '12 entrenamientos');
  assert.equal(goalLabel(workout, 'en'), '12 workouts');
  assert.equal(goalLabel(steps), '10.000 pasos durante 1 día');
  assert.equal(goalLabel(steps, 'en'), '10,000 steps for 1 day');
  assert.equal(goalPresentation.es.activities[workout.activity], 'Gimnasio');
  assert.equal(goalPresentation.en.activities[workout.activity], 'Gym');
  assert.match(coachGoalDateLabel('2026-11-30', 'es'), /^30(?: de)? nov(?: de)? 2026$/);
  assert.equal(coachGoalDateLabel('2026-11-30', 'en'), 'Nov 30, 2026');
});

test('profile labels use the existing canonical sex, energy and history keys', () => {
  assert.equal(profileMessages.en.personal.sexLabels.Femenino, 'Female');
  assert.equal(common.en.energyGoal.Déficit, 'Calorie deficit');
  assert.equal(profileMessages.en.achievements.filters.not_reached, 'Not reached');
  assert.deepEqual(Object.keys(profileMessages.en.personal.sexLabels), Object.keys(profileMessages.es.personal.sexLabels));
  assert.deepEqual(Object.keys(profileMessages.en.achievements.filters), Object.keys(profileMessages.es.achievements.filters));
});

test('profile photo validation reports stable error codes for localized feedback', async () => {
  for (const [file, code, english] of [
    [new File(['photo'], 'sample.heic', { type: 'image/heic' }), 'heic', 'HEIC and HEIF aren’t supported yet.'],
    [new File(['not a photo'], 'sample.txt', { type: 'text/plain' }), 'unsupported', 'Choose a JPG, PNG, or WebP photo up to 10 MB.'],
  ]) {
    await assert.rejects(prepareAvatar(file), error => {
      assert.ok(error instanceof AvatarPreparationError);
      assert.equal(error.code, code);
      assert.ok(profileMessages.en.photo.preparationErrors[error.code].startsWith(english));
      assert.ok(profileMessages.es.photo.preparationErrors[error.code]);
      return true;
    });
  }
});
