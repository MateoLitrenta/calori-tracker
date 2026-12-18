import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ageOn, centimeters, inches, kilos, newDraft, pathFor, pounds, ready, summarize,
  updateAnswers, validated, weightGoal, writeDraft,
} from '../src/lib/onbDraft.ts';
import { calculateDailyCalorieTarget, calculateDailyExpenditure } from '../src/utils/helpers.ts';

const answers = {
  name: 'Ana', sex: 'Femenino', birth: '1996-02-29', height: 165, weight: 72.4,
  goal: 'lose', target: 68, activity: 'light', frequency: 'few', sports: ['gym', 'running'],
  diet: 'vegetarian', extras: [], barriers: ['time'], pace: 'steady', coach: ['food'],
  reminders: false, consent: true,
};
const draft = patch => ({ ...newDraft(), step: 'email', answers: { ...answers, ...patch } });

test('ONB.1 · changing goal and frequency drops stale answers and preserves unrelated ones', () => {
  const original = pathFor(answers);
  assert.equal(original[original.indexOf('weight') + 1], 'target');
  assert.equal(original[original.indexOf('frequency') + 1], 'sports');
  const gain = updateAnswers(answers, { goal: 'gain' });
  assert.ok(weightGoal(gain));
  assert.equal(gain.target, undefined);
  assert.equal(answers.target, 68);
  assert.equal(validated({ ...draft(), answers: gain }), null);
  for (const goal of ['maintain', 'habits']) {
    const reduced = updateAnswers(answers, { goal, frequency: 'none' });
    assert.deepEqual(pathFor(reduced), original.filter(step => !['target','sports'].includes(step)));
    assert.deepEqual(reduced.sports, ['none']);
    assert.equal(reduced.target, undefined);
    assert.deepEqual(reduced.coach, answers.coach);
    assert.deepEqual(validated({ ...draft(), answers: reduced }), reduced);
    const again = updateAnswers(reduced, { frequency: 'regular' });
    assert.deepEqual(again.sports, []);
    assert.equal(ready('sports', again), false);
  }
});

test('ONB.1 · calendar birthdays use local civil dates, including leap days and the adult threshold', () => {
  assert.equal(ageOn('2008-02-29', '2026-02-28'), 17);
  assert.equal(ageOn('2008-02-29', '2026-03-01'), 18);
  assert.equal(ageOn('2008-03-01', '2026-03-01'), 18);
  for (const birth of ['2026-03-02','2001-02-29','2000-04-31','2000-00-01','1998-1-4','',null,['1990-01-01']])
    assert.equal(ageOn(birth, '2026-03-01'), null);
  const year = new Date().getFullYear();
  for (const age of [17,18,120,121]) {
    const birth = (year-age)+'-01-01';
    const accepted = age===18 || age===120;
    assert.equal(ready('birth', { birth }), accepted);
    assert.equal(!!validated(draft({ birth })), accepted);
  }
});

test('ONB.1 · imperial measurements map back to metric values at the stored precision', () => {
  assert.equal(centimeters(5, 10), 178);
  assert.equal(inches(178), 70);
  assert.equal(pounds(70), 154.3);
  assert.equal(kilos(150), 68);
  for (let n=250; n<=3000; n++) assert.equal(kilos(pounds(n/10)), n/10);
  for (let cm=90; cm<=240; cm++) {
    const total = inches(cm);
    assert.ok(Math.abs(cm-centimeters(Math.floor(total/12), total%12)) <= 1);
  }
});

test('ONB.1 · UI requires complete, known answers and an explicit reminder choice and consent', () => {
  for (const step of pathFor(answers)) assert.equal(ready(step, answers), true, step);
  assert.equal(ready('unexpected', answers), false);
  for (const [step, patch] of [
    ['personal',{name:'  '}], ['personal',{name:'A'.repeat(49)}], ['personal',{name:'<Ana>'}],
    ['personal',{name:'A\u007fn'}], ['personal',{sex:'other'}], ['goal',{goal:'other'}],
    ['birth',{birth:'2004-02-30'}], ['height',{height:89}], ['height',{height:172.3}],
    ['weight',{weight:24.9}], ['weight',{weight:300.1}], ['weight',{weight:60.01}],
    ['weight',{weight:NaN}], ['activity',{activity:'unknown'}], ['frequency',{frequency:'daily'}],
    ['sports',{sports:['none','gym']}], ['sports',{sports:[]}], ['diet',{extras:['plant','plant']}],
    ['diet',{diet:'unknown'}], ['barriers',{barriers:[]}], ['pace',{pace:''}],
    ['coach',{coach:['unknown']}], ['reminders',{reminders:undefined}], ['account',{consent:false}],
    ['email',{consent:'yes'}],
  ]) {
    assert.equal(ready(step,{...answers,...patch}), false, step);
    assert.equal(validated(draft(patch)), null, step);
  }
  assert.equal(validated(draft({name:' Ana ',reminders:true})).name, 'Ana');
});

test('ONB.1 · target is required only for loss or gain and must agree with current weight', () => {
  for (const goal of ['gain','lose']) {
    const valid = goal==='gain' ? 73 : 72;
    assert.equal(validated(draft({goal,target:valid})).target,valid);
    for (const target of [undefined,0,24.9,301,answers.weight,valid+0.01,goal==='gain'?72:73]) {
      assert.equal(validated(draft({goal,target})), null);
    }
  }
  for (const goal of ['maintain','habits']) assert.equal(validated(draft({goal})), null);
  for (const sports of [undefined,['gym'],['none','gym'],{0:'none',length:1}])
    assert.equal(validated(draft({frequency:'none',sports})), null);
});

test('ONB.1 · preview matches the existing daily engine without target-weight or workout substitution', () => {
  for (const [goal,mode] of Object.entries({lose:'Déficit',gain:'Superávit',maintain:'Mantenimiento',habits:'Mantenimiento'})) {
    for (const [activity,level] of Object.entries({low:'Sedentario',light:'Moderado',moderate:'Activo',high:'Activo'})) {
      const input = validated(draft({ goal,activity,target:goal==='lose'?68:goal==='gain'?80:undefined }));
      const result = summarize(input);
      const expected = { id:'preview', name:'Ana', age:ageOn(answers.birth), sex:'Femenino',
        height:165, weight:72.4, activity:level, goal:mode, records:{} };
      assert.deepEqual(result.profile, expected);
      assert.equal(result.expenditure, calculateDailyExpenditure(expected));
      assert.equal(result.target, calculateDailyCalorieTarget(expected));
    }
  }
});

test('ONB.1 · registration tickets expire after 48h and never carry credentials or client-selected access', async () => {
  const before = Date.now();
  const fresh = newDraft();
  const ttl = 48 * 60 * 60 * 1000;
  assert.ok(fresh.expires >= before+ttl && fresh.expires <= Date.now()+ttl);
  assert.notEqual(fresh.nonce, newDraft().nonce);
  assert.equal(validated(fresh), null);
  assert.deepEqual(validated({...draft(),step:'confirm',bound:true}), answers);
  assert.equal(validated(null), null);
  for (const invalid of [
    {expires:before}, {expires:NaN}, {expires:before+ttl*2}, {nonce:'invalid'}, {nonce:'00000000-0000-0000-0000-000000000000'},
    {step:'checkout'}, {bound:'yes'}, {password:'synthetic'}, {answers:null},
    {answers:{...answers,owner:'other'}}, {answers:{...answers,plan:'Ultra'}},
  ]) {
    const value = {...draft(),...invalid};
    assert.equal(validated(value), null);
    await assert.rejects(writeDraft(value), /Invalid or expired draft/);
  }
});
