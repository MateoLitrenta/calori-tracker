import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { startMobileLab } from './mobile-lab.mjs';

const originalFetch = globalThis.fetch;
const origin = 'http://127.0.0.1:60321';
const container = 'supabase_db_calori-account-deletion-8c-local';
const publicKey = process.env.CALORI_MOBILE_LAB_PUBLISHABLE_KEY;
const serviceKey = process.env.CALORI_ACCOUNT_DELETION_SERVICE_KEY;
const nativeOrigins = ['http://127.0.0.1:4173', 'capacitor://localhost', 'https://localhost'];
assert.equal(process.env.CALORI_MOBILE_LAB_SUPABASE_URL, origin, 'Use the dedicated 8C stack');
assert.equal(process.env.CALORI_ACCOUNT_DELETION_LAB, 'synthetic-only');
assert.ok(!process.env.VERCEL && !process.env.VERCEL_ENV && publicKey && serviceKey);
assert.notEqual(serviceKey, publicKey);

function sql(command, readOnly = false) {
  return execFileSync('docker', ['exec', '-i', container, 'psql', '-XAtq', '-U', 'postgres',
    '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
    input: readOnly ? 'begin read only;\n' + command + '\ncommit;\n' : command,
    encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
}

function fixtureId(userId) {
  assert.match(userId, /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
  return userId;
}

function supabase(path, { token, admin = false, headers, ...options } = {}) {
  assert.ok(path.startsWith('/') && !path.startsWith('//'));
  return originalFetch(origin + path, {
    ...options, redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: { apikey: admin ? serviceKey : publicKey,
      ...(admin && !serviceKey.startsWith('sb_secret_') ? { Authorization: 'Bearer ' + serviceKey } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
  });
}

function authPost(path, data, admin = false) {
  return supabase('/auth/v1/' + path, {
    method: 'POST', admin, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
}

function requireOk(result, label) {
  assert.ok(result.ok, label + ' HTTP ' + result.status);
  return result;
}

async function fixture(label) {
  const email = 'calori-8c-' + label + '-' + randomUUID() + '@example.test';
  const password = randomBytes(24).toString('hex');
  const created = await requireOk(await authPost('admin/users', { email, password, email_confirm: true }, true), 'Synthetic Auth create').json();
  const login = await requireOk(await authPost('token?grant_type=password', { email, password }), 'Synthetic Auth login').json();
  assert.equal(login.user.id, created.id);
  assert.ok(login.access_token && login.refresh_token);
  return { id: fixtureId(created.id), email, password, token: login.access_token, refresh: login.refresh_token };
}

const avatarFixture = await readFile(new URL('../../public/landing/meal-demo.webp', import.meta.url));
const mealFixture = await readFile(new URL('../../public/landing/product/compartir.jpg', import.meta.url));
const files = [['avatars', 'profile.webp', 'image/webp', avatarFixture],
  ['meal-photos', 'history/meal.jpg', 'image/jpeg', mealFixture],
  ['meal-photos', 'orphan/unreferenced.jpg', 'image/jpeg', mealFixture]];

function storagePath(bucket, id, file) {
  return bucket + '/' + id + '/' + file;
}

function upload(who, file) {
  const [bucket, path, type, body] = file;
  return supabase('/storage/v1/object/' + storagePath(bucket, who.id, path), {
    method: 'POST', token: who.token, headers: { 'Content-Type': type }, body,
  });
}

async function seed(who) {
  const id = fixtureId(who.id);
  const day = randomUUID();
  for (const file of files) requireOk(await upload(who, file), 'Authenticated Storage upload');
  sql(`begin;
    insert into public.profiles(id,user_id,name,avatar_path) values ('${id}','${id}','8C synthetic','${id}/profile.webp');
    insert into public.daily_logs(id,user_id,profile_id,date,steps,water_ml,weight)
      values ('${day}','${id}','${id}',coach_private.today(),2200,750,67);
    insert into public.meals(user_id,daily_log_id,date,description,calories,photo_path,protein_g,carbs_g,fat_g)
      values ('${id}','${day}',coach_private.today(),'Synthetic meal',170,'${id}/history/meal.jpg',12,17,6);
    insert into public.workouts(user_id,daily_log_id,activity_name,duration_min,calories_burned)
      values ('${id}','${day}','Synthetic walk',10,45);
    insert into public.coach_goals(id,user_id,type,target,start_date,end_date)
      values (gen_random_uuid(),'${id}','workout_sessions',2,coach_private.today(),coach_private.today()+7);
    insert into ai_private.daily_usage (user_id,quota_day,category,used,daily_limit,last_allowed)
      values ('${id}',current_date,'audio',1,10,true);
    insert into calori_records_private.owner_state(user_id) values ('${id}') on conflict do nothing;
    insert into calori_records_private.record_operations(user_id,operation_id,request_hash,result)
      values ('${id}',gen_random_uuid(),decode(repeat('2a',32),'hex'),'{}');
    insert into commercial_private.ai_operations
      (user_id,operation_id,operation,modality,fingerprint,requires_goals,state,reserved_at,expires_at,settled_at)
      values ('${id}',gen_random_uuid(),'transcribe','audio',repeat('a',64),false,'consumed',
      now(),now()+interval '1 minute',now());
    commit;`);
}

const ownedTables = [['auth.users', 'id'], ['auth.sessions', 'user_id'], ['auth.identities', 'user_id'],
  ['auth.refresh_tokens', 'user_id'], ['public.profiles', 'user_id'],
  ['public.daily_logs', 'user_id'], ['public.meals', 'user_id'], ['public.workouts', 'user_id'],
  ['public.coach_goals', 'user_id'], ['ai_private.daily_usage', 'user_id'], ['calori_records_private.owner_state', 'user_id'],
  ['calori_records_private.record_operations', 'user_id'], ['commercial_private.ai_operations', 'user_id'],
  ['commercial_private.subscriptions', 'user_id']];

function snapshot(who) {
  const id = fixtureId(who.id);
  const queries = ownedTables.map(([table, owner]) => {
    // GoTrue advances its sign-in timestamps even if authenticated deletion is blocked.
    const row = table === 'auth.users' ? "(to_jsonb(t)-'last_sign_in_at'-'updated_at')" : 'to_jsonb(t)';
    return `'${table}',(select json_build_array(count(*),
      md5(coalesce(string_agg(${row}::text,',' order by ${row}::text),''))) from ${table} t where t.${owner}='${id}')`;
  });
  queries.push(`'storage.objects',(select json_build_array(count(*),
    md5(coalesce(string_agg(bucket_id||':'||name,',' order by bucket_id,name),''))) from storage.objects
    where name like '${id}/%')`);
  return JSON.parse(sql('select json_build_object(' + queries.join(',') + ');', true));
}

function deletion(who) {
  const operationId = randomUUID(), recoverySecret = randomBytes(32).toString('hex');
  return { start: { action: 'start', operationId, recoverySecret, password: who.password },
    resume: { action: 'resume', operationId, recoverySecret } };
}

async function getObject(who, [bucket, file], owner = who.id) {
  return supabase('/storage/v1/object/authenticated/' + storagePath(bucket, owner, file), { token: who.token });
}

function bytesByIdentity(who) {
  return Promise.all(files.map(async (file) => Buffer.from(await requireOk(await getObject(who, file), 'Storage download').arrayBuffer())));
}

test('synthetic 8C deletion with real local Auth, PostgreSQL and Storage', { timeout: 90_000 }, async t => {
  assert.equal(sql("select count(*) from auth.users where email is null or lower(email) not like '%@example.test';", true), '0');
  assert.equal(sql("select (to_regprocedure('public.calori_read_account_deletion(uuid,text)') is not null)::int;", true), '1');
  const [a, b, commercial, interrupted, legacy, wrongOwner] = await Promise.all(
    ['a', 'b', 'billing', 'interrupted', 'legacy', 'old-owner'].map(fixture));
  await Promise.all([seed(a), seed(b)]);
  const legacyFile = ['meal-photos', 'ambiguous.jpg', 'image/jpeg', mealFixture];
  requireOk(await upload(legacy, legacyFile), 'Synthetic legacy Storage upload');
  // Simulate a preexisting legacy ownership mismatch without changing object bytes.
  sql(`update storage.objects set owner_id='${fixtureId(wrongOwner.id)}'
    where bucket_id='meal-photos' and name='${fixtureId(legacy.id)}/ambiguous.jpg';`);
  sql(`insert into commercial_private.subscriptions(user_id,plan_id,price_id,billing_period,status,source,period_starts_at,period_ends_at)
    values ('${fixtureId(commercial.id)}','pro','pro-month-usd-v1','month','active','manual',now()-interval '1 day',now()+interval '29 days');`);
  const beforeA = snapshot(a), beforeB = snapshot(b), beforeBilling = snapshot(commercial), beforeLegacy = snapshot(legacy);
  assert.equal(beforeA['public.meals'][0], 1);
  assert.equal(beforeA['public.coach_goals'][0], 1);
  assert.equal(beforeB['storage.objects'][0], 3);
  const bytesB = await bytesByIdentity(b);
  await bytesByIdentity(a);
  assert.ok(!(await getObject(b, files[0], a.id)).ok, 'B must have no read access to A');
  const signed = await requireOk(await supabase('/storage/v1/object/sign/avatars/' + a.id + '/profile.webp', {
    method: 'POST', token: a.token, headers: { 'Content-Type': 'application/json' }, body: '{"expiresIn":60}',
  }), 'Presigned URL issued for A').json();
  const signedPath = '/storage/v1' + signed.signedURL;
  assert.ok(signedPath.startsWith('/storage/v1/object/sign/avatars/'));
  requireOk(await supabase(signedPath), 'Presigned URL before deletion');

  const expectedStorage = '/storage/v1/object/meal-photos';
  const trace = { failedStorage: 0, deletedAuthButLostResponse: 0 };
  let pauseStorage = false, unpause, blockedSignal;
  const blockedStorage = new Promise(resolve => { blockedSignal = resolve; });
  const continueStorage = new Promise(resolve => { unpause = resolve; });
  const defaultCapability = process.env.CALORI_ACCOUNT_DELETION_LAB;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(url.origin, origin, 'Every backend call must target the dedicated loopback stack');
    if (init?.method === 'DELETE' && url.pathname === expectedStorage) {
      if (trace.failedStorage === 0) {
        trace.failedStorage++;
        return new Response(null, { status: 503 });
      }
      if (pauseStorage) {
        pauseStorage = false;
        blockedSignal();
        await continueStorage;
      }
    }
    const result = await originalFetch(input, init);
    if (init?.method === 'DELETE' && url.pathname === '/auth/v1/admin/users/' + interrupted.id && result.ok) {
      trace.deletedAuthButLostResponse++;
      return new Response(null, { status: 503 });
    }
    return result;
  };
  const lab = await startMobileLab({ supabaseUrl: origin, publishableKey: publicKey, port: 8888 }, { ephemeralPort: true });
  t.after(async () => {
    try { await lab.close(); }
    finally { globalThis.fetch = originalFetch; process.env.CALORI_ACCOUNT_DELETION_LAB = defaultCapability; }
  });
  const endpoint = lab.url + '/api/account/deletion';
  const invoke = async (body, who, caller = nativeOrigins[0]) => {
    const response = await originalFetch(endpoint, {
      method: 'POST', headers: { Origin: caller, 'Content-Type': 'application/json',
        ...(who ? { Authorization: 'Bearer ' + who.token } : {}) },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
    });
    for (const [name, value] of response.headers) {
      assert.ok(name !== 'apikey' && name !== 'authorization' && value !== serviceKey, 'No administrative auth headers');
    }
    const data = await response.json();
    assert.ok(Object.keys(data).every(key => key === 'status' || key === 'code'), 'No credentials or identity in result');
    return [response.status, data.code ?? data.status];
  };

  for (const caller of nativeOrigins) {
    const available = await originalFetch(endpoint, { headers: { Origin: caller } });
    assert.equal(available.headers.get('access-control-allow-origin'), caller);
    assert.deepEqual(await available.json(), { enabled: true });
    const options = await originalFetch(endpoint, { method: 'OPTIONS', headers: { Origin: caller } });
    assert.equal(options.status, 204);
  }
  assert.equal((await originalFetch(endpoint, { headers: { Origin: 'https://untrusted.example' } })).status, 403);
  const aOp = deletion(a);
  assert.deepEqual(await invoke(aOp.start), [401, 'unauthorized']);
  assert.deepEqual(await invoke({ ...aOp.start, userId: a.id }, b), [400, 'invalid_request']);
  assert.deepEqual(await invoke(aOp.start, b), [403, 'verification_failed']);
  assert.deepEqual(await invoke({ ...aOp.resume, recoverySecret: randomBytes(32).toString('hex') }), [404, 'not_found']);
  const protectedRpc = await supabase('/rest/v1/rpc/calori_read_account_deletion', {
    method: 'POST', token: b.token, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_operation_id: aOp.start.operationId, p_proof_hash: '0'.repeat(64) }),
  });
  assert.ok([401, 403, 404].includes(protectedRpc.status), 'Browser role cannot execute lifecycle RPCs');
  assert.deepEqual(await invoke(deletion(commercial).start, commercial), [409, 'commercial_blocked']);
  assert.deepEqual(snapshot(commercial), beforeBilling);
  assert.deepEqual(await invoke(deletion(legacy).start, legacy), [409, 'manual_review']);
  assert.deepEqual(snapshot(legacy), beforeLegacy);
  requireOk(await getObject(legacy, legacyFile), 'Ambiguous legacy Storage still intact');
  assert.deepEqual(snapshot(a), beforeA);
  assert.deepEqual(snapshot(b), beforeB);

  assert.deepEqual(await invoke(aOp.start, a, nativeOrigins[1]), [202, 'pending']);
  assert.equal(trace.failedStorage, 1);
  assert.deepEqual(await invoke({ ...aOp.resume, recoverySecret: randomBytes(32).toString('hex') }, b), [404, 'not_found']);
  assert.ok(!(await getObject(a, files[0])).ok, 'Avatar no longer readable after partial deletion');
  assert.equal(snapshot(a)['auth.users'][0], 1, 'Auth remains until verified storage purge');
  assert.ok(snapshot(a)['storage.objects'][0] < beforeA['storage.objects'][0], 'Partial removal reached real Storage');
  assert.deepEqual(snapshot(b), beforeB);

  pauseStorage = true;
  const retry = invoke(aOp.resume, undefined, nativeOrigins[2]);
  await Promise.race([blockedStorage, new Promise((_, reject) => setTimeout(() => reject(new Error('No Storage request after resume')), 3000).unref())]);
  try {
    const lateUpload = await upload(a, ['meal-photos', 'late/write.jpg', 'image/jpeg', mealFixture]);
    assert.ok(!lateUpload.ok, 'Old session cannot upload during the frozen operation');
    const lateWrite = await supabase('/rest/v1/profiles?id=eq.' + a.id, { method: 'PATCH', token: a.token,
      headers: { 'Content-Type':'application/json', Prefer: 'return=representation' },
      body: JSON.stringify({ name: 'Write after freeze' }) });
    if (lateWrite.ok) assert.deepEqual(await lateWrite.json(), []);
  } finally { unpause(); }
  const results = await Promise.all([retry, invoke(aOp.resume)]);
  for (const result of results) assert.ok(result[0] === 200 || result[0] === 202);
  assert.deepEqual(await invoke(aOp.resume), [200, 'completed']);
  assert.equal(sql(`select (user_id is null and prepared and completed_at is not null)::int
    from account_deletion_private.operations where operation_id='${fixtureId(aOp.resume.operationId)}';`, true), '1');
  for (const [label, value] of Object.entries(snapshot(a))) assert.equal(value[0], 0, 'A row removed: ' + label);
  for (const file of files) assert.ok(!(await getObject(a, file)).ok, 'A private file unavailable');
  assert.ok(!(await supabase(signedPath)).ok, 'A signed URL cannot recover deleted bytes');
  assert.ok(!(await authPost('token?grant_type=password', { email: a.email, password: a.password })).ok, 'A cannot log in');
  assert.ok(!(await authPost('token?grant_type=refresh_token', { refresh_token: a.refresh })).ok, 'A old refresh token is ineffective');
  const oldRead = await supabase('/rest/v1/profiles?id=eq.' + a.id, { token: a.token });
  if (oldRead.ok) assert.deepEqual(await oldRead.json(), []);
  assert.deepEqual(snapshot(b), beforeB);
  assert.deepEqual(await bytesByIdentity(b), bytesB);
  assert.deepEqual(snapshot(commercial), beforeBilling);

  const interruption = deletion(interrupted);
  assert.deepEqual(await invoke(interruption.start, interrupted), [202, 'pending']);
  assert.equal(trace.deletedAuthButLostResponse, 1);
  assert.equal(snapshot(interrupted)['auth.users'][0], 0);
  assert.deepEqual(await invoke(interruption.resume), [200, 'completed']);
  assert.deepEqual(snapshot(b), beforeB);

  process.env.CALORI_ACCOUNT_DELETION_LAB = '';
  assert.deepEqual(await (await originalFetch(endpoint)).json(), { enabled: false });
  assert.deepEqual(await invoke(deletion(b).start, b), [503, 'unavailable']);
  assert.deepEqual(snapshot(b), beforeB);
  console.log(JSON.stringify({
    evidence: 'calori-8c-isolated-local', synthetic: true, auth: 'real local', postgres: 'real local', storage: 'real local',
    originHeaderChecks: ['web', 'capacitor-ios', 'capacitor-android'], a: { gone: true, signedUrlGone: true,
      authenticationRejected: true, refreshRejected: true, oldTokenRetrievesNoProfile: true, repeated: 200 },
    b: { identityAndDataUnchanged: true, byteIdenticalFiles: bytesB.length },
    owningAccountRequired: true, invalidRecoveryProofRejected: true, receiptContainsNoUserId: true, commercialBlocked: true, ambiguousLegacyStorageBlocked: true, storageFailureThenRetry: true,
    writesDuringDeletionBlocked: true, lostResponseAfterAuthDeletionRecovered: true, disabledEndpoint: true,
  }));
});
