import assert from 'node:assert/strict';
import test from 'node:test';
import { createBarcodeHandler } from '../api/foods/barcode.ts';
import { AIError } from '../server/aiSecurity.ts';
import { lookupOpenFoodFacts } from '../server/openFoodFacts.ts';
import { parseGtin } from '../src/lib/foodBarcode.ts';

const barcode = '2000000000015';
const base = { code: barcode, product_name: 'Cereal sintético', brands: 'Calori Lab' };
const label = (value, unit = 'g', extra = {}) => ({ value, unit, source: 'packaging', ...extra });
const measured = (per, nutrients, extra = {}) => ({ preparation: 'as_sold', per, nutrients, ...extra });
const found = (product, code = product.code) => Response.json({
  status: 'success', result: { id: 'product_found' }, code, product,
});
const lookup = product => lookupOpenFoodFacts(barcode, async () => found({ ...base, ...product }));
const request = (input, headers = { 'Content-Type': 'application/json' }) => new Request('http://localhost/api/foods/barcode', {
  method: 'POST', headers, body: JSON.stringify(input),
});

test('GTIN accepts only ASCII digits with the GS1 check digit and keeps leading zeroes', () => {
  for (const code of ['96385074', '036000291452', '0036000291452', '00036000291452', barcode]) {
    assert.equal(parseGtin(code), code);
  }
  assert.equal(parseGtin(' 036000291452 '), '036000291452');
  for (const invalid of [null, 96385074, '/96385074', '９６３８５０７４', '9638 5074', '96385075', '00000000',
    '20000000000150', '036000291452\nhttps://example.invalid', '0000963850740000']) {
    assert.equal(parseGtin(invalid), null);
  }
});

test('Open Food Facts v3.6 requests only fixed public product fields and validates identifier and image URLs', async () => {
  const requested = '036000291452';
  const returned = '0036000291452';
  let requests = 0;
  const status = await lookupOpenFoodFacts(requested, async (url, options) => {
    requests++;
    assert.equal(url.origin, 'https://world.openfoodfacts.org');
    assert.equal(url.pathname, '/api/v3.6/product/036000291452.json');
    assert.deepEqual([...url.searchParams.keys()], ['fields']);
    assert.match(url.searchParams.get('fields'), /(?:^|,)nutrition(?:,|$)/);
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.match(options.headers['User-Agent'], /^CaloriTracker\/1\.0/);
    assert.equal(options.headers.Authorization, undefined);
    return found({ code: returned, product_name: '  Arroz\u202e   de prueba ', brands: 'Calori',
      image_front_small_url: 'https://evil.example/images/products/003/600/029/1452/front_en.1.200.jpg',
      image_front_thumb_url: 'https://images.openfoodfacts.org/images/products/003/600/029/1452/front_en.1.100.jpg',
    });
  });
  assert.equal(requests, 1);
  assert.equal(status.status, 'found');
  assert.equal(status.product.barcode, requested);
  assert.equal(status.product.name, 'Arroz de prueba');
  assert.equal(status.product.imageUrl, 'https://images.openfoodfacts.org/images/products/003/600/029/1452/front_en.1.100.jpg');
  assert.equal(status.product.sourceUrl, 'https://world.openfoodfacts.org/product/0036000291452');
  assert.equal(status.product.source, 'open_food_facts');
  assert.deepEqual(await lookupOpenFoodFacts(requested, async () => found(base)), { status: 'provider_unavailable' });
  assert.deepEqual(await lookupOpenFoodFacts('invalid', () => assert.fail('invalid GTIN reached OFF')), { status: 'invalid_barcode' });
  const differentImage = await lookup({ image_front_small_url: 'https://images.openfoodfacts.org/images/products/003/600/029/1452/front_en.1.200.jpg' });
  assert.equal(differentImage.product.imageUrl, null);
});

test('nutrition preserves known zeroes and independently keeps unsuitable or missing values unknown', async () => {
  const result = await lookup({ product_quantity_unit: 'g', serving_quantity: '25.5', serving_quantity_unit: 'g',
    nutrition: { aggregated_set: measured('100g', {
      'energy-kcal': label(0, 'kcal'), 'energy-kj': label(252, 'kJ'),
      proteins: label(0), carbohydrates: label(4.7), fat: label(4.1, 'g', { source: 'estimate' }),
    }) },
  });
  assert.deepEqual(result.product.basis, { amount: 100, unit: 'g' });
  assert.deepEqual(result.product.nutrients, { calories: 0, proteinG: 0, carbsG: 4.7, fatG: null });
  assert.deepEqual(result.product.serving, { amount: 25.5, unit: 'g' });
  const incomplete = await lookup({ nutrition: { aggregated_set: measured('100g', {
    'energy-kj': label(418.4, 'kJ'), proteins: label('4'), fat: label(-1),
    carbohydrates: label(0.5, 'g', { modifier: '<' }), 'carbohydrates-total': label(1, 'kg'),
  }) } });
  assert.ok(Math.abs(incomplete.product.nutrients.calories - 100) < 1e-8);
  assert.equal(incomplete.product.nutrients.proteinG, null);
  assert.equal(incomplete.product.nutrients.carbsG, null);
  assert.equal(incomplete.product.nutrients.fatG, null);
});

test('selects defensible per-volume or per-serving sets without relabeling 100 g or mixing sets', async () => {
  const soldGrams = measured('100g', { 'energy-kcal': label(96, 'kcal'), proteins: label(23), carbohydrates: label(18), fat: label(10) });
  const served = measured('serving', { 'energy-kcal': { value: 129, unit: 'kcal' }, proteins: { value: 0, unit: 'g' },
    carbohydrates: { value: 32, unit: 'g' } }, { source: 'manufacturer', per_unit: 'ml', per_quantity: 330 });
  const explicitlyVolume = measured('100ml', {
    'energy-kcal': label(39, 'kcal'), proteins: label(0), carbohydrates: label(9.8), fat: label(0),
  }, { per_unit: 'ml', per_quantity: 100 });
  const result = await lookup({ product_quantity_unit: 'ml', nutrition: { aggregated_set: soldGrams, input_sets: [served, explicitlyVolume] } });
  assert.deepEqual(result.product.basis, { amount: 100, unit: 'ml' });
  assert.deepEqual(result.product.nutrients, { calories: 39, proteinG: 0, carbsG: 9.8, fatG: 0 });
  assert.deepEqual(result.product.serving, { amount: 330, unit: 'ml' });
  const noVolume = await lookup({ product_quantity_unit: 'ml', nutrition: { aggregated_set: soldGrams, input_sets: [served] } });
  assert.deepEqual(noVolume.product.basis, { amount: 1, unit: 'serving' });
  assert.deepEqual(noVolume.product.nutrients, { calories: 129, proteinG: 0, carbsG: 32, fatG: null });
  assert.deepEqual(noVolume.product.serving, { amount: 330, unit: 'ml' });
  const noEquivalence = await lookup({ product_quantity_unit: 'ml', serving_quantity: 300, serving_quantity_unit: 'ml',
    nutrition: { aggregated_set: soldGrams, input_sets: [measured('100ml', { fat: label(1) }, { per_unit: 'g' })] } });
  assert.deepEqual(noEquivalence.product.basis, { amount: 100, unit: 'g' });
  assert.equal(noEquivalence.product.nutrients.calories, 96);
  assert.equal(noEquivalence.product.serving, null);
});

test('prepared-only, incomplete, estimated or contradictory nutrition keeps a product usable for manual entry', async () => {
  for (const product of [
    { nutrition: { aggregated_set: measured('100g', { proteins: label(30) }, { preparation: 'prepared' }) } },
    { nutrition: { aggregated_set: measured('100g', { proteins: { ...label(30), source: 'estimate' } }) } },
    { nutrition: { aggregated_set: measured('100g', { proteins: label(30) }) }, no_nutrition_data: 'on' },
    { nutrition: { aggregated_set: measured('unknown', { proteins: label(30) }) } },
  ]) {
    const result = await lookup(product);
    assert.equal(result.status, 'found');
    assert.equal(result.product.name, 'Cereal sintético');
    assert.equal(result.product.basis, null);
    assert.equal(result.product.serving, null);
    assert.deepEqual(result.product.nutrients, { calories: null, proteinG: null, carbsG: null, fatG: null });
  }
});

test('provider failures, 404, 429 and malformed or oversized replies have bounded typed results', async () => {
  assert.deepEqual(await lookupOpenFoodFacts(barcode, async () => new Response(null, { status: 404 })), { status: 'not_found' });
  assert.deepEqual(await lookupOpenFoodFacts(barcode, async () => Response.json({ status: 'failure',
    result: { id: 'product_not_found' } })), { status: 'not_found' });
  assert.deepEqual(await lookupOpenFoodFacts(barcode, async () => new Response(null, {
    status: 429, headers: { 'Retry-After': '37' },
  })), { status: 'rate_limited', retryAfterSeconds: 37 });
  for (const fetcher of [
    () => { throw new Error('private upstream cause'); }, async () => new Response(null, { status: 503 }),
    async () => new Response('{'), async () => new Response(' '.repeat(256_001)), async () => Response.json({ some: 'shape' }),
  ]) assert.deepEqual(await lookupOpenFoodFacts(barcode, fetcher), { status: 'provider_unavailable' });
});

test('barcode handler never dispatches unauthenticated, malformed or unrelated requests', async () => {
  let calls = 0;
  const makeHandler = authenticate => createBarcodeHandler({ authenticate,
    lookup: async () => { calls++; return { status: 'not_found' }; },
  });
  const noAuth = makeHandler(async () => { throw new AIError('unauthorized', 401, 'Synthetic'); });
  assert.equal((await noAuth.fetch(request({ barcode }))).status, 401);
  const route = makeHandler(async () => 'synthetic-user');
  const wrongMethod = await route.fetch(new Request('http://localhost/api/foods/barcode'));
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'POST');
  for (const invalid of [request({ barcode: 'bad' }), request({ barcode, url: 'https://other.example' }),
    request({ barcode: 2000000000015 }), request({ barcode: '0'.repeat(700) }), request({ barcode }, { 'Content-Type': 'text/plain' })]) {
    const response = await route.fetch(invalid);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { status: 'invalid_barcode' });
  }
  assert.equal(calls, 0);
  const response = await route.fetch(request({ barcode }));
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(calls, 1);
});

test('one authenticated account can use five requests, and an instance uses twelve in a rolling minute', async () => {
  let calls = 0;
  let now = 1_000;
  const route = createBarcodeHandler({
    clock: () => now,
    authenticate: req => Promise.resolve(req.headers.get('X-Test-Owner')),
    lookup: async () => { calls++; return { status: 'not_found' }; },
  });
  const query = owner => route.fetch(request({ barcode }, { 'Content-Type': 'application/json', 'X-Test-Owner': owner }));
  for (let index = 0; index < 5; index++) assert.equal((await query('first')).status, 404);
  const ownerLimit = await query('first');
  assert.equal(ownerLimit.status, 429);
  assert.equal(ownerLimit.headers.get('retry-after'), '60');
  for (let index = 0; index < 7; index++) assert.equal((await query('owner-' + index)).status, 404);
  assert.equal((await query('other')).status, 429);
  assert.equal(calls, 12);
  now += 59_000;
  assert.deepEqual(await (await query('other')).json(), { status: 'rate_limited', retryAfterSeconds: 1 });
  now += 1_000;
  assert.equal((await query('first')).status, 404);
  assert.equal(calls, 13);
});

test('provider Retry-After pauses subsequent lookups without consuming requests or retrying automatically', async () => {
  let calls = 0;
  let now = 1_000;
  const route = createBarcodeHandler({
    clock: () => now,
    authenticate: async () => 'synthetic-user',
    lookup: async () => ++calls === 1 ? { status: 'rate_limited', retryAfterSeconds: 10 } : { status: 'not_found' },
  });
  const first = await route.fetch(request({ barcode }));
  assert.equal(first.status, 429);
  assert.equal(first.headers.get('retry-after'), '10');
  now += 3_000;
  assert.deepEqual(await (await route.fetch(request({ barcode }))).json(), { status: 'rate_limited', retryAfterSeconds: 7 });
  assert.equal(calls, 1);
  now += 7_000;
  assert.equal((await route.fetch(request({ barcode }))).status, 404);
  assert.equal(calls, 2);
});

test('concurrent authorized lookups share one upstream request without retaining its result', async () => {
  let calls = 0;
  let resolveLookup;
  const upstream = new Promise(resolve => { resolveLookup = resolve; });
  const route = createBarcodeHandler({
    authenticate: async () => 'synthetic-user',
    lookup: () => { calls++; return upstream; },
  });
  const first = route.fetch(request({ barcode }));
  const second = route.fetch(request({ barcode }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  resolveLookup({ status: 'not_found' });
  assert.equal((await first).status, 404);
  assert.equal((await second).status, 404);
  assert.equal((await route.fetch(request({ barcode }))).status, 404);
  assert.equal(calls, 2);
});
