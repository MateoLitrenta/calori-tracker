import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { accounts, fixtures } from './fixtures.mjs';

const ref = 'lydxhwudfbfpcgftvrkp';
const url = 'https://' + ref + '.supabase.co';
const photo = Buffer.from(readFileSync(new URL('../../tests/fixtures/staging-photo.base64', import.meta.url), 'utf8').trim(), 'base64');
const webp = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
const sessions = [];
let step = 'validación de las credenciales de Staging';
let passed = 0;
function pass(label) { console.log('OK ' + (++passed) + ' ' + label); }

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

async function snapshot(client) {
  const view = await ok(client.rpc('calori_record_snapshot_v1'));
  assert.equal(view.protocol, 'atomic');
  assert.equal(view.mealMacrosWritable, true);
  return view;
}

function assertRecord(view, fixture) {
  const { id, description, calories, photo_path } = fixture.meals[0];
  assert.equal(view.records.length, 1);
  const [day] = view.records;
  assert.equal(day.date, fixture.days[0].date);
  assert.equal(day.steps, 2400);
  assert.equal(day.meals.length, 1);
  const [meal] = day.meals;
  assert.deepEqual([meal.id, meal.description, meal.calories, meal.photo_path, meal.protein_g, meal.carbs_g, meal.fat_g],
    [id, description, calories, photo_path, 0, 12.3, null]);
  assert.deepEqual(day.workouts.map(workout => [workout.id, workout.duration_min]), [[fixture.workouts[0].id, 22]]);
}

async function stored(client, bucket, path, expected) {
  const file = await ok(client.storage.from(bucket).download(path));
  assert.ok(Buffer.from(await file.arrayBuffer()).equals(expected));
}

async function signed(client, bucket, path, expected) {
  const { signedUrl } = await ok(client.storage.from(bucket).createSignedUrl(path, 60));
  const target = new URL(signedUrl);
  assert.equal(target.origin, url);
  const response = await fetch(target, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200);
  assert.ok(Buffer.from(await response.arrayBuffer()).equals(expected));
}

try {
  assert.deepEqual(process.argv.slice(2), ['--resume'], 'Se requiere el modo de continuación');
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
  const users = (await ok(admin.auth.admin.listUsers({ page: 1, perPage: 3 }))).users;
  assert.deepEqual(users.map(user => user.email).sort(), [...accounts].sort());
  assert.ok(users.every(user => user.email_confirmed_at && user.app_metadata?.provider === 'email'));
  assert.notEqual(users[0].id, users[1].id);
  const buckets = await ok(admin.storage.listBuckets());
  assert.deepEqual(buckets.map(bucket => [bucket.id, bucket.public]).sort(), [['avatars', false], ['meal-photos', false]]);
  const anonymous = makeClient(publicKey);
  for (const path of ['/api/account/deletion', '/api/commercial/status']) {
    const response = await fetch(url + path, { headers: { apikey: publicKey }, redirect: 'error', signal: AbortSignal.timeout(15000) });
    assert.equal(response.status, 404);
  }
  pass('Altas públicas cerradas, buckets privados y rutas 8C/comerciales ausentes en el origen de Staging');

  for (const [index, email] of accounts.entries()) {
    const label = index === 0 ? 'A' : 'B';
    step = 'Auth sintético ' + label;
    const client = makeClient(publicKey);
    sessions.push({ client, label });
    const user = users.find(candidate => candidate.email === email);
    const link = await ok(admin.auth.admin.generateLink({ type: 'magiclink', email }));
    assert.equal(link.user.id, user.id);
    const login = await ok(client.auth.verifyOtp({ type: 'email', token_hash: link.properties.hashed_token }));
    assert.equal(login.user.id, user.id);
    const verified = (await ok(client.auth.getUser())).user;
    assert.equal(verified.id, user.id);
    assert.equal(verified.email, email);
    Object.assign(sessions.at(-1), { id: user.id, initial: await snapshot(client) });
    pass('Auth alojado e identidad ' + label);
  }

  step = 'estado previo de las dos cuentas';
  const date = sessions[0].initial.records[0]?.date;
  assert.match(date ?? '', /^\d{4}-\d{2}-\d{2}$/);
  for (const account of sessions) {
    const { client, id, label, initial } = account;
    const fixture = account.fixture = fixtures(id, label, date);
    const profiles = await ok(client.from('profiles').select('id,user_id,avatar_path'));
    assert.deepEqual(await ok(client.from('coach_goals').select('id')), []);
    if (label === 'A') {
      assertRecord(initial, fixture);
      assert.deepEqual(profiles, [{ id, user_id: id, avatar_path: fixture.profile.avatar_path }]);
      await stored(client, 'avatars', fixture.profile.avatar_path, photo);
      await stored(client, 'meal-photos', fixture.meals[0].photo_path, photo);
    } else {
      assert.deepEqual(initial.records, []);
      assert.deepEqual(profiles, []);
      for (const bucket of ['avatars', 'meal-photos']) {
        assert.deepEqual(await ok(client.storage.from(bucket).list(id)), []);
      }
    }
  }
  pass('Estado previo confirmado y registro de A preservado');

  for (const { client, id, label, fixture, initial } of sessions) {
    step = 'perfil y Storage propio ' + label;
    const existing = label === 'A';
    if (!existing) await ok(client.from('profiles').insert(fixture.profile));
    for (const [bucket, path] of [['avatars', fixture.profile.avatar_path], ['meal-photos', fixture.meals[0].photo_path]]) {
      if (!existing) await ok(client.storage.from(bucket).upload(path, photo, { contentType: 'image/jpeg' }));
      await stored(client, bucket, path, photo);
      await signed(client, bucket, path, photo);
    }
    pass('Descargas propias y enlaces firmados de ambos buckets ' + label);
    step = 'RPC atómico y macronutrientes ' + label;
    const { id: mealId, description, calories, photo_path } = fixture.meals[0];
    if (!existing) {
      const operation = randomUUID();
      const saved = await ok(client.rpc('calori_save_daily_record_v1', {
        p_operation_id: operation, p_date: date, p_expected_version: null, p_generation: initial.generation,
        p_day: { steps: 2400, water_ml: 750, weight: null,
          meals: [{ id: mealId, description, calories, photo_path, protein_g: 0, carbs_g: 12.3, fat_g: null }],
          workouts: [{ id: fixture.workouts[0].id, activity_name: 'Synthetic workout', duration_min: 22, calories_burned: 140 }] },
      }));
      assert.equal(saved.operation_id, operation);
      assert.ok(saved.day_id && saved.version && saved.generation);
    }
    const view = await snapshot(client);
    assertRecord(view, fixture);
    if (existing) assert.deepEqual(view, initial);
    pass('Registro atómico y macros ' + label + (existing ? ' sin nueva escritura' : ''));
    step = 'objetivos ' + label;
    await ok(client.from('coach_goals').insert(fixture.goals));
    assert.equal((await ok(client.from('coach_goals').select('id').eq('user_id', id))).length, 2);
    pass('Objetivos propios ' + label);
    step = 'cuotas ' + label;
    const quota = () => admin.rpc('reserve_ai_quota', { p_user_id: id, p_category: 'audio', p_limit: 1 });
    await rejected(anonymous.rpc('reserve_ai_quota', { p_user_id: id, p_category: 'audio', p_limit: 1 }));
    await rejected(client.rpc('reserve_ai_quota', { p_user_id: id, p_category: 'audio', p_limit: 1 }));
    assert.equal((await ok(quota())).allowed, true);
    assert.equal((await ok(quota())).allowed, false);
    pass('Cuota técnica exclusiva del servidor y límite aplicado ' + label);
    step = 'archivos auxiliares de prueba ' + label;
    await ok(client.storage.from('avatars').upload(id + '/profile.webp', webp, { contentType: 'image/webp' }));
    await ok(client.storage.from('meal-photos').upload(id + '/isolation-8d2a.jpg', photo, { contentType: 'image/jpeg' }));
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
    const probeGoal = other.fixture.goals[1].id;
    await rejected(client.from('coach_goals').delete().eq('id', probeGoal).select('id'));
    assert.equal((await ok(other.client.from('coach_goals').select('id,target').eq('id', probeGoal).single())).id, probeGoal);
    assert.equal((await ok(other.client.from('profiles').select('name').eq('id', other.id).single())).name, other.fixture.profile.name);
    assert.equal((await ok(other.client.from('coach_goals').select('target').eq('id', other.fixture.goals[0].id).single())).target, other.fixture.goals[0].target);
    assertRecord(await snapshot(other.client), other.fixture);
    pass('Lectura, modificación y eliminación ajenas por PostgREST ' + label + ' → ' + other.label);
    step = 'aislamiento Storage ' + label + ' contra ' + other.label;
    for (const [bucket, path] of [['avatars', other.fixture.profile.avatar_path], ['meal-photos', other.fixture.meals[0].photo_path]]) {
      await rejected(client.storage.from(bucket).download(path));
      await rejected(client.storage.from(bucket).createSignedUrl(path, 60));
      await rejected(client.storage.from(bucket).update(path, photo, { contentType: 'image/jpeg' }));
      await stored(other.client, bucket, path, photo);
    }
    for (const [bucket, path, bytes] of [
      ['avatars', other.id + '/profile.webp', webp],
      ['meal-photos', other.id + '/isolation-8d2a.jpg', photo],
    ]) {
      await stored(other.client, bucket, path, bytes);
      await rejected(client.storage.from(bucket).remove([path]));
      await stored(other.client, bucket, path, bytes);
    }
    pass('Descarga, firma, modificación y eliminación ajenas por Storage ' + label + ' → ' + other.label);
  }

  step = 'cierre de las sesiones sintéticas';
  for (const { client } of sessions) await ok(client.auth.signOut({ scope: 'local' }));
  pass('Sesiones sintéticas cerradas');
  console.log('HOSTED_AB_OK ' + passed);
} catch (error) {
  if (error instanceof SyntaxError || error instanceof TypeError) console.error('Falló ' + step + '.');
  else if (error.message.startsWith('Solicitud rechazada:')) console.error('Falló ' + step + '. ' + error.message);
  else console.error('Falló la comprobación de ' + step + '.');
  process.exitCode = 1;
}
