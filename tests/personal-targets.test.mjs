import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';
import { buildChartStats } from '../src/utils/chartStats.ts';
import { aggregateEnergy, calculateDailyCalorieTarget } from '../src/utils/helpers.ts';
import { buildCoachContext } from '../src/utils/coachContext.ts';
import { coachFact } from '../server/coachFacts.ts';
import { evaluateCoachGoal } from '../src/utils/coachGoals.ts';
import { metricDates, macroWarning, parseTargets, periodMetrics, targetsOn } from '../src/utils/personalTargets.ts';

const today = '2026-01-02';
const first = '2026-01-01';
const user = { weight:70, height:170, age:30, goal:'Mantenimiento', sex:'Masculino', records:{} };
const base = { steps:400, water:800, workouts:[], meals:[] };

test('existing automatic accounts, edit, reset and validity by local day', () => {
  const history = [{version:3,day:today,values:{}},{version:2,day:first,values:{calories:1950}},
    {version:1,day:'2025-12-01',values:{calories:1850}}];
  const profile = {...user,targetHistory:history};
  assert.deepEqual(targetsOn(undefined,today),{});
  const switched = {...user,targetHistory:[{day:today,priorGoal:'Déficit',version:1,values:{}}]};
  assert.equal(calculateDailyCalorieTarget(switched,undefined,70,first),calculateDailyCalorieTarget(user)-400);
  assert.equal(calculateDailyCalorieTarget(switched,undefined,70,today),calculateDailyCalorieTarget(user));
  assert.equal(calculateDailyCalorieTarget(profile,undefined,70,today),calculateDailyCalorieTarget(user));
  assert.equal(calculateDailyCalorieTarget(profile,undefined,70,first),1950);
  assert.equal(calculateDailyCalorieTarget(profile,undefined,70,'2025-12-31'),1850);
  assert.deepEqual(targetsOn(history,'2025-01-01'),{});
  for (const bad of [{owner:'A'},{steps:1.2},{calories:0},{fatG:-2},{water:Infinity},{weight:99.99}])
    assert.equal(parseTargets(bad),undefined);
  assert.equal(macroWarning({proteinG:100,carbsG:200,fatG:60},1749),false);
  assert.equal(macroWarning({proteinG:100,carbsG:200,fatG:60},1800),true);
  assert.equal(macroWarning({proteinG:100},1800),false);
});

test('civil dates, local midnight, ISO weeks and bounded ranges', () => {
  assert.equal(metricDates(today,'week')[0],'2025-12-29');
  assert.equal(metricDates(today,'rolling')[0],'2025-12-27');
  assert.equal(metricDates(today,'previousMonth').length,31);
  assert.equal(metricDates('2024-03-01','previousMonth').length,29);
  assert.deepEqual(metricDates(today,'custom',first,'2026-02-01'),[first,today]);
  assert.deepEqual(metricDates(today,'custom','2025-02-29',today),[]);
  const instant = new Date('2026-01-01T02:15Z');
  for (const [timeZone,length] of [['America/Argentina/Buenos_Aires',31],['Europe/Madrid',1]])
    assert.equal(metricDates(instant.toLocaleDateString('sv-SE',{timeZone}),'month').length,length);
});

test('Home, Charts and Coach agree after zero, edits, missing intake, partial macros and deletion', () => {
  const records = {[first]:{...base,dateStr:first,weight:68},[today]:{...base,dateStr:today,weight:67,meals:[{calories:0}]}};
  const profile = {...user, records, targetHistory:[{day:first,version:1,values:{proteinG:90}}]};
  for (const amount of [0,1500,null]) {
    records[today].meals = amount === null ? [] : [{calories:amount}];
    const home = aggregateEnergy(records,[first,today],profile,today);
    const stats = buildChartStats(profile,'Mes',today).summary;
    const c = buildCoachContext(profile,today);
    const m = periodMetrics(c.historyDays,metricDates(today,'month'));
    assert.equal(home.averageBalance,stats.balance);
    assert.equal(m.averageCalories,amount);
    assert.equal(stats.consumed,m.averageCalories);
    assert.equal(stats.stepDays,2);
    assert.equal(m.averageWater,800);
    assert.equal(m.weightChange,-1);
  }
  records[today].meals = [{calories:90,proteinG:8},{calories:10}];
  const ctx = buildCoachContext(profile,today);
  assert.match(coachFact('¿Cuántas proteínas me faltan?', 'es',ctx,[],false),/incompletos/);
  const goal = {type:'workout_sessions',startDate:'2025-12-29',endDate:'2026-01-04',target:3,status:'active'};
  const progress = evaluateCoachGoal(goal,ctx.historyDays,today);
  assert.match(coachFact('How many workouts do I have left this week?', 'en',ctx,[progress],false),/Left to log 3/);
});

test('target RPC binds owner, rejects stale writers, survives reset and cascades deletion',
  {skip:postgresUnavailable, timeout:90000}, async t => {
    const {sql,session} = await disposablePostgres(t);
    const a = randomUUID(), b = randomUUID();
    const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
    sql('create role anon;create role authenticated;create role service_role bypassrls;');
    sql(read('tests/fixtures/staging-platform-contract.sql'));
    sql('create table public.profiles(user_id uuid references auth.users(id) on delete cascade,goal text)');
    sql(read('supabase/proposals/ia2b/001_personal_targets.sql'));
    sql("insert into auth.users values ('"+a+"'),('"+b+"')");
    const login = id => "set role authenticated;set request.jwt.claim.sub='"+id+"';";
    const write = (n,values) => "select public.calori_targets_v1("+n+",'"+JSON.stringify(values)+"','UTC',(now() at time zone 'UTC')::date);";
    const list = 'select public.calori_targets_v1();';
    assert.throws(()=>sql('set role anon;'+list));
    assert.throws(()=>sql('set role authenticated;'+list));
    assert.throws(()=>sql(login(a)+'select * from ia2b_private.target_history'));
    assert.equal(sql(login(a)+list),'[]');
    for(const bad of [{user_id:b},{steps:-1},{weight:80.99},{water:'50'},{fatG:0}])
      assert.throws(()=>sql(login(a)+write(0,bad)));
    assert.throws(()=>sql(login(a)+"select public.calori_targets_v1(0,'{}','UTC','2000-01-01')"));
    const writers = [100,150].map(proteinG=>session(login(a)+write(0,{proteinG})));
    for(const w of writers) w.child.stdin.end();
    const results = await Promise.all(writers.map(w=>w.done));
    assert.equal(results.filter(r=>r.code===0).length,1,JSON.stringify(results));
    assert.match(results.find(r=>r.code).err,/Refresh targets/);
    assert.equal(sql(login(b)+list),'[]');
    const rows = JSON.parse(sql(login(a)+write(1,{})));
    assert.equal(rows.length,2);
    assert.deepEqual(rows[0].values,{});
    assert.ok(rows[1].values.proteinG);
    sql(login(b)+write(0,{weight:70}));
    sql("insert into public.profiles values ('"+b+"','Mantenimiento');update public.profiles set goal='Superavit'");
    const modes = JSON.parse(sql(login(b)+list));
    assert.equal(modes[0].priorGoal,'Mantenimiento');
    assert.equal(modes[0].version,2);
    assert.equal(modes[0].values.weight,70);
    sql("delete from auth.users where id='"+a+"'");
    assert.equal(sql(login(a)+list),'[]');
    assert.equal(JSON.parse(sql(login(b)+list))[0].values.weight,70);
  });
