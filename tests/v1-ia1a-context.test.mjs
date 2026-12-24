import assert from 'node:assert/strict';
import { test } from 'node:test';
import apiHandler from '../api/ai/chat.ts';
import { authorizedAIHandler } from './fixtures/ai-auth-mock.mjs';
import { validActions } from '../src/lib/coachActions.ts';
import { supabase } from '../src/lib/supabase.ts';
import { generateAIResponse } from '../src/services/aiService.ts';

const today = '2026-12-23';
const action = (type, payload) => ({ type, estimated:false, payload:{ dateStr:today, ...payload } });
const steps = steps => action('set_steps', { steps });
const water = water => action('add_water', { water });
const weight = weight => action('set_weight', { weight });
const meal = action('add_meal',{type:'Cena', name:'Arroz', calories:200, time:'20:00'});
const workout = action('add_workout',{activity:'Fútbol', duration:30, calories:240, details:'', time:'15:00'});
const kept = (text,...actions) => assert.deepEqual(validActions(actions,today,text),actions,text);
const denied = (text,...actions) => assert.deepEqual(validActions(actions,today,text),[],text);

const positive = [
  ['4100 pasos',steps(4100)],['4.100 pasos.',steps(4100)],['4,100 steps',steps(4100)],
  ['Pasos: 4.100',steps(4100)],['Anotá mis pasos de hoy: 4.100.',steps(4100)],
  ['Hoy hice 10.000 pasos',steps(10000)],['Registrá mis pasos de hoy en 12.500',steps(12500)],
  ['My steps today: 12,500.',steps(12500)],['12 500 pasos',steps(12500)],
  ['Actualizá mis pasos a 12 500',steps(12500)],['0 pasos',steps(0)],
  ['AnoTa mis pasOs, 12.500!',steps(12500)],['Set today’s steps to 12,500',steps(12500)],
  ['Hoy peso 80 kg',weight(80)],['Me pesé esta mañana y estoy en 79,5 kg.',weight(79.5)],
  ['Registrá mi peso de hoy en 78.4 kg',weight(78.4)],['Mi peso actual es 81 kg',weight(81)],
  ['Hoy peso 80 kg e hice sentadillas con 100 kg',weight(80)],
  ['I squatted 95 kg and I weigh 72.4 kg today',weight(72.4)],
  ['My current weight is 81 kg.',weight(81)],['I weighed in at 77.2 kg',weight(77.2)],
  ['Tomé 250 ml más',water(250)],['Sumá medio litro de agua.',water(500)],
  ['Acabo de tomar 500 ml',water(500)],['Tomé dos vasos de 250 ml.',water(500)],
  ['Tomé 250 ml y después otros 500 ml.',water(750)],
  ['Tomé medio litro por la mañana y medio litro por la tarde.',water(1000)],
  ['I drank 0.25 l and another 500 ml',water(250),water(500)],
  ['Sumá 1.250 ml de agua',water(1250)],
  ['Hoy peso 71 kg, caminé 4.100 pasos y tomé medio litro de agua',weight(71),steps(4100),water(500)],
];

for (const [text,...actions] of positive)
  test('IA.1A · preserve contextual amount · ' + text, () => kept(text,...actions));

const rejected = [
  ['Anotá mis pasos de hoy: 4.100',steps(4)], ['My steps today: 12,500',steps(12)],
  ['Pasos: 4.1',steps(4)],['1,25 pasos',steps(25)],['0.500 pasos',steps(500)],
  ['Pasos: 12 34',steps(12)],['4000.5 pasos',steps(5)],['Mis pasos de hoy: 4.10.0',steps(4)],
  ['−200 pasos',steps(200)],['add 5,000 more steps',steps(5000)],['Otros 1.000 pasos',steps(1000)],
  ['¿Ya llegué a 5.000 pasos?',steps(5000)],['My target is 8500 steps',steps(8500)],
  ['Hoy hice sentadillas con 80 kg',weight(80)],['Press de banca con 60 kg',weight(60)],
  ['Hice peso muerto con 100 kg',weight(100)],['Entrené con dos mancuernas de 15 kg',weight(15)],
  ['Levanté 70 kg',weight(70)],['Hice cuatro series con 20 kg',weight(20)],
  ['Compré 2 kg de arroz',weight(2)],['Mi objetivo es pesar 75 kg',weight(75)],
  ['Antes pesaba 85 kg',weight(85)],['Mi hermano pesa 80 kg',weight(80)],
  ['My brother’s weight is 84 kg',weight(84)],['I lift 80 kg',weight(80)],
  ['Today I weigh 180 lb',weight(180)],['Mi peso de referencia es 71 kg',weight(71)],
  ['Hoy peso 80 kg e hice sentadillas con 100 kg',weight(100)],
  ['Mi peso es 81 kg y mi peso es 82 kg',weight(81)],['Peso 72.5 kg de arroz',weight(72.5)],
  ['Registrá el total de hoy: 2500 ml de agua',water(2500)],['Hoy llevo 2500 ml de agua',water(2500)],
  ['Registrá el total de hoy: 2500 ml.',water(2500)],['En total tomé dos litros',water(2000)],
  ['Hasta ahora llevo 1,5 litros',water(1500)],['Corregí mi agua de hoy a 1800 ml',water(1800)],
  ['My water so far is 1,800 ml',water(1800)],['Set my water to 1200 ml',water(1200)],
  ['Mi objetivo es tomar 3 litros',water(3000)],['Me faltan 500 ml para llegar a mi meta',water(500)],
  ['I still need 200 ml of water',water(200)],['¿Cuánta agua llevo hoy?',water(500)],
  ['¿Qué pasa si tomo dos litros?',water(2000)],['No tomé 300 ml',water(300)],
  ['Tomé 250 ml de leche',water(250)],['Compré una botella de 500 ml de agua',water(500)],
  ['Tomé 250 o 500 ml',water(500)],['Tomé 250 ml o 500 ml de agua',water(750)],
  ['Creo que fueron entre 300 y 500 ml',water(500)],['No sé si fueron 200 o 400 ml',water(400)],
  ['Fueron 500 ml, quizás un litro',water(1500)],['Hice 3000 o 4000 pasos',steps(4000)],
  ['Peso entre 78 y 80 kg',weight(80)],['I drank 250 ml or 500 ml',water(750)],
  ['I drank between 250 ml and 500 ml',water(750)],['Tomé 200 ml, perdón, 300 ml',water(500)],
  ['Hoy tomé 100 ml y 200 ml',water(100)],['Tomé 250 ml y 500 ml',water(500),water(500)],
  ['Tomé dos vasos de 250 ml',water(250)],['Tomé 500 ml',water(500),steps(500)],
  ['Hoy peso 80 kg y tomé 300 ml',weight(80),water(80)],
  ['Tomé 300 ml y anotá 4.100 pasos',water(300),steps(4)],
  ['Anotá 500 pasos',action('set_steps',{steps:500,owner_id:'another'})],
  ['Anotá 500 pasos',action('set_steps',{steps:500,unit:'kg'})],
  ['Mi hermano hizo 500 pasos',steps(500)],['She drank 200 ml of water',water(200)],
  ['No comí arroz',meal],['I did not play football',workout],
  ['Comí 100 g o 200 g de arroz',meal],['Jugué al fútbol entre 20 y 30 minutos',workout],
  ['Jugué al fútbol 45 minutos',workout],['Hoy hice 500 pasos',meal],
  ['Anotá 300 ml de agua',workout],['Hoy almorcé arroz',meal,workout],
];
for (const [text,...actions] of rejected)
  test('IA.1A · reject unsupported proposal · ' + text, () => denied(text,...actions));

test('IA.1A · a later unambiguous turn can independently replace a proposed amount', () => {
  denied('Pasos: 4000, perdón, 4500',steps(4000));
  kept('Corrección: mis pasos de hoy son 4.500',steps(4500));
  denied('Pasos: 4.500',steps(4000));
  kept('En realidad, mi peso actual es 75.6 kg',weight(75.6));
});

// Route the actual client through the actual HTTP handler. The separate mode
// models an older server returning provider actions without its own review.
test('IA.1A · client and handler enforce the same atomic review on independent boundaries', async t => {
  const handler = authorizedAIHandler(apiHandler);
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY='synthetic';
  t.after(()=>{if(key===undefined) delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=key;});
  t.mock.method(supabase.auth,'getSession',async()=>({data:{session:{user:{id:'owner'},access_token:'test'}},error:null}));
  t.mock.method(console,'info',()=>{});
  let output,server,legacy=false;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if (url==='/api/ai/chat') {
      if(legacy)return Response.json(output);
      const res=await handler.fetch(new Request('http://localhost'+url,options));
      assert.equal(res.status,200);
      server=await res.clone().json();
      return res;
    }
    assert.equal(new URL(url).hostname,'generativelanguage.googleapis.com');
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output)}]}}]});
  });
  for(const [text,expected,...actions] of [
    ['Anotá mis pasos de hoy: 4.100',false,steps(4)],['Anotá mis pasos de hoy: 4.100',true,steps(4100)],
    ['Hoy hice sentadillas con 80 kg',false,weight(80)],['Hoy peso 80 kg e hice sentadillas con 100 kg',true,weight(80)],
    ['Registrá el total de hoy: 2500 ml de agua',false,water(2500)],
    ['Tomé 250 ml o 500 ml de agua',false,water(750)],['El lunes tomé 500 ml de agua',false,water(500)],
    ['Tomé dos vasos de 250 ml',true,water(500)],
    ['Anotá 4100 pasos y tomé 200 ml',false,steps(4100),water(100)],
    ['Anotá 4100 pasos y tomé 200 ml',true,steps(4100),water(200)],
  ]){
    output={actions, reply:'Ya se registró.',presentation:'none'};
    for(legacy of [false,true]){
      server=null;
      const client=await generateAIResponse([{role:'user',text}],'',today);
      for(const result of legacy?[client]:[server,client]){
        assert.deepEqual(result.actions,expected?actions:[],text);
        assert.notEqual(result.reply,output.reply,text);
        assert.match(result.reply,expected?/confirm/i:/[?¿]|Hábitos/,text);
      }
    }
  }
});

test('IA.1A · every complete thousands group belongs to the same step count', () => {
  for (const n of [1000, 1020, 4917, 10011, 85060, 999999, 1000000]) {
    for(const separator of ['.',',',' ','\u00a0','\u202f']) {
      const grouped=n.toLocaleString('en-US').replaceAll(',',separator);
      for (const request of ['Pasos de hoy: '+grouped, 'Anotá '+grouped+' pasos.', 'My steps today: '+grouped]) {
        kept(request,steps(n));
        for (const part of grouped.split(separator)) denied(request,steps(Number(part)));
      }
    }
  }
});

test('IA.1A · amount order, exclusions, multiple corrections and different domains fail closed', () => {
  const bad = [
    ['Tomé 500 ml, no, fueron 300 ml',water(500)], ['Hice 3500, no 4500 pasos',steps(4500)],
    ['No eran 500 ml de agua, eran 300 ml',water(500)],['Tomé 250 y 500 ml',water(500)],
    ['Un bidón con capacidad para 500 ml',water(500)],['Me quedan 500 ml por tomar',water(500)],
    ['Hoy tomé 500 ml y planeo beber otros 500 ml',water(1000)],['Puedo tomar 500 ml sin problema',water(500)],
    ['Añadí 1,000 pasos',steps(1000)],['Add 1,000 steps',steps(1000)],
    ['Mis pasos: 4, 100',steps(4)],['Mis pasos: 4 .100',steps(4)],['Terminé con 4, 100 pasos',steps(100)],
    ['12,34.567 pasos',steps(567)],['Pasos: 4k',steps(4)],['Pasos: 3500 más 200',steps(3500)],
    ['Mis pasos: 4000 y otros 800',steps(4000)],['Pasos: de 4000 a 4300',steps(4000)],
    ['Hoy me pesé: 75,8 kg, no 73',weight(75.8)],['Hoy peso 80 kg o quizá 81 kg',weight(80)],
    ['Peso corporal: 70 libras',weight(70)],['Mi peso actual es 78,4 kg y 81 kg',weight(78.4)],
    ['Me recomendaron tomar 500 ml de agua',water(500)],['Bebí 500 ml de agua y 200 ml de café',water(700)],
    ['Almorcé arroz a las 13:00',workout],['Ana hizo 5.000 pasos',steps(5000)],['Pedro tomó 250 ml de agua',water(250)],
    ['Si mañana tomo 250 ml',water(250)],['If I drank 200 ml',water(200)],
    ['If I ran for 30 minutes',workout],['¿Cuántas calorías tiene el arroz?',meal],
    ['Comí 1 kg de arroz',water(1000)],['Tomé 150 ml',action('add_water',{water:150,steps:150})],
    ['¿Cuántos minutos entrené?',workout],
    ['Pasos: 4000',action('set_steps',{steps:4000,dateStr:'2026-12-22'})],
  ];
  assert.deepEqual(bad.filter(([text,proposal])=>validActions([proposal],today,text).length).map(([q])=>q),[]);
});

test('IA.1A · explicit values survive spelling, punctuation, voice and a personal measurement beside a lift', () => {
  for (const [text,action] of [
    ['Anota mis pasos de hoy dos puntos 4.100',steps(4100)],
    ['Hice 5400 pasos hoy.',steps(5400)],['Anotame los pasos de hoy: 7.600',steps(7600)],
    ['Peso 78,4 kg. Hice peso muerto con 110 kg',weight(78.4)],
    ['Hoy peso 70 kg y levanté 85 kg',weight(70)],
    ['Pesé 71 kg esta mañana',weight(71)],['Me pese esta manana y estoy en 71,2 kg',weight(71.2)],
    ['Tome 500 mililitros de agua',water(500)],['Hoy tomé 0,125 l de agua',water(125)],
    ['Agregá 500 ml de hoy a mi diario',water(500)],
    ['Anotá un vaso de 250 ml y otro de 350 ml',water(600)],
    ['Drank half a litre of water and then another 250 ml',water(750)],
  ]) kept(text,action);
});

test('IA.1A · a single explicit energy, duration, and distance must agree with the offered entry', () => {
  const run = action('add_workout',{...workout.payload,activity:'Correr',distance:5});
  const valid = 'Corrí 5 km en 30 min y gasté 240 kcal';
  kept(valid, run);
  kept('Jugué al fútbol media hora',workout);
  kept('Comí arroz de 200 kcal',meal);
  denied('Comí arroz de 220 kcal',meal);
  denied('Corrí 7 km en 30 min y gasté 240 kcal',run);
  denied('Corrí 5 km en 30 min y gasté 320 kcal',run);
  denied('Corrí 5 km en 1 hora',run);
  denied('Corrí 5 km en 1 hora y 15 minutos',run);
  denied('Log a 5 mile run',run);
  denied('Ayer cené arroz',meal);
  denied('Mañana voy a comer arroz',meal);
  denied('Quiero comer arroz mañana',meal);
  denied('Añadí 300 kcal de arroz',meal,workout);
});

test('IA.1A · a single portion cannot stand in for an unknown number of drinks',()=>{
  for(const text of ['Tomé cinco vasos de 250 ml','I drank several glasses of 250 ml','Tomé varios vasos de 250 ml',
    'Tomé 2,5 vasos de 250 ml', 'Tomé 250 ml y otro vaso','Tomé 2 vasos, de 250 ml cada uno',
    'Tomé 250 ml tres veces','Tomé 250 ml dos veces y no sé si hubo otro vaso']) denied(text,water(250));
  kept('Tomé cinco vasos de 250 ml',water(1250));
  kept('Tomé 250 ml tres veces',water(750));
});

test('IA.1A · distinguish prior receipts, additional holders, corrections and indirect uncertainty', () => {
  const invalid = [
    ['Hoy caminó mi abuelo 8500 pasos',steps(8500)],['Anotá mis pasos de hoy en 4.100, creo',steps(4100)],
    ['Ya tengo cargados 2400 pasos',steps(2400)],['Hoy ya registré 2400 pasos',steps(2400)],
    ['I already logged 500 ml',water(500)],['We already recorded 71 kg',weight(71)],
    ['What happens if I drink 500 ml?',water(500)],['Si registro 4.100 pasos llegaría a la meta',steps(4100)],
    ['Estoy pensando en tomar 150 ml de agua',water(150)],['My daughter walked 5,000 steps',steps(5000)],
    ['Did my friend log 2000 steps?',steps(2000)],['Hoy peso 78 kg y tal vez 79 kg',weight(78)],
    ['I may have walked 1500 steps',steps(1500)],['Habré hecho 3200 pasos',steps(3200)],
    ['Si anotara 2000 pasos',steps(2000)],['Anotá 500 ml, o mejor 300 ml',water(500)],
    ['Anotá los pasos 3.500, calculo',steps(3500)],['No sumes los 200 ml',water(200)],
    ['123 pasos más',steps(123)],['Si comiese arroz',meal],
  ];
  assert.deepEqual(invalid.filter(([text,a])=>validActions([a],today,text).length).map(([text])=>text),[]);
  kept('Mi peso actual es de 73 kg',weight(73));
  kept('I just weighed myself at 79.5 kg',weight(79.5));
  kept('Me pesé 80 kilos y comí 2 kg de arroz',weight(80));
  kept('Hoy comí 1/2 taza de arroz',meal);
  kept('Log my weight at 80 kg',weight(80));
});
