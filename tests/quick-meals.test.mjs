import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';
import { installInt1 } from './helpers/int1-schema.mjs';
import { templateOf, recentMeals, searchKey, scalePortion } from '../src/lib/quickMeals.ts';

const meal = { name: 'Arroz con pollo', type: 'Almuerzo', calories: 610, proteinG: 40, carbsG: 72, fatG: 18 };
const template = templateOf(meal);

test('quick meals · portions use stable nutrition including after a per-field correction', () => {
  let base = { template, amount: '1' };
  for (const [amount, kcal, p, c, f] of [['0.5',305,20,36,9], ['1',610,40,72,18],
    ['1.5',915,60,108,27], ['2',1220,80,144,36], ['1',610,40,72,18]]) {
    const result = scalePortion(base,amount);
    assert.deepEqual([result.scaled.calories,result.scaled.proteinG,result.scaled.carbsG,result.scaled.fatG],[kcal,p,c,f]);
    base = result.base;
  }
  const original = templateOf({ ...meal, name:'Pollo 200 g', proteinG: 20.3, fatG: 0, carbsG: undefined,
    calories: 611, estimatedMacros: ['proteinG'] });
  const half = scalePortion({ template:original, amount:'1' },'0.5');
  assert.equal(half.scaled.name, '½ × (Pollo 200 g)');
  assert.deepEqual(half.scaled.estimatedMacros,['proteinG']);
  assert.deepEqual(scalePortion(half.base,'1',half.scaled).scaled,original);
  const edited = scalePortion(half.base,'2',{ ...half.scaled, proteinG: 15, estimatedMacros: [] }).scaled;
  assert.deepEqual(edited,{...original,name:'2 × (Pollo 200 g)',calories:1222,proteinG:60,estimatedMacros:[]});
  assert.equal(edited.carbsG,null);
  assert.equal(edited.fatG,0);
  assert.equal(scalePortion({template:templateOf({...meal,calories:null}),amount:'1'},'2').scaled.calories,null);
});

test('quick meals · personal history, sorting, independent templates and safe thumbnail references', () => {
  const source = { ...meal, id:randomUUID(), details:'private', time:'10:05', owner:'another', photo_path:'me/a.jpg' };
  const raw = { '2026-06-02': { meals:[source,{...source,time:'11:00',proteinG:50,photo_path:'other/a.jpg'},
    {...source,time:'09:00',calories:700,photo_path:'me/../other/a.jpg'}] },
    '2026-06-01': { meals:[{...meal,time:'23:00'}] }, '2026-07-01': { meals:[{...meal,calories:330}] } };
  assert.deepEqual(templateOf(source),{...meal, estimatedMacros:[]});
  const rows = Array.from(recentMeals(raw,'me','2026-06-02').values());
  assert.equal(rows.length,3);
  assert.deepEqual(rows.map(r=>r.photo),[undefined,'me/a.jpg',undefined]);
  assert.deepEqual(rows.map(r=>r.template.proteinG),[50,40,40]);
  assert.equal(rows[1].date,'2026-06-02');
  assert.equal(searchKey(' CAFÉ '),'cafe');
  raw['2026-06-02'].meals.length = 0;
  assert.equal(rows[1].template.calories,610);
  assert.equal(recentMeals({},'other','2026-06-02').size,0);
});

const install = readFileSync(new URL('../supabase/proposals/ux2b/001_favorites.sql',import.meta.url),'utf8');
test('quick meals · additive installation, concurrent sessions, RLS, template independence and account deletion',
  {skip:postgresUnavailable},async t=>{
    const pg = await disposablePostgres(t);
    await installInt1(pg);
    const { sql } = pg;
    const a = randomUUID(), b = randomUUID(), log = randomUUID();
    sql("insert into auth.users(id,email) values ('"+a+"','a@example.test'),('"+b+"','b@example.test');"+
      "insert into profiles(id,user_id,name,age,gender,height_cm,weight_kg,goal,onboarding_completed) values ('"+a+"','"+a+"','Lab',30,'Masculino',170,70,'Mantenimiento',true);"+
      "insert into daily_logs(id,user_id,profile_id,date,steps) values ('"+log+"','"+a+"','"+a+"',current_date,10);"+
      "insert into meals(id,user_id,daily_log_id,date,description,meal_type,calories) values(gen_random_uuid(),'"+a+"','"+log+"',current_date,'Arroz','Almuerzo',610);");
    sql(install);
    const prefix = id=>"set role authenticated; set request.jwt.claim.sub='"+id+"'; ";
    const query = (id,args='')=>prefix(id)+'select public.calori_meal_favorites_v1('+args+');';
    const read = (id,args)=>JSON.parse(sql(query(id,args)));
    const add = (rev,entry)=>rev+",null,'"+JSON.stringify(entry)+"'";
    assert.deepEqual(read(a),{revision:0,items:[]});
    assert.throws(()=>sql('set role anon; select public.calori_meal_favorites_v1()'),/42501/);
    assert.throws(()=>sql(prefix(b)+'select * from ux2b_private.favorites'),/42501/);
    assert.throws(()=>sql('set role authenticated; select public.calori_meal_favorites_v1()'),/28000/);
    for (const bad of [{owner:a},{photo_path:'a/x.jpg'},{calories:-1},{type:'other'},{carbsG:0.01},
      {estimatedMacros:['invalid']},{proteinG:null,estimatedMacros:['proteinG']}]) {
      assert.throws(()=>read(a,add(0,{...template,...bad})),/22023/);
    }
    const writers = [1,2].map(()=>pg.session(query(a,add(0,template))));
    for (const w of writers) w.child.stdin.end();
    const writes = await Promise.all(writers.map(w=>w.done));
    assert.equal(writes.filter(w=>w.code===0).length,1);
    assert.match(writes.find(w=>w.code!==0).err,/40001/);
    const {items:[{id}]} = read(a);
    assert.throws(()=>read(a,add(1,template)),/23505/);
    assert.equal(read(b).items.length,0);
    assert.throws(()=>read(b,"0,'"+id+"',null"),/40001/);
    assert.equal(sql("select calories from meals where user_id='"+a+"'"),'610');
    sql("delete from meals where user_id='"+a+"'");
    sql(install);
    assert.deepEqual(read(a).items[0].template,template);
    const edited = {...template,calories:700};
    assert.deepEqual(read(a,"1,'"+id+"','"+JSON.stringify(edited)+"'").items[0].template,edited);
    assert.deepEqual(read(a,"2,'"+id+"',null"),{revision:3,items:[]});
    read(b,add(0,template));
    sql("delete from auth.users where id='"+b+"'");
    assert.equal(sql("select count(*) from ux2b_private.favorites"),'0');
    assert.equal(sql("select count(*) from ux2b_private.revisions where owner='"+b+"'"),'0');
  });
