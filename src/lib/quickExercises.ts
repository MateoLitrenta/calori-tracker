import type { DailyRecordsMap, WorkoutEntry, WorkoutMeta } from '../types/index.ts';
import { WORKOUT_GOAL_ACTIVITIES } from '../utils/workoutCategories.ts';

export type ExerciseTemplate = {
  activity: string;
  duration: number | null;
  calories: number | null;
  distance: number | null;
  pace: string | null;
  meta: WorkoutMeta;
};
const nonNegative = (n?: number) => n != null && Number.isFinite(n) && n >= 0 ? n : null;

// No diary ID, notes, owner, step attribution, timestamp or AI operation.
export function exerciseTemplate(entry: WorkoutEntry): ExerciseTemplate {
  const calories = nonNegative(entry.calories);
  const category = entry.workoutMeta?.category ?? Object.values(WORKOUT_GOAL_ACTIVITIES)
    .find(name => name.toLowerCase() === entry.activity?.trim().toLowerCase()) ?? null;
  return {
    activity: entry.activity?.trim() ?? '',
    duration: nonNegative(entry.duration), calories,
    distance: nonNegative(entry.distance), pace: entry.pace?.trim() || null,
    meta: { category, intensity: entry.workoutMeta?.intensity ?? null,
      source: calories === null ? null : entry.workoutMeta?.source ?? null },
  };
}

// jsonb object key order is not a stable identifier across devices.
export function exerciseKey(t: ExerciseTemplate) {
  return JSON.stringify([t.activity,t.duration,t.calories,t.distance,t.pace,t.meta.category,t.meta.intensity,t.meta.source]);
}

export function recentExercises(records: DailyRecordsMap, today: string) {
  const unique = new Map<string, { template: ExerciseTemplate; date: string }>();
  for (const date of Object.keys(records).filter(day => day <= today).sort().reverse()) {
    const entries = [...records[date].workouts].reverse().sort((a,b) => (b.time ?? '').localeCompare(a.time ?? ''));
    for (const entry of entries) {
      const template = exerciseTemplate(entry);
      const key = exerciseKey(template);
      if (template.activity && !unique.has(key)) unique.set(key,{template,date});
    }
  }
  return Array.from(unique.values());
}
