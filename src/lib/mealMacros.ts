export const MEAL_MACRO_KEYS = ['proteinG', 'carbsG', 'fatG'] as const;
export const MAX_MEAL_MACRO_GRAMS = 100_000;

export type MealMacroKey = typeof MEAL_MACRO_KEYS[number];
export type MealMacros = Partial<Record<MealMacroKey, number | null>>;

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
  nutrients: Record<MealMacroKey, { grams: number | null; knownMeals: number }>;
};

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
  return { ...summarizeMealMacros(mealDays.flat()), mealDays: mealDays.length, knownDays };
}
