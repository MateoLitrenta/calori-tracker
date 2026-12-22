import assert from 'node:assert/strict';
import test from 'node:test';
import { categoryValue, editBase, preferenceSession, preferenceSnapshot } from '../src/lib/personalPreferences.ts';
import { orderCoachStarters } from '../src/utils/coachStarters.ts';

const initial = { diet:'vegetarian', extras:['quick'], frequency:'regular', sports:['gym','football'],
  pace:'steady', barriers:['time'], coach:['food'], reminders:false };
function server(patch = {}) {
  const keys = Object.keys(patch.overrides ?? {});
  const revision = patch.revision ?? keys.length;
  const categoryRevisions = Object.fromEntries(keys.map((k, i) => [k, revision - keys.length + i + 1]));
  return { owner:'A', revision, categoryRevisions, initial, overrides:{}, conflict:false, ...patch };
}
async function start(request) {
  const session = preferenceSession('A', request);
  const stop = session.subscribe(() => {});
  await session.snapshot().reload();
  return { state:session.snapshot, stop };
}

test('UX.4B · distinguishes a legacy account, a partial choice, a negative answer and explicit clears', () => {
  const read = patch => preferenceSnapshot('A',server(patch)).values;
  assert.deepEqual(read({initial:{}}), {});
  assert.deepEqual(read({initial:{}, overrides:{food:{extras:['budget']}}}), {extras:['budget']});
  assert.deepEqual(read({}), initial);
  assert.deepEqual(read({overrides:{food:{}, training:{frequency:'none'}, reminders:{}}}),
    {frequency:'none', pace:'steady', barriers:['time'], coach:['food']});
  assert.deepEqual(read({initial:{frequency:'none',sports:['none'],extras:[],reminders:false}}),
    {frequency:'none',reminders:false});
  assert.deepEqual(read({overrides:{food:{},training:{},pace:{},coach:{},reminders:{}}}), {});
  assert.deepEqual(categoryValue('training',{...initial,frequency:'none'}),{frequency:'none'});
  assert.deepEqual(categoryValue('training',initial),{frequency:'regular',sports:['gym','football']});
});

test('UX.4B · rejects cross-owner and malformed replies without exposing profile fields', () => {
  for (const patch of [{owner:'B'},{revision:-1},{revision:1.2},{initial:null},{overrides:null},
    {conflict:'false'},{overrides:{unknown:{}}},{overrides:{coach:{reminders:false}}},
    {overrides:{training:{frequency:'none',sports:['gym']}}},{overrides:{pace:{barriers:['food','food']}}},
    {overrides:{food:{diet:'secret'}}},{overrides:{reminders:{reminders:1}}}])
    assert.throws(()=>preferenceSnapshot('A',server(patch)));
  assert.deepEqual(preferenceSnapshot('A',server({initial:{...initial, weight:75,activity:'high',name:'N'}})).values, initial);
});

test('UX.4B · saves only a changed category and reranks only eligible Coach starters', async () => {
  const log=[];
  const {state}=await start(async (owner,c)=>{
    log.push({owner,...c});
    return c.op==='read'?server():server({revision:1,overrides:{coach:c.value}});
  });
  const prompts=['Pasos registrados','Revisar mi comida','Ver mi actividad'];
  const ordered=()=>orderCoachStarters(prompts,'training',state().values.coach);
  assert.equal(ordered()[0],prompts[1]);
  await state().save('training',{sports:['football','gym'],frequency:'regular'},0);
  assert.equal(log.length,1);
  assert.equal(await state().save('coach',{...initial, coach:['training']},0),'saved');
  assert.deepEqual(log[1],{op:'save',owner:'A',category:'coach',value:{coach:['training']},revision:0});
  assert.equal(ordered()[0],prompts[2]);
  assert.deepEqual(new Set(ordered()),new Set(prompts));
  assert.deepEqual(orderCoachStarters(prompts,'data_quality',state().values.coach),prompts);
  assert.deepEqual(state().values,{...initial,coach:['training']});
});

test('UX.4B · coalesces duplicate reads, blocks duplicate saves and ignores delayed reads', async () => {
  const delayed=Promise.withResolvers(), saving=Promise.withResolvers();
  let reads=0,writes=0;
  const {state}=await start(async (_,c)=>{
    if(c.op==='read')return ++reads===1?server():delayed.promise;
    writes++;return saving.promise;
  });
  const first=state().reload(),second=state().reload();
  await Promise.resolve();
  const pending=state().save('reminders',{reminders:true},0);
  assert.equal(await state().save('reminders',{reminders:true},0),'error');
  assert.deepEqual([reads,writes],[2,1]);
  saving.resolve(server({revision:1,overrides:{reminders:{reminders:true}}}));
  assert.equal(await pending,'saved');
  delayed.resolve(server());
  await Promise.all([first,second]);
  assert.equal(state().values.reminders,true);
  assert.equal(state().revision,1);
});

test('UX.4B · recovery after lost reply reuses the original revision even if reconnect already refreshed',async()=>{
  let snapshot=server(),attempts=0;
  const {state}=await start(async (_,c)=>{
    if(c.op==='read')return snapshot;
    assert.equal(c.revision,0);
    if(++attempts===1){snapshot=server({revision:1,overrides:{coach:{}}});throw Error('lost reply');}
    return snapshot;
  });
  assert.equal(await state().save('coach',{},0),'error');
  assert.deepEqual(state().values.coach,['food']);
  await state().reload();
  assert.equal(await state().save('coach',{},0),'saved');
  assert.equal(state().values.coach,undefined);
  assert.equal(state().revision,1);
});

test('UX.4B · retains the last confirmed state on a failed read or an unproven write',async()=>{
  let reply=null;
  const {state}=await start(async()=>reply);
  assert.equal(state().status,'error');
  reply=server();await state().reload();
  for(reply of [server(),server({revision:1}),server({owner:'B'}),server({revision:1,overrides:{coach:{coach:['training']}}}),null]){
    assert.equal(await state().save('coach',{},0),'error');
    assert.deepEqual(state().values,initial);
  }
  await state().reload();
  assert.deepEqual(state().values,initial);
});

test('UX.4B · a conflicting device never silently rebases the editing session',async()=>{
  let requests=0;
  const {state}=await start(async(_,c)=>{
    if(c.op==='read')return server();
    requests++;
    return server({revision:1,overrides:{food:{diet:'vegan'}},conflict:true});
  });
  for(let i=0;i<2;i++)assert.equal(await state().save('food',{diet:'any'},0),'conflict');
  assert.equal(requests,1);
  assert.equal(state().values.diet,'vegan');
});

test('UX.4B · invalidated session cannot confirm a late response or issue further writes',async()=>{
  const late=Promise.withResolvers();
  let calls=0;
  const {state,stop}=await start(async (_,c)=>{calls++;return c.op==='read'?server():late.promise;});
  const pending=state().save('food',{},0);
  stop();
  late.resolve(server({revision:1,overrides:{food:{}}}));
  assert.equal(await pending,'error');
  assert.equal(await state().save('pace',{},0),'error');
  assert.equal(calls,2);
  const other=preferenceSession('B',async()=>server({owner:'B',initial:{}}));
  other.subscribe(()=>{});
  await other.snapshot().reload();
  assert.deepEqual(other.snapshot().values,{});
});

test('UX.4B.1 · two sessions can save different categories, with or without a focus refresh', async () => {
  for (const refresh of [false, true]) {
    let current = server({initial:{}});
    const requests = [];
    async function rpc(_, command) {
      if (command.op === 'read') return current;
      const { category, value, revision } = command;
      requests.push([category, revision]);
      if (current.revision !== revision) return {...current, conflict:true};
      return current = {...current, revision:revision + 1,
        categoryRevisions:{...current.categoryRevisions, [category]:revision+1}, overrides:{...current.overrides, [category]:value}};
    }
    const a = await start(rpc), b = await start(rpc);
    const draft = editBase('food', a.state());
    assert.equal(await b.state().save('reminders', {reminders:false}, editBase('reminders', b.state())), 'saved');
    if (refresh) await a.state().reload();
    assert.equal(await a.state().save('food', {diet:'vegetarian'}, draft), 'saved');
    assert.deepEqual(requests, refresh ? [['reminders',0],['food',1]] : [['reminders',0],['food',0],['food',1]]);
    await b.state().reload();
    assert.deepEqual(a.state().values, {reminders:false, diet:'vegetarian'});
    assert.deepEqual(a.state().values, b.state().values);
    assert.equal(current.revision, 2);
  }
});

test('UX.4B.1 · same category waits for review and detects another change during review', async () => {
  let rev = 0;
  const {state} = await start(async (_,cmd)=>{
    if (cmd.op === 'read') return server();
    assert.equal(cmd.revision, rev);
    ++rev;
    return server({revision:rev, conflict:rev < 3, overrides:{
      food:rev === 1 ? {} : rev === 2 ? {diet:'other'} : cmd.value,
    }});
  });
  const draft = {diet:'vegan'};
  const base = editBase('food', state());
  assert.equal(await state().save('food',draft,base),'conflict');
  assert.equal(rev,1);
  assert.equal(await state().save('food',draft,base),'conflict');
  assert.equal(rev,1);
  assert.equal(await state().save('food',draft,editBase('food',state())),'conflict');
  assert.equal(state().values.diet,'other');
  assert.equal(await state().save('food',draft,editBase('food',state())),'saved');
  assert.equal(state().values.diet,'vegan');
});

test('UX.4B.1 · a race on every request stops after one extra attempt', async () => {
  let saves = 0;
  const {state} = await start(async (_,cmd) => cmd.op === 'read' ? server() :
    server({ revision:++saves, conflict:true, overrides:{ reminders:{ reminders:saves === 1 } } }));
  assert.equal(await state().save('food',{},editBase('food',state())), 'conflict');
  assert.equal(saves,2);
  assert.equal(state().revision,2);
  assert.equal(state().values.diet,'vegetarian');
});

test('UX.4B.1 · the retry cannot overwrite a change to the edited category', async () => {
  let saves = 0;
  const {state} = await start(async (_,cmd)=>{
    if (cmd.op === 'read') return server();
    return server({revision:++saves,conflict:true,overrides:saves === 1 ?
      {pace:{}} : {pace:{},reminders:{}}});
  });
  assert.equal(await state().save('reminders',{reminders:true},editBase('reminders',state())), 'conflict');
  assert.equal(saves,2);
  assert.equal(state().values.reminders,undefined);
});

test('UX.4B.1 · a pause survives reopening, stays inactive and is removed on clear or resume', async () => {
  const paused = server({revision:1, overrides:{training:{frequency:'none'}}, pausedSports:['football','gym']});
  for (const answer of [{},{frequency:'few',sports:['gym']}]) {
    let writes = 0;
    const {state} = await start(async (_,cmd)=>{
      if (cmd.op === 'read') return paused;
      ++writes;
      assert.deepEqual(cmd,{op:'save',revision:1,category:'training',value:answer});
      return server({revision:2,overrides:{training:answer}});
    });
    assert.equal(state().values.sports,undefined);
    assert.deepEqual(editBase('training',state()).pausedSports,['gym','football']);
    assert.equal(editBase('food',state()).pausedSports,undefined);
    assert.equal(await state().save('training',answer,editBase('training',state())),'saved');
    assert.equal(state().pausedSports,undefined);
    assert.deepEqual(categoryValue('training',state().values),answer);
    assert.equal(writes,1);
  }
});

test('UX.4B.1 · a change of paused sports is a real training conflict', async () => {
  let writes = 0;
  const paused = server({revision:1,overrides:{training:{frequency:'none'}},pausedSports:['running']});
  const {state} = await start(async (_,cmd)=>{
    if (cmd.op === 'read') return paused;
    ++writes;
    return {...paused,revision:3,categoryRevisions:{training:3},conflict:true,pausedSports:['cycling']};
  });
  const base = editBase('training',state());
  assert.equal(await state().save('training',{frequency:'regular',sports:base.pausedSports},base),'conflict');
  assert.deepEqual(state().pausedSports,['cycling']);
  assert.equal(writes,1);
});

test('UX.4B.1 · rejects inconsistent recovery data and never restores an explicit deletion', () => {
  const paused = server({revision:1,overrides:{training:{frequency:'none'}}});
  for (const pausedSports of [null, [], ['none'], ['other','other'], ['unknown'], 'gym', [1]]) {
    assert.throws(()=>preferenceSnapshot('A',{...paused,pausedSports}));
  }
  for (const overrides of [{},{training:{}},{training:{frequency:'few'}}]) {
    assert.throws(()=>preferenceSnapshot('A',{...paused,overrides,pausedSports:['gym']}));
  }
  assert.equal(preferenceSnapshot('A',paused).pausedSports,undefined);
  assert.equal(preferenceSnapshot('A',server({overrides:{training:{}}})).values.sports,undefined);
});

test('UX.4B.1 · lost reply on the bounded retry replays the exact request after reconnect', async () => {
  const remote = server({ revision:1, overrides:{reminders:{}} });
  const revisions = [];
  let latest = server();
  const {state} = await start(async (_,cmd)=>{
    if (cmd.op === 'read') return latest;
    revisions.push(cmd.revision);
    if (revisions.length === 1) return {...remote, conflict:true};
    if (revisions.length === 2) {
      latest = server({revision:2,overrides:{...remote.overrides,food:cmd.value}});
      throw Error('ack lost');
    }
    return latest;
  });
  const base = editBase('food',state());
  assert.equal(await state().save('food',{},base),'error');
  await state().reload();
  assert.equal(await state().save('food',{},base),'saved');
  assert.deepEqual(revisions,[0,1,1]);
  assert.equal(state().revision,2);
  assert.equal(state().values.reminders,undefined);
  assert.equal(state().values.diet,undefined);
});

test('UX.4B.1 · do not reapply a lost write after another device explicitly restored the prior value', async () => {
  for (const refreshed of [true, false]) {
    let calls = 0;
    const original = {diet:'vegetarian',extras:['quick']};
    const reverted = server({revision:2, overrides:{food:original}});
    const {state} = await start(async (_,cmd) => {
      if (cmd.op === 'read') return calls ? reverted : server();
      assert.equal(cmd.revision,0);
      if (++calls === 1) throw Error('lost acknowledgement');
      return {...reverted,conflict:true};
    });
    const base = editBase('food',state());
    assert.equal(await state().save('food',{diet:'vegan'},base),'error');
    if (refreshed) await state().reload();
    assert.equal(await state().save('food',{diet:'vegan'},base),'conflict');
    assert.equal(calls,refreshed ? 1 : 2);
    assert.equal(state().revision,2);
    assert.equal(state().values.diet,'vegetarian');
  }
});

test('UX.4B.1 · unrelated saves after a lost acknowledgement leave its category receipt valid', async () => {
  const writes = [];
  const food = {diet:'vegan'};
  const later = server({revision:3,categoryRevisions:{food:1,coach:3},overrides:{food,coach:{coach:['goals']}}});
  const {state} = await start(async (_,cmd) => {
    if (cmd.op === 'read') return writes.length ? later : server();
    writes.push(cmd);
    if (writes.length === 1) throw Error('lost acknowledgement');
    return later;
  });
  const base = editBase('food',state());
  assert.equal(await state().save('food',food,base),'error');
  await state().reload();
  assert.equal(await state().save('food',food,base),'saved');
  assert.deepEqual(writes.map(x=>x.revision),[0,0]);
  assert.deepEqual(state().values.coach,['goals']);
  assert.equal(state().revision,3);
});

test('UX.4B.1 · reject a malformed category revision map even if the editable data looks correct', () => {
  const valid = server({revision:2,overrides:{training:{frequency:'none'}},pausedSports:['gym']});
  assert.throws(()=>preferenceSnapshot('A',{...valid,overrides:{...valid.overrides,coach:{}},
    categoryRevisions:{training:2,coach:2}}));
  for (const categoryRevisions of [undefined, null, [], {}, {food:2}, {training:0}, {training:1},
    {training:'2'}, {training:2.5}, {training:3}, {training:2,other:1}]) {
    assert.throws(()=>preferenceSnapshot('A',{...valid,categoryRevisions}));
  }
});

test('UX.4B.1 · never accept an edit handle from a different account or a previous session', async () => {
  const a = await start(async()=>server());
  const base = editBase('training',a.state());
  a.stop();
  for (const owner of ['A','B']) {
    let writes = 0;
    const other = preferenceSession(owner, async (_,cmd)=>{
      if (cmd.op === 'save') writes++;
      return server({owner});
    });
    const stop = other.subscribe(()=>{});
    await other.snapshot().reload();
    assert.equal(await other.snapshot().save('training',{sports:['running']},base),'error');
    assert.equal(writes,0);
    stop();
  }
});

test('UX.4B.1A · a changed draft checks the uncertain write before any further save in every category', async () => {
  const values = { food:{diet:'omnivore'}, training:{frequency:'none'}, pace:{pace:'gentle'},
    coach:{coach:['training']}, reminders:{reminders:true} };
  for (const [category, part] of Object.entries(values)) {
    for (const committed of [false, true]) {
      let current = server();
      const commands = [];
      const {state,stop} = await start(async (_,cmd) => {
        commands.push(cmd);
        if (cmd.op === 'read') return current;
        assert.equal(cmd.revision,current.revision);
        if (cmd.revision === 0) {
          if (committed) current = server({overrides:{[category]:part},
            ...(category==='training'?{pausedSports:initial.sports}:{})});
          throw Error('transport failed');
        }
        current = server({overrides:{[category]:cmd.value},revision:2});
        return current;
      });
      const base = editBase(category,state());
      assert.equal(await state().save(category,part,base),'error');
      const {verified} = await state().save(category,base.values,base);
      assert.deepEqual(commands.map(c=>c.op),['read','save','read']);
      assert.deepEqual(verified.values, committed ? part : base.values);
      assert.equal(verified.revision,committed ? 1 : 0);
      if (committed && category==='training') assert.deepEqual(verified.pausedSports,initial.sports);
      assert.equal(await state().save(category,base.values,verified),'saved');
      assert.deepEqual(commands.filter(c=>c.op==='save').map(c=>c.revision),committed ? [0,1] : [0]);
      assert.deepEqual(state().values,initial);
      stop();
    }
  }
});

test('UX.4B.1A · failed, stale, conflicted and foreign reads never verify a pending write', async () => {
  const current = server({overrides:{reminders:{}}});
  const next = server({overrides:{reminders:{}, food:{diet:'omnivore'}}});
  let answer=current, sends=0;
  const {state}=await start(async (_,cmd)=>{
    if (cmd.op==='save') { sends++; throw Error('no acknowledgement'); }
    if (!answer) throw Error('offline');
    return answer;
  });
  const draft=editBase('food',state());
  assert.equal(await state().save('food',{diet:'omnivore'},draft),'error');
  for (answer of [null, server(), {...next,owner:'B'}, {...next,conflict:true}, {...next,categoryRevisions:{}}]) {
    assert.equal(await state().verify(draft),'error');
    assert.equal(state().revision,1);
    assert.equal(state().values.diet,initial.diet);
  }
  answer=next;
  assert.equal((await state().verify(draft)).verified.values.diet,'omnivore');
  assert.equal(sends,1);
});

test('UX.4B.1A · checking reads the actual retry receipt, catches later changes and cannot overwrite a reversal',async()=>{
  for (const later of ['unrelated','same','reversed','same-text']) {
    const food={diet:'omnivore'};
    const current=server({overrides:{reminders:{}}});
    const saved=server({overrides:{reminders:{},food}});
    let remote=server();
    const sends=[];
    const {state}=await start(async (_,cmd)=>{
      if(cmd.op==='read') return remote;
      sends.push(cmd.revision);
      if (sends.length===1) return {...current,conflict:true};
      remote=saved;
      throw Error('ack lost');
    });
    const base=editBase('food',state());
    assert.equal(await state().save('food',food,base),'error');
    remote=later==='unrelated'
      ?server({overrides:{...saved.overrides,coach:{}}})
      :server({overrides:{reminders:{},food:later==='same'?{diet:'vegan'}:later==='same-text'?food:base.values},
        revision:later==='same-text'?4:3,categoryRevisions:{reminders:1,food:later==='same-text'?4:3}});
    const check=await state().verify(base);
    assert.deepEqual(sends,[0,1]);
    if(later==='unrelated'){
      assert.equal(check.verified.categoryRevision,2);
      assert.equal(check.verified.revision,3);
      remote=server({overrides:{...remote.overrides,food:{diet:'vegan'}},revision:4,categoryRevisions:{food:4,coach:3,reminders:1}});
      await state().reload();
      assert.equal(await state().save('food',base.values,check.verified),'conflict');
      assert.deepEqual(sends,[0,1]);
    } else assert.equal(check,'conflict');
    assert.equal(state().revision,remote.revision);
  }
});

test('UX.4B.1A · an active verification excludes a second check, save, focus reload or transfer to a new session',async()=>{
  const late=Promise.withResolvers();
  let reads=0,writes=0;
  const {state,stop}=await start(async(_,cmd)=>{
    if(cmd.op==='read')return ++reads===1 ? server() : late.promise;
    writes++;
    throw Error('lost');
  });
  const base=editBase('coach',state());
  assert.equal(await state().save('coach',{},base),'error');
  const checking=state().verify(base);
  assert.equal(await state().verify(base),'error');
  assert.equal(await state().save('coach',{},base),'error');
  await state().reload();
  stop();
  late.resolve(server({overrides:{coach:{}}}));
  assert.equal(await checking,'error');
  assert.equal(state().revision,0);
  const other=await start(async()=>server());
  assert.equal(await other.state().verify(base),'error');
  assert.deepEqual([reads,writes],[2,1]);
});
