import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { createNativeSupabaseFetch } from '../src/lib/caloriApi.ts';
import { validateMobileEnvironment } from '../src/lib/mobileEnvironment.ts';

const environment = validateMobileEnvironment({
  VITE_CALORI_MOBILE: 'true', VITE_CALORI_MOBILE_LAB_ACK: 'synthetic-only',
  VITE_CALORI_API_ORIGIN: 'http://10.0.2.2:8787',
  VITE_CALORI_SUPABASE_URL: 'http://10.0.2.2:54321',
  VITE_CALORI_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_lab_key',
});
const owner = '10000000-0000-4000-8000-000000000001';
const user = { id: owner, aud: 'authenticated', role: 'authenticated',
  email: 'native-fixture@example.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const expiresAt = Math.floor(Date.now() / 1000) + 3600;
const token = sequence => [
  Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
  Buffer.from(JSON.stringify({ sub: owner, exp: expiresAt, sequence })).toString('base64url'),
  'synthetic-signature',
].join('.');
const session = sequence => ({ access_token: token(sequence), refresh_token: 'synthetic-refresh-' + sequence,
  expires_in: 3600, token_type: 'bearer', user });
const response = (options, data, status = 200, headers = {}) => ({
  url: options.url, status, data, headers: { 'Content-Type': 'application/json', ...headers },
});
function client(nativeRequest, auth = {}) {
  return createClient(environment.supabaseUrl, environment.supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'pkce', ...auth },
    global: { fetch: createNativeSupabaseFetch(environment, nativeRequest) },
  });
}

test('the real Supabase SDK signs in, verifies the user and refreshes tokens over the native bridge', async t => {
  let webRequests = 0;
  t.mock.method(globalThis, 'fetch', async () => { webRequests++; throw new Error('WebView fetch must not be used'); });
  const calls = [];
  const supabase = client(async options => {
    calls.push(options);
    const url = new URL(options.url);
    assert.equal(url.origin, environment.supabaseUrl);
    assert.equal(options.headers.apikey, environment.supabasePublishableKey);
    assert.equal(options.disableRedirects, true);
    assert.equal(options.connectTimeout, 10_000);
    assert.equal(options.readTimeout, 30_000);
    if (url.pathname === '/auth/v1/user') {
      assert.equal(options.headers.authorization, 'Bearer ' + token(1));
      return response(options, user);
    }
    assert.equal(url.pathname, '/auth/v1/token');
    assert.match(options.headers['content-type'], /^application\/json/i);
    if (url.searchParams.get('grant_type') === 'password') {
      assert.equal(options.data.email, user.email);
      if (options.data.password === 'synthetic-invalid') return response(options,
        { msg: 'Synthetic invalid credentials', error_code: 'invalid_credentials' }, 400);
      assert.equal(options.data.password, 'synthetic-password');
      return response(options, session(1));
    }
    assert.equal(url.searchParams.get('grant_type'), 'refresh_token');
    assert.equal(options.data.refresh_token, 'synthetic-refresh-1');
    return response(options, session(2));
  });
  const signedIn = await supabase.auth.signInWithPassword({ email: user.email, password: 'synthetic-password' });
  assert.equal(signedIn.error, null);
  assert.equal(signedIn.data.session.access_token, token(1));
  assert.equal((await supabase.auth.getUser()).data.user.id, owner);
  const refreshed = await supabase.auth.refreshSession();
  assert.equal(refreshed.error, null);
  assert.equal(refreshed.data.session.access_token, token(2));
  const invalid = await supabase.auth.signInWithPassword({ email: user.email, password: 'synthetic-invalid' });
  assert.equal(invalid.error.status, 400);
  assert.equal(invalid.error.code, 'invalid_credentials');
  assert.equal(calls.length, 4);
  assert.equal(webRequests, 0);
});

test('PKCE code exchange retains the SDK verifier and callback request semantics', async () => {
  const storageKey = 'calori-native-pkce-fixture';
  const values = new Map([[storageKey + '-code-verifier', '"synthetic-code-verifier"']]);
  let issued;
  const supabase = client(async options => {
    issued = options;
    return response(options, session(1));
  }, {
    persistSession: true, storageKey,
    storage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key) },
  });
  const result = await supabase.auth.exchangeCodeForSession('synthetic-auth-code');
  assert.equal(result.error, null);
  assert.equal(result.data.user.id, owner);
  assert.equal(new URL(issued.url).searchParams.get('grant_type'), 'pkce');
  assert.equal(issued.data.auth_code, 'synthetic-auth-code');
  assert.equal(issued.data.code_verifier, 'synthetic-code-verifier');
  assert.equal(values.has(storageKey + '-code-verifier'), false);
});

test('the real PostgREST client preserves bearer, schema, count headers, CRUD methods and RPC JSON', async () => {
  const calls = [];
  const supabase = client(async options => {
    const url = new URL(options.url);
    if (url.pathname === '/auth/v1/token') return response(options, session(1));
    calls.push(options);
    assert.equal(options.headers.apikey, environment.supabasePublishableKey);
    assert.equal(options.headers.authorization, 'Bearer ' + token(1));
    if (url.pathname === '/rest/v1/rpc/delete_my_daily_records') {
      assert.equal(options.method, 'POST');
      assert.deepEqual(options.data, {});
      return response(options, { deleted: 1 });
    }
    if (options.method === 'HEAD') return response(options, null, 200, { 'Content-Range': '*/1' });
    if (options.method === 'GET') {
      assert.equal(url.searchParams.get('id'), 'eq.' + owner);
      assert.equal(options.headers['accept-profile'], 'public');
      return response(options, [{ id: owner, full_name: 'Synthetic account' }], 206, { 'Content-Range': '0-0/1' });
    }
    assert.equal(options.headers['content-profile'], 'public');
    if (options.method === 'PATCH') {
      assert.deepEqual(options.data, { full_name: 'Updated synthetic account' });
      return response(options, { id: owner, ...options.data });
    }
    if (options.method === 'POST') return response(options, { id: 1, ...options.data }, 201);
    assert.equal(options.method, 'DELETE');
    return response(options, null, 204);
  });
  await supabase.auth.signInWithPassword({ email: user.email, password: 'synthetic-password' });
  const selected = await supabase.from('profiles').select('id,full_name', { count: 'exact' }).eq('id', owner);
  assert.equal(selected.error, null);
  assert.equal(selected.status, 206);
  assert.equal(selected.count, 1);
  assert.equal(selected.data[0].id, owner);
  const head = await supabase.from('profiles').select('id', { head: true, count: 'exact' });
  assert.equal(head.error, null);
  assert.equal(head.count, 1);
  assert.equal(head.data, null);
  const updated = await supabase.from('profiles').update({ full_name: 'Updated synthetic account' }).eq('id', owner).select().single();
  assert.equal(updated.error, null);
  assert.equal(updated.data.full_name, 'Updated synthetic account');
  const inserted = await supabase.from('daily_logs').insert({ user_id: owner, date: '2026-12-05' }).select().single();
  assert.equal(inserted.status, 201);
  assert.equal(inserted.data.user_id, owner);
  const removed = await supabase.from('daily_logs').delete().eq('id', 1);
  assert.equal(removed.status, 204);
  assert.equal(removed.data, null);
  assert.deepEqual((await supabase.rpc('delete_my_daily_records')).data, { deleted: 1 });
  assert.equal(calls.length, 6);
});

test('native Supabase rejects foreign origins, redirects, Storage and binary bodies without falling back', async () => {
  let issued = 0;
  const nativeRequest = async options => { issued++; return response(options, {}, 302, { Location: 'https://example.invalid' }); };
  const fetcher = createNativeSupabaseFetch(environment, nativeRequest);
  const headers = { apikey: environment.supabasePublishableKey, 'Content-Type': 'application/json' };
  for (const destination of ['https://example.invalid/rest/v1/profiles', environment.supabaseUrl + '/functions/v1/unknown']) {
    await assert.rejects(fetcher(destination, { headers }));
  }
  await assert.rejects(fetcher(environment.supabaseUrl + '/rest/v1/profiles', {
    method: 'POST', headers, body: new Blob(['{"synthetic":"blob"}'], { type: 'application/json' }),
  }), /Only JSON/);
  const supabase = client(nativeRequest);
  const uploaded = await supabase.storage.from('avatars').upload('synthetic.png', new Blob(['synthetic-image'], { type: 'image/png' }));
  assert.match(uploaded.error.message, /Storage is unavailable/);
  assert.equal(issued, 0);
  await assert.rejects(fetcher(new Request(environment.supabaseUrl + '/auth/v1/user', { headers })), /Calori API request failed/);
  assert.equal(issued, 1);
});

test('an aborted PostgREST request cannot apply a late native response', async () => {
  let started, complete;
  const issued = new Promise(resolve => { started = resolve; });
  const supabase = client(options => {
    if (new URL(options.url).pathname === '/auth/v1/token') return Promise.resolve(response(options, session(1)));
    started();
    return new Promise(resolve => { complete = () => resolve(response(options, [{ id: owner }])); });
  });
  await supabase.auth.signInWithPassword({ email: user.email, password: 'synthetic-password' });
  const controller = new AbortController();
  let consumed = 0;
  const result = Promise.resolve(supabase.from('profiles').select('id').abortSignal(controller.signal).throwOnError())
    .then(value => { consumed++; return value; });
  await issued;
  controller.abort();
  await assert.rejects(result, { name: 'AbortError' });
  complete();
  await Promise.resolve();
  assert.equal(consumed, 0);
});
