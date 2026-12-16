import type { DailyRecord, UserProfile } from '../types/index.ts';
import { calculateDailyCalorieTarget, calculateDailyExpenditure, createWeightResolver, getCaloriesIngested, hasEnergyData } from './helpers.ts';
import { targetsOn } from './personalTargets.ts';
import { coachDates } from './coachDates.ts';
import { sanitizeCoachContext } from './coachContextContract.ts';
import { buildProactiveInsight } from './coachProactive.ts';
import { summarizeMealMacros } from '../lib/mealMacros.ts';
export { sanitizeCoachContext } from './coachContextContract.ts';

export const recentLocalDates = coachDates;

export type CoachContext = ReturnType<typeof sanitizeCoachContext>;

function summarizeDay(profile: UserProfile, record: DailyRecord | undefined, date: string, weight: number) {
  return {
    date,
    hasData: Boolean(record && (record.meals.length || record.workouts.length || record.steps || record.water || record.weight)),
    calories: record?.meals.length ? getCaloriesIngested(record) : null,
    expenditure: hasEnergyData(record) ? calculateDailyExpenditure(profile, record, weight) : null,
    macros: summarizeMealMacros(record?.meals ?? []),
    meals: record?.meals.map(meal => ({ type: meal.type, description: meal.name, calories: meal.calories, time: meal.time })) ?? [],
    workouts: record?.workouts.map(workout => ({ name: workout.activity, duration: workout.duration, calories: workout.calories })) ?? [],
    steps: record?.steps ?? 0, water: record?.water ?? 0, weight: record?.weight ?? null,
  };
}

export function buildCoachContext(profile: UserProfile, today: string): CoachContext {
  const record = profile.records[today];
  const weightAt = createWeightResolver(profile);
  const weight = weightAt(today);
  const context = sanitizeCoachContext({
    targets: targetsOn(profile.targetHistory, today),
    profile: { name: profile.name, sex: profile.sex, age: profile.age, weight, height: profile.height, goal: profile.goal },
    today: { ...summarizeDay(profile, record, today, weight), consumed: getCaloriesIngested(record), expenditure: calculateDailyExpenditure(profile, record, weight), target: calculateDailyCalorieTarget(profile, record, weight, today) },
    recentDays: recentLocalDates(today).map(date => summarizeDay(profile, profile.records[date], date, weightAt(date))),
    historyDays: coachDates(today, 60).map(date => {
      const record = profile.records[date];
      const weight = weightAt(date);
      const activities = [...new Set(record?.workouts.map(workout => workout.activity.trim()).filter(Boolean) ?? [])];
      return { date, calories: record?.meals.length ? getCaloriesIngested(record) : null,
        expenditure: hasEnergyData(record) ? calculateDailyExpenditure(profile, record, weight) : null,
        mealCount: record?.meals.length ?? 0, workoutCount: record?.workouts.length ?? 0,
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
