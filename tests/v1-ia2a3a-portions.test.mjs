import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewPortions, portionFollowup, priorServing } from '../src/utils/mealPortions.ts';
import { batchIssue } from '../src/lib/coachActions.ts';
import { hasPhotoQuantity } from '../server/photoEvidence.ts';
import { matchesMeals } from '../server/mealTiming.ts';
import { estimatedDraft } from '../server/mealRevision.ts';

const target = (name,details) => ({name,details});
const accepted = (text,name,details) => reviewPortions(text,[target(name,details)]).status==='supported';

test('IA.2A.3A · actor, recipient and event determine whether a measurement belongs to the meal', () => {
  for (const text of [
    'She had breakfast and ate 80 g of cereal.', 'Le di 80 g de cereal a mi hija.',
    '80 g de cereal para mi hijo.', 'I put out 80 g of cereal for my friend.',
    'Serví 80 g de cereal. No sé cuánto comí.', 'Cociné 80 g de cereal.',
    'No comí 80 g de cereal.', 'Solo preparé 80 g de cereal.',
    'Tomé 250 ml de agua. Del cereal no sé cuánto comí.',
    'I ate half of 80 g of cereal.', 'Comí entre 40 y 80 g de cereal.',
  ]) assert.equal(accepted(text,'Cereal'),false,text);
  for (const [text,name,amount] of [
    ['Preparé 500 g de arroz y comí solamente 150 g','Rice','0.15 kg'],
    ['Le serví 80 g a mi hija. Yo comí 43 g de cereal','Cereal','43 g'],
    ['Mi hija comió 80 g de cereal y yo comí 43 g','Cereal','43 gramos'],
    ['Porfa, anotame lo que comii, 43 g de cereal.','Cereal','43g'],
    ['I actually ate 43 g of cooked rice','Arroz','43 g'],
    ['I cooked 1 kg of rice but I only ate 90 g','Rice','90 g'],
    ['Comí 85 g de avena, me equivoqué, eran 55 g.','Oats','55 g'],
    ['I ate 62 grams of oats. Sorry, I meant 52 grams.','Avena','52 g'],
    ['Comí ½ taza de arroz.','Arroz','0.5 cups'],
  ]) {
    assert.ok(accepted(text,name,amount),text);
    assert.equal(accepted(text,name,'80 g'),false,text);
  }
});

test('IA.2A.3A · cross-check all claims, even when the provider switches to visual', () => {
  for (const quantityEvidence of ['visible','supplied']) {
    const check = (description,assumptions=[]) => hasPhotoQuantity({quantityEvidence,description,assumptions},
      'Comí 43 g de cereal', 'estimate');
    for (const claim of ['80 g','**80** gramos','0.08 kg','43 ml','2 × 43 g','2*43g','Peso (g): 80','0 g','-43g']) {
      assert.equal(check('Cereal '+claim),false,claim);
      assert.equal(check('Cereal 43 gramos',[claim]),false,claim);
    }
    assert.ok(check('Cereal 0,043 kg',['4 g de proteína.']));
  }
});

test('IA.2A.3A · distinguish swapped measurements, foods, dimensions and shared amounts', () => {
  const input = 'Comí 95 g de arroz y 130 g de pollo.';
  const ok = (...targets) => reviewPortions(input,targets).status==='supported';
  assert.ok(ok(target('Rice','0.095 kg'),target('Chicken','130 g')));
  assert.ok(ok(target('Pollo y arroz','130 g de pollo con 95 g de arroz')));
  assert.ok(!ok(target('Pollo y arroz','95 g de pollo con 130 g de arroz')));
  assert.ok(!ok(target('Chicken','95 g'),target('Rice','130 g')));
  assert.ok(!ok(target('Rice','95 g'),target('Yogur','130 g')));
  assert.ok(!ok(target('Rice','95 g'),target('Rice','95 g')));
  assert.ok(!ok(target('Chicken','130 g')));
  assert.ok(accepted('Tomé 0,25 l de leche','Milk','250 ml'));
  assert.ok(!accepted('Tomé 0,25 l de leche','Milk','250 g'));
  assert.ok(!accepted('Comí 2 huevos','Eggs','3 eggs'));
});

test('IA.2A.3A · mixed subjects never grant permission to record or override dates', () => {
  const entry = {type:'add_meal',payload:{name:'Cereal',details:'43 g',time:'12:30',dateStr:'2026-12-01'}};
  const issue = text => batchIssue([entry],text,'2026-12-01');
  const input = 'Mi hija comió 80 g de cereal y yo comí 43 g';
  assert.equal(issue(input),undefined);
  assert.equal(issue(input+'. No lo registres.'),'consent');
  assert.equal(issue(input+'. Ya lo registré.'),'consent');
  assert.equal(issue('Ayer '+input),'entryDate');
  assert.equal(issue('Mi hija comió 43 g de cereal.'),'consent');
  assert.equal(issue('Mi hija comió 43 g de cereal y yo comí 80 g.'),'consent');
});

test('IA.2A.3A · follow-up can bind a bare measurement to a single food, never a different request', () => {
  const source='Anotá el cereal a las 13:00.';
  assert.ok(accepted(portionFollowup(source,'43 g'),'Cereal','43 gramos'));
  assert.equal(portionFollowup(source,'Yogur 40 g'),undefined);
  assert.equal(portionFollowup(source,'Cancelá, eran 43 g'),undefined);
  assert.equal(portionFollowup(source+' Y el arroz.','43 gramos'),undefined);
});

test('IA.2A.3A · timed meals and revised dishes reject transposed and conflicting weights', () => {
  const order={times:['14:30'],date:'2026-12-18',parts:['Comí 60 g de arroz y 105 g de pollo a las 14:30']};
  const valid = details=>matchesMeals(order,[{type:'add_meal',payload:{dateStr:order.date,time:'14:30',name:'Pollo y arroz',details}}]);
  assert.ok(valid('105 g de pollo y 60 g de arroz'));
  assert.ok(!valid('60 g de pollo y 105 g de arroz'));
  const check = assumptions=>estimatedDraft({name:'Arroz 120 g'}, {estimated:true,description:'Arroz 120 g',
    assumptions,calories:160,proteinG:4,carbsG:34,fatG:1});
  assert.ok(check(['120 gramos de arroz']));
  assert.equal(check(['Arroz 250 g']),undefined);
});

test('IA.2A.3A · shared views and possessors do not establish the personal share', () => {
  for (const [caption,quantityEvidence] of [
    ['Es un plato para tres que compartimos. No medí mi parte.','visible'],
    ['We shared this bowl. I am unsure how much was mine.','visible'],
    ['Los 90 g de avena eran de mi compañero de oficina.','supplied'],
    ['These 90 g of oats belonged to my cousin.','supplied'],
  ]) {
    assert.equal(hasPhotoQuantity({quantityEvidence,description:'Avena',assumptions:['Complete bowl with a ruler.']},
      caption,'estimate'),false,caption);
  }
  assert.ok(accepted('Compartimos el plato y yo comí 90 g de avena','Oats','90 g'));
  assert.ok(accepted('Me serví 90 g de quinoa y me terminé todo.','Quinoa','90 g'));
  assert.ok(!accepted('Me serví 90 g de quinoa y no me terminé todo.','Quinoa','90 g'));
  assert.ok(accepted('I made 600 g of lentils but ate 145 g.','Lentejas','145 g'));
  assert.ok(!accepted('She made 600 g of lentils but ate 145 g.','Lentejas','145 g'));
});

test('IA.2A.3A · retain the requested subset only when the user specifies it', () => {
  const request='Comí 40 g de pan y 50 g de queso.';
  assert.ok(!accepted(request,'Pan','40 g'));
  assert.ok(accepted(request+' Anotá únicamente el pan.','Pan','40 g'));
  assert.ok(!accepted(request+' Anotá únicamente el pan.','Pan','50 g'));
  assert.ok(!accepted(request+' Anotá únicamente el pan.','Queso','40 g'));
});

test('IA.2A.3A · a previous amount cannot authorize the next food, a closed turn or a denial', () => {
  const text='Anotá 75 g de arroz.';
  const question='¿A qué hora lo comiste?';
  assert.equal(priorServing(text,question,'A las 13:30, te envío la foto.'),text);
  for (const answer of ['14:00, era pollo.','No lo guardes, 14:00.','14:00, 65 g.','14:00, otra comida.'])
    assert.equal(priorServing(text,question,answer),undefined,answer);
  assert.equal(priorServing(text,'Listo, cerrado.','14:00.'),undefined);
  assert.equal(priorServing('Él comió 75 g de arroz.',question,'A las 14:00.'),undefined);
});
