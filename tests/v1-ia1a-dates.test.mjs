import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localDay } from '../server/historyPlan.ts';
import { validActions } from '../src/lib/coachActions.ts';

const today = '2026-12-23'; // Wednesday in the user's calendar.
const water = dateStr => ({ type: 'add_water', estimated: false, payload: { dateStr, water: 500 } });
const steps = { type: 'set_steps', estimated: false, payload: { dateStr: today, steps: 4100 } };
const weight = { type: 'set_weight', estimated: false, payload: { dateStr: today, weight: 80 } };

// The simulated provider changes *every* requested date to today. Shape
// validation alone therefore cannot protect the diary.
for (const [group, cases] of Object.entries({
  'ES · anteriores': [
    'Ayer', 'Anteayer', 'Antes de ayer', 'Anoche', 'El lunes', 'El lunes pasado',
    'El miércoles pasado', 'El otro día', 'Hace dos días', 'Hace 2 días',
    'La semana pasada', 'El mes anterior', 'El finde pasado', 'El día 19',
  ],
  'EN · earlier': [
    'Yesterday', 'The day before yesterday', 'Last night', 'On Monday',
    'Last Wednesday', 'Two days ago', '2 days ago', 'Last week', 'The other day',
  ],
  'ES · futuras o ambiguas': [
    'Mañana', 'Pasado mañana', 'Mañana por la mañana', 'El viernes que viene',
    'La próxima semana', 'Dentro de dos días', 'Este mes', 'Cada miércoles',
    'Hoy o el lunes', 'Ayer y hoy', 'Hoy lunes', 'El miércoles',
  ],
  'EN · future or unclear': [
    'Tomorrow', 'The day after tomorrow', 'Next Wednesday', 'In two days',
    'This week', 'Every Wednesday', 'Today or yesterday', 'Today Monday', 'On Wednesday',
  ],
  'ES · fechas': [
    'El 2026-12-20', 'El 24/12/2026', 'El 24-12', 'El 22.12.26', 'El 21 de diciembre',
    'El 23 de diciembre de 2025', 'El 23 dic', 'El 23/12 o el 24/12', 'El 23 de abril',
  ],
  'EN · dates': [
    'On 2026-12-24', 'On 12/21/2026', 'On December 22nd', 'On Dec 20', 'On the 15th',
  ],
})) {
  test('IA.1A · habit day · ' + group, () => {
    const drink = group.startsWith('ES') ? 'tomé 500 ml de agua' : 'I drank 500 ml of water';
    const leaked = cases.filter(when => validActions([water(today)], today, when + ' ' + drink).length);
    assert.deepEqual(leaked, []);
  });
}

test('IA.1A · a date conflict anywhere in the request invalidates the entire habit proposal', () => {
  for (const [text, actions] of [
    ['Anotá 4100 pasos del domingo', [steps]],
    ['Me pesé el martes y peso 80 kg', [weight]],
    ['Hoy tomé 500 ml de agua y el lunes hice 4100 pasos', [water(today), steps]],
    ['I weigh 80 kg today and I drank 500 ml last Tuesday', [weight, water(today)]],
    ['El lunes tomé 500 ml de agua', [water('2026-12-21')]],
  ]) assert.deepEqual(validActions(actions, today, text), [], text);
});

test('IA.1A · morning, explicit local today and plain quantities remain available', () => {
  for (const text of [
    'Tomé 500 ml de agua', 'Esta mañana tomé 500 ml de agua',
    'Tomé 500 ml de agua por la mañana', 'Hoy miércoles tomé 500 ml de agua',
    'I drank 500 ml this morning', 'Today, Wednesday, I drank 500 ml of water',
    'Hoy 2026-12-23 tomé 500 ml de agua',
  ]) assert.deepEqual(validActions([water(today)], today, text), [water(today)], text);
});

test('IA.1A · revalidation at local midnight does not retarget yesterday’s habit to today', () => {
  const zone = 'America/Argentina/Buenos_Aires';
  const before = new Date('2026-12-24T02:59:59Z');
  const after = new Date('2026-12-24T03:00:00Z');
  const text = 'Hoy miércoles tomé 500 ml de agua';
  assert.equal(localDay(zone, before), today);
  assert.equal(localDay(zone, after), '2026-12-24');
  assert.deepEqual(validActions([water(today)], localDay(zone, before), text), [water(today)]);
  assert.deepEqual(validActions([water(today)], localDay(zone, after), text), []);
  assert.deepEqual(validActions([water('2026-12-24')], localDay(zone, after), text), []);
  assert.deepEqual(validActions([water(today)], localDay('America/Los_Angeles', after), text), [water(today)]);
});

function canPropose(text, dateStr) {
  const entry = /entrené|nadar|corrí|tennis|workout|correr|trained/.test(text)
    ? { type:'add_workout', estimated:true, payload:{ dateStr, activity:'Actividad', details:'', time:'08:30', calories:180, duration:30 } }
    : { type:'add_meal', estimated:true, payload:{ dateStr, type:'Desayuno', name:'Comida', time:'08:30', calories:180 } };
  return validActions([entry],today,text).length === 1;
}

test('IA.1A · meals and workouts can target their stated past date, but cannot move a reference silently', () => {
  for (const [text, expected] of [
    ['Ayer comí una banana', '2026-12-22'],
    ['Last night I had dinner', '2026-12-22'],
    ['Anteayer entrené', '2026-12-21'],
    ['El lunes pasado fui a nadar', '2026-12-21'],
    ['Last Wednesday I ate a pear', '2026-12-16'],
    ['El 2026-12-15 corrí 30 minutos', '2026-12-15'],
    ['Hace dos días comí una tostada', '2026-12-21'],
    ['I played tennis 2 days ago', '2026-12-21'],
    ['Hoy comí lo mismo que ayer', today],
    ['Repetí la cena del lunes', today],
    ['Repeat yesterday’s workout', today],
    ['I had another portion of the same meal as yesterday', today],
    ['Ayer repetí la cena del lunes', '2026-12-22'],
    ['Hoy desayuné a las 8:30', today],
  ]) {
    assert.equal(canPropose(text, expected), true, text);
    assert.equal(canPropose(text, expected === today ? '2026-12-21' : today), false, text);
  }
  for (const text of ['Mañana voy a correr', 'Tomorrow I will eat pasta', 'Repetí mañana el almuerzo de ayer',
    'Yesterday and today I trained', 'Comí una manzana el 05/06']) {
    assert.equal(canPropose(text, today), false, text);
  }
});

test('IA.1A · distinguish year or ambiguous border of a day from counts and anchored mornings', () => {
  for (const text of [
    'En 2025 tomé 500 ml', '2025: tomé 500 ml', 'Tomé 500 ml en 2026', 'In 2025 I drank 500 ml',
    'La otra noche tomé 500 ml', 'I drank 500 ml the other night', 'De madrugada tomé 500 ml',
    'Tomé 500 ml a medianoche', 'I drank 500 ml before midnight', 'Antes de medianoche tomé 500 ml',
    'Tomé 500 ml el 11.11.', 'Del 21: registrá 500 ml', 'Lun. tomé 500 ml', 'On Mon I drank 500 ml',
  ]) assert.deepEqual(validActions([water(today)], today, text), [], text);

  for (const text of [
    'Esta madrugada tomé 500 ml', 'Hoy a la madrugada tomé 500 ml',
    'I sat down and drank 500 ml of water', 'I drank 500 ml at 23:59 today',
  ]) assert.deepEqual(validActions([water(today)], today, text), [water(today)], text);
  const count = { ...steps, payload: { dateStr: today, steps: 2025 } };
  for (const text of ['Anotá 2025 pasos', 'Pasos: 2025', 'Mis pasos de hoy en 2025', '2025 steps']) {
    assert.deepEqual(validActions([count], today, text), [count], text);
  }
});

test('IA.1A · an ingredient name, a fraction or a sports verb need not be a date', () => {
  for (const text of [
    'Comí un sándwich con mayo', 'Comí frutos del mar', 'Tomé 1/2 taza de leche',
    'I ate sun-dried tomatoes', 'I sat down and ate a burger', 'I had tuna with a spoon of mayo',
    'Comí un huevo pasado por agua', 'I had the same meal as last time',
    'Tomé lo mismo que ayer', 'Repetí lo que comí ayer', 'Anotá otra porción de la comida de ayer',
  ]) assert.equal(canPropose(text, today), true, text);
});
