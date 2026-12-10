import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { accounts, fixtures } from './fixtures.mjs';

const ref = 'lydxhwudfbfpcgftvrkp';
const url = 'https://' + ref + '.supabase.co';
const photo = Buffer.from(readFileSync(new URL('../../tests/fixtures/staging-photo.base64', import.meta.url), 'utf8').trim(), 'base64');
const date = new Date().toISOString().slice(0, 10);
const sessions = [];
let step = 'validación de las credenciales de Staging';

function makeClient(key) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(15000) }) },
  });
}

async function ok(request) {
  const { data, error } = await request;
  if (error) throw Error('Solicitud rechazada: ' + (error.code || error.status || 'error'));
  return data;
}

async function rejected(request) {
  const { data, error } = await request;
  assert.ok(error || (Array.isArray(data) && data.length === 0), 'Se permitió una operación ajena');
}

try {
  const adminKey = readFileSync(0, 'utf8').trim();
  const claims = JSON.parse(Buffer.from(adminKey.split('.')[1], 'base64url').toString('utf8'));
  assert.equal(claims.ref, ref);
  assert.equal(claims.role, 'service_role');
  const publicKey = process.env.CALORI_8D2A_PUBLISHABLE;
  assert.match(publicKey ?? '', /^sb_publishable_[\w-]+$/);
  const admin = makeClient(adminKey);
  const settings = await fetch(url + '/auth/v1/settings', { headers: { apikey: publicKey }, signal: AbortSignal.timeout(15000) });
  assert.ok(settings.ok);
  assert.equal((await settings.json()).disable_signup, true);
  assert.deepEqual((await ok(admin.auth.admin.listUsers({ page: 1, perPage: 2 }))).users, []);

  for (const [index, email] of accounts.entries()) {
    const label = index === 0 ? 'A' : 'B';
    step = 'Auth sintético ' + label;
    const password = randomBytes(36).toString('base64url');
    const { user } = await ok(admin.auth.admin.createUser({ email, password, email_confirm: true }));
    const client = makeClient(publicKey);
    const login = await ok(client.auth.signInWithPassword({ email, password }));
    assert.equal(login.user.id, user.id);
    assert.equal((await ok(client.auth.getUser())).user.id, user.id);
    sessions.push({ client, id: user.id, label, fixture: fixtures(user.id, label, date) });
    console.log('OK Auth alojado ' + label);
  }

  for (const { client, id, label, fixture } of sessions) {
    step = 'perfil y Storage propio ' + label;
    await ok(client.from('profiles').insert(fixture.profile));
    for (const [bucket, path] of [['avatars', fixture.profile.avatar_path], ['meal-photos', fixture.meals[0].photo_path]]) {
      await ok(client.storage.from(bucket).upload(path, photo, { contentType: 'image/jpeg' }));
      const file = await ok(client.storage.from(bucket).download(path));
      assert.ok(Buffer.from(await file.arrayBuffer()).equals(photo));
    }
    step = 'RPC atómico, macros y objetivos ' + label;
    const initial = await ok(client.rpc('calori_record_snapshot_v1'));
    assert.equal(initial.protocol, 'atomic');
    assert.equal(initial.mealMacrosWritable, true);
    assert.deepEqual(initial.records, []);
    const { id: mealId, description, calories, photo_path } = fixture.meals[0];
    const operation = randomUUID();
    const saved = await ok(client.rpc('calori_save_daily_record_v1', {
      p_operation_id: operation, p_date: date, p_expected_version: null, p_generation: initial.generation,
      p_day: { steps: 2400, water_ml: 750, weight: null,
        meals: [{ id: mealId, description, calories, photo_path, protein_g: 0, carbs_g: 12.3, fat_g: null }],
        workouts: [{ id: fixture.workouts[0].id, activity_name: 'Synthetic workout', duration_min: 22, calories_burned: 140 }] },
    }));
    assert.equal(saved.operation_id, operation);
    assert.ok(saved.day_id && saved.version && saved.generation);
    const view = await ok(client.rpc('calori_record_snapshot_v1'));
    assert.deepEqual(view.records.flatMap(row => row.meals.map(meal => [meal.description, meal.protein_g, meal.carbs_g, meal.fat_g])),
      [[description, 0, 12.3, null]]);
    await ok(client.from('coach_goals').insert(fixture.goals[0]));
    assert.equal((await ok(client.from('coach_goals').select('id').eq('user_id', id))).length, 1);
    const quota = () => admin.rpc('reserve_ai_quota', { p_user_id: id, p_category: 'audio', p_limit: 1 });
    await rejected(client.rpc('reserve_ai_quota', { p_user_id: id, p_category: 'audio', p_limit: 1 }));
    assert.equal((await ok(quota())).allowed, true);
    assert.equal((await ok(quota())).allowed, false);
    console.log('OK registros, macros, objetivos, cuotas y Storage propio ' + label);
  }

  for (const [index, { client, label }] of sessions.entries()) {
    const other = sessions[1 - index];
    step = 'aislamiento PostgREST ' + label + ' contra ' + other.label;
    for (const table of ['profiles', 'daily_logs', 'meals', 'workouts', 'coach_goals']) {
      assert.deepEqual(await ok(client.from(table).select('id').eq('user_id', other.id)), []);
    }
    await rejected(client.from('profiles').update({ name: 'Foreign probe' }).eq('id', other.id).select('id'));
    await rejected(client.from('coach_goals').update({ target: 2 }).eq('id', other.fixture.goals[0].id).select('id'));
    await rejected(client.from('meals').update({ calories: 1 }).eq('id', other.fixture.meals[0].id).select('id'));
    step = 'aislamiento Storage ' + label + ' contra ' + other.label;
    for (const [bucket, path] of [['avatars', other.fixture.profile.avatar_path], ['meal-photos', other.fixture.meals[0].photo_path]]) {
      await rejected(client.storage.from(bucket).download(path));
      await rejected(client.storage.from(bucket).createSignedUrl(path, 60));
      await rejected(client.storage.from(bucket).update(path, photo, { contentType: 'image/jpeg' }));
      const own = await ok(other.client.storage.from(bucket).download(path));
      assert.ok(Buffer.from(await own.arrayBuffer()).equals(photo));
    }
    console.log('OK lectura y modificación ajenas denegadas ' + label + ' → ' + other.label);
  }

  step = 'cierre de las sesiones sintéticas';
  for (const { client } of sessions) await ok(client.auth.signOut({ scope: 'local' }));
  console.log('HOSTED_AB_OK');
} catch (error) {
  if (error instanceof SyntaxError || error instanceof TypeError) console.error('Falló ' + step + '.');
  else if (error.message.startsWith('Solicitud rechazada:')) console.error('Falló ' + step + '. ' + error.message);
  else console.error('Falló la comprobación de ' + step + '.');
  process.exitCode = 1;
}
