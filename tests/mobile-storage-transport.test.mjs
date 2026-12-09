import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { createNativeSupabaseFetch } from '../src/lib/caloriApi.ts';
import { ensureMealPhotoUploaded } from '../src/lib/entrySubmission.ts';
import { validateMobileEnvironment } from '../src/lib/mobileEnvironment.ts';

const environment = validateMobileEnvironment({
  VITE_CALORI_MOBILE: 'true', VITE_CALORI_MOBILE_LAB_ACK: 'synthetic-only',
  VITE_CALORI_API_ORIGIN: 'http://10.0.2.2:8787', VITE_CALORI_SUPABASE_URL: 'http://10.0.2.2:54321',
  VITE_CALORI_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_lab_key',
});
const owner = '10000000-0000-4000-8000-000000000001';
const otherOwner = '10000000-0000-4000-8000-000000000002';
const avatarPath = owner + '/profile.webp';
const mealPath = owner + '/2026-12-09/photo.jpg';
const bytes = Buffer.from([255, 216, 255, 0, 128, 176, 33, 255, 217]);
const photo = new Blob([bytes], { type: 'image/jpeg' });
const encoded = bytes.toString('base64');
const bearer = (sub = owner, role = 'authenticated') =>
  'Bearer fixture.' + Buffer.from(JSON.stringify({ sub, role })).toString('base64url') + '.fixture';
const storage = '/storage/v1/object/';
function sdk(nativeRequest) {
  return createClient(environment.supabaseUrl, environment.supabasePublishableKey, {
    accessToken: async () => bearer().slice(7),
    global: { fetch: createNativeSupabaseFetch(environment, nativeRequest) },
  }).storage;
}

const nativeResponse = (options, data, status = 200, contentType = 'application/json') => ({
  url: options.url, status, data, headers: { 'Content-Type': contentType },
});

test('the Storage SDK uploads bytes with multipart and downloads authenticated blobs on the native bridge', async t => {
  t.mock.method(globalThis, 'fetch', () => { throw new Error('WebView fetch must not be used'); });
  const calls = [];
  const api = sdk(async options => {
    calls.push(options);
    assert.equal(options.disableRedirects, true);
    assert.equal(options.headers.authorization, bearer());
    assert.equal(options.headers.apikey, environment.supabasePublishableKey);
    const path = new URL(options.url).pathname;
    if (options.method === 'POST') {
      assert.equal(path, storage + 'meal-photos/' + mealPath);
      assert.equal(options.headers['Content-Type'], 'multipart/form-data');
      assert.equal(options.headers['x-upsert'], 'false');
      assert.equal(options.dataType, 'formData');
      assert.deepEqual(options.data, [
        { key: 'cacheControl', value: '3600', type: 'string' },
        { key: '', value: encoded, type: 'base64File', fileName: 'photo.jpg', contentType: 'image/jpeg' },
      ]);
      return nativeResponse(options, { Key: 'meal-photos/' + mealPath }, 201);
    }
    if (options.method === 'DELETE') {
      assert.equal(path, storage + 'avatars');
      assert.deepEqual(options.data, { prefixes: [avatarPath] });
      return nativeResponse(options, [{ name: avatarPath }]);
    }
    assert.equal(options.method, 'GET');
    assert.equal(options.responseType, 'arraybuffer');
    assert.equal(options.headers['Cache-Control'], 'no-store');
    if (path === storage + 'authenticated/meal-photos/' + mealPath) {
      return nativeResponse(options, encoded + '\n', 200, 'image/jpeg');
    }
    assert.equal(path, storage + 'authenticated/avatars/' + avatarPath);
    return nativeResponse(options, encoded, 200, 'image/webp');
  });

  assert.equal((await api.from('meal-photos').upload(mealPath, photo, { contentType: 'image/jpeg' })).error, null);
  for (const [bucket, path, mimeType] of [['meal-photos', mealPath, 'image/jpeg'], ['avatars', avatarPath, 'image/webp']]) {
    const image = await api.from(bucket).download(path);
    assert.equal(image.error, null);
    assert.equal(image.data.type, mimeType);
    assert.deepEqual(Buffer.from(await image.data.arrayBuffer()), bytes);
  }
  assert.equal((await api.from('avatars').remove([avatarPath])).error, null);
  assert.equal(calls.length, 4);
});

test('native meal photo retries verify existing bytes instead of overwriting the immutable path', async () => {
  const calls = [];
  const api = sdk(async options => {
    calls.push(options);
    if (options.method === 'GET') return nativeResponse(options, encoded, 200, 'image/jpeg');
    assert.equal(options.headers['x-upsert'], 'false');
    assert.equal(options.data[1].value, encoded);
    if (calls.length === 1) throw new Error('Synthetic loss after storing photo');
    return nativeResponse(options, { statusCode: '409', message: 'Duplicate object' }, 409);
  });

  const intent = { blob: photo, path: mealPath, attempted: false, uploaded: false };
  const bucket = api.from('meal-photos');
  await assert.rejects(ensureMealPhotoUploaded(bucket, intent), /Tu borrador se conserva/);
  assert.equal(await ensureMealPhotoUploaded(bucket, intent), mealPath);
  assert.equal(await ensureMealPhotoUploaded(bucket, intent), mealPath);
  assert.equal(intent.uploaded, true);
  assert.deepEqual(calls.map(call => [call.method, new URL(call.url).pathname]), [
    ['POST', storage + 'meal-photos/' + mealPath],
    ['POST', storage + 'meal-photos/' + mealPath],
    ['GET', storage + 'authenticated/meal-photos/' + mealPath],
  ]);
});

test('the native private transport rejects unrelated owners, routes and invalid payloads before the bridge', async () => {
  let calls = 0;
  const request = createNativeSupabaseFetch(environment, async options => {
    calls++;
    return nativeResponse(options, {});
  });
  const headers = { authorization: bearer(), apikey: environment.supabasePublishableKey };
  const avatar = storage + 'avatars/' + avatarPath;
  const part = (blob) => {
    const form = new FormData();
    form.append('cacheControl', '3600');
    form.append('', blob);
    return form;
  };
  for (const [path, init] of [
    [avatar, { headers: { ...headers, authorization: bearer(otherOwner) } }],
    [avatar, { headers: { ...headers, authorization: bearer(owner, 'anon') } }],
    [avatar, { headers: { ...headers, authorization: 'Bearer fixture' } }],
    [avatar, { headers: { ...headers, apikey: 'fixture-wrong-key' } }],
    [storage + 'public/avatars/' + avatarPath, { headers }],
    [storage + 'sign/avatars/' + avatarPath, { headers }],
    [storage + 'unrelated/' + avatarPath, { headers }],
    [storage + 'meal-photos/' + owner + '/%252Fphoto.jpg', { headers }],
    [storage + 'meal-photos/' + owner + '/%2Fphoto.jpg', { headers }],
    [storage + 'meal-photos/' + owner + '/%b0', { headers }],
    [storage + 'meal-photos/' + owner + '/a//photo.jpg', { headers }],
    [avatar + '?transform=width:100', { headers }],
    [avatar, { method: 'POST', headers: { ...headers, 'x-upsert': 'true' }, body: part(photo) }],
    [avatar, { method: 'POST', headers: { ...headers, 'x-upsert': 'true' },
      body: part(new Blob([new Uint8Array(512 * 1024 + 1)], { type: 'image/webp' })) }],
    [storage + 'meal-photos/' + mealPath, { method: 'POST', headers: { ...headers, 'x-upsert': 'true' }, body: part(photo) }],
    [storage + 'avatars', { method: 'DELETE', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: [otherOwner + '/profile.webp'] }) }],
    [storage + 'avatars', { method: 'DELETE', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: [avatarPath, owner + '/profile.jpg'] }) }],
    [storage + 'meal-photos', { method: 'DELETE', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: [mealPath] }) }],
  ]) await assert.rejects(request(environment.supabaseUrl + path, init), /request/i);

  assert.equal(calls, 0);
});

test('download refuses partial responses, wrong MIME, malformed or oversized bodies and redirects', async () => {
  const path = environment.supabaseUrl + storage + 'meal-photos/' + mealPath;
  const headers = { authorization: bearer(), apikey: environment.supabasePublishableKey };
  for (const buildResponse of [
    options => nativeResponse(options, encoded, 206, 'image/jpeg'),
    options => nativeResponse(options, encoded, 200, 'image/png'),
    options => nativeResponse(options, '!', 200, 'image/jpeg'),
    options => nativeResponse(options, Buffer.alloc(1024 * 1024 + 1).toString('base64'), 200, 'image/jpeg'),
    options => ({ ...nativeResponse(options, encoded, 200, 'image/jpeg'), url: 'https://example.invalid/photo.jpg' }),
  ]) {
    const fetchPhoto = createNativeSupabaseFetch(environment, async options => buildResponse(options));
    await assert.rejects(fetchPhoto(path, { headers }), /request/i);
  }

  const api = sdk(async options => nativeResponse(options, { statusCode: '404', message: 'Object not found' }, 404));
  const missing = await api.from('meal-photos').download(mealPath);
  assert.equal(missing.error.status, 404);
  assert.equal(missing.data, null);
});
