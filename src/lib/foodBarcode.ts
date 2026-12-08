export type BarcodeNutrients = {
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
};

export type BarcodeMeasure = { amount: number; unit: 'g' | 'ml' };
export type BarcodeBasis = { amount: 100; unit: BarcodeMeasure['unit'] } | { amount: 1; unit: 'serving' };

export interface BarcodeProduct {
  barcode: string;
  name: string | null;
  brand: string | null;
  imageUrl: string | null;
  sourceUrl: string;
  source: 'open_food_facts';
  basis: BarcodeBasis | null;
  nutrients: BarcodeNutrients;
  serving: BarcodeMeasure | null;
}

export type BarcodeLookupFailure = 'invalid_barcode' | 'not_found' | 'rate_limited' | 'provider_unavailable' | 'unauthorized';

export type BarcodeLookupResponse = { status: 'found'; product: BarcodeProduct }
  | { status: BarcodeLookupFailure; retryAfterSeconds?: number };

/** GS1 GTIN-8, -12, -13 and -14. Leave leading zeroes in the product identifier. */
export function parseGtin(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 32) return null;
  const barcode = input.trim();
  if (!/^(?:[0-9]{8}|[0-9]{12,14})$/.test(barcode) || /^0+$/.test(barcode)) return null;
  let sum = 0;
  for (let index = barcode.length - 2, weight = 3; index >= 0; index--, weight = 4 - weight) {
    sum += Number(barcode[index]) * weight;
  }
  return (10 - sum % 10) % 10 === Number(barcode.at(-1)) ? barcode : null;
}
