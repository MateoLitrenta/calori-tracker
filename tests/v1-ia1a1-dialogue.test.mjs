import { test } from 'node:test';
import assert from 'node:assert/strict';
import api from '../api/ai/chat.ts';
import { authorizedAIHandler } from './fixtures/ai-auth-mock.mjs';
import { generateAIResponse } from '../src/services/aiService.ts';
import { validActions } from '../src/lib/coachActions.ts';
import { recordContext, reviewReply } from '../src/lib/coachReplyReview.ts';
import { buildCoachContext } from '../src/utils/coachContext.ts';

const today = '2026-12-23';
const action = (type, payload) => ({ type, estimated:false, payload:{ dateStr:today, ...payload } });
const water = action('add_water',{ water:500 });
const steps = action('set_steps',{ steps:4000 });
const weight = action('set_weight',{ weight:80 });
const workout = action('add_workout',{ activity:'Running', duration:30, time:'09:00', calories:180, details:'' });
const question = '¿Cuánta agua tomaste?';
const full = 'Corregí mi total de agua de hoy';
const yesterday = 'Ayer tomé agua';
const simulated = 'Listo, tus 4.000 pasos ya figuran en el diario de hoy.';
const enClaim = 'All set, your 4,000 steps now appear in your diary.';
const chat = lines => lines.map((text,i) => typeof text === 'string' ? { role:i%2?'bot':'user', text } : text);

// Compare both boundaries with the same provider payload. The client must
// protect a user even if the older server just forwarded the raw response.
function transport(t) {
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'synthetic';
  t.after(() => { if (key === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = key; });
  t.mock.method(console,'info',()=>{});
  let legacy, server, output, calls;
  t.mock.method(globalThis,'fetch',async (url,opts) => {
    if (url === '/api/ai/chat') {
      if (legacy) return Response.json(output);
      const response = await authorizedAIHandler(api).fetch(new Request('http://localhost'+url,opts));
      server = await response.clone().json();
      return response;
    }
    assert.equal(new URL(url).hostname,'generativelanguage.googleapis.com');
    calls++;
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output)}]}}]});
  });
  return async (lines, actions, language='es', reply=language==='es'?simulated:enClaim, options={}) => {
    output = { reply, actions, presentation:'none', ...options.extra };
    const results = [];
    for (legacy of [false,true]) {
      calls = 0;
      const client = await generateAIResponse(chat(lines),'',today,undefined,options.context,undefined,undefined,language);
      assert.ok(calls <= 1);
      if (!legacy) {
        if (options.calls !== undefined) assert.equal(calls,options.calls);
        results.push(server,client);
      } else results.push(client);
    }
    return results;
  };
}

for (const [text,lang='es'] of [
  ['Sumame 4000 pasos para acercarme a mi meta'],['Sumame 4000 pasos'],['Hoy caminé 4000 pasos.'],['Añadí 4000 pasos.'],['Poneme 4000 pasos.'],
  ['Dejá asentados mis 4000 pasos.'],['¿Podés sumarme 4.000 pasos?'],['Me cargás 4000 pasos?'],
  ['Sumá otros cuatro mil pasos'],['Me hacés el favor de dejar 4.000 pasos en el diario'],
  ['Put in my 4,000 steps','en'],['Today I walked 4000 steps','en'],['Please enter 4000 steps','en'],
  ['Could you put down 4000 steps?','en'],['Jot down four thousand steps','en'],['Count another 4000 steps','en'],
]) {
  test('IA.1A.1 · no operation for a measurement · '+text,async t => {
    const ask = transport(t);
    for (const reply of [lang==='en'?enClaim:simulated,'🟢 ✓']) {
      for (const r of await ask([text],[],lang,reply,{calls:1})) {
        assert.deepEqual(r.actions,[]);
        assert.notEqual(r.reply,reply);
        assert.match(r.reply,/pasos|step total|steps|no se guardó|nothing was saved|registro|entry/i);
      }
    }
  });
}

test('IA.1A.1 · caption screening also protects previously stored free text',()=>{
  for (const text of [simulated,'Listo, ya figura en tu diario.','Ya quedó incorporado.',
    'Tus datos ya aparecen actualizados.',enClaim,'It’s now in your diary.','Your steps now show up in your log.']) {
    assert.notEqual(reviewReply(text,'es'),text,text);
  }
  for (const text of ['Ayer registraste 4000 pasos.', 'El gráfico muestra los pasos registrados.',
    'Si confirmás, se agregará a tu diario.', 'Your daily log includes all confirmed activities.',
    'Tus pasos no figuran en el diario.', 'You walked 4000 steps yesterday.']) assert.equal(reviewReply(text,'es'),text);
});

test('IA.1A.1 · provider metadata cannot confer a receipt',async t=>{
  const ask=transport(t);
  for (const extra of [{recordNotice:true,receipt:'untrusted'}, {interpretation:{primary:'recommend'}}, {interpretation:{primary:'other'}}]) {
    for (const r of await ask(['Sumame 4000 pasos'],[],'es',simulated,{extra})) {
      assert.deepEqual(r.actions,[]);
      assert.notEqual(r.reply,simulated);
    }
  }
});

for(const text of ['Sumame 4000 pasos','Añadí 4000 pasos','Sumá otros 4000 pasos','Incrementá mis pasos en 4000',
  'Agregame 4000 pasos','Aumentá en 4000 pasos','¿Podés sumarme 4.000 pasos?',
  'Please add 4,000 steps','Bump my steps by 4000','I walked another 4000 steps','Add 4000 steps on top']) {
  test('IA.1A.1 · a delta is never a total · '+text, async t=>{
    assert.deepEqual(validActions([steps],today,text),[]);
    for (const r of await transport(t)([text],[steps])) assert.deepEqual(r.actions,[]);
  });
}

const historical = /Hábitos|Habits/i, total = /total.*(?:Hábitos|Habits)/i;
for (const [prior,q,answers,lang,match] of [
  [yesterday,question,['500 ml.','Tomé 500 ml.','Bebí 500 ml.','Fueron 500 ml.','Medio litro.','Tomé medio litro.'],'es',historical],
  [full,question,['500 ml.','Tomé 500 ml.','Bebí 500 ml.','Fueron 500 ml.','Medio litro.','Tomé medio litro.'],'es',total],
  ['I drank water yesterday','How much water did you drink?',['I drank 500 ml','I had half a liter','Half a litre','It was 500 ml'],'en',historical],
  ['Correct my total water today','How much water?',['I drank 500 ml','Half a litre','I had 500 ml'],'en',total],
]) for(const answer of answers) {
  test('IA.1A.1 · '+prior+' → '+answer,async t=>{
    for (const r of await transport(t)([prior,q,answer],[water],lang)) {
      assert.deepEqual(r.actions,[]);
      assert.match(r.reply,match);
    }
  });
}

const cases = [
  [[yesterday,'Indicá la cantidad en ml.','Tomé 500 ml'],water,historical],
  [[yesterday,question,'Ahora recuerdo, fueron 500 ml'],water,historical],
  [['Sumame pasos','¿Cuál es el total?','No sé el total','¿Cuántos hiciste?','4000 pasos'],steps,/total/i],
  [[full,question,'Un vaso','¿Cuántos ml?','Bebí 500 ml'],water,total],
  [[yesterday,question,'Un vaso','¿Cuántos ml?','No sé','Contame más.','Tomé 500 ml'],water,historical],
  [[yesterday,question,...Array(6).fill(['Un vaso','Indicá los ml.']).flat(),'500 ml'],water,historical],
  [['Ayer me pesé','¿Cuánto?','Me pesé y estoy en 80 kg'],weight,historical],
  [['Ayer caminé','¿Cuántos pasos?','Hice 4000 pasos'],steps,historical],
  [['Sumame pasos','¿Cuántos?','4000 pasos'],steps,/total/i],
  [['Yesterday I walked','How many steps?','I walked 4000 steps'],steps,historical,'en'],
  [['Ayer entrené','¿Qué hiciste?','Corrí 30 minutos'],workout,/día|fecha/i],
  [['Yesterday I trained','Which activity?','I ran for 30 minutes'],workout,/day|date/i,'en'],
  [[full,question,'Hoy tomé 500 ml'],water,total],
  [[full,question,'Perdón, era hoy','¿Cuánto?','Bebí 500 ml'],water,total],
  [[yesterday,question,'Perdón, era hoy'],water,/ml|agua|cantidad|consumo/i],
  [[yesterday,question,'Hoy tomé otros 500 ml'],water],
  [[full,question,'Hoy tomé otros 500 ml'],water],
  [[full,question,'Sumá 500 ml de agua'],water],
  [[yesterday,question,'Perdón, era hoy','¿Cuánto?','Tomé 500 ml'],water],
  [[yesterday,question,'Hoy peso 80 kg'],weight],
  [[full,question,'Olvidate de lo anterior.','Entendido.','Tomé 500 ml'],water],
  [[full,question,'Cambio de tema, me pesé hoy: 80 kg'],weight],
  [[yesterday,question,'Hoy hice 4000 pasos'],steps],
  [[yesterday,question,'Corrí 30 minutos'],workout],
  [['Ayer entrené','¿Qué hiciste?','Hoy corrí 30 minutos'],workout],
  [[full,question,'500 ml','Registro cancelado.','Tomé 500 ml'],water],
  [['Update my water total','How much?','Forget that','Okay.','I drank 500 ml'],water,undefined,'en'],
  [['Add some steps','How many?','My final total is 4000 steps'],steps,undefined,'en'],
  [['I drank water yesterday','How much?','I drank another 500 ml today'],water,undefined,'en'],
  [[yesterday,question,'Lo de ayer','¿Cuántos ml?','500 ml'],water,historical],
  [['Ayer tomé agua','¿Cuánto?','Tomé 500 ml','¿Querés anotarlo?','Sí'],water,/registr|dato|valor|hoy|no recibí una propuesta válida/i],
];
for (const [i,[lines,a,blocked,lang]] of cases.entries()) {
  test('IA.1A.1 · scope '+(i+1)+' · '+lines.at(-1),async t=>{
    for (const r of await transport(t)(lines,[a],lang)) {
      assert.deepEqual(r.actions,blocked?[]:[a],lines.join(' → '));
      assert.match(r.reply,blocked||/confirm/i);
    }
  });
}
test('IA.1A.1 · an unresolved request cannot be closed by an empty caption',async t=>{
  const ask=transport(t);
  for (const [prior,pattern] of [[yesterday,historical],[full,total]]) {
    for (const r of await ask([prior,question,'Tomé 500 ml'],[])) {
      assert.deepEqual(r.actions,[]);
      assert.match(r.reply,pattern);
    }
  }
});

test('IA.1A.1 · preserve informative and historical replies with measurements',async t=>{
  const ask=transport(t);
  for (const [text,explanation,lang] of [
    ['Explicame cómo cuentan los 4000 pasos','Los pasos registrados ayudan a estimar el gasto.','es'],
    ['¿Para qué sirven 4000 pasos?','Caminar suma actividad a tu día.','es'],
    ['What does 4000 steps mean?','It measures walking activity.','en'],
    ['How do I log 4,000 steps?','Open Home and select Habits.','en'],
  ]) {
    for (const result of await ask([text],[],lang,explanation)) assert.equal(result.reply,explanation,text);
  }
  const day='2026-12-22';
  const context=buildCoachContext({sex:'Femenino',age:30,height:165,weight:65,goal:'Mantenimiento',activity:'Activo',
    records:{[day]:{dateStr:day,meals:[],workouts:[],water:1500,steps:4000}}},today);
  const [server,client]=await ask(['¿Cuántos pasos di ayer?'],[],'es',simulated,{calls:0,context});
  assert.equal(server.reply,'4000 pasos.');
  assert.equal(client.reply,server.reply);
});

for (const [lines,lang='es'] of [
  [['Registrá mis pasos','¿Cuántos?','4000']],
  [['Hoy me pesé','¿Cuánto?','80']],
  [['Tomé agua','¿Cuánta?','Un vaso']],
  [['Please put in my steps','How many?','4000'],'en'],
  [['Quiero actualizar los pasos de hoy']],
]) test('IA.1A.1 · a clarification is not a receipt · '+lines.join(' → '),async t=>{
  const untrusted=lang==='en'?'Your entry is safely in the books!':'¡Perfecto! El registro ya forma parte de tu diario.';
  for (const r of await transport(t)(lines,[],lang,untrusted)) {
    assert.deepEqual(r.actions,[]);
    assert.notEqual(r.reply,untrusted);
  }
});

test('IA.1A.1 · explicit change of subject does not inherit a historical date',async t=>{
  const ask=transport(t);
  for (const q of ['¿Qué tal comí ayer?','¿Qué peso tenía ayer?','Ayer comí una pera','What did I eat yesterday?']) {
    for (const r of await ask([q,'…','Tomé 500 ml'],[water])) assert.deepEqual(r.actions,[water],q);
    for (const r of await ask([q,'…','Hice 4000 pasos'],[steps])) assert.deepEqual(r.actions,[steps],q);
  }
});

test('IA.1A.1 · declaring a personal measurement works with a structured intent',async t=>{
  const ask=transport(t);
  for (const q of ['Hoy me pesé: 80 kg','Me pesé hoy: 80 kg','Me pesé hoy y estoy en 80 kg',
    'Mi peso actual es de 80 kg','Today I weighed myself: 80 kg','I weighed myself today: 80 kg']) {
    for (const r of await ask([q],[weight],'es',simulated,{extra:{interpretation:{primary:'record'}}})) {
      assert.deepEqual(r.actions,[weight],q);
      assert.match(r.reply,/confirm/i);
    }
  }
});

test('IA.1A.1 · dropping a pending record needs neither a provider nor a memory change',async t=>{
  const [server,client]=await transport(t)([yesterday,question,'Olvidate de lo anterior.'],[water],'es',simulated,{calls:0});
  assert.deepEqual(server.actions,[]);
  assert.match(server.reply,/dejo de lado/);
  assert.equal(client.reply,server.reply);
});

for (const prior of [yesterday, full]) {
  for (const cancel of ['Cancelar', 'No lo guardes', 'Mejor cancelalo', 'Mejor, cancélalo.', 'Cancelá', 'Cancelalo']) {
    test('IA.1A.2 · '+prior+' → '+cancel+' → fresh water entry', async t => {
      const ask = transport(t);
      const lines = [prior, question, cancel];
      const [server, client, legacy] = await ask(lines, [water], 'es', simulated, { calls: 0 });
      assert.match(server.reply, /dejo de lado/);
      assert.equal(client.reply, server.reply);
      for (const result of [server, client, legacy]) assert.deepEqual(result.actions, []);

      const next = [...lines, client.reply, 'Tomé 500 ml de agua'];
      for (const result of await ask(next, [water])) {
        assert.deepEqual(result.actions, [water]);
        assert.match(result.reply, /confirm/i);
      }
    });
  }
}

test('IA.1A.2 · questions, negations and goal changes do not cancel a record', () => {
  for (const text of ['¿Cancelar?', 'No canceles', 'No lo guardes todavía', 'Cancelar mi objetivo de entrenamiento']) {
    assert.ok(!recordContext(chat([yesterday, question, text]), today).cancelled, text);
  }
});

test('IA.1A.1 · a corrected day is not the duration of a new workout',async t=>{
  for (const r of await transport(t)(['Ayer entrené 30 minutos','¿Qué día?','Perdón, era hoy.'],[workout])) {
    assert.deepEqual(r.actions,[]);
    assert.match(r.reply,/ejercicio.*cantidades/);
  }
});

test('IA.1A.1 · walking for a duration still belongs to the requested day',async t=>{
  const walk=action('add_workout',{...workout.payload,activity:'Caminata'});
  for (const r of await transport(t)(['Ayer caminé','¿Cuánto?','Fue una caminata de 30 min'],[walk])) {
    assert.deepEqual(r.actions,[]);
    assert.match(r.reply,/día|fecha/);
  }
});

test('IA.1A.1 · cancellation never becomes a new workout',async t=>{
  const ask=transport(t);
  for (const lines of [['Olvidate de lo anterior.'],['Merendé una manzana','¿Querés registrarla?','Olvidate de lo anterior.'],['Forget that.']])
    for (const r of await ask(lines,[workout])) assert.deepEqual(r.actions,[]);
});

for (const [q,language,report] of [
  ['Empecé una caminata','es',true],
  ['Caminé un montón','es',true],
  ['I walked a lot','en',true],
  ['I started a workout','en',true],
  ['How do I log my steps?','en',false],
  ['¿Cuántos pasos di ayer?','es',false],
]) test('IA.1A.1 · prose about the journal cannot certify an entry · '+q, async t=>{
  const ask=transport(t);
  const claim=language==='es'?'¡Perfecto! El registro ya forma parte de tu diario.':'Your entry is safely in the books!';
  for (const reply of report?[claim,'✅']: [claim]) {
    for (const r of await ask([q],[],language,reply)) {
      assert.deepEqual(r.actions,[]);
      assert.notEqual(r.reply,reply);
    }
  }
});

test('IA.1A.1 · journal guidance and historical descriptions remain readable',async t=>{
  const ask=transport(t);
  for (const [q,language,reply] of [
    ['How do I log my steps?','en','You can review an entry in your diary before changing it.'],
    ['¿Cómo puedo registrar mis pasos?','es','Podés consultar el registro en tu diario y editarlo desde Hábitos.'],
    ['¿Cuántos pasos di ayer?','es','Ayer no hay datos de pasos en tu diario.'],
  ]) for (const r of await ask([q],[],language,reply)) assert.equal(r.reply,reply);
});
