import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewPortions, priorServing } from '../src/utils/mealPortions.ts';
import { batchIssue } from '../src/lib/coachActions.ts';
import { matchesMeals } from '../server/mealTiming.ts';
import { hasPhotoQuantity, contradictoryPortion } from '../server/photoEvidence.ts';

const supported = (text, details, name='Arroz') => reviewPortions(text,[{name,details}]).status==='supported';

test('IA.2A.3C · partitive determiners change the amount, never the unit or owner', () => {
  for (const [text,wanted,wrong,name] of [
    ['Comí la mitad de los 180 g de arroz','90 g','180 g'],
    ['Comí el 25 % de los 180 g de arroz','45 g','180 g'],
    ['I ate half of the 180 g of rice','90 g','180 g'],
    ['I ate 25% of the 180 g of rice','45 g','180 g'],
    ['Comí los 180 g de arroz','180 g','90 g'],
    ['Ayer cociné 500 g de arroz y hoy comí 150 g','150 g','500 g'],
    ['I ate one-third of 0.6 kg of rice','200 g','0.6 kg'],
    ['Me comí ¾ de esos 240 gramos de arroz','180 g','240 g'],
    ['Comí un cuarto de las 8 empanadas','2 empanadas','8 empanadas','Empanadas'],
    ['Tomé el 12,5 % de los 2 litros de jugo','250 ml','2 l','Jugo'],
    ['I had three quarters of the 2 cups of cereal','1.5 cups','2 cups','Cereal'],
    ['Me comí dos tercios de las 6 tostadas','4 tostadas','6 tostadas','Tostadas'],
    ['I drank fifty percent of my 10 cl of juice','50 ml','100 ml','Jugo'],
    ['Ayer preparé 0,3 kg de arroz y hoy me comí la mitad','150 g','300 g'],
    ['Me serví 180 g de arroz. Dejé 60 g y comí el resto','120 g','180 g'],
    ['I was served 300 ml of soup, I left a third','200 ml','300 ml','Soup'],
    ['I had 115 g of rice and left 60 g on my plate','115 g','55 g'],
    ['Compartimos 360 g de arroz, yo comí un cuarto','90 g','360 g'],
    ['Repartimos 360 g de arroz entre tres en partes iguales. Comí mi parte','120 g','360 g'],
    ['De los 180 g de arroz comí el 25 por ciento','45 g','180 g'],
    ['Comí la mitad de 180 g de arroz. Perdón, fue un cuarto','45 g','90 g'],
    ['Comí la mitad de 180 g de arroz. Corrijo, comí 60 g de arroz','60 g','90 g'],
  ]) {
    assert.ok(supported(text,wanted,name),text+' → '+wanted);
    assert.ok(!supported(text,wrong,name),text+' ≠ '+wrong);
  }
});

test('IA.2A.3C · incomplete, joint, approximate or invalid relations never license the denominator', () => {
  for (const text of [
    'Comí parte de los 180 g de arroz. No sé cuánto', 'I had a bit of the 180 g of rice',
    'Comí de los 180 g de arroz', 'Comí casi la mitad de los 180 g de arroz',
    'Compartimos 180 g de arroz entre dos', 'I shared 180 g of rice with a friend',
    'Comí el 120% de los 180 g de arroz','De los 180 g de arroz, comí menos de la mitad',
    'I ate 25-50% of the 180 g of rice', 'Comí 1/0 de los 180 g de arroz',
    'Comí 0 % de los 180 g de arroz', 'I ate half of what remained of the 180 g of rice',
    'De los 180 g de arroz comí la mitad o un cuarto', 'I ate half of the rice',
    'Comí la mitad de los 180 g de arroz y de los 90 g de lentejas',
    'Me serví 180 g de arroz y dejé 90 ml', 'Mi prima comió la mitad de los 180 g de arroz',
    'Se prepararon 180 g de arroz y sobraron 90 g',
  ]) {
    for (const value of ['180 g','90 g','45 g','216 g','']) assert.ok(!supported(text,value),text+' / '+value);
    assert.equal(priorServing(text,'¿A qué hora fue?', '12:30'),undefined,text);
  }
});

test('IA.2A.3C · the destination must carry the derived amount even when an annotation agrees', () => {
  const text='Comí la mitad de los 180 g de arroz';
  for (const details of ['', '90 ml', '180 g', 'la mitad de 180 g','90 g / 180 g']) {
    const row={ reply:'90 g de arroz', quantityEvidence:'visible', actions:[{type:'add_meal',payload:{name:'Arroz',details}}] };
    assert.equal(contradictoryPortion(row,text,'chat'),true,details);
    assert.equal(hasPhotoQuantity(row,text,'chat'),false,details);
  }
  const res={description:'Arroz 90 g',quantityEvidence:'supplied',assumptions:['180 g de arroz']};
  assert.equal(hasPhotoQuantity(res,text,'estimate'),false);
  assert.equal(hasPhotoQuantity({...res,assumptions:['90 g']},text,'estimate'),true);
  assert.equal(priorServing(text,'¿A qué hora fue?', '12:30'),text);
});

test('IA.2A.3C · a meal share is not an unresolved date or range, a real second date still blocks', () => {
  const day='2026-01-06';
  const action={type:'add_meal',estimated:true,payload:{dateStr:day,name:'Arroz',details:'45 g',calories:60,time:'12:30'}};
  for (const share of ['el 25 %', '1/4','¼']) {
    const text='Comí '+share+' de los 180 g de arroz hoy a las 12:30';
    assert.equal(batchIssue([action],text,day),undefined,text);
    assert.ok(batchIssue([action],text+' el 05/10',day));
    assert.ok(batchIssue([{...action,payload:{...action.payload,details:'180 g'}}],text,day));
  }
  const base='Comí la cuarta parte de los 180 g de arroz. El plato completo tenía 240 kcal.';
  assert.equal(batchIssue([action],base,day),undefined);
  assert.ok(batchIssue([action],base.replace('240','200'),day));
  const eggs={...action,payload:{...action.payload,name:'Huevos',details:'2 huevos'}};
  const timing={date:day,times:['12:30'],parts:['Comí la mitad de los 4 huevos a las 12:30']};
  assert.ok(matchesMeals(timing,[eggs]));
  assert.ok(!matchesMeals(timing,[{...eggs,payload:{...eggs.payload,details:'4 huevos'}}]));
});


test('IA.2A.3C · a change of denominator cannot borrow a communal or unmeasured quantity', () => {
  for (const text of [
    'Se repartieron 2 litros de sopa. Tomé el 30% de mi porción.',
    'We shared 2 l of soup. I had 30% of my serving.',
    'Servimos 2 litros de sopa y consumí el 30% de las sobras.',
  ]) {
    for (const details of ['600 ml','2 l','300 ml']) assert.ok(!supported(text,details,'Soup'),text);
  }
  assert.ok(supported('I poured 2 l of juice. I left 30% in my glass and drank the rest.','1400 ml','Juice'));
  assert.ok(supported('I ate 130 g of rice. My cousin ate half of her own 270 g portion.','130 g'));
  assert.ok(supported('Comí la mitad de la porción de 200 g de arroz','100 g'));
  assert.ok(!supported('I ate 1/2','90 g'));
});

test('IA.2A.3C · calendar references survive correction, leftovers and fractional clocks', () => {
  const day='2026-01-06';
  const data={type:'add_meal',estimated:true,payload:{dateStr:day,name:'Arroz',details:'60 g',calories:75,time:'12:30'}};
  for (const text of [
    'Quedaban 300 g de arroz de ayer. Hoy comí el 20% de esas sobras.',
    'Había dicho el 50 % de los 300 g de arroz. Corrijo, comí 60 g de arroz.',
    'I ate 60 g of rice at half past twelve.',
  ]) assert.equal(batchIssue([data],text,day),undefined,text);
  assert.ok(batchIssue([data],'Hoy me comí el 20 % de los 300 g de arroz ayer.',day));
});

test('IA.2A.3C · an explicit amount can describe a share, a later correction can refer to the original dish', () => {
  assert.ok(supported("I drank 220 ml of juice. That's 55% of the carton.",'220 ml','Juice'));
  assert.ok(!supported("I drank 220 ml of juice. That's 55% of the carton.",'121 ml','Juice'));
  assert.ok(supported('I made 420 g of rice and ate 2/7 of what I made.','120 g'));
  assert.ok(supported('Comí el 30% de los 400 g de arroz. En realidad comí el 20% de ese arroz.','80 g'));
  assert.ok(!supported('Comí el 30% de los 400 g de arroz. En realidad comí el 20% de esa sopa.','80 g'));
});
