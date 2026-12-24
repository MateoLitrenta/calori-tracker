import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visualPortionSufficient } from '../server/visualPortion.ts';

const calibrated = {
  foodIdentified: true, wholePortion: true, scale: 'known_reference',
  reference: 'Tenedor estándar', confidence: 'sufficient',
};

test('IA.2A.3A · identification, extent, scale and confidence are independent checks', () => {
  const text = ['La ensalada ocupa todo el plato.'];
  assert.equal(visualPortionSufficient(text, calibrated), true);
  for (const invalid of [
    { wholePortion: false }, { foodIdentified: false }, { confidence: 'low' }, { scale: 'none' },
    { scale: 'uncertain' }, { scale: 'invented' }, { wholePortion: 'yes' }, { confidence: true },
    { reference: {} }, { reference: 'Unknown' }, { reference: 'x'.repeat(161) },
    { reference: 'Cuchara borrosa' }, { reference: '' }, { field: 'untrusted' },
  ]) {
    assert.equal(visualPortionSufficient(text, { ...calibrated, ...invalid }), false, JSON.stringify(invalid));
  }
  for (const invalid of [null, [], false, 'visible', {}]) {
    assert.equal(visualPortionSufficient(text, invalid), false);
  }
});

test('IA.2A.3A · countable portions do not require a utensil or hand-entered weight', () => {
  const countable = { scale: 'countable', wholePortion: true, foodIdentified: true, confidence: 'sufficient' };
  assert.equal(visualPortionSufficient(['Two apples'], countable), true);
  assert.equal(visualPortionSufficient(['Se ven los tres huevos enteros'], countable), true);
  assert.equal(visualPortionSufficient(['Two apples', 'The photo is cropped'], countable), false);
  assert.equal(visualPortionSufficient(['Dos manzanas', 'Peso exacto de 175 g'], countable), false);
});

test('IA.2A.3A · a visual reference cannot override a conflicting description, assumption or detail', () => {
  for (const statement of [
    'Apenas se distingue la mitad del plato.', 'Se ve una pequeña parte del plato.',
    'La imagen está recortada.', 'Cuchara estándar aunque desenfocada.',
    'Cuchara **irreconocible** junto a una porción entera.', 'Es imposible determinar el gramaje.',
    'Barely half the bowl is visible.', 'Standard spoon visible but plate partly obscured.',
    'The measurement spoon, blurry in the background, is the only reference.',
    'The reference is blurry.', 'Unrecognizable spoon next to the complete serving.',
    'Only a fraction of the meal is shown.', 'The entire plate is visible without a size reference.',
  ]) {
    for (const evidence of [undefined, calibrated]) {
      assert.equal(visualPortionSufficient(['Pasta', 'Whole plate alongside a standard spoon.', statement], evidence), false, statement);
    }
  }
});

test('IA.2A.3A · spoon can support a rough estimate, never a claim of precise mass', () => {
  const view = ['Bowl fully visible with an identifiable spoon for reference.'];
  for (const claim of [
    'Exactamente sesenta gramos.', 'The weight is precisely sixty grams.',
    'Exactly **95** grams.', 'Peso: 0,095 kg.', 'I can tell it is precisely 95 g with 7 g of protein.',
    '95g of rice, protein 4 g.', 'Esa cuchara indica 95 gramos exactos.',
  ]) assert.equal(visualPortionSufficient([...view, claim], undefined), false, claim);
  for (const claim of [
    'Aproximadamente 95 gramos.', 'Estimated 0.095 kg', 'Roughly 95 g of rice', '~95g',
    '95 kcal, 4 g de proteína', 'Protein: 4 g, carbs: 8 g',
  ]) assert.equal(visualPortionSufficient([...view, claim], undefined), true, claim);
});

test('IA.2A.3A · legacy visual claims retain scope, including ingredient exclusions', () => {
  for (const valid of [
    'Two tortillas.', 'Porción mediana de pasta.', 'La foto no está recortada.',
    'El plato entero se ve junto a una cuchara estándar, sin salsa.',
    'Full plate without cheese and a standard spoon for scale.',
    'La porción entera sin leche junto a una cuchara para escala.',
    'There is no milk in the full bowl with a standard spoon for reference.',
    'Sin leche. Porción entera con cuchara como referencia de tamaño.',
    'Entire plate visible, not cropped.',
  ]) assert.equal(visualPortionSufficient([valid], undefined), true, valid);
  for (const invalid of [
    'Una cuchara estándar al lado del arroz.', 'Spoon in frame.',
    'Whole plate next to something resembling a spoon.', 'Plato entero pero sin escala.',
    'No se distingue la cantidad.', 'Partial view of the plate.',
  ]) assert.equal(visualPortionSufficient([invalid], undefined), false, invalid);
});
