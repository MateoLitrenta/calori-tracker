import {
  parseGtin, type BarcodeBasis, type BarcodeLookupResponse, type BarcodeMeasure,
  type BarcodeNutrients, type BarcodeProduct,
} from '../src/lib/foodBarcode.ts';
import { readAIRequest } from './aiSecurity.ts';

const origin = 'https://world.openfoodfacts.org';
const imageHost = 'images.openfoodfacts.org';
const fields = [
  'code', 'product_name', 'brands', 'image_front_small_url', 'image_front_thumb_url',
  'product_quantity_unit', 'serving_quantity', 'serving_quantity_unit', 'no_nutrition_data', 'nutrition',
].join(',');
const labelSources = new Set(['manufacturer', 'packaging']);
const maxValue = 100_000;
const noNutrients: BarcodeNutrients = { calories: null, proteinG: null, carbsG: null, fatG: null };

function object(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function text(value: unknown, length: number): string | null {
  if (typeof value !== 'string') return null;
  return value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, length) || null;
}

function matchingBarcode(value: unknown, requested: string): string | null {
  const barcode = parseGtin(value);
  return barcode?.padStart(14, '0') === requested.padStart(14, '0') ? barcode : null;
}

function image(value: unknown, barcode: string): string | null {
  if (typeof value !== 'string' || value.length > 500) return null;
  const url = URL.parse(value);
  if (!url || url.origin !== 'https://' + imageHost || url.href !== url.origin + url.pathname) return null;
  const path = /^\/images\/products\/((?:[0-9]+\/)+)front(?:_[a-z]{2,3})?\.[0-9]+\.(?:100|200|400)\.(?:jpg|png|webp)$/i.exec(url.pathname);
  return path && matchingBarcode(path[1].replaceAll('/', ''), barcode) ? url.href : null;
}

function unit(value: unknown): BarcodeMeasure['unit'] | null {
  return value === 'g' || value === 'ml' ? value : null;
}

function positiveMeasure(amount: unknown, rawUnit: unknown): BarcodeMeasure | null {
  const measureUnit = unit(rawUnit);
  const value = typeof amount === 'string' && /^[0-9]{1,6}(?:\.[0-9]{1,6})?$/.test(amount) ? Number(amount) : amount;
  return measureUnit && typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= maxValue
    ? { amount: value, unit: measureUnit } : null;
}

function readNutrient(raw: unknown, source: unknown, expectedUnit: 'kcal' | 'kJ' | 'g'): number | null {
  const nutrient = object(raw);
  const origin = nutrient?.source ?? source;
  if (!nutrient || typeof nutrient.value !== 'number' || !Number.isFinite(nutrient.value) ||
    nutrient.value < 0 || nutrient.value > maxValue || nutrient.unit !== expectedUnit ||
    typeof origin !== 'string' || !labelSources.has(origin) ||
    (nutrient.modifier != null && nutrient.modifier !== '')) return null;
  return nutrient.value;
}

function readNutrition(set: Record<string, unknown>): BarcodeNutrients {
  const values = object(set.nutrients);
  if (!values) return noNutrients;
  const grams = (key: string) => readNutrient(values[key], set.source, 'g');
  const kcal = readNutrient(values['energy-kcal'], set.source, 'kcal');
  const kj = readNutrient(values['energy-kj'], set.source, 'kJ') ?? readNutrient(values.energy, set.source, 'kJ');
  return {
    calories: kcal ?? (kj === null ? null : kj / 4.184),
    proteinG: grams('proteins'),
    carbsG: grams('carbohydrates') ?? grams('carbohydrates-total'),
    fatG: grams('fat'),
  };
}

type MeasuredSet = { basis: BarcodeBasis; nutrients: BarcodeNutrients; serving: BarcodeMeasure | null; count: number };

function readSet(value: unknown): MeasuredSet | null {
  const set = object(value);
  if (!set || set.preparation !== 'as_sold') return null;
  let basis: BarcodeBasis;
  if (set.per === '100g' || set.per === '100ml') {
    basis = { amount: 100, unit: set.per === '100g' ? 'g' : 'ml' };
    // Input sets can declare their underlying measure. A conflicting measure
    // leaves its numbers ambiguous. Aggregated sets may only include 'per'.
    if ((set.per_unit != null && set.per_unit !== basis.unit) ||
      (set.per_quantity != null && set.per_quantity !== 100)) return null;
  } else if (set.per === 'serving') {
    basis = { amount: 1, unit: 'serving' };
  } else return null;
  const nutrients = readNutrition(set);
  const count = Object.values(nutrients).filter(value => value !== null).length;
  return count ? {
    basis, nutrients, count,
    serving: basis.unit === 'serving' ? positiveMeasure(set.per_quantity, set.per_unit) : null,
  } : null;
}

function chooseNutrition(product: Record<string, unknown>): Pick<BarcodeProduct, 'basis' | 'nutrients' | 'serving'> {
  const missing = { basis: null, nutrients: noNutrients, serving: null };
  if (product.no_nutrition_data === 'on' || product.no_nutrition_data === true) return missing;
  const nutrition = object(product.nutrition);
  if (!nutrition) return missing;
  const packagedUnit = unit(product.product_quantity_unit);
  const declaredServing = positiveMeasure(product.serving_quantity, product.serving_quantity_unit);
  const rawInputs = Array.isArray(nutrition.input_sets) ? nutrition.input_sets : [];
  const inputSets = rawInputs.map(readSet).filter((set): set is MeasuredSet => set !== null);
  const aggregated = readSet(nutrition.aggregated_set);
  const candidates = aggregated ? [aggregated, ...inputSets] : inputSets;
  const quantityUnit = (set: MeasuredSet) => set.basis.unit === 'serving' ? set.serving?.unit : set.basis.unit;
  const sameUnit = packagedUnit ? candidates.filter(set => quantityUnit(set) === packagedUnit) : [];
  // Select one coherent set. The packaged unit ranks eligible sets, but never
  // relabels a 100 g set as 100 ml or converts across weight and volume.
  const selected = (sameUnit.length ? sameUnit : candidates).sort((a, b) => b.count - a.count)[0];
  if (!selected) return missing;
  const serving = selected.basis.unit === 'serving' ? selected.serving : (() => {
    if (declaredServing?.unit === selected.basis.unit) return declaredServing;
    const alternatives = inputSets.flatMap(set => set.serving?.unit === selected.basis.unit ? [set.serving.amount] : []);
    const amount = alternatives[0];
    return amount !== undefined && alternatives.every(other => other === amount) ? { amount, unit: selected.basis.unit } : null;
  })();
  return { basis: selected.basis, nutrients: selected.nutrients, serving };
}

function normalizeProduct(payload: unknown, barcode: string): BarcodeLookupResponse {
  const envelope = object(payload);
  const result = object(envelope?.result);
  if (result?.id === 'product_not_found' && envelope?.status === 'failure') return { status: 'not_found' };
  const product = object(envelope?.product);
  const canonical = matchingBarcode(product?.code, barcode);
  if (envelope?.status !== 'success' || result?.id !== 'product_found' || !product || !canonical ||
      (envelope.code != null && !matchingBarcode(envelope.code, barcode))) return { status: 'provider_unavailable' };
  return {
    status: 'found',
    product: {
      barcode, name: text(product.product_name, 160), brand: text(product.brands, 96),
      imageUrl: image(product.image_front_small_url, canonical) ?? image(product.image_front_thumb_url, canonical),
      sourceUrl: origin + '/product/' + canonical, source: 'open_food_facts',
      ...chooseNutrition(product),
    },
  };
}

function retrySeconds(value: string | null, now: number): number {
  const delay = value && /^[0-9]{1,9}$/.test(value) ? Number(value) : Math.ceil((Date.parse(value ?? '') - now) / 1000);
  return Number.isFinite(delay) && delay > 0 ? Math.min(delay, 3600) : 60;
}

export async function lookupOpenFoodFacts(barcode: string, fetchProduct = fetch, now = Date.now()): Promise<BarcodeLookupResponse> {
  if (parseGtin(barcode) !== barcode) return { status: 'invalid_barcode' };
  const url = new URL('/api/v3.6/product/' + barcode + '.json', origin);
  url.searchParams.set('fields', fields);
  try {
    const response = await fetchProduct(url, {
      method: 'GET',
      headers: { 'User-Agent': 'CaloriTracker/1.0 (https://caloritracker.app)', Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      if (response.status === 404) return { status: 'not_found' };
      if (response.status === 429) return { status: 'rate_limited', retryAfterSeconds: retrySeconds(response.headers.get('Retry-After'), now) };
      return { status: 'provider_unavailable' };
    }
    const payload = await readAIRequest(response, { maxBytes: 256_000, timeoutMs: 6000 });
    return normalizeProduct(payload, barcode);
  } catch {
    return { status: 'provider_unavailable' };
  }
}
