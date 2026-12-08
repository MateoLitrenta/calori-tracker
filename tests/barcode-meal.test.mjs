import assert from 'node:assert/strict';
import test from 'node:test';
import { barcodeRecordNotes, barcodeUnits, parseBarcodeAmount, scaleBarcodeNutrition } from '../src/lib/barcodeMeal.ts';

const sample = {
  barcode: '2000000000015', name: 'Producto sintético', brand: null, imageUrl: null,
  source: 'open_food_facts', sourceUrl: 'https://world.openfoodfacts.org/product/2000000000015',
  basis: { amount: 100, unit: 'g' },
  nutrients: { calories: 203.1, proteinG: 10, carbsG: null, fatG: 0 },
  serving: { amount: 30, unit: 'g' },
};

test('quantity scaling keeps zero known and missing unknown, without converting mass and volume', () => {
  assert.deepEqual(barcodeUnits(sample), ['g', 'serving']);
  const expected = { calories: 122, proteinG: 6, carbsG: null, fatG: 0 };
  assert.deepEqual(scaleBarcodeNutrition(sample, { value: 60, unit: 'g' }), expected);
  assert.deepEqual(scaleBarcodeNutrition(sample, { value: 2, unit: 'serving' }), expected);
  assert.equal(scaleBarcodeNutrition(sample, { value: 60, unit: 'ml' }), null);
  const liquid = { ...sample, basis: { amount: 100, unit: 'ml' }, serving: { amount: 250, unit: 'ml' } };
  assert.deepEqual(barcodeUnits(liquid), ['ml', 'serving']);
  assert.equal(scaleBarcodeNutrition(liquid, { value: 1, unit: 'serving' }).proteinG, 25);
  assert.equal(scaleBarcodeNutrition(liquid, { value: 250, unit: 'g' }), null);
  const conflicting = { ...liquid, serving: { amount: 250, unit: 'g' } };
  assert.deepEqual(barcodeUnits(conflicting), ['ml']);
  assert.equal(scaleBarcodeNutrition(conflicting, { value: 1, unit: 'serving' }), null);
});

test('a serving-only basis cannot be converted unless the package states its equivalent', () => {
  const product = { ...sample, basis: { amount: 1, unit: 'serving' }, serving: null };
  assert.deepEqual(barcodeUnits(product), ['serving']);
  assert.equal(scaleBarcodeNutrition(product, { value: 30, unit: 'g' }), null);
  assert.equal(scaleBarcodeNutrition(product, { value: 0.5, unit: 'serving' }).proteinG, 5);
  assert.equal(scaleBarcodeNutrition({ ...product, serving: { amount: 30, unit: 'g' } }, { value: 15, unit: 'g' }).proteinG, 5);
  assert.equal(scaleBarcodeNutrition({ ...product, basis: null }, { value: 1, unit: 'serving' }), null);
});

test('amounts accept decimal conventions and reject values outside the record contract', () => {
  for (const input of ['0,5', '0.5', ' .50 ']) assert.equal(parseBarcodeAmount(input), 0.5);
  for (const input of ['0', '-2', '1.001', '1e3', 'NaN', '100000.01']) assert.equal(parseBarcodeAmount(input), null);
  assert.equal(scaleBarcodeNutrition(sample, { value: Infinity, unit: 'g' }), null);
  assert.equal(scaleBarcodeNutrition({ ...sample, nutrients: { ...sample.nutrients, proteinG: 1000 } }, { value: 50000, unit: 'g' }), null);
});

test('saved text preserves portion, source and only the user-provided known values', () => {
  const amount = { value: 1.5, unit: 'serving' };
  const review = { product: sample, amount, nutrition: scaleBarcodeNutrition(sample, amount) };
  const details = barcodeRecordNotes('es', review, 'Nota propia', new Set(['calories', 'proteinG', 'carbsG']), 0, {
    proteinG: null, carbsG: 0, fatG: 0,
  });
  assert.match(details, /^Nota propia\nCantidad consumida: 1,5 porciones\./);
  assert.match(details, /Open Food Facts \(ODbL\), código 2000000000015/);
  assert.match(details, /Valores ingresados por vos: Calorías, Carbohidratos/);
  assert.doesNotMatch(details, /Proteínas|Grasas/);
});
