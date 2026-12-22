import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { editBase, preferenceSession } from '../src/lib/personalPreferences.ts';
import { orderCoachStarters } from '../src/utils/coachStarters.ts';
import { delta } from '../scripts/int2/delta.mjs';
import { installInt1, stagingBaseline } from './helpers/int1-schema.mjs';
import { startPostgrest } from './helpers/local-postgrest.mjs';
import { disposablePostgres, postgresUnavailable } from './helpers/security-postgres.mjs';

// Real PostgreSQL and PostgREST, synthetic users and Auth/Storage scaffolding only.
const file = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const proposal = file('supabase/proposals/ux4b/001_preferences.sql');
const rpc = 'calori_preferences_v1';
const read = { op: 'read' };
const save = (revision, category, value) => ({ op: 'save', revision, category, value });
const auth = id => `set role authenticated; set request.jwt.claim.sub = '${id}';`;
const sqlCall = (id, cmd = read, owner = id) => auth(id) +
  `select public.${rpc}('${owner}', $input$${JSON.stringify(cmd)}$input$);`;
const testOptions = { skip: postgresUnavailable, timeout: 120000 };
const registration = {
  diet: 'vegetarian', extras: [], frequency: 'none', sports: ['none'],
  barriers: ['time'], pace: 'steady', coach: ['food', 'training'], reminders: false,
};

// Only used to prepare a genuine synthetic ONB.1 history before the UX.4B exercises.
function onboarding(sql, id, nonce, action, answers = registration) {
  const all = { ...answers, goal: 'lose', name: 'Ada', sex: 'Femenino', birth: '1995-05-06',
    height: 167, weight: 72.4, target: 68.5, activity: 'light', consent: true };
  return JSON.parse(sql(auth(id) +
    `select public.calori_onboarding_v1('${action}','${nonce}', $a$${JSON.stringify(all)}$a$);`));
}

function installFavorites(sql) {
  sql(file('supabase/proposals/ux2b/001_favorites.sql'));
  sql(file('supabase/proposals/ux2c/001_quick_exercises.sql'));
}

async function http(t, pg) {
  const binary = resolve(process.env.SECURITY_TEST_POSTGREST_BIN ||
    ('../security-tools/postgrest/postgrest' + (process.platform === 'win32' ? '.exe' : '')));
  assert.ok(existsSync(binary), 'Set SECURITY_TEST_POSTGREST_BIN to the local PostgREST binary');
  pg.sql('create role pgrst_login login noinherit; grant anon, authenticated to pgrst_login;');
  const server = await startPostgrest(t, pg, 'postgres', binary, { secret: randomBytes(48).toString('hex') });
  const request = async (id, command = read, owner = id, claims) => {
    const response = await fetch(server.url + '/rpc/' + rpc, {
      method: 'POST', headers: { 'Content-Type': 'application/json',
        ...(id && { Authorization: 'Bearer ' + server.token(id, claims) }) },
      body: JSON.stringify({ p_owner: owner, p_command: command }),
    });
    return { status: response.status, data: await response.json() };
  };
  const ok = async (...args) => {
    const { status, data } = await request(...args);
    assert.equal(status, 200, data.code);
    return data;
  };
  return { request, ok, client: server.client };
}

test('UX.4B · clean install, original RPC grants, deletion fence and Auth cascade', testOptions, async t => {
  const pg = await disposablePostgres(t);
  const { sql } = pg;
  await installInt1(pg);
  installFavorites(sql);
  // Simulate permissive default EXECUTE grants. A failed install rolls back all privileges too.
  sql('alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;');
  assert.throws(() => sql(proposal.replace(/commit;\s*$/, 'select 1/0; commit;')), /22012/);
  assert.equal(sql("select to_regnamespace('ux4b_private') is null"), 't');
  sql(proposal);
  const owner = randomUUID(), other = randomUUID(), session = randomUUID(), nonce = randomUUID();
  sql(`insert into auth.users(id,email,raw_user_meta_data) values
      ('${owner}','a@example.test','{"onb1":"${nonce}"}'), ('${other}','b@example.test','{}');
    insert into auth.sessions(id,user_id) values ('${session}','${owner}');`);
  const { ok, request } = await http(t, pg);
  assert.deepEqual((await ok(owner)).initial, {});
  const active = { ...registration, frequency: 'regular', sports: ['running', 'football'] };
  assert.equal(onboarding(sql, owner, nonce, 'complete', active).status, 'paywall');
  assert.equal(onboarding(sql, owner, nonce, 'dismiss', active).status, 'done');
  assert.deepEqual((await ok(owner)).initial, active);
  const first = save(0, 'food', { diet: 'vegan' });
  await t.test('Only the authenticated owner can use the entry point', async () => {
    for (const role of ['anon', 'service_role', 'authenticated']) {
      assert.throws(() => sql(`set role ${role}; select * from ux4b_private.preferences;`), /42501/);
      assert.throws(() => sql(`set role ${role}; select public.${rpc}('${owner}', '{"op":"read"}');`), /42501/);
    }
    assert.equal(sql("select relrowsecurity from pg_class where oid='ux4b_private.preferences'::regclass"), 't');
    assert.equal(sql(`select proacl is not null and not prosecdef from pg_proc where oid='public.${rpc}(uuid,jsonb)'::regprocedure`), 't');
    assert.throws(() => sql(sqlCall(other, first, owner)), /42501/);
    for (const cmd of [read, first]) {
      assert.equal((await request(null, cmd, owner)).status, 401);
      assert.equal((await request(other, cmd, owner)).status, 403);
      assert.equal((await request(owner, cmd, null)).status, 403);
      assert.equal((await request(owner, cmd, owner, { is_anonymous: true })).status, 403);
    }
    assert.equal(sql('select count(*) from ux4b_private.preferences'), '0');
    const committed = await ok(owner, first);
    assert.equal(committed.revision, 1);
    assert.deepEqual(committed.categoryRevisions, { food: 1 });
    assert.deepEqual((await ok(other)).overrides, {});
    assert.deepEqual((await ok(other)).categoryRevisions, {});
    // Even a mistaken SELECT grant cannot expose rows through RLS.
    assert.equal(sql(`begin; grant select on ux4b_private.preferences to authenticated;
      ${auth(other)} select count(*) from ux4b_private.preferences; rollback;`), '0');
    assert.throws(() => sql(`${auth(other)} select ux4b_private.exchange('${owner}', '{"op":"read"}')`), /42501/);
  });
  await t.test('A pause remembers only the last saved sports and never resurrects a cleared category', async () => {
    const pause = { frequency: 'none' };
    const training = (rev, value) => ok(owner, save(rev, 'training', value));
    const saved = await training(1, pause);
    assert.deepEqual(saved, { owner, revision: 2, initial: active, conflict: false,
      categoryRevisions: { food: 1, training: 2 },
      overrides: { food: first.value, training: pause }, pausedSports: active.sports });
    assert.deepEqual(await training(1, pause), saved); // Lost acknowledgement.
    assert.deepEqual(await training(2, pause), saved); // No-op cannot erase the reserve.
    assert.deepEqual(await ok(owner), saved);
    assert.equal(Object.hasOwn(await ok(other), 'pausedSports'), false);
    assert.equal((await request(other, read, owner)).status, 403);
    const latest = await ok(owner, save(2, 'reminders', { reminders: false }));
    assert.deepEqual(latest.pausedSports, active.sports);
    assert.deepEqual(latest.categoryRevisions, { food: 1, training: 2, reminders: 3 });
    assert.deepEqual(await training(1, pause), latest);
    assert.deepEqual(await training(2, pause), { ...latest, conflict: true }); // r3 was not training.
    assert.deepEqual(await training(2, {}), { ...latest, conflict: true });
    assert.deepEqual(await ok(owner), latest);

    const resumed = await training(3, { frequency: 'few', sports: ['cycling'] });
    assert.equal(Object.hasOwn(resumed, 'pausedSports'), false);
    const pausedAgain = await training(4, pause);
    assert.deepEqual(pausedAgain.pausedSports, ['cycling']);
    assert.deepEqual(await training(1, pause), { ...pausedAgain, conflict: true });
    const cleared = await training(5, {});
    assert.equal(Object.hasOwn(cleared, 'pausedSports'), false);
    assert.deepEqual(cleared.overrides.training, {});
    assert.equal(cleared.categoryRevisions.training, 6);
    assert.deepEqual(await ok(owner), cleared);
    assert.equal(Object.hasOwn(await training(6, pause), 'pausedSports'), false);
    await training(7, { frequency: 'often' });
    assert.equal(Object.hasOwn(await training(8, pause), 'pausedSports'), false);
    await training(9, { sports: ['gym'] });
    const final = await training(10, pause);
    assert.deepEqual(final.pausedSports, ['gym']);
    assert.deepEqual(final.initial, active);
  });
  await t.test('8C denies reads and writes after fencing, deletion purges preferences', async () => {
    const operation = randomUUID(), proof = randomBytes(32).toString('hex');
    const deletion = (step, args = `'${operation}','${proof}'`) => sql(
      `set role service_role; select public.calori_${step}_account_deletion(${args})->>'status';`);
    assert.equal(deletion('begin', `'${owner}','${operation}','${proof}','${session}'`), 'pending');
    assert.equal((await request(owner)).status, 403);
    assert.equal((await request(owner, save(1, 'food', {}))).status, 403);
    assert.equal(deletion('prepare'), 'ready');
    sql(`delete from auth.users where id='${owner}';`);
    assert.equal(deletion('finish'), 'completed');
    for (const table of ['onb1_private.registrations', 'ia2b_private.target_history']) {
      assert.equal(sql(`select count(*) from ${table} where owner='${owner}'`), '0');
    }
    assert.equal(sql('select count(*) from ux4b_private.preferences'), '0');
    assert.equal((await request(owner, first)).status, 403);
    assert.equal((await ok(other)).revision, 0);
  });
});

test('UX.4B · INT.2 upgrade with historical data and authenticated PostgREST', testOptions, async t => {
  const pg = await disposablePostgres(t);
  const { sql } = pg;
  stagingBaseline(pg);
  const old = randomUUID(), nonce = randomUUID();
  sql(`alter table auth.users add column raw_app_meta_data jsonb;
    insert into auth.users(id,email) values ('${old}','legacy@example.test');
    insert into profiles(id,user_id,name,age,gender,height_cm,weight_kg,goal,onboarding_completed)
      values ('${old}','${old}','Legacy',31,'Masculino',170,70,'Mantenimiento',true);
    insert into daily_logs(user_id,profile_id,date,steps) values ('${old}','${old}',current_date,1234);`);
  // Local guard value expected by the existing pure SQL renderer; pg.sql only uses our loopback cluster.
  const rehearsal = "set calori.int2_target='lydxhwudfbfpcgftvrkp';\n";
  sql(rehearsal + delta);
  const account = {};
  for (const name of ['new', 'free', 'pro', 'ultra', 'history']) {
    account[name] = randomUUID();
    sql(`insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data) values
      ('${account[name]}','int2-${name}@example.test','{"int2":"${name}"}','${name === 'new' ? JSON.stringify({ onb1: nonce }) : '{}'}');`);
  }
  sql(rehearsal + file('scripts/int2/fixtures.sql'));
  installFavorites(sql);
  const id = account.new;
  const onb = action => onboarding(sql, id, nonce, action);
  assert.equal(onb('complete').status, 'paywall');
  const original = onb('dismiss');
  assert.equal(original.status, 'done');
  sql(`set request.jwt.claim.sub='${account.ultra}';
    insert into coach_goals(id,user_id,type,target,start_date,end_date,activity)
      values(gen_random_uuid(),'${account.ultra}','workout_sessions',3,current_date,current_date+6,'gym');`);
  const tables = ['onb1_private.registrations', 'public.profiles', 'public.daily_logs', 'public.workouts',
    'public.meals', 'public.coach_goals', 'ia2b_private.target_history', 'ia2d.settings', 'ia2d.items',
    'commercial_private.subscriptions', 'commercial_private.ai_operations', 'ai_private.daily_usage',
    'ux2b_private.favorites', 'ux2c_private.favorites'];
  const snapshot = () => sql(tables.map(table => `select '${table}', count(*),
    encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r))::text,''),'UTF8')),'hex')
    from ${table} r`).join(' union all ') + ' order by 1;');
  const before = snapshot();
  sql(proposal);
  const { ok, request, client } = await http(t, pg);
  await t.test('Read does not provision preferences. ONB.1 exposes only eight permitted fields', async () => {
    const blank = { revision: 0, overrides: {}, categoryRevisions: {}, conflict: false };
    assert.deepEqual(await ok(old), { ...blank, owner: old, initial: {} });
    assert.deepEqual(await ok(id), { ...blank, owner: id, initial: registration });
    assert.equal(sql('select count(*) from ux4b_private.preferences'), '0');
  });
  await t.test('Invalid input never creates a row or advances the revision', async () => {
    const valid = save(0, 'food', { diet: 'any' });
    const invalid = [
      null, {}, [], false, { op: 'complete' }, { ...read, owner: old },
      { ...valid, revision: -1 }, { ...valid, revision: 0.1 }, { ...valid, revision: '0' },
      { ...valid, revision: 9007199254740992 }, { ...valid, revision: undefined },
      { ...valid, op: null }, { ...valid, category: undefined }, { ...valid, category: 'goals' },
      { ...valid, value: null }, { ...valid, value: [] }, { ...valid, extra: true },
      save(0, 'food', { diet: null }), save(0, 'food', { diet: 'vegan', owner: old }),
      save(0, 'food', { extras: [['plant']] }), save(0, 'food', { diet: 'x'.repeat(2050) }),
      save(0, 'training', { frequency: 'none', sports: ['gym'] }), save(0, 'training', { sports: ['none'] }),
      { ...read, pausedSports: ['gym'] }, { ...valid, pausedSports: ['gym'] },
      { ...read, categoryRevisions: {} }, { ...valid, categoryRevisions: { food: 1 } },
      { ...valid, category_revisions: { food: 1 } }, save(0, 'food', { categoryRevisions: { food: 1 } }),
      save(0, 'training', { frequency: 'none', pausedSports: ['gym'] }),
      save(0, 'training', { frequency: null }), save(0, 'training', { sports: ['tennis', 'tennis'] }),
      save(0, 'pace', { pace: 'extreme' }), save(0, 'pace', { barriers: ['medical'] }),
      save(0, 'reminders', { reminders: 'true' }), save(0, 'coach', { coach: [] }),
      save(0, 'coach', { coach: ['progress', 'progress'] }), save(0, 'coach', { coach: ['food'], plan: 'pro' }),
    ];
    for (const cmd of invalid) assert.equal((await request(id, cmd)).data.code, '22023', JSON.stringify(cmd));
    assert.equal(sql('select count(*) from ux4b_private.preferences'), '0');
  });
  await t.test('Partial legacy configuration on Free, Pro and Ultra, each isolated by owner', async () => {
    for (const owner of [old, account.free, account.pro, account.ultra, account.history]) {
      const data = await ok(owner, save(0, 'food', { extras: ['plant', 'quick', 'budget'] }));
      assert.deepEqual(data.overrides, { food: { extras: ['plant', 'quick', 'budget'] } });
      assert.deepEqual(data.categoryRevisions, { food: 1 });
      assert.equal(data.revision, 1);
      assert.equal((await request(owner, read, id)).status, 403);
    }
    assert.equal((await ok(id)).revision, 0);
  });
  await t.test('Five sections, explicit clears and lost-response retries after a new session', async () => {
    const overrides = {}, categoryRevisions = {};
    let revision = 0;
    for (const [category, value] of [
      ['coach', { coach: ['motivate', 'training'] }], ['food', { diet: 'vegan', extras: ['homemade'] }],
      ['pace', { pace: 'gentle', barriers: ['progress', 'goals'] }], ['reminders', { reminders: true }],
      ['training', { frequency: 'none' }], // ONB.1's ['none'] is never a recoverable sport.
      ['training', { frequency: 'regular', sports: ['football', 'gym'] }], ['training', { frequency: 'none' }],
      ['training', { sports: ['running'] }], ['reminders', { reminders: false }], ['food', {}], ['coach', {}],
    ]) {
      const cmd = save(revision, category, value);
      await ok(id, cmd); // Discard the reply, then retry with a new Supabase client.
      const again = await client(id).rpc(rpc, { p_owner: id, p_command: cmd });
      assert.ifError(again.error);
      const pausedSports = value.frequency === 'none' ? overrides.training?.sports : undefined;
      overrides[category] = value;
      ++revision;
      categoryRevisions[category] = revision;
      const expected = { owner: id, initial: registration, overrides, categoryRevisions, revision, conflict: false };
      if (pausedSports) expected.pausedSports = pausedSports;
      assert.deepEqual(again.data, expected);
      assert.deepEqual(await ok(id, save(revision, category, value)), expected);
      assert.deepEqual(await ok(id), expected);
    }
    assert.deepEqual(onb('read'), original);
    assert.deepEqual(onb('complete'), original);
    const latest = await ok(id);
    assert.deepEqual(await ok(id, save(1, 'food', { diet: 'other' })), { ...latest, conflict: true });
    assert.deepEqual(await ok(id), latest);
  });

  await t.test('Category receipts tolerate unrelated saves but reject stale matches, ABA and cross-owner replays', async () => {
    const who = account.pro;
    const other = account.free;
    const x = await ok(who);
    const lost = save(x.revision, 'food', { diet: 'vegan' });
    await ok(who, lost); // Pretend the first session never saw the reply.
    const otherBefore = await ok(other);
    const current = await ok(who, save(2, 'coach', { coach: ['food'] }));
    assert.deepEqual(current.categoryRevisions, { food: 2, coach: 3 });
    const rowVersion = () => sql(`select xmin::text from ux4b_private.preferences where owner='${who}';`);
    const beforeRetry = rowVersion();
    assert.deepEqual(await ok(who, lost), current);
    assert.deepEqual(await ok(who, save(2, 'food', lost.value)), { ...current, conflict: true });
    assert.deepEqual(await ok(who, save(1, 'food', {})), { ...current, conflict: true });
    assert.deepEqual(await ok(who, save(4, 'food', lost.value)), { ...current, conflict: true });
    assert.equal((await request(other, lost, who)).status, 403);
    assert.deepEqual(await ok(other), otherBefore);
    assert.equal(rowVersion(), beforeRetry); // No UPDATE on replay, no-op or conflict.
    const reverted = await ok(who, save(3, 'food', x.overrides.food));
    assert.deepEqual(reverted.overrides.food, x.overrides.food);
    assert.equal(reverted.categoryRevisions.food, 4);
    assert.deepEqual(await ok(who, lost), { ...reverted, conflict: true });
    const later = await ok(who, save(4, 'food', lost.value));
    assert.deepEqual(later.overrides, current.overrides);
    assert.deepEqual(later.categoryRevisions, { food: 5, coach: 3 });
    assert.deepEqual(await ok(who, lost), { ...later, conflict: true });
    assert.deepEqual(await ok(who), later);
  });
  await t.test('Private storage requires one distinct positive commit per override and the latest revision', async () => {
    const who = account.pro;
    const original = await ok(who);
    for (const invalid of [null, [], {}, { food: 5 }, { food: 5, coach: 3, pace: 1 },
      { food: 5, coach: 5 }, { food: 5, coach: -1 }, { food: 5, coach: 0 }, { food: 5, coach: 6 },
      { food: 5, coach: 1.5 }, { food: 5, coach: '3' }, { food: 5, coach: null }, { food: 4, coach: 3 }]) {
      assert.throws(() => sql(`update ux4b_private.preferences
        set category_revisions = '${JSON.stringify(invalid)}'::jsonb where owner='${who}'`), /23514/);
    }
    assert.deepEqual(await ok(who), original);
  });

  await t.test('Actual client session retries a lost reply and refreshes Coach priorities without changing eligibility', async () => {
    const sessionFor = owner => {
      const api = client(owner);
      let loseReply = false;
      const session = preferenceSession(owner, async (user, command) => {
        const { error, data } = await api.rpc(rpc, { p_owner: user, p_command: command });
        if (error) throw error;
        if (loseReply && command.op === 'save' && !data.conflict) {
          loseReply = false;
          throw Error('Lost response after commit');
        }
        return data;
      });
      t.after(session.subscribe(() => {}));
      return { state: session.snapshot, loseNext: () => { loseReply = true; } };
    };
    const a = sessionFor(id), b = sessionFor(id);
    await Promise.all([a.state().reload(), b.state().reload()]);
    const base = a.state().revision;
    assert.equal(a.state().status, 'ready');
    assert.equal(a.state().values.coach, undefined); // Cleared, not the original ONB.1 priorities.
    const choices = ['Cómo registrar una comida', 'Mi entrenamiento'];
    const training = { coach: ['training'] };
    a.loseNext();
    assert.equal(await a.state().save('coach', training, base), 'error');
    assert.equal(a.state().revision, base);
    assert.equal((await ok(id)).revision, base + 1);
    assert.equal(await a.state().save('coach', training, base), 'saved');
    assert.equal(a.state().revision, base + 1);
    assert.equal(await b.state().save('coach', { coach: ['goals'] }, base), 'conflict');
    assert.deepEqual(b.state().values, a.state().values);
    assert.deepEqual(orderCoachStarters(choices, 'getting_started', b.state().values.coach), [...choices].reverse());
    const reopened = sessionFor(id);
    await reopened.state().reload();
    assert.deepEqual(reopened.state().values, a.state().values);
    assert.equal(await reopened.state().save('coach', {}, base + 1), 'saved');
    await b.state().reload();
    assert.equal(b.state().values.coach, undefined);
    const food = editBase('food', b.state());
    const alerts = editBase('reminders', reopened.state());
    assert.equal(await reopened.state().save('reminders', {reminders:true}, alerts), 'saved');
    assert.equal(await b.state().save('food', {diet:'vegetarian'}, food), 'saved');
    await reopened.state().reload();
    assert.equal(reopened.state().values.reminders, true);
    assert.equal(reopened.state().values.diet, 'vegetarian');
    assert.equal(reopened.state().revision, food.revision + 2);
    const conflict = editBase('training', b.state());
    const pause = editBase('training', reopened.state());
    assert.equal(await reopened.state().save('training', {frequency:'none'}, pause), 'saved');
    assert.equal(await b.state().save('training', {}, conflict), 'conflict');
    assert.deepEqual(b.state().pausedSports, ['running']);
    assert.equal(b.state().values.sports, undefined);
    assert.deepEqual(onb('read'), original);

    const draft = editBase('food', reopened.state());
    const vegan = { diet: 'vegan' };
    // Force one conflict on a different category. Lose the reply to the
    // bounded retry, then advance another category before reconnecting.
    await ok(id, save(draft.revision, 'pace', {}));
    reopened.loseNext();
    assert.equal(await reopened.state().save('food', vegan, draft), 'error');
    assert.equal(reopened.state().revision, draft.revision + 1);
    const afterOtherCategory = await ok(id, save(draft.revision + 2, 'reminders', { reminders: false }));
    assert.equal(afterOtherCategory.categoryRevisions.food, draft.revision + 2);
    assert.equal(afterOtherCategory.revision, draft.revision + 3);
    await reopened.state().reload();
    assert.equal(await reopened.state().save('food', vegan, draft), 'saved');
    assert.deepEqual(await ok(id), afterOtherCategory);
    assert.equal(reopened.state().values.reminders, false);

    for (const refresh of [false, true]) {
      const base = editBase('food', reopened.state());
      const replacement = { diet: 'other' };
      reopened.loseNext();
      assert.equal(await reopened.state().save('food', replacement, base), 'error');
      const reverted = await ok(id, save(base.revision + 1, 'food', vegan));
      if (refresh) await reopened.state().reload();
      assert.equal(await reopened.state().save('food', replacement, base), 'conflict');
      assert.deepEqual(await ok(id), reverted);
      assert.equal(reopened.state().revision, reverted.revision);
    }
  });

  await t.test('UX.4B.1A · verification reads the committed row without writing before an explicit, revision-checked restoration', async () => {
    const who = randomUUID();
    sql(`insert into auth.users(id) values ('${who}');`);
    const first = { diet: 'omnivore' };
    const change = { diet: 'vegetarian' };
    await ok(who, save(0, 'food', first));
    const version = () => sql(`select xmin::text from ux4b_private.preferences where owner='${who}';`);
    let interrupt = 'before';
    const session = preferenceSession(who, async (owner, command) => {
      if (command.op === 'save' && interrupt === 'before') throw Error('Disconnected');
      const reply = await ok(owner, command);
      if (command.op === 'save' && interrupt === 'after') throw Error('Lost reply');
      return reply;
    });
    t.after(session.subscribe(() => {}));
    const state = session.snapshot;
    await state().reload();
    const stamp = version();
    const draft = editBase('food', state());
    assert.equal(await state().save('food', change, draft), 'error');
    const checked = await state().verify(draft);
    assert.deepEqual(checked.verified.values, first);
    assert.equal(version(), stamp);

    interrupt = 'after';
    assert.equal(await state().save('food', change, checked.verified), 'error');
    const committed = version();
    assert.notEqual(committed, stamp);
    const result = await state().save('food', first, checked.verified);
    assert.equal(version(), committed);
    assert.deepEqual(result.verified.values, change);
    assert.equal(result.verified.revision, 2);
    interrupt = null;
    assert.equal(await state().save('food', first, result.verified), 'saved');
    const restored = await ok(who);
    assert.equal(restored.revision, 3);
    assert.deepEqual(restored.overrides.food, first);

    const another = editBase('food', state());
    interrupt = 'after';
    assert.equal(await state().save('food', change, another), 'error');
    const remote = await ok(who, save(4, 'food', first));
    assert.equal(await state().verify(another), 'conflict');
    assert.deepEqual(await ok(who), remote);
    sql(`delete from auth.users where id='${who}';`);
  });

  await t.test('Simultaneous first saves serialize, a conflicting tab can recover, double click commits once', async () => {
    const who = randomUUID();
    sql(`insert into auth.users(id) values ('${who}');`);
    const gate = pg.session(`begin;
      select pg_advisory_xact_lock(hashtextextended('ux4b:${who}',0));
      select 'locked';\n`);
    let race;
    try {
      await pg.until(() => gate.out.includes('locked'), 'lock acquired');
      race = Promise.all(['vegan', 'other'].map(diet => ok(who, save(0, 'food', { diet }))));
      await pg.until(() => sql("select count(*) from pg_locks where locktype='advisory' and not granted") === '2',
        'Both real HTTP sessions reached the same owner lock');
    } finally {
      gate.child.stdin.end('commit;\n');
      await gate.done;
    }
    const results = await race;
    assert.deepEqual(results.map(row => row.conflict).sort(), [false, true]);
    const winner = await ok(who);
    assert.equal(winner.revision, 1);
    assert.deepEqual(winner.categoryRevisions, { food: 1 });
    assert.deepEqual(results.find(row => row.conflict), { ...winner, conflict: true });
    const cmd = save(winner.revision, 'pace', { pace: 'structured' });
    const both = await Promise.all([ok(who, cmd), ok(who, cmd)]);
    assert.deepEqual(both[0], both[1]);
    assert.equal(both[0].revision, 2);
    assert.deepEqual(both[0].categoryRevisions, { food: 1, pace: 2 });
    assert.deepEqual(both[0].overrides.food, winner.overrides.food);
    // No 8C in the INT.2 baseline. Old tokens must still fail after Auth deletion.
    sql(`delete from auth.users where id='${who}';`);
    assert.equal((await request(who)).status, 403);
    assert.equal((await request(who, cmd)).status, 403);
  });

  await t.test('Preserve old clients and data through an access rollback and restoration', async () => {
    const data = await ok(id);
    const privilege = 'on function public.calori_preferences_v1(uuid,jsonb), ux4b_private.exchange(uuid,jsonb)';
    sql(`revoke execute ${privilege} from authenticated;`);
    assert.equal((await request(id)).status, 403);
    assert.deepEqual(onb('read'), original);
    assert.equal(sql(auth(old) + 'select steps from public.daily_logs'), '1234');
    sql(`grant execute ${privilege} to authenticated;`);
    assert.deepEqual(await ok(id), data);
    assert.equal(snapshot(), before);
  });
});
