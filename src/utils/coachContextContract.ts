import { parseTargets } from './personalTargets.ts';
import { isSupportedTarget } from './helpers.ts';
import type { UserProfile } from '../types/index.ts';
import { coachDates } from './coachDates.ts';
import type { WorkoutGoalActivity } from './workoutCategories.ts';
import { MAX_MEAL_MACRO_GRAMS, MEAL_MACRO_KEYS, roundMacroGrams, summarizeMealMacros, type MealMacroSummary } from '../lib/mealMacros.ts';

const text = (value: unknown, limit = 100) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const number = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
const count = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : 0;
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

function compactMacroSummary(value: unknown, mealCount: number): MealMacroSummary | undefined {
  const input = object(value);
  if (!Number.isSafeInteger(mealCount) || mealCount <= 0 || input.mealCount !== mealCount) return;
  const inputNutrients = object(input.nutrients);
  const summary = summarizeMealMacros([]);
  summary.mealCount = mealCount;
  for (const key of MEAL_MACRO_KEYS) {
    const nutrient = object(inputNutrients[key]);
    const knownMeals = count(nutrient.knownMeals);
    const grams = number(nutrient.grams);
    if (knownMeals > 0 && knownMeals <= mealCount && grams !== null && grams <= MAX_MEAL_MACRO_GRAMS * knownMeals) {
      const estimatedMeals = count(nutrient.estimatedMeals);
      summary.nutrients[key] = { grams: roundMacroGrams(grams), knownMeals,
        ...(estimatedMeals && estimatedMeals <= knownMeals ? { estimatedMeals } : {}) };
    }
  }
  return MEAL_MACRO_KEYS.some(key => summary.nutrients[key].knownMeals > 0) ? summary : undefined;
}

function compactDay(value: unknown, date: string) {
  const day = object(value);
  const meals = Array.isArray(day.meals) ? day.meals : [];
  const workouts = Array.isArray(day.workouts) ? day.workouts : [];
  const omittedMeals = Math.max(number(day.omittedMeals) ?? 0, meals.length - 6, 0);
  const macros = compactMacroSummary(day.macros, Math.min(meals.length, 6) + omittedMeals);
  return { date, ...(macros && day.hasData === true ? { macros } : {}), hasData: day.hasData === true, calories: number(day.calories), expenditure: number(day.expenditure),
    steps: number(day.steps) ?? 0, water: number(day.water) ?? 0, weight: number(day.weight),
    meals: meals.slice(0, 6).map(value => { const meal = object(value); return {
      type: text(meal.type, 20), description: text(meal.description), calories: number(meal.calories),
      ...(typeof meal.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(meal.time) ? { time: meal.time } : {}) }; }),
    workouts: workouts.slice(0, 3).map(value => { const workout = object(value); return {
      name: text(workout.name), duration: number(workout.duration), calories: number(workout.calories) }; }),
    ...(workouts.length && day.workoutEnergy != null ? {workoutEnergy: number(day.workoutEnergy)} : {}),
    omittedMeals,
    omittedWorkouts: Math.max(number(day.omittedWorkouts) ?? 0, workouts.length - 3, 0) };
}

export function summarizeCoachPeriodMacros(days: readonly ReturnType<typeof compactDay>[]): MealMacroSummary | null {
  const summary = summarizeMealMacros([]);
  for (const day of days) {
    summary.mealCount += day.meals.length + count(day.omittedMeals);
    for (const key of MEAL_MACRO_KEYS) {
      const recorded = day.macros?.nutrients[key];
      if (!recorded || recorded.grams === null) continue;
      const total = summary.nutrients[key];
      total.grams = roundMacroGrams((total.grams ?? 0) + recorded.grams);
      total.knownMeals += recorded.knownMeals;
      if (recorded.estimatedMeals) total.estimatedMeals = (total.estimatedMeals ?? 0) + recorded.estimatedMeals;
    }
  }
  return MEAL_MACRO_KEYS.some(key => summary.nutrients[key].knownMeals > 0) ? summary : null;
}

export interface HabitDay {
  date: string; calories: number | null; expenditure: number | null; steps: number; water: number; weight: number | null;
  mealCount: number; workoutCount: number; activities: string[]; omittedActivities: number;
  workoutCategories?: Partial<Record<WorkoutGoalActivity, number>>;
}

// Shared client/server whitelist. History contains bounded daily totals, never
// meals, notes, identities, inferred traits or caller-computed insights.
export function sanitizeCoachContext(value: unknown, today: string) {
  const source = object(value), profile = object(source.profile), current = object(source.today);
  const days = Array.isArray(source.recentDays) ? source.recentDays.slice(0, 7) : [];
  const recentDays = coachDates(today).map(date => compactDay(days.find(day => object(day).date === date), date));
  const history = Array.isArray(source.historyDays) ? source.historyDays.slice(0, 60) : [];
  const historyDays: HabitDay[] = coachDates(today, 60).map(date => {
    const day = object(history.find(day => object(day).date === date));
    const recent = recentDays.find(day => day.date === date);
    const activities = Array.isArray(day.activities) ? [...new Set(day.activities.map(value => text(value, 40)).filter(Boolean))].slice(0, 2)
      : [...new Set(recent?.workouts.map(workout => text(workout.name, 40)).filter(Boolean) ?? [])].slice(0, 2);
    return { date, calories: recent ? recent.calories : number(day.calories),
      expenditure: recent ? recent.expenditure : number(day.expenditure),
      steps: recent ? recent.steps : number(day.steps) ?? 0, water: recent ? recent.water : number(day.water) ?? 0,
      weight: recent ? recent.weight : number(day.weight),
      mealCount: recent ? recent.meals.length + recent.omittedMeals : count(day.mealCount),
      workoutCount: recent ? recent.workouts.length + recent.omittedWorkouts : count(day.workoutCount),
      activities, omittedActivities: count(day.omittedActivities) };
  });
  const targets = parseTargets(source.targets);
  // A stale client can submit an old automatic value. Apply the same safety policy
  // at the transport boundary, without recomputing a replacement from missing data.
  const proposed = number(current.target);
  const approved = proposed !== null && (targets?.calories == null || targets.calories === proposed)
    && isSupportedTarget(profile as unknown as UserProfile, number(profile.weight) ?? NaN, proposed, targets?.weight);
  if (targets && !approved) delete targets.calories;
  const day = compactDay(current, today);
  return { ...(targets && Object.keys(targets).length ? {targets} : {}),
    profile: { name: text(profile.name, 60), sex: text(profile.sex, 20), age: number(profile.age),
    weight: number(profile.weight), height: number(profile.height),
    goal: ['Déficit', 'Mantenimiento', 'Superávit'].includes(profile.goal as string) ? profile.goal as string : null },
    today: { ...day, consumed: day.calories, target: approved ? proposed : null },
    recentDays, historyDays };
}
