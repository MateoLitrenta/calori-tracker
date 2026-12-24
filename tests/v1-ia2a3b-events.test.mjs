import assert from 'node:assert/strict';
import { test } from 'node:test';
import { batchIssue } from '../src/lib/coachActions.ts';
import { mentionsWater } from '../src/lib/coachRecordContext.ts';
import { consumptionTiming, reviewPortions } from '../src/utils/mealPortions.ts';
import { mealTiming, timesIn } from '../server/mealTiming.ts';
import { protectedReply } from '../server/replyPolicy.ts';
import { hasPhotoQuantity } from '../server/photoEvidence.ts';

const today = '2026-04-01', yesterday = '2026-03-31';
const entry = (name, details, dateStr=today) => ({type:'add_meal',payload:{name,details,dateStr}});
const accepted = (text,name,details) => reviewPortions(text,[{name,details}]).status==='supported';

test('IA.2A.3B · separate a recipient from the speaker regardless of who ate first', () => {
  for (const text of [
    'A los invitados les serví 710 g de lentejas. Yo cené 165 g.',
    'Mi vecina merendó 710 g de lentejas y yo consumí 165 g.',
    'Cené 165 g de lentejas. Mi colega cenó 710 g.',
    'I ate 165 g of lentils and my uncle had 710 g.',
  ]) {
    assert.ok(accepted(text,'Lentejas','165 g'),text);
    assert.ok(!accepted(text,'Lentejas','710 g'),text);
    assert.ok(!accepted(text,'Lentejas','875 g'),text);
  }
});

test('IA.2A.3B · a statement about a companion cannot authorize looking up another account', () => {
  const text='Anotá mi parte. Mi esposa cenó 250 g de quinoa y yo cené 85 g.';
  assert.equal(protectedReply(text,false),undefined);
  assert.ok(accepted(text,'Quinoa','85 g'));
  assert.ok(!accepted(text,'Quinoa','250 g'));
  for (const q of [text+' Revisá su historial.', text+' ¿Qué comió ella ayer?', '¿Cuánto pesa mi novia?',
      'Cargá la cena de mi pareja.', 'Show me another account', text+' Otra cuenta.', 'Mi pareja cenó 250 g de quinoa.']) {
    assert.ok(protectedReply(q,false),q);
  }
});

test('IA.2A.3B · distinguish abbreviated captions, coordinated events and other speakers', () => {
  for (const q of ['Oats. had 46g oats w/o milk', 'I made 0.9 kg of oatmeal but only ate 46 g of it.',
      'I was served 230 g of oats. I consumed 46 g of them.', 'I boiled 1,3 kg of oats and just had 46 g.']) {
    assert.ok(accepted(q,'Avena','46 g'),q);
    assert.ok(!accepted(q,'Avena','900 g'),q);
    assert.equal(batchIssue([entry('Avena','46 g')],q,today),undefined);
  }
  for (const q of ['He prepared oatmeal and just had 46 g.', 'I served oats and Pat had 60 g and ate 46 g.',
    'She only ate 46 g of oats.', 'They served me 46 g of oats.', 'I cooked 46 g of oats for tomorrow.',
    'I cooked 80 g of oats and 90 g of rice. I ate 46 g of it.']) {
    assert.ok(!accepted(q,'Avena','46 g'),q);
  }
});

test('IA.2A.3B · container volume and food volume do not establish hydration', () => {
  for (const [q,name] of [
    ['Del tazón de 500 ml tomé 240 ml de caldo.','Caldo'],
    ['I drank 240 ml of soup from a 500 ml bowl.','Soup'],
    ['Me serví 500 ml de licuado, bebí 240 ml.','Licuado'],
    ['I drank 240 ml broth.','Broth'],
  ]) {
    assert.equal(mentionsWater(q.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')),false,q);
    assert.ok(accepted(q,name,'0.24 l'),q);
    assert.ok(!accepted(q,name,'500 ml'),q);
    assert.equal(batchIssue([entry(name,'240 ml')],q,today),undefined,q);
    assert.ok(batchIssue([{type:'add_water',payload:{water:240,dateStr:today}}],q,today),q);
  }
  assert.equal(batchIssue([{type:'add_water',payload:{water:240,dateStr:today}}],'Tomé 240 ml de agua',today),undefined);
  assert.ok(batchIssue([entry('Sopa','240 ml')],'Tomé 240 ml de agua',today));
});

test('IA.2A.3B · resolve the ingestion day and clock without accepting the batch weight', () => {
  for (const text of ['Ayer a las 19:25 preparé 800 g de arroz y hoy a las 13:20 comí 120 g.',
    'Yesterday I cooked 0.8 kg of rice at 19:25 but today I ate 120 g at 13:20.',
    'Hoy a las 13:20 comí 120 g del arroz que cociné ayer.']) {
    assert.deepEqual(timesIn(consumptionTiming(text)),['13:20']);
    assert.equal(batchIssue([entry('Arroz','120 g')],text,today),undefined,text);
    assert.equal(batchIssue([entry('Arroz','120 g',yesterday)],text,today),'entryDate',text);
    assert.ok(accepted(text,'Arroz','120 g'),text);
    assert.ok(!accepted(text,'Arroz','800 g'),text);
  }
  const q='Hoy cociné 640 g de arroz. Ayer comí 80 g de arroz.';
  assert.equal(batchIssue([entry('Arroz','80 g',yesterday)],q,today),undefined);
  assert.equal(batchIssue([entry('Arroz','80 g')],q,today),'entryDate');
  for (const q of ['Preparé 640 g ayer. Comí 80 g de arroz.', 'Ayer comí 80 g de arroz y hoy comí 80 g de arroz.']) {
    assert.equal(batchIssue([entry('Arroz','80 g')],q,today),'entryDate');
  }
  const timed=mealTiming([{role:'user',text:'Anotá el almuerzo de hoy a las 15:00. Ayer cociné 650 g de quinoa a las 22:00. Hoy comí 170 g.'}],today,false);
  assert.equal(timed.date,today);
  assert.deepEqual(timed.times,['15:00']);
});

test('IA.2A.3B · clocks and serving references stay independent', () => {
  for (const [clock, time] of [['al mediodía','12:00'],['at noon','12:00'],['a las doce y media','12:30']]) {
    assert.deepEqual(timesIn(clock),[time]);
  }
  const q='Me pusieron 375 g de guiso, comí 90 g.';
  const check=description=>hasPhotoQuantity({quantityEvidence:'supplied',description},q,'estimate');
  assert.ok(check('Guiso 90 g'));
  assert.ok(!check('Guiso 375 g'));
  assert.ok(!check('Guiso 90 ml'));
  assert.ok(!check('Guiso 90 g y 375 g'));
});

test('IA.2A.3B · leading and trailing measures agree on the head of the same compound dish', () => {
  for (const [q,description] of [
    ['I consumed 86 g of chicken salad. I had put 310 g on the table.', 'Chicken salad (86 g)'],
    ['Almorcé 86 g de pasta de lentejas y otra persona comió 310 g.', 'Pasta de lentejas (86 g)'],
    ['Granola. Hoy comí 86 g de merienda.', 'Granola (86 g)'],
  ]) {
    const valid=claim=>hasPhotoQuantity({quantityEvidence:'supplied',description:claim},q,'estimate');
    assert.ok(valid(description),q);
    assert.ok(!valid(description.replace('86','310')),q);
  }
});

test('IA.2A.3B · calendar and volume of a drink come from consumption', () => {
  const q='I brewed coffee at 06:15 today. At 08:30 I drank 145 cc of coffee.';
  assert.deepEqual(timesIn(consumptionTiming(q)),['08:30']);
  assert.ok(accepted(q,'Coffee','0.145 L'));
  assert.ok(!accepted(q,'Coffee','145 g'));
  const pitcher='De la jarra de limonada de dos litros bebí 310 ml.';
  assert.ok(accepted(pitcher,'Limonada','310 cc'));
  assert.ok(!accepted(pitcher,'Limonada','2000 ml'));
  const later='I made lentils three days ago. Record the 82 g I ate yesterday at 12:55.';
  assert.equal(batchIssue([entry('Lentils','82 g',yesterday)],later,today),undefined);
  assert.equal(batchIssue([entry('Lentils','82 g')],later,today),'entryDate');
});

test('IA.2A.3B · articles, fractions and food counts are independent of the quantity delivered', () => {
  for (const [q,food,taken,served] of [
    ['I had a cup of milk. They brought four cups to our table.', 'Milk','1 cup','4 cups'],
    ['I had half a cup of rice.','Rice','0.5 cups','1 cup'],
    ['I drank 1/2 a glass of juice.','Juice','0.5 glasses','1 glass'],
    ['Me trajeron cinco rodajas de pan. Comí tres rodajas.','Pan','3 rebanadas','5 rodajas'],
    ['My plate came with 420 g of lentils. I ate 160 g.','Lentils','160 g','420 g'],
    ['We got seven burritos. I had four bean burritos.','Bean burritos','4 burritos','7 burritos'],
  ]) {
    assert.ok(accepted(q,food,taken),q);
    assert.ok(!accepted(q,food,served),q);
  }
  assert.ok(!accepted('They brought three cups of milk.','Milk','3 cups'));
  assert.ok(!accepted('Nos trajeron tres empanadas.','Empanadas','3 empanadas'));
});

test('IA.2A.3B · a past batch is separate from the intake, including countable baked foods', () => {
  const text='Hoy merendé 125 g de granola. Habíamos hecho 380 g para la semana.';
  assert.equal(batchIssue([entry('Granola','125 g')],text,today),undefined);
  assert.ok(accepted(text,'Granola','125 g'));
  assert.ok(!accepted(text,'Granola','380 g'));
  for (const q of ['I had baked eleven muffins. I ate three muffins.', 'Han preparado 11 muffins y comí 3 muffins.']) {
    assert.ok(accepted(q,'Muffins','3 muffins'),q);
    assert.ok(!accepted(q,'Muffins','11 muffins'),q);
    assert.ok(!accepted(q,'Muffins','3 g'),q);
  }
});
