export const MEAL_MACRO_KEYS = ['proteinG', 'carbsG', 'fatG'] as const;
export const MAX_MEAL_MACRO_GRAMS = 100_000;

export type MealMacroKey = typeof MEAL_MACRO_KEYS[number];
export type MealMacros = Partial<Record<MealMacroKey, number | null>> & {
  /** Explicitly estimated grams only. Historical records may lack source metadata. */
  estimatedMacros?: MealMacroKey[];
};

export function roundMacroGrams(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

export function normalizeMacroGrams(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_MEAL_MACRO_GRAMS) return null;
  return roundMacroGrams(value);
}

/** Omitted keys are preserved for clients that predate the nutrition fields. */
export function readMealMacros(input: Record<string, unknown>): MealMacros {
  const macros: MealMacros = {};
  for (const key of MEAL_MACRO_KEYS) {
    if (Object.hasOwn(input, key)) macros[key] = normalizeMacroGrams(input[key]);
  }
  return macros;
}

export type MealMacroSummary = {
  mealCount: number;
  nutrients: Record<MealMacroKey, { grams: number | null; knownMeals: number; estimatedMeals?: number }>;
};

export function readEstimatedMacros(value: unknown): Pick<MealMacros, 'estimatedMacros'> {
  if (!Array.isArray(value) || value.length > MEAL_MACRO_KEYS.length ||
    !value.every(k => MEAL_MACRO_KEYS.includes(k)) || new Set(value).size !== value.length) return {};
  return { estimatedMacros: MEAL_MACRO_KEYS.filter(key => value.includes(key)) };
}

// A manual correction (including an explicit zero) replaces only that nutrient's source.
// Omitting a nutrient preserves its previously confirmed value and provenance.
export function withMacroSources(previous: MealMacros | undefined, changes: MealMacros,
  estimates: Partial<Record<MealMacroKey, unknown>>, edits: Partial<Record<MealMacroKey, unknown>>): MealMacros {
  const estimatedMacros = MEAL_MACRO_KEYS.filter(key => changes[key] === undefined
    ? previous?.estimatedMacros?.includes(key)
    : changes[key] !== null && Object.hasOwn(estimates, key) && !Object.hasOwn(edits, key));
  return estimatedMacros.length || previous?.estimatedMacros
    ? { ...changes, estimatedMacros } : changes;
}

export function coachMealMacros(payload: Record<string, unknown>, estimated: boolean,
  edits: Partial<Record<MealMacroKey, string>> = {}): MealMacros {
  const macros = readMealMacros(payload);
  return withMacroSources(undefined, macros, estimated ? macros : {}, edits);
}

export function macroReading(summary: MealMacroSummary | undefined | null, key: MealMacroKey) {
  const mealCount = summary?.mealCount ?? 0;
  const value = summary?.nutrients[key];
  if (!value || value.grams === null || !Number.isFinite(value.grams) || value.grams < 0 ||
    !Number.isSafeInteger(mealCount) || !Number.isSafeInteger(value.knownMeals) ||
    value.knownMeals <= 0 || value.knownMeals > mealCount || value.grams > MAX_MEAL_MACRO_GRAMS * value.knownMeals) {
    return { grams: null, knownMeals: 0, mealCount, estimated: false, state: 'unknown' as const };
  }
  const state = value.knownMeals < mealCount ? 'partial' as const : 'complete' as const;
  return { grams: value.grams, knownMeals: value.knownMeals, mealCount, estimated: !!value.estimatedMeals, state };
}

export function summarizeMealMacros(meals: readonly MealMacros[]): MealMacroSummary {
  const nutrients: MealMacroSummary['nutrients'] = {
    proteinG: { grams: null, knownMeals: 0 },
    carbsG: { grams: null, knownMeals: 0 },
    fatG: { grams: null, knownMeals: 0 },
  };
  for (const meal of meals) {
    for (const key of MEAL_MACRO_KEYS) {
      const grams = normalizeMacroGrams(meal[key]);
      if (grams === null) continue;
      const item = nutrients[key];
      item.grams = roundMacroGrams((item.grams ?? 0) + grams);
      item.knownMeals += 1;
      if (meal.estimatedMacros?.includes(key)) item.estimatedMeals = (item.estimatedMeals ?? 0) + 1;
    }
  }
  return { mealCount: meals.length, nutrients };
}

export function summarizeMealMacroDays(days: readonly (readonly MealMacros[])[]) {
  const mealDays = days.filter(meals => meals.length > 0);
  const knownDays: Record<MealMacroKey, number> = { proteinG: 0, carbsG: 0, fatG: 0 };
  for (const meals of mealDays) {
    for (const key of MEAL_MACRO_KEYS) {
      if (meals.some(meal => normalizeMacroGrams(meal[key]) !== null)) knownDays[key] += 1;
    }
  }
  // Matching counts are insufficient. The mask must coincide on every
  // meal in every day, including meals with three unknown nutrients.
  const sharedCoverage = mealDays.every(meals => meals.every(meal => {
    const known = normalizeMacroGrams(meal.proteinG) !== null;
    return (normalizeMacroGrams(meal.carbsG) !== null) === known &&
      (normalizeMacroGrams(meal.fatG) !== null) === known;
  }));
  return { ...summarizeMealMacros(mealDays.flat()), mealDays: mealDays.length, knownDays, sharedCoverage };
}
