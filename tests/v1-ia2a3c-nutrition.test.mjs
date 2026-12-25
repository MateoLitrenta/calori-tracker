import assert from 'node:assert/strict';
import { test } from 'node:test';
import { caloriesReferToWhole, consistentShareNutrition as consistent } from '../src/utils/mealShareNutrition.ts';
import { reviewPortions } from '../src/utils/mealPortions.ts';

const portion = Object.freeze({ calories: 121, proteinG: 3, carbsG: 25, fatG: 1 });
const whole = Object.freeze({ calories: 242, proteinG: 6, carbsG: 50, fatG: 2 });
const request = 'Comí la mitad de una porción de arroz.';
const check = (text, payload = portion, fields = []) => consistent(text, 0.5, payload, fields);

test('IA.2A.3C · share checks preserve missing nutrients, zero and quantity-only callers', () => {
  assert.ok(check(request, {}));
  assert.ok(check(request, { calories: 121 }));
  assert.ok(check(request, { calories: 121, carbsG: 0, proteinG: null }));
  assert.ok(consistent(request, 0.5, undefined, ['Arroz']));
  assert.ok(check(request, { calories: 112, proteinG: 3, carbsG: 25, fatG: 0 }));
  for (const proteinG of [-1, NaN, Infinity, '3']) assert.ok(!check(request, { ...portion, proteinG }));
});

test('IA.2A.3C · complete estimates use the same energy tolerance as meal revisions', () => {
  assert.ok(check(request, portion));
  assert.ok(check(request, { ...portion, calories: 101 }));
  assert.ok(!check(request, { ...portion, calories: 100 }));
  assert.ok(!check(request, { ...portion, calories: 242 }));
  assert.ok(!check(request, { ...whole, calories: 121 }));
  assert.ok(check(request, { ...whole, calories: 212 }));
  assert.ok(!check(request, { ...whole, calories: 210 }));
  assert.ok(!check(request, { calories: 15, proteinG: 0, carbsG: 0, fatG: 0 }));
});

test('IA.2A.3C · compare all explicit public claims with the structured proposal', () => {
  assert.ok(check(request, portion, [
    'Arroz (90 g), 121 kcal', 'Proteínas: 3 g, 25 g de carbohidratos, grasas (g): 1.',
    'Calories: 121. Protein: 3.0 g. 25 g of carbs, fat 1g.', 'Porción del 50 %.'
  ]));
  for (const claim of ['242 kcal', 'kcal: 242', '242 calorías', 'Calories: 242', '6 g de proteína', 'Protein (g): 6',
    '6 grams of protein', 'carbs: 50 g', '50 g de hidratos de carbono', '2g de grasas', 'Fat 2g',
    'Grasas: **1,5** g', 'Protein: 3 g, carbs: 25 g, **2 g** of fat']) {
    assert.ok(!check(request, portion, ['Arroz 90 g', '121 kcal', claim]), claim);
  }
  assert.ok(!check(request, { calories: 121, fatG: null }, ['0 g de grasas']));
});

test('IA.2A.3C · reject carrying over coherent values for the entire dish, even one nutrient at a time', () => {
  for (const base of ['Todo el plato aporta 242 kcal en total.', 'El plato entero aporta 6 g de proteína.',
    'Whole dish: 50 g of carbs.', 'Full serving: fat 2 g.']) {
    assert.ok(check(request + ' ' + base), base);
    assert.ok(!check(request + ' ' + base, whole), base);
  }
  const declared = 'The whole batch has 484 kcal, protein 12 g, carbs 100 g and fat 4 g. I ate a quarter.';
  assert.ok(consistent(declared, 0.25, portion, ['121 kcal']));
  assert.ok(!consistent(declared, 0.25, whole, []));
});

test('IA.2A.3C · personal figures are already scaled, unrelated references provide no evidence', () => {
  for (const own of ['Mi porción aporta 121 kcal.', 'Mi parte tiene 3 g de proteína.',
    'My share: 25 g of carbs.', 'I consumed 1 g of fat.']) {
    assert.ok(check(request + ' ' + own), own);
    assert.ok(!check(request + ' ' + own, whole), own);
  }
  for (const label of ['La etiqueta indica 210 kcal por cada 100 g.', 'Total per 100 ml: 9 g of protein.',
    'Mi hermana comió 800 kcal en total.', 'My daily target is 2500 calories in total.']) {
    assert.ok(check(request + ' ' + label), label);
  }
});

test('IA.2A.3C · only an isolated whole-dish calorie reference can bypass direct equality', () => {
  for (const text of ['El plato completo aporta 242 kcal. Comí la mitad.',
    'Comí la mitad de los 180 g de arroz (242 kcal en total).',
    'Full dish: 242 calories. I ate half.']) {
    assert.ok(caloriesReferToWhole(text), text);
    assert.ok(check(text), text);
    assert.ok(!check(text, whole), text);
  }
  for (const text of ['121 kcal', 'Mi porción tiene 121 kcal en total.', 'My share: 121 calories.',
    'I ate 121 calories in total.', 'Mi meta total de hoy es 2200 kcal.',
    'Total por 100 g: 220 kcal.', 'Whole plate: 242 kcal, my share: 121 kcal.', 'Plato entero: 20 g de grasa.']) {
    assert.ok(!caloriesReferToWhole(text), text);
  }
  assert.ok(check('Whole plate: 242 kcal, my share: 121 kcal.'));
  assert.ok(!check('Whole plate: 242 kcal, my share: 242 kcal.'));
});

test('IA.2A.3C · single-food shares validate quantities independently and reject unscaled nutrition', () => {
  for (const [text, name, details] of [
    ['I drank half of the 200 ml of milk. The whole container had 242 kcal.', 'Milk', '100 ml'],
    ['Comí la mitad de los 200 g de lentejas (242 kcal en total, 6 g de proteína).', 'Lentejas', '100 g'],
  ]) {
    const status = (nutrition, notes = []) => reviewPortions(text, [{name, details, nutrition}], notes).status;
    assert.equal(status(), 'supported');
    assert.equal(status(portion, ['121 kcal']), 'supported');
    assert.equal(status(whole), 'conflict');
    assert.equal(status(portion, ['6 g of protein']), 'conflict');
    assert.equal(status(portion, ['242 kcal']), 'conflict');
  }
});
