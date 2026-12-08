import { formatNumber, interpolate, parseDecimalInput, type Language } from '../i18n/language.ts';
import { barcodeCopy } from '../i18n/barcode.ts';
import type { BarcodeProduct } from './foodBarcode.ts';
import { MAX_MEAL_MACRO_GRAMS, MEAL_MACRO_KEYS, normalizeMacroGrams, type MealMacroKey, type MealMacros } from './mealMacros.ts';
import { mealMacrosCopy } from '../i18n/mealMacros.ts';

export type BarcodeUnit = 'g' | 'ml' | 'serving';
export type BarcodeAmount = { value: number; unit: BarcodeUnit };
export type BarcodeNutrition = Record<'calories' | MealMacroKey, number | null>;
export type BarcodeReview = {
  product: BarcodeProduct;
  amount: BarcodeAmount | null;
  nutrition: BarcodeNutrition;
};
export const barcodeNutritionKeys = ['calories', ...MEAL_MACRO_KEYS] as const;
export type BarcodeNutritionKey = typeof barcodeNutritionKeys[number];
export const unknownBarcodeNutrition: BarcodeNutrition = { calories: null, proteinG: null, carbsG: null, fatG: null };

function compatibleServing(product: BarcodeProduct) {
  const { basis, serving } = product;
  if (!basis || !serving || !Number.isFinite(serving.amount) || serving.amount <= 0) return null;
  return basis.unit === 'serving' || basis.unit === serving.unit ? serving : null;
}

export function barcodeUnits(product: BarcodeProduct): BarcodeUnit[] {
  if (!product.basis) return [];
  const serving = compatibleServing(product);
  const basisUnit = product.basis.unit;
  return serving ? [basisUnit, basisUnit === 'serving' ? serving.unit : 'serving'] : [basisUnit];
}

export function parseBarcodeAmount(draft: string): number | null {
  if (!/^(?:\d+(?:[.,]\d{0,2})?|[.,]\d{1,2})$/.test(draft.trim())) return null;
  const value = parseDecimalInput(draft);
  return value > 0 && value <= 100_000 ? value : null;
}

export function scaleBarcodeNutrition(product: BarcodeProduct, amount: BarcodeAmount): BarcodeNutrition | null {
  const { basis, nutrients } = product;
  if (!basis || !Number.isFinite(amount.value) || amount.value <= 0 || amount.value > 100_000) return null;
  const serving = compatibleServing(product);
  let multiplier: number;
  if (amount.unit === basis.unit) multiplier = amount.value / basis.amount;
  else if (serving && amount.unit === 'serving') multiplier = amount.value * serving.amount / basis.amount;
  else if (serving && basis.unit === 'serving' && amount.unit === serving.unit) multiplier = amount.value / serving.amount;
  else return null;

  const values: BarcodeNutrition = { ...unknownBarcodeNutrition };
  for (const key of barcodeNutritionKeys) {
    const reported = nutrients[key];
    if (reported === null) continue;
    const scaled = reported * multiplier;
    if (!Number.isFinite(scaled) || scaled < 0 || scaled > (key === 'calories' ? 2_147_483_647 : MAX_MEAL_MACRO_GRAMS)) return null;
    values[key] = key === 'calories' ? Math.round(scaled) : normalizeMacroGrams(scaled);
  }
  return values;
}

export function barcodeAmountLabel(language: Language, amount: BarcodeAmount) {
  const { value, unit } = amount;
  const label = unit === 'serving' ? (value === 1 ? barcodeCopy[language].serving : barcodeCopy[language].servings) : unit;
  return formatNumber(language, value, { maximumFractionDigits: 2 }) + ' ' + label;
}

export function barcodeNutritionLabel(language: Language, key: BarcodeNutritionKey) {
  return key === 'calories' ? barcodeCopy[language].calories : mealMacrosCopy[language].labels[key];
}

export function barcodeRecordNotes(language: Language, review: BarcodeReview, notes: string,
  corrected: ReadonlySet<BarcodeNutritionKey>, calories: number, macros: MealMacros) {
  const copy = barcodeCopy[language];
  const confirmed = barcodeNutritionKeys.filter(key => corrected.has(key) &&
    (key === 'calories' || typeof macros[key] === 'number'));
  const entered = confirmed.map(key => barcodeNutritionLabel(language, key)).join(', ');
  return [notes.trim(), review.amount && interpolate(copy.recordAmount, { amount: barcodeAmountLabel(language, review.amount) }),
    interpolate(copy.recordSource, { barcode: review.product.barcode, url: review.product.sourceUrl }),
    entered && interpolate(copy.recordUserValues, { nutrients: entered }),
    corrected.has('calories') && calories === 0 ? copy.recordConfirmedZero : ''].filter(Boolean).join('\n');
}
