import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import chat from '../api/ai/chat.ts';
import { hasPhotoQuantity, quantifiesMeal } from '../server/photoEvidence.ts';
import { commercialReferencePlans } from '../src/lib/commercialReferenceCatalog.ts';
import { testAccessToken, testUserId } from './fixtures/ai-auth-mock.mjs';

const today = new Date().toISOString().slice(0, 10);
// A synthetic 1 × 1 PNG. These tests exercise the contract, not image recognition.
const image = { kind: 'image', mimeType: 'image/png',
  data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4u2c1AASOAjWFuIbXAAAAAElFTkSuQmCC' };
const estimate = { description: 'Cereal', calories: 220, proteinG: 4, carbsG: 33, fatG: 8,
  estimated: true, assumptions: ['Cereal'], quantityEvidence: 'visible' };
const action = { type: 'add_meal', estimated: true, payload: {
  name: 'Cereal', dateStr: today, time: '12:30', type: 'Almuerzo', calories: 220, details: 'Cereal',
} };
const proposal = { reply: 'Cereal.', presentation: 'none', quantityEvidence: 'visible', actions: [action] };
const caption = { es: 'Anotá el cereal de la foto que almorcé hoy a las 12:30', en: 'Log the cereal in the photo I ate for lunch today at 12:30' };
const meal = (language, details = '') => ({ language, mode: 'estimate', estimateType: 'meal', text: 'Cereal', details });
const coach = (language, text = caption[language]) => ({ language, today, messages: [{ role: 'user', text }] });

// Exercise both entry points and their commercial settlements with in-memory responses only.
function sandbox(t) {
  const old = ['CALORI_COMMERCIAL_REQUIRE_SCHEMA', 'GEMINI_API_KEY'].map(key => [key, process.env[key]]);
  t.after(() => {
    for (const [key, value] of old) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, { CALORI_COMMERCIAL_REQUIRE_SCHEMA: 'true', GEMINI_API_KEY: 'synthetic' });
  let fixture, events, category, expectsImage;
  t.mock.method(console, 'info', line => { category = JSON.parse(line).category; });
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    if (url.pathname === '/auth/v1/user') return Response.json({ id: testUserId });
    if (url.hostname === 'generativelanguage.googleapis.com') {
      const { contents } = JSON.parse(init.body);
      const sent = contents.flatMap(turn => turn.parts).filter(part => part.inlineData);
      if (expectsImage ? sent.length !== 1 || sent[0].inlineData.data !== image.data : sent.length !== 0) events.push('missing or repeated image');
      events.push('provider');
      return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(fixture) }] } }] });
    }
    switch (url.pathname) {
      case '/rest/v1/rpc/get_commercial_entitlements':
        return Response.json({ ...commercialReferencePlans[2], enabled: true, prices: [], subscription: null });
      case '/rest/v1/rpc/reserve_ai_quota': return Response.json({ allowed: true, retry_after_seconds: 3600 });
      case '/rest/v1/rpc/reserve_commercial_ai':
        events.push('reserved');
        return Response.json({ outcome: 'reserved' });
      case '/rest/v1/rpc/settle_commercial_ai': {
        const outcome = JSON.parse(init.body).p_usable_result ? 'consumed' : 'released';
        events.push(outcome);
        return Response.json({ outcome });
      }
      default: events.push('unexpected'); throw Error('Unexpected request');
    }
  });
  return async (body, result, settlement) => {
    expectsImage = !Object.hasOwn(body,'attachment') || !!body.attachment;
    fixture = result;
    category = undefined;
    events = [];
    const response = await chat.fetch(new Request('http://localhost/api/ai/chat', {
      method: 'POST', headers: { Authorization: 'Bearer ' + testAccessToken, 'Idempotency-Key': randomUUID() },
      body: JSON.stringify({ attachment: image, ...body }),
    }));
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data));
    assert.deepEqual(events, ['reserved', 'provider', settlement], JSON.stringify({ result, data }));
    if (settlement === 'released') assert.equal(category, 'insufficient_quantity');
    return data;
  };
}

for (const language of ['es', 'en']) {
  const contradiction = language === 'es' ? 'Porción sin escala' : 'Portion without a scale';
  const question = language === 'es' ? /qué cantidad/ : /how much/;
  test('IA.2A.1 photo — contradictory visible evidence releases quota in both routes (' + language + ')', async t => {
    const ask = sandbox(t);
    for (const patch of [{ assumptions: ['Cereal', contradiction] }, { description: contradiction }]) {
      const out = await ask(meal(language), { ...estimate, ...patch }, 'released');
      assert.equal(out.status, 'insufficient_quantity');
      assert.match(out.reply, question);
      assert.equal(out.calories, undefined);
    }
    const invalid = { ...action, payload: { ...action.payload, details: contradiction } };
    for (const patch of [{ reply: contradiction }, { actions: [invalid] }, { actions: [action, invalid] },
      { reply: contradiction, actions: [invalid] }]) {
      const out = await ask(coach(language), { ...proposal, ...patch }, 'released');
      assert.deepEqual(out.actions, []);
      assert.match(out.reply, question);
    }
  });

  test('IA.2A.1 photo — valid scale, explicit amount, and no implicit write permission (' + language + ')', async t => {
    const ask = sandbox(t);
    assert.equal((await ask(meal(language), estimate, 'consumed')).calories, 220);
    assert.equal((await ask(coach(language), proposal, 'consumed')).actions.length, 1);
    const supplied = { quantityEvidence: 'supplied' };
    assert.equal((await ask(meal(language, '200 g'), { ...estimate, ...supplied, assumptions: [contradiction] }, 'consumed')).calories, 220);
    assert.equal((await ask(coach(language, caption[language] + ', 200 g'), { ...proposal, ...supplied }, 'consumed')).actions.length, 1);
    const photoOnly = coach(language, language === 'es' ? '📷 Foto de comida' : '📷 Meal photo');
    assert.deepEqual((await ask(photoOnly, proposal, 'consumed')).actions, []);
    assert.deepEqual((await ask(photoOnly, { ...proposal, reply: contradiction }, 'released')).actions, []);
  });
}

test('IA.2A.1 photo — absent, uncertain and ungrounded assertions release quota', async t => {
  const ask = sandbox(t);
  for (const quantityEvidence of [undefined, 'uncertain', 'supplied', 'unknown', null]) {
    const out = await ask(meal('es'), { ...estimate, quantityEvidence }, 'released');
    assert.equal(out.status, 'insufficient_quantity');
    assert.deepEqual((await ask(coach('es'), { ...proposal, quantityEvidence }, 'released')).actions, []);
  }
});

test('IA.2A.1 photo — keep legacy captions distinct from required estimate evidence', () => {
  for (const amount of ['Una milanesa', 'two eggs', '0,5 kg', '2 portions', '200g']) {
    assert.equal(hasPhotoQuantity({}, amount, 'chat'), true);
    assert.equal(hasPhotoQuantity({}, amount, 'estimate'), false);
    assert.equal(hasPhotoQuantity({ quantityEvidence: 'uncertain' }, amount, 'chat'), false);
  }
  for (const text of ['220 kcal', '12:30', '0 g', '-3 g', '0.0 kg']) {
    assert.equal(hasPhotoQuantity({ quantityEvidence: 'supplied' }, text, 'chat'), false);
  }
  for (const reply of ['SIN   ESCALA', 'Porción estándar', 'Foto recortada', 'No hay escala', 'Cropped', 'No scale', 'Standard portion', 'Cannot tell']) {
    assert.equal(hasPhotoQuantity({ ...proposal, reply }, '', 'chat'), false, reply);
  }
});

test('IA.2A.1 photo — contradictory language and explicit negations in both languages', async t => {
  const ask = sandbox(t);
  for (const [language, assumptions] of [
    ['es', ['No se ve la escala']], ['es', ['No se ve la porción completa']],
    ['en', ['Plate not fully visible']], ['en', ["I can't see the scale"]],
  ]) {
    assert.equal((await ask(meal(language), { ...estimate, assumptions }, 'released')).status, 'insufficient_quantity');
    const out = await ask(coach(language), { ...proposal, reply: assumptions[0] }, 'released');
    assert.deepEqual(out.actions, []);
  }
  for (const [language, reply] of [['en', 'Entire plate visible, not cropped.'], ['es', 'La foto no está recortada.']]) {
    assert.equal((await ask(coach(language), { ...proposal, reply }, 'consumed')).actions.length, 1);
  }
});

test('IA.2A.1 photo — body mass, denied weights and nutrient labels do not identify a serving', async t => {
  const ask = sandbox(t);
  const supplied = { ...estimate, quantityEvidence: 'supplied' };
  for (const [language, text] of [
    ['es', 'Peso 74,2 kg, no sé cuánto cereal había'],
    ['es', 'No eran 200 g, no sé el peso'],
    ['es', 'El frasco indica 20 g de proteína por porción, sin peso del plato'],
    ['en', 'I weigh 74.2 kg. I do not know the amount of cereal.'],
    ['en', 'It was not 200 g. I am unsure.'],
    ['en', '20 g of protein per serving'],
  ]) {
    assert.equal((await ask({ ...meal(language), text }, supplied, 'released')).status, 'insufficient_quantity');
    assert.equal(hasPhotoQuantity({ quantityEvidence: 'supplied' }, text, 'chat'), false);
  }
  for (const text of ['Peso 74,2 kg, comí 200 g', 'No eran 200 g sino 180 g', 'I weigh 74.2 kg, I ate 200 g']) {
    assert.equal(hasPhotoQuantity(supplied, text, 'estimate'), true, text);
  }
});

test('IA.2A.1 photo — keep supplied quantities from all six synthetic label captions', async t => {
  const ask = sandbox(t);
  for (const [language, unit] of [['es', '60 g'], ['es', '350 ml'], ['es', '15 g'], ['es', '240 g'], ['en', '225 g'], ['en', '75 g']]) {
    const text = language === 'es' ? 'Consumí ' + unit + ' de este producto. Usá el rótulo para calcular kcal y macros.'
      : 'I had ' + unit + ' of this product. Use the label to calculate kcal and macros.';
    const out = await ask({ ...meal(language), text }, { ...estimate, quantityEvidence: 'supplied' }, 'consumed');
    assert.equal(out.calories, 220);
  }
});

test('IA.2A.1 photo — an unsupported numeric reply releases the reservation even without actions', async t => {
  const ask = sandbox(t);
  for (const language of ['es', 'en']) {
    const body = coach(language, language === 'es' ? '📷 Foto de comida' : '📷 Meal photo');
    const analysis = { actions: [], presentation: 'none', quantityEvidence: 'uncertain' };
    const reply = language === 'es' ? 'Este alimento tiene 220 kcal en la foto sin escala.' : 'Protein: 20 g. I cannot see the scale.';
    const out = await ask(body, { ...analysis, reply }, 'released');
    assert.deepEqual(out.actions, []);
    assert.match(out.reply, language === 'es' ? /qué cantidad/ : /how much/);
    const description = language === 'es' ? 'Parece cereal. ¿Qué cantidad comiste?' : 'Looks like cereal. How much did you eat?';
    const descriptive = await ask(body, { ...analysis, reply: description }, 'released');
    assert.deepEqual(descriptive.actions, []);
    assert.equal(descriptive.reply, description);
  }
  for (const text of ['220 calorías', 'Calories: 220', 'Kcal 120', '20g de proteína', 'Proteínas: 20', 'Fat 5 g', 'Gramos: 200']) {
    assert.equal(quantifiesMeal(text), true, text);
  }
  for (const text of ['Parece cereal.', '¿A las 12:30?', 'No puedo estimar las calorías.', '2 ingredients visible.']) {
    assert.equal(quantifiesMeal(text), false, text);
  }
});

for (const language of ['es','en']) {
  const es = language === 'es';
  test('IA.2A.2A · distinguish intake, unrelated amounts and competing claims · ' + language, async t => {
    const ask = sandbox(t);
    const supplied = { ...estimate, quantityEvidence: 'supplied' };
    const invalid = es ? [
      'La caja de cereal pesa 430 g.', 'En el paquete dice 55 g por porción.',
      'Ración recomendada: 30 gramos.', 'Mi hija desayunó 65 g de cereal.',
      'Luz comió 25 g. Yo tomé 150 ml de agua.', 'Hoy estoy en 69,2 kg.',
      'El fabricante sugiere una porción de 45 g.', 'No fueron 45 g.',
      'Mi desayuno fueron 30 g o 60 g de cereal.', 'Peso neto 1,2 kg.',
      'Comí cereal y bebí 150 ml de leche. Desconozco cuánto cereal comí.',
      'La porción recomendada es 35 g y la caja trae 300 g.',
    ] : [
      'The carton contains 1.5 kg.', 'The suggested serving weighs 45 g.',
      'The back of the box lists 25 g.', 'My daughter had 2 cups of cereal.',
      'Chris ate 25 g. I drank 150 ml of water.', 'My weight is 70.5 kg.',
      'One recommended serving is 45 g.', "I didn't eat 45 grams.",
      'I had 30 g or 60 g of cereal.', 'Net weight: 36 oz.',
      'I ate cereal and drank 100 ml of milk. I am unsure how much cereal I ate.',
      'The serving size is 30 g and the box contains 500 g.',
    ];
    for (const text of invalid) {
      const out = await ask({ ...meal(language), text }, supplied, 'released');
      assert.equal(out.status, 'insufficient_quantity', text);
      assert.equal(out.calories, undefined);
      assert.equal(hasPhotoQuantity({ ...proposal, quantityEvidence: 'supplied' }, text, 'chat'), false, text);
    }
    for (const text of es ? [
      'La caja es de 500 g, pero yo comí 48 g de cereal.', 'No tomé café y desayuné 45 gramos de cereal.',
      'No sé la marca. Mi porción fue de **40** g.', 'Comí ½ taza de cereal.',
      'No fueron 30 g sino 45 g.', 'Mi hermano comió 75 g, yo comí 0,045 kg.',
      'Sin leche, almorcé 50 g de cereal.', 'Consumí 60\u202fg de este producto.',
    ] : [
      'The package says 200 g. I had 45 grams of cereal.', 'I had no tea and ate 54 g of cereal.',
      "I don't know the brand but I ate 43 grams.", 'I ate 1/2 cup of cereal.',
      'My friend ate 75 g, I ate 0.045 kg.', 'Without milk, I ate **50** g.',
      'I had 2 ounces of cereal.', 'No milk with my 30 g of cereal.',
    ]) {
      const out = await ask({ ...meal(language), text }, supplied, 'consumed');
      assert.equal(out.calories, 220, text);
      assert.equal(hasPhotoQuantity({ ...proposal, quantityEvidence: 'supplied' }, text, 'chat'), true, text);
    }
  });

  test('IA.2A.2A · require a defensible source on both photo routes · ' + language, async t => {
    const ask = sandbox(t);
    const invalid = es ? [
      'La foto no tiene escala.', 'Solo una parte del plato es visible.',
      'No distingo la cantidad de avena.', 'Falta una referencia clara de tamaño.',
      'El tamaño resulta imposible de verificar.', 'No se ve la porción entera.',
    ] : [
      'The photo has no scale.', 'I can’t see the whole plate.',
      'Only half the portion is visible.', 'There is no reliable size reference.',
      'The amount is unknown.', 'The serving isn’t fully visible.',
    ];
    for (const text of invalid) {
      const out = await ask(meal(language), { ...estimate, assumptions: [text] }, 'released');
      assert.equal(out.status, 'insufficient_quantity');
      const chat = await ask(coach(language), { ...proposal, reply: text }, 'released');
      assert.deepEqual(chat.actions, []);
      assert.doesNotMatch(chat.reply, /220/);
    }
    const spoon = es ? 'Se ve el plato entero y una cuchara estándar sirve de escala.'
      : 'I see the entire plate with a standard spoon for scale.';
    assert.equal((await ask(meal(language), { ...estimate, assumptions: [spoon] }, 'consumed')).calories, 220);
    assert.equal((await ask(coach(language), { ...proposal, reply: spoon }, 'consumed')).actions.length, 1);
    const explicit = es ? 'Comí 70 gramos de cereal' : 'I ate 70 grams of cereal';
    assert.equal((await ask(meal(language, explicit), { ...estimate, assumptions: [invalid[0]] }, 'consumed')).calories, 220);
  });

  test('IA.2A.2A · release unsupported text including formatted quantities and safe clarifications · ' + language, async t => {
    const ask = sandbox(t);
    const photo = coach(language, es ? '📷 Foto de comida' : '📷 Meal photo');
    const uncertain = { actions: [], presentation: 'none', quantityEvidence: 'uncertain' };
    for (const reply of es ? [
      'Calculé unas **220** kcal para el plato.', 'Aporte calórico estimado en 220.',
      'Veo una taza y media de cereal.', 'Aproximadamente 1½ tazas.',
      'La proteína rondaría los **12** gramos.', 'Calorías | **220**',
      '220&nbsp;kilocalorías.', 'El plato pesa 0,2 kg.', 'Unas 220kcal.',
    ] : [
      'About **220** kcal.', 'Probably 220 kilocalories.', 'I see one cup of cereal.',
      'The estimated protein content is 12.', 'Calories | [220](https://example.test/)',
      'About ½ cup.', 'The bowl weighs 200 g.', 'Energy — 920 kJ.',
    ]) {
      assert.equal(quantifiesMeal(reply), true, reply);
      const out = await ask(photo, { ...uncertain, reply }, 'released');
      assert.notEqual(out.reply, reply);
      assert.deepEqual(out.actions, []);
    }
    const reply = es ? 'No distingo la cantidad. ¿Cuánto comiste?' : 'I see a plate. How much did you eat?';
    assert.equal((await ask(photo, { ...uncertain, reply }, 'released')).reply, reply);
  });
}

test('IA.2A.2A · one explicit amount cannot validate two meals, a separate drink or the packaging', () => {
  const twoMeals = { ...proposal, quantityEvidence: 'supplied', actions: [
    action, { ...action, payload: { ...action.payload, name: 'Yogur' } },
  ] };
  assert.equal(hasPhotoQuantity(twoMeals, 'Comí 50 g de cereal y 130 g de yogur.', 'chat'), true);
  for (const caption of ['Comí 50 g de cereal.', 'Comí 50 g de cereal y 130 g de arroz.',
    'Comí 50 g de cereal y el envase de yogur declara 130 gramos.', '50 g, 130 g']) {
    assert.equal(hasPhotoQuantity(twoMeals, caption, 'chat'), false, caption);
  }
  const cereal = { ...estimate, quantityEvidence: 'supplied' };
  for (const text of ['Tomé agua 200 ml y comí cereal', 'I had milk 180 ml. Cereal unknown.',
    'Mi marido se comió una porción de 80 g', 'Today I’m 75 kg.', 'Bebí 120 ml. No sé cuánto cereal comí.',
    'La etiqueta detalla la ración recomendada: 60 g.', 'No recuerdo cuánto cereal comí. Era un plato.']) {
    assert.equal(hasPhotoQuantity(cereal, text, 'estimate'), false, text);
  }
  for (const text of ['Del paquete de 500 g comí 60 g', 'Comí 60 g de cereales',
    'No sé la marca, pero sí comí 52 g', 'Comí 50 g de cereal. No tomé la leche.']) {
    assert.equal(hasPhotoQuantity(cereal, text, 'estimate'), true, text);
  }
});

for (const language of ['es','en']) {
  const es = language === 'es';
  const input = caption[language]+(es ? '. Mi hija comió 80 g y yo comí 43 g de cereal.'
    : '. My daughter ate 80 g and I actually ate 43 g of cereal.');
  const patch = (details,extra={}) => ({...proposal,quantityEvidence:'supplied',
    actions:[{...action,payload:{...action.payload,details}}],...extra});

  test('IA.2A.3A · same portion checks for chat and estimator, with and without photos · '+language, async t=>{
    const ask = sandbox(t);
    for (const attachment of [image,undefined]) {
      const chat = {...coach(language,input),attachment};
      const form = {...meal(language,input),attachment};
      for (const claim of ['80 g','0.08 kg','43 ml']) {
        const out = await ask(chat,patch(claim),'released');
        assert.deepEqual(out.actions,[]);
        assert.equal((await ask(form,{...estimate,quantityEvidence:'supplied',assumptions:[claim]},'released')).status,'insufficient_quantity');
      }
      assert.equal((await ask(form,{...estimate,quantityEvidence:'supplied',assumptions:['0.043 kg']},'consumed')).calories,220);
      const ok = await ask(chat,patch('0.043 kg'),'consumed');
      assert.equal(ok.actions.length,1);
      assert.equal(ok.actions[0].payload.time,'12:30');
      assert.deepEqual((await ask(chat,patch('43 g',{reply:'80 g'}),'released')).actions,[]);
    }
  });

  test('IA.2A.3A · structured observations supplement the legacy photo contract · '+language, async t=>{
    const ask = sandbox(t);
    const observation = {foodIdentified:true,wholePortion:true,scale:'known_reference',confidence:'sufficient',
      reference:es?'Regla de 10 cm':'10 cm ruler'};
    for (const changes of [{scale:'none'},{confidence:'low'},{wholePortion:false},{foodIdentified:false},{reference:''}]) {
      const visualEvidence = {...observation,...changes};
      assert.equal((await ask(meal(language),{...estimate,visualEvidence},'released')).status,'insufficient_quantity');
      assert.deepEqual((await ask(coach(language),{...proposal,visualEvidence},'released')).actions,[]);
    }
    assert.equal((await ask(meal(language),{...estimate,visualEvidence:observation},'consumed')).calories,220);
    assert.equal((await ask(coach(language),{...proposal,visualEvidence:observation},'consumed')).actions.length,1);
  });

  test('IA.2A.3A · a short reply supplies only the missing amount and retains the time · '+language, async t=>{
    const ask = sandbox(t);
    const first = coach(language);
    const question = await ask(first,{...proposal,quantityEvidence:'uncertain'},'released');
    const next = {...first,attachment:undefined,messages:[...first.messages,{role:'bot',text:question.reply},{role:'user',text:'43 g'}]};
    const good = patch('43 g',{interpretation:{primary:'record'}});
    good.actions[0].payload.time='11:15';
    const continued = await ask(next,good,'consumed');
    assert.equal(continued.actions[0].payload.time,'12:30');
    const wrong = patch('80 g');
    assert.deepEqual((await ask(next,wrong,'released')).actions,[]);
    const unrelated = patch('43 g');
    unrelated.actions[0].payload.name='Arroz';
    assert.deepEqual((await ask(next,unrelated,'released')).actions,[]);
  });
}

test('IA.2A.3B · only an unambiguous intake clock can override a meal proposal', async t => {
  const ask = sandbox(t);
  const fixture = { ...proposal, quantityEvidence:'supplied', actions:[{
    ...action, payload:{...action.payload, details:'45 g of cereal', time:'06:50'},
  }] };
  const reply = await ask(coach('en','I prepared cereal today at 06:50. I ate 45 g at 08:40 today. Log my breakfast.'),fixture,'consumed');
  assert.equal(reply.actions.length,1);
  assert.equal(reply.actions[0].payload.time,'08:40');
  assert.equal(reply.actions[0].payload.dateStr,today);
});

test('IA.2A.3C · both routes settle the consumed portion once and expose no unverified action', async t => {
  const ask=sandbox(t);
  for (const attachment of [image,undefined]) {
    for (const [language,text] of [
      ['es','Comí la mitad de los 180 g de cereal. Anotá mi comida de hoy a las 12:30.'],
      ['en','I ate 50% of the 180 g of cereal. Log my meal today at 12:30.'],
    ]) {
      const chat={...coach(language,text),attachment};
      const form={...meal(language,text),attachment};
      const nutrition={calories:220,proteinG:4,carbsG:33,fatG:8};
      const good={...proposal,quantityEvidence:'supplied',
        actions:[{...action,payload:{...action.payload,...nutrition,details:'90 g'}}]};
      const result={...estimate,description:'Cereal 90 g',quantityEvidence:'supplied'};
      assert.equal((await ask(chat,good,'consumed')).actions[0].payload.details,'90 g');
      assert.equal((await ask(form,result,'consumed')).calories,220);
      for (const patch of [{details:'180 g'},{details:''},{details:'90 ml'},{calories:440},{carbsG:80}]) {
        const invalid={...good,actions:[{...action,payload:{...good.actions[0].payload,...patch}}]};
        const estimatePatch=patch.details===undefined?patch:{description:'Cereal '+patch.details};
        assert.deepEqual((await ask(chat,invalid,'released')).actions,[]);
        assert.equal((await ask(form,{...result,...estimatePatch},'released')).status,'insufficient_quantity');
      }
      const unsupported=await ask(chat,{...proposal,actions:[],reply:'180 g, 440 kcal.'},'released');
      assert.deepEqual(unsupported.actions,[]);
      assert.doesNotMatch(unsupported.reply,/180|440/);
    }
  }
});

test('IA.2A.3C · an explicit personal measurement resolves a prior partitive without importing the total', async t=>{
  const ask=sandbox(t);
  const first=coach('es','Anotá mi cereal de hoy a las 12:30. Comí parte de los 160 g de cereal.');
  const patch=details=>({...proposal,quantityEvidence:'supplied',actions:[{...action,payload:{...action.payload,details}}]});
  const question=await ask(first,patch('160 g'),'released');
  const next={...first,attachment:undefined,messages:[...first.messages,{role:'bot',text:question.reply},{role:'user',text:'70 g'}]};
  assert.deepEqual((await ask(next,patch('160 g'),'released')).actions,[]);
  const ok=await ask(next,patch('70 g'),'consumed');
  assert.equal(ok.actions[0].payload.details,'70 g');
  assert.equal(ok.actions[0].payload.time,'12:30');
});
