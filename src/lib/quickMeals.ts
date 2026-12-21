import type { DailyRecordsMap, MealEntry, MealType } from '../types/index.ts';
import { MEAL_MACRO_KEYS, normalizeMacroGrams, roundMacroGrams, type MealMacroKey, type MealMacros } from './mealMacros.ts';

export type Template = { name: string; type: MealType; calories: number | null } &
  Required<Pick<MealMacros, MealMacroKey>> & { estimatedMacros: MealMacroKey[] };
export type Favorite = { id: string; template: Template };
export type Favorites = { revision: number; items: Favorite[] };
export type FavoriteChange = { expected: number; id?: string; template?: Template };
export type FavoriteRequest = (owner: string, change?: FavoriteChange) => Promise<Favorites>;
export type Recent = { template: Template; date: string; photo?: string };
export const portions = ['0.5', '1', '1.5', '2'] as const;
export type Portion = typeof portions[number];
export const portionLabels = { '0.5': '½', '1': '1', '1.5': '1½', '2': '2' };

// Only nutritional fields. Never retain an operation, time, note, owner or storage path.
export function templateOf(meal: Pick<MealEntry, 'name' | 'type'> & MealMacros & { calories: number | null }): Template {
  const { name, type, calories } = meal;
  return {
    name: name.trim(), type, calories: calories !== null && Number.isFinite(calories) && calories >= 0 ? calories : null,
    proteinG: normalizeMacroGrams(meal.proteinG), carbsG: normalizeMacroGrams(meal.carbsG),
    fatG: normalizeMacroGrams(meal.fatG),
    estimatedMacros: MEAL_MACRO_KEYS.filter(key => meal.estimatedMacros?.includes(key) && normalizeMacroGrams(meal[key]) !== null),
  };
}

export const templateKey = (item: Template) => JSON.stringify(templateOf(item));
export const searchKey = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function recentMeals(records: DailyRecordsMap, owner: string | undefined, today: string) {
  const result = new Map<string, Recent>();
  for (const date of Object.keys(records).filter(day => day <= today).sort().reverse()) {
    const entries = [...records[date].meals].reverse().sort((a,b) => (b.time ?? '').localeCompare(a.time ?? ''));
    for (const meal of entries) {
      const template = templateOf(meal);
      const key = templateKey(template);
      if (result.has(key) || !template.name) continue;
      const path = meal.photo_path;
      const photo = owner && path?.startsWith(owner + '/') && /^[\w/-]+\.(jpe?g|png|webp)$/i.test(path) ? path : undefined;
      result.set(key, { template, date, photo });
    }
  }
  return result;
}

export type PortionBase = { template: Template; amount: Portion };

// Rebase only corrected fields, so touching protein cannot round the other
// quantities a second time. Quantize only the values shown to the editor.
export function scalePortion(base: PortionBase, next: Portion, current?: Template) {
  const source = base.template;
  const updated = { ...source };
  for (const key of ['calories', ...MEAL_MACRO_KEYS] as const) {
    const round = key === 'calories' ? Math.round : roundMacroGrams;
    const original = source[key];
    const shown = original === null ? null : round(original * Number(base.amount));
    if (current && current[key] !== shown) {
      const edited = current[key];
      updated[key] = edited === null ? null : edited / Number(base.amount);
    }
  }
  if (current) updated.estimatedMacros = current.estimatedMacros;
  const scaled = { ...updated };
  for (const key of ['calories', ...MEAL_MACRO_KEYS] as const) {
    const value = updated[key];
    if (value !== null) scaled[key] = key === 'calories' ? Math.round(value * Number(next)) : roundMacroGrams(value * Number(next));
  }
  if (next !== '1') scaled.name = portionLabels[next] + ' × (' + source.name + ')';
  return { base: { template: updated, amount: next }, scaled };
}
