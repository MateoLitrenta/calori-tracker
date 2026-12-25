import { MEAL_MACRO_KEYS, readMealMacros, roundMacroGrams, type MealMacroKey } from '../lib/mealMacros.ts';
import { differentSubject, foldRecordText } from './coachRecordIntent.ts';

type Nutrient = MealMacroKey | 'calories';

const energy = '(?:k?cals?|(?:kilo)?calorias?|(?:kilo)?calories?)';
const macro = '(?:proteinas?|proteins?|carbohidratos?|hidratos(?: de carbono)?|carbohydrates?|carbs?|grasas?|fats?)';
const grams = '(?:g|grs?|gramos?|grams?)';
const amount = String.raw`-?\d+(?:[.,]\d+)?`;
const separator = String.raw`\s*(?:[:=|]|aprox|about)?\s*`;
// Match a complete nutrient claim at a time. Never bind the grams of the food
// itself to a following calorie count, or treat a macro percentage as grams.
const claim = new RegExp(String.raw`(?<!\w|\d[.,])(?:` + [
  String.raw`(?<value>${amount})\s*(?:(?<kcal>${energy})|${grams}\s+(?:(?:de|of) )?(?<macro>${macro}))\b`,
  String.raw`(?<label>${energy}|${macro}\s*\(g\))${separator}(?<count>${amount})\b(?![.,]\d|\s*%)`,
  String.raw`(?<name>${macro})\b${separator}(?<grams>${amount})\s*${grams}\b`,
].join('|') + ')', 'g');

function nutrient(label: string): Nutrient {
  if (label.startsWith('protein')) return 'proteinG';
  if (/^(?:fat|grasa)/.test(label)) return 'fatG';
  if (/^(?:carb|hidrato)/.test(label)) return 'carbsG';
  return 'calories';
}

const whole = /\b(?:(?:plato|envase|paquete|preparacion|receta|porcion|racion|comida|contenido|lote) (?:enter[ao]|complet[ao]|original|total)|todo el plato|(?:whole|entire|full|original) (?:dish|plate|batch|meal|serving|portion|package|recipe|container)|base)\b/;
const personal = /\b(?:(?:mi|tu) (?:porcion|parte|racion|mitad)|lo que (?:comi|consumi|tome)|(?:my|your) (?:portion|share|serving|half)|what i (?:ate|had|consumed)|consumi(?:das?|dos?)|eaten|consumed)\b/;
const unrelated = /\b(?:objetivos?|metas?|targets?|goals?|daily|diari[ao]|por (?:cada|porcion|\d+)|per(?! cent)|cada|sobrantes?|leftovers?)\b/;
const scope = new RegExp(whole.source + '|' + personal.source, 'g');

// Only a direct declaration about this person's share or its original whole
// is comparable. A label per 100 g, another diner's intake and a daily target
// cannot establish either. No food composition or mass-to-volume conversion.
function basis(clause: string, index: number) {
  if (unrelated.test(clause) || differentSubject(clause)) return;
  const before = clause.slice(0, index);
  if (/\b(?:comi|consumi|tome|i (?:ate|had|consumed|drank)) (?:solo |only )?$/.test(before)) return 'personal';
  // "Whole plate: 240 kcal, my share: 120 kcal" gives two different bases.
  const reference = [...before.matchAll(scope)].at(-1) ?? clause.matchAll(scope).next().value;
  if (reference) return personal.test(reference[0]) ? 'personal' : 'whole';
  if (/\btotal(?:es)?\b/.test(clause)) return 'whole';
}

function* declarations(field: string) {
  const normalized = foldRecordText(field.replace(/[*_`~]/g, '')).replace(/\baprox\./g, 'aprox');
  for (const clause of normalized.split(/[;!?]|\.(?!\d)|\b(?:pero|but)\b/)) {
    for (const match of clause.matchAll(claim)) {
      const {value, kcal, macro, label, count, name, grams} = match.groups!;
      const key = nutrient(kcal ?? macro ?? label ?? name);
      yield { key, amount: Number((value ?? count ?? grams).replace(',', '.')), clause, index: match.index };
    }
  }
}

/** Only a verified share can use this exception to the single-entry kcal check. */
export function caloriesReferToWhole(text: string): boolean {
  const energy = [...declarations(text)].filter(d => d.key === 'calories');
  return energy.length === 1 && basis(energy[0].clause, energy[0].index) === 'whole';
}

function agrees(field: string, values: Partial<Record<Nutrient, number | null>>, ratio?: number) {
  for (const {key, amount, clause, index} of declarations(field)) {
    const source = ratio === undefined ? 'personal' : basis(clause, index);
    if (!source) continue;
    const expected = source === 'whole' ? amount * ratio! : amount;
    const rounded = key === 'calories' ? Math.round(expected) : roundMacroGrams(expected);
    if (values[key] !== rounded) return false;
  }
  return true;
}

/** Validate a single derived portion without inventing or rewriting any nutrients. */
export function consistentShareNutrition(text: string, ratio: number, payload: Record<string, unknown>, fields: string[]): boolean {
  // Quantity-only users of reviewPortions have no structured estimates yet.
  if (!payload || !['calories', ...MEAL_MACRO_KEYS].some(k => Object.hasOwn(payload, k))) return true;
  const {calories} = payload;
  if (typeof calories !== 'number' || !Number.isFinite(calories) || calories <= 0) return false;
  const macros = readMealMacros(payload);
  if (MEAL_MACRO_KEYS.some(k => payload[k] != null && macros[k] == null)) return false;
  const {proteinG, carbsG, fatG} = macros;
  if (proteinG != null && carbsG != null && fatG != null) {
    const kcal = 4 * (proteinG + carbsG) + 9 * fatG;
    if (!kcal || Math.abs(kcal - calories) > Math.max(20, calories * 0.15)) return false;
  }
  const values = {calories: Math.round(calories), ...macros};
  return fields.every(field => agrees(field, values)) && agrees(text, values, ratio);
}
