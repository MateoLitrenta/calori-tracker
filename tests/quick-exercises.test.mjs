import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';
import { installInt1 } from './helpers/int1-schema.mjs';
import { exerciseTemplate, recentExercises, exerciseKey } from '../src/lib/quickExercises.ts';

const template = exerciseTemplate({activity:'Fútbol 8',calories:0,duration:60,
  workoutMeta:{source:'external',intensity:'high',category:'Fútbol'}});
test('quick exercises · zero, unknown, identity, chronology and private fields', () => {
  const old = {activity:'Remo',id:'old',time:'10:00',details:'private',includedSteps:700};
  const rows = recentExercises({'2026-06-01':{workouts:[old]},'2026-06-02':{workouts:[old,{...old,time:'11:00',calories:0}]},
    '2026-06-03':{workouts:[{activity:'future'}]}},'2026-06-02');
  assert.equal(rows.length,2);
  assert.equal(rows[0].template.calories,0);
  assert.equal(rows[1].date,'2026-06-02');
  assert.deepEqual(rows[1].template,{activity:'Remo',calories:null,duration:null,distance:null,pace:null,
    meta:{source:null,category:null,intensity:null}});
  assert.notEqual(exerciseKey(rows[0].template),exerciseKey(rows[1].template));
});

const install = readFileSync(new URL('../supabase/proposals/ux2c/001_quick_exercises.sql',import.meta.url),'utf8');
test('quick exercises · additive installation, concurrent sessions, RLS, template independence and account deletion',
  {skip:postgresUnavailable},async t=>{
    const pg = await disposablePostgres(t);
    await installInt1(pg);
    pg.sql(readFileSync(new URL('../supabase/proposals/ux2b/001_favorites.sql',import.meta.url),'utf8'));
    const { sql } = pg;
    const a = randomUUID(), b = randomUUID(), log = randomUUID();
    sql("insert into auth.users(id,email) values ('"+a+"','a@example.test'),('"+b+"','b@example.test');"+
      "insert into profiles(id,user_id,name,age,gender,height_cm,weight_kg,goal,onboarding_completed) values ('"+a+"','"+a+"','Lab',30,'Masculino',170,70,'Mantenimiento',true);"+
      "insert into daily_logs(id,user_id,profile_id,date,steps) values ('"+log+"','"+a+"','"+a+"',current_date,10);"+
      "insert into workouts(id,user_id,daily_log_id,date,activity_name,duration_min,calories_burned) values(gen_random_uuid(),'"+a+"','"+log+"',current_date,'Fútbol 8',60,0);");
    sql(install);
    const prefix = id=>"set role authenticated; set request.jwt.claim.sub='"+id+"'; ";
    const query = (id,args='')=>prefix(id)+'select public.calori_workout_favorites_v1('+args+');';
    const read = (id,args)=>JSON.parse(sql(query(id,args)));
    const add = (rev,entry)=>rev+",null,'"+JSON.stringify(entry)+"'";
    assert.deepEqual(read(a),{revision:0,items:[]});
    assert.throws(()=>sql('set role anon; select public.calori_workout_favorites_v1()'),/42501/);
    assert.throws(()=>sql(prefix(b)+'select * from ux2c_private.favorites'),/42501/);
    assert.throws(()=>sql('set role authenticated; select public.calori_workout_favorites_v1()'),/28000/);
    for (const bad of [{owner:a},{photo_path:'a/x.jpg'},{calories:-1},{duration:0.1},{meta:{}},
      {meta:{...template.meta,intensity:'danger'}},{calories:null},{meta:{...template.meta,owner:a}}]) {
      assert.throws(()=>read(a,add(0,{...template,...bad})),/22023/);
    }
    const snapshot = ()=>JSON.parse(sql(prefix(a)+'select public.calori_record_snapshot_v1()'));
    const current = ()=>snapshot().records[0].workouts[0];
    assert.equal(current().workout_meta,null);
    const save = (workout, state=snapshot(), op=randomUUID())=>sql(prefix(a)+
      "select public.calori_save_daily_record_v1('"+op+"',current_date,"+state.records[0].version+",'"+state.generation+"','"+
      JSON.stringify({steps:10,weight:null,water_ml:0,meals:[],workouts:[workout]})+"');");
    const old = {id:current().id,activity_name:'Fútbol 8',duration_min:60,calories_burned:0};
    assert.throws(()=>save({...old,workout_meta:{}}),/23514/);
    const next = {...old,id:randomUUID(),workout_meta:template.meta};
    const op = randomUUID(), state = snapshot();
    save(next,state,op);
    save(next,state,op);
    assert.equal(snapshot().records[0].workouts.length,1);
    assert.deepEqual(current().workout_meta,template.meta);
    const {workout_meta,...legacy} = next;
    save(legacy);
    assert.deepEqual(current().workout_meta,workout_meta);
    save({...legacy,duration_min:50});
    assert.equal(current().workout_meta,null);
    const writers = [1,2].map(()=>pg.session(query(a,add(0,template))));
    for (const w of writers) w.child.stdin.end();
    const writes = await Promise.all(writers.map(w=>w.done));
    assert.equal(writes.filter(w=>w.code===0).length,1);
    assert.match(writes.find(w=>w.code!==0).err,/40001/);
    const {items:[{id}]} = read(a);
    assert.throws(()=>read(a,add(1,template)),/23505/);
    assert.equal(read(b).items.length,0);
    assert.throws(()=>read(b,"0,'"+id+"',null"),/40001/);
    assert.equal(sql("select calories_burned from workouts where user_id='"+a+"'"),'0');
    sql("delete from workouts where user_id='"+a+"'");
    sql(install);
    assert.deepEqual(read(a).items[0].template,template);
    const edited = {...template,calories:700};
    assert.deepEqual(read(a,"1,'"+id+"','"+JSON.stringify(edited)+"'").items[0].template,edited);
    assert.deepEqual(read(a,"2,'"+id+"',null"),{revision:3,items:[]});
    read(b,add(0,template));
    sql("delete from auth.users where id='"+b+"'");
    assert.equal(sql("select count(*) from ux2c_private.favorites"),'0');
    assert.equal(sql("select count(*) from ux2c_private.revisions where owner='"+b+"'"),'0');
  });
