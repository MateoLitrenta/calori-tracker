import type { DailyRecord, UserProfile } from '../types/index.ts';
import { createWeightResolver, dailyEnergy, effectiveWorkouts, hasEnergyData } from './helpers.ts';
import { targetsOn } from './personalTargets.ts';
import { profileOn } from './profileWeight.ts';
import { coachDates } from './coachDates.ts';
import { sanitizeCoachContext } from './coachContextContract.ts';
import { buildProactiveInsight } from './coachProactive.ts';
import { summarizeMealMacros } from '../lib/mealMacros.ts';
export { sanitizeCoachContext } from './coachContextContract.ts';

export const recentLocalDates = coachDates;

export type CoachContext = ReturnType<typeof sanitizeCoachContext>;

function summarizeDay(profile: UserProfile, record: DailyRecord | undefined, date: string, weight: number) {
  const energy = dailyEnergy(profile, record, date, weight);
  const sessions = effectiveWorkouts(record);
  return {
    date,
    hasData: Boolean(record && (record.meals.length || sessions.length || record.steps || record.water || record.weight)),
    calories: energy.consumed,
    expenditure: hasEnergyData(record) && energy.activityValid ? energy.expenditure : null,
    workoutEnergy: sessions.length && energy.activityValid ? energy.workouts : null,
    macros: summarizeMealMacros(record?.meals ?? []),
    meals: record?.meals.map(meal => ({ type: meal.type, description: meal.name, calories: meal.calories, time: meal.time })) ?? [],
    workouts: sessions.map(workout => ({ name: workout.activity, duration: workout.duration, calories: workout.calories })),
    steps: record?.steps ?? 0, water: record?.water ?? 0, weight: record?.weight ?? null,
  };
}

export function buildCoachContext(profile: UserProfile, today: string): CoachContext {
  const record = profile.records[today];
  const weightAt = createWeightResolver(profile);
  const weight = weightAt(today);
  const energy = dailyEnergy(profile, record, today, weight);
  const at = profileOn(profile, today);
  const context = sanitizeCoachContext({
    targets: profile.targetStatus && profile.targetStatus !== 'ready' ? undefined : targetsOn(profile.targetHistory, today),
    profile: { name: profile.name, sex: at.sex, age: at.age, weight, height: at.height, goal: at.goal },
    today: { ...summarizeDay(profile, record, today, weight), expenditure: energy.activityValid ? energy.expenditure : null, target: energy.target },
    recentDays: recentLocalDates(today).map(date => summarizeDay(profile, profile.records[date], date, weightAt(date))),
    historyDays: coachDates(today, 60).map(date => {
      const record = profile.records[date];
      const weight = weightAt(date);
      const day = dailyEnergy(profile, record, date, weight);
      const sessions = effectiveWorkouts(record);
      const activities = [...new Set(sessions.map(workout => workout.activity.trim()).filter(Boolean))];
      return { date, calories: day.consumed,
        expenditure: hasEnergyData(record) && day.activityValid ? day.expenditure : null,
        mealCount: record?.meals.length ?? 0, workoutCount: sessions.length,
        steps: record?.steps ?? 0, water: record?.water ?? 0, weight: record?.weight ?? null,
        activities: activities.slice(0, 2), omittedActivities: Math.max(0, activities.length - 2) };
    }),
  }, today);
  // Keep the request payload within budget by shortening labels, preserving
  // every date, nutrient coverage and numerical total.
  const characterBudget = 23_000;
  if (JSON.stringify(context).length <= characterBudget) return context;
  for (const day of context.historyDays) {
    day.omittedActivities += day.activities.length;
    day.activities = [];
  }
  if (JSON.stringify(context).length <= characterBudget) return context;
  for (const day of [context.today, ...context.recentDays]) {
    for (const meal of day.meals) meal.description = meal.description.slice(0, 56);
    for (const workout of day.workouts) workout.name = workout.name.slice(0, 56);
  }
  return context;
}

export function coachSuggestions(context: CoachContext | null): string[] {
  return buildProactiveInsight(context)?.suggestions ?? [];
}
