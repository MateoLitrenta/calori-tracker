import { formatDecimalInput, parseDecimalInput, type Language } from '../i18n/language.ts';
import { MEAL_MACRO_KEYS, normalizeMacroGrams, type MealMacroKey, type MealMacros } from './mealMacros.ts';

export type MealMacroDrafts = Partial<Record<MealMacroKey, string>>;

export function parseMealMacroDraft(input: string): number | null {
  const draft = input.trim();
  if (!draft) return null;
  if (!/^(?:\d+(?:[.,]\d?)?|[.,]\d)$/.test(draft)) return NaN;
  return normalizeMacroGrams(parseDecimalInput(draft)) ?? NaN;
}

export function mealMacroDraftsFromValues(language: Language, values: MealMacros, knownOnly = false): MealMacroDrafts {
  const drafts: MealMacroDrafts = {};
  for (const key of MEAL_MACRO_KEYS) {
    const value = values[key];
    if (value === undefined) continue;
    const grams = normalizeMacroGrams(value);
    if (knownOnly && grams === null) continue;
    drafts[key] = grams === null ? '' : formatDecimalInput(language, grams);
  }
  return drafts;
}

export function reviewMealMacroDrafts(baseline: MealMacroDrafts, estimated: MealMacroDrafts, edited: MealMacroDrafts) {
  const changes = { ...estimated, ...edited };
  return { visible: { ...baseline, ...changes }, changes };
}

export function mealMacrosFromDrafts(drafts: MealMacroDrafts): MealMacros | null {
  const grams: MealMacros = {};
  for (const key of MEAL_MACRO_KEYS) {
    const draft = drafts[key];
    if (draft === undefined) continue;
    const value = parseMealMacroDraft(draft);
    if (Number.isNaN(value)) return null;
    grams[key] = value;
  }
  return grams;
}
