import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewPortions, priorServing } from '../src/utils/mealPortions.ts';
import { batchIssue } from '../src/lib/coachActions.ts';
import { hasPhotoQuantity, contradictoryPortion } from '../server/photoEvidence.ts';

const valid=(text,details,name='Cereal',nutrition)=>reviewPortions(text,[{name,details,nutrition}]).status==='supported';
function expectOnly(text, name, unit, value, ...wrong) {
  if (value!==null) assert.ok(valid(text,value+' '+unit,name),text+' → '+value+unit);
  for(const n of wrong) if(n!==value) assert.ok(!valid(text,n+' '+unit,name),text+' ≠ '+n+unit);
  assert.ok(!valid(text,'',name),text+' needs explicit quantity in the destination');
}

test('IA.2A.3C.2 · a share of the whole is invariant under changes of diner, order or the other intake',()=>{
  for(const [food,enFood,unit] of [['arroz','rice','g'],['sopa','soup','ml'],['cereal','cereal','g']])
    for(const total of [360,600]) for(const other of [40,75,105])
      for(const [es,en,f] of [['la mitad','half',.5],['el 25 %','25%',.25],['un tercio','one third',1/3]])
        for(const [actor,subject] of [['Mi primo','My cousin'],['Mi hermana','My sister']]) {
          for(const [a,b,c] of [
            ['Compartimos '+total+' '+unit+' de '+food, actor+' comió '+other+' '+unit, 'Yo comí '+es+' del total'],
            ['We shared '+total+' '+unit+' of '+enFood, subject+' ate '+other+' '+unit, 'I ate '+en+' of the total'],
          ]) for(const parts of [[a,b,c],[b,a,c],[a,c,b]]) {
            expectOnly(parts.join('. '),food,unit,total*f,other*f,total,other);
          }
        }
});

test('IA.2A.3C.2 · remaining, somebody else’s intake and personal serving select distinct operands',()=>{
  for (const [total,used] of [[380,120],[740,280],[1000,420]]) {
    const rest=total-used;
    const meal='Compartimos '+total+' g de arroz. Mi compañero comió '+used+' g. ';
    const dish='We split '+total+' g of rice. My friend ate '+used+' g. ';
    for(const text of [meal+'Comí la mitad de lo que quedó.',dish+'I ate half of the rest.'])
      expectOnly(text,'Rice','g',rest/2,used/2,total/2);
    for(const text of [meal+'Comí la mitad de lo que comió él.',dish+'I ate half of what he ate.'])
      expectOnly(text,'Rice','g',used/2,rest/2,total/2);
    for(const text of [
      'Había '+total+' g de arroz. Me serví '+used+' g. Comí la mitad de mi porción.',
      'There were '+total+' g of rice. I was served '+used+' g. I ate half of my portion.',
    ]) expectOnly(text,'Rice','g',used/2,total/2,rest/2);
  }
  expectOnly('My partner ate 160 g of cereal. I ate half of what she ate.','Cereal','g',80,160);
  expectOnly('Mi amiga comió 80 g de arroz. Comí el 25 % de lo que comió ella.','Rice','g',20,80);
});

test('IA.2A.3C.2 · a subtraction needs positive self intake plus compatible and sufficient evidence',()=>{
  for(const [total,kept] of [[260,85],[420,155],[650,315]]) {
    const rest=total-kept;
    for (const verb of ['guardé','tiré','descarté','reservé']) {
      const es='Me serví '+total+' g de cereal y '+verb+' '+kept+' g.';
      expectOnly(es,'Cereal','g',null,total,rest,kept);
      expectOnly(es+' Mi amigo comió el resto.','Cereal','g',null,rest,kept);
      expectOnly(es+' Yo comí el resto.','Cereal','g',rest,total,kept);
    }
    const en='I served myself '+total+' g of cereal and saved '+kept+' g.';
    expectOnly(en+' My brother ate the rest.','Cereal','g',null,total,rest,kept);
    expectOnly(en+' I ate the rest.','Cereal','g',rest,total,kept);
  }
  expectOnly('I served myself 0.75 l of soup. I saved 15 cl and drank the rest.','Soup','ml',600,750,150);
  expectOnly('Me serví 0,6 kg de arroz y guardé 100 g. Me comí el resto.','Rice','g',500,600,100);
});

test('IA.2A.3C.2 · missing operands and uncertainty cannot be resolved by the proposal or a photo',()=>{
  for(const text of [
    'Compartimos 300 g de cereal. Mi hermana comió 100 g. Yo comí la mitad.',
    'Me serví 300 g de cereal y guardé 120 ml. Yo comí el resto.',
    'Me serví 300 g de cereal y guardé 120 g de arroz. Yo comí el resto.',
    'Me serví 300 g de cereal y guardé 420 g. Yo comí el resto.',
    'Me serví 300 g de cereal y guardé 120 g. No comí el resto.',
    'Me serví 300 g de cereal. Mi amigo comió el resto.',
    'I ate half of what my friend ate.',
    'I made 300 g of cereal. I ate half of my serving.',
    'My cousin ate 120 g of cereal. I ate half of the total.',
    'We shared 300 g of cereal. She had 120 g. I ate about half of the total.',
    'I served myself 300 g of cereal, saved 120 g, and might have eaten the rest.',
  ]) {
    for (const n of [60,100,120,150,180,300]) {
      const result={description:'Cereal '+n+' g',quantityEvidence:'visible',assumptions:[]};
      assert.ok(!hasPhotoQuantity(result,text,'estimate'),text);
      assert.ok(contradictoryPortion(result,text,'estimate'),text);
    }
    assert.equal(priorServing(text,'When was it?', '12:30'),undefined,text);
  }
});

test('IA.2A.3C.2 · validate personal nutrition against the original total even when the named base is smaller',()=>{
  const text='Compartimos 300 g de cereal. El total tenía 1200 kcal. Mi hermana comió 100 g. Yo comí la mitad de lo que quedó.';
  const nutrients={calories:400,proteinG:10,carbsG:72,fatG:8};
  assert.ok(valid(text,'100 g','Cereal',nutrients));
  for(const [key,value] of Object.entries({calories:600,proteinG:60,carbsG:25,fatG:40}))
    assert.ok(!valid(text,'100 g','Cereal',{...nutrients,[key]:value}));
  const day='2026-12-24';
  const action={type:'add_meal',estimated:true,payload:{...nutrients,dateStr:day,time:'12:30',details:'100 g',name:'Cereal'}};
  assert.equal(batchIssue([action],text,day),undefined);
  assert.ok(batchIssue([action],text+' No lo anotes.',day));
  assert.ok(batchIssue([action],text+' Ayer a las 12:30.',day));
});


test('IA.2A.3C.2 · the referenced person and dish must match and no deduction can go missing',()=>{
  for (const s of [
    'Compartimos 300 g de cereal. Ana comió 100 g. Yo comí la mitad de lo que comió María.',
    'We shared 300 g of cereal. My brother ate 100 g. I ate half of what Bob ate.',
    'Me serví 300 g de cereal. Guardé 100 g. Comí el resto de la sopa.',
    'Compartimos 300 g de cereal. Mi hermana comió 100 g. Yo comí la mitad del total de arroz.',
    'I served myself 300 g of cereal and saved 100 g. She ate part of it and I ate the rest.',
    'Me serví 300 g de cereal y guardé 100 g. Yo comí el resto. Al final no lo comí.',
    'We split 300 g of cereal. My sister ate 100 g. I ate the rest of her portion.',
    'Me serví 300 g de cereal. Mi hermana comió 100 g en otro plato. Comí el resto.',
    'Me serví 300 g de cereal y reservé la mitad.',
    'Me serví 300 g de cereal y guardé la mitad. Mi amigo comió el resto.',
  ]) expectOnly(s,'Cereal','g',null,50,100,150,200,300);
  expectOnly('Me serví 300 g de cereal, tiré un tercio y comí el resto.','Cereal','g',200,100,300);
  expectOnly('Mi amiga Ana comió 100 g de cereal. Comí la mitad de lo que comió Ana.','Cereal','g',50,100);
});

test('IA.2A.3C.2 · distinguish planned or stored amounts, completed events and the object of a verb',()=>{
  for (const s of ['Voy a comer','I will eat','I plan to eat','Mañana comeré','Acabo de guardar','Acabo de cocinar','Acabo de tirar']) {
    const source=s+' 160 g de cereal.';
    assert.ok(!valid(source,'160 g'),s);
    assert.ok(!hasPhotoQuantity({description:'Cereal 160 g',quantityEvidence:'visible'},source,'estimate'));
  }
  for (const actor of ['Mi papá','Mi primo','Mi vecino'])
    expectOnly('Compartimos 240 g de pasta. '+actor+' comió 40 g. Comí la mitad del total original.','Pasta','g',120,20,240);
  for (const text of [
    'De los 450 g de arroz me serví 120 g. He comido la mitad de mi porción.',
    'Of the 450 g of rice, I served myself 120 g. I have eaten half of my portion.',
  ]) expectOnly(text,'Rice','g',60,225,120);
});

test('IA.2A.3C.2 · an earlier plan or denial cannot replace a subsequent explicit intake',()=>{
  for(const text of [
    'I was going to eat 200 g of rice. Instead I ate 85 g of rice.',
    'No comí 200 g de arroz sino 85 g.',
    'Comí 85 g de arroz. No tomé leche.',
  ]) {
    assert.ok(valid(text,'85 g','Rice'),text);
    assert.ok(!valid(text,'200 g','Rice'),text);
  }
});
