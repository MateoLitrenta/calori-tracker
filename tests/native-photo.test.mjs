import assert from 'node:assert/strict';
import test from 'node:test';
import { createNativePhotoPicker, nativePhotoCameraMethods } from '../src/lib/nativePhoto.ts';

const iosPhoto = { webPath: 'capacitor://localhost/_capacitor_file_/tmp/fake-photo.jpg' };
const androidPhoto = { webPath: 'https://localhost/_capacitor_file_/data/user/0/fake/cache/fake-photo.png' };
const jpeg = Uint8Array.of(255, 216, 255, 224, 0, 0, 0, 0);
const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);

function fixture(overrides = {}) {
  const calls = [];
  const openPlugin = async () => ({
    takePhoto: async options => { calls.push({ method: 'camera', options }); return iosPhoto; },
    chooseFromGallery: async options => { calls.push({ method: 'gallery', options }); return { results: [androidPhoto] }; },
    ...overrides.plugin,
  });
  const fetchPhoto = async (url, options) => {
    calls.push({ method: 'read', url, options });
    return new Response(url.endsWith('.png') ? png : jpeg, { headers: { 'Content-Type': 'application/octet-stream' } });
  };
  return {
    calls,
    pick: createNativePhotoPicker({ available: () => true, openPlugin, fetchPhoto, ...overrides.dependencies }),
  };
}

test('photos use a single local native file with typed contents and no metadata or gallery write', async () => {
  const { calls, pick } = fixture();
  const camera = await pick('camera');
  const gallery = await pick('gallery');
  assert.equal(camera.status, 'selected');
  assert.equal(gallery.status, 'selected');
  assert.equal(camera.file.type, 'image/jpeg');
  assert.equal(gallery.file.type, 'image/png');
  assert.equal(camera.file.name, 'photo.jpg');
  assert.equal(gallery.file.name, 'photo.png');
  assert.deepEqual(new Uint8Array(await camera.file.arrayBuffer()), jpeg);
  assert.deepEqual(new Uint8Array(await gallery.file.arrayBuffer()), png);
  assert.equal(calls[0].options.saveToGallery, false);
  assert.equal(calls[0].options.correctOrientation, true);
  assert.equal(calls[0].options.includeMetadata, false);
  assert.equal(calls[2].options.allowMultipleSelection, false);
  assert.equal(calls[2].options.includeMetadata, false);
  assert.deepEqual(calls.filter(call => call.method === 'read').map(call => [call.url, call.options.credentials, call.options.redirect]),
    [[iosPhoto.webPath, 'omit', 'error'], [androidPhoto.webPath, 'omit', 'error']]);
});

test('cancellation and native failures map to distinct lookup states without leaking native data', async () => {
  for (const [code, expected] of [
    ['OS-PLUG-CAMR-0006', 'cancelled'], ['OS-PLUG-CAMR-0020', 'cancelled'],
    ['OS-PLUG-CAMR-0003', 'denied'], ['OS-PLUG-CAMR-0005', 'denied'],
    ['OS-PLUG-CAMR-0007', 'unavailable'], ['OS-PLUG-CAMR-0008', 'unsupported'], ['OTHER', 'failed'],
  ]) {
    const { pick, calls } = fixture({ plugin: { takePhoto: async () => { throw { code, message: 'private native file path' }; } } });
    assert.deepEqual(await pick('camera'), { status: expected });
    assert.equal(calls.length, 0);
  }
  const empty = fixture({ plugin: { chooseFromGallery: async () => ({ results: [] }) } });
  assert.deepEqual(await empty.pick('gallery'), { status: 'cancelled' });
  const web = fixture({ dependencies: { available: () => false } });
  assert.deepEqual(await web.pick('camera'), { status: 'unavailable' });
  assert.deepEqual(web.calls, []);
});

test('invalid paths, empty copies, unreadable data and excessive files stay out of drafts', async () => {
  for (const webPath of ['https://public.example/_capacitor_file_/tmp/x',
    'file:///private/tmp/item', 'capacitor://localhost/assets/logo.png',
    'https://localhost:4242/_capacitor_file_/tmp/item',
    'capacitor://localhost/_capacitor_file_/tmp/item?x=y']) {
    const item = fixture({ plugin: { takePhoto: async () => ({ webPath }) } });
    assert.deepEqual(await item.pick('camera'), { status: 'failed' });
    assert.deepEqual(item.calls, []);
  }
  for (const [response, expected] of [
    [new Response(), 'failed'],
    [new Response('not an image', { headers: { 'Content-Type': 'image/jpeg' } }), 'unsupported'],
    [new Response(jpeg, { headers: { 'Content-Length': String(13 * 1024 * 1024) } }), 'failed'],
    [new Response(new Uint8Array(12 * 1024 * 1024 + 1)), 'failed'],
  ]) {
    const item = fixture({ dependencies: { fetchPhoto: async () => response } });
    assert.deepEqual(await item.pick('camera'), { status: expected });
  }
});

test('late camera results are discarded on leaving the owner and simultaneous picker calls are suppressed', async () => {
  const started = Promise.withResolvers();
  const result = Promise.withResolvers();
  const { pick, calls } = fixture({ plugin: { takePhoto: async () => { started.resolve(); return result.promise; } } });
  const previous = new AbortController();
  const pending = pick('camera', previous.signal);
  await started.promise;
  previous.abort();
  assert.deepEqual(await pick('gallery'), { status: 'cancelled' });
  result.resolve(iosPhoto);
  assert.deepEqual(await pending, { status: 'cancelled' });
  assert.deepEqual(calls, []);
  assert.equal((await pick('gallery')).status, 'selected');
});

test('aborting after a file response has started still discards the previous owner result', async () => {
  const requested = Promise.withResolvers();
  const released = Promise.withResolvers();
  const owner = new AbortController();
  const { pick } = fixture({ dependencies: {
    fetchPhoto: async (_url, options) => {
      assert.equal(options.signal, owner.signal);
      requested.resolve();
      return released.promise;
    },
  } });
  const pending = pick('camera', owner.signal);
  await requested.promise;
  owner.abort();
  let cancelled = false;
  const stream = new ReadableStream({ cancel: () => { cancelled = true; } });
  released.resolve(new Response(stream));
  assert.deepEqual(await pending, { status: 'cancelled' });
  assert.equal(cancelled, true);
});

test('the Capacitor camera proxy is wrapped before Promise resolution can access then', async () => {
  const properties = [];
  const camera = new Proxy({
    takePhoto: async () => iosPhoto,
    chooseFromGallery: async () => ({ results: [androidPhoto] }),
  }, {
    get(target, property, receiver) {
      properties.push(property);
      if (property === 'then') return () => assert.fail('Capacitor proxy was treated as a promise');
      return Reflect.get(target, property, receiver);
    },
  });
  const { pick } = fixture({ dependencies: { openPlugin: async () => nativePhotoCameraMethods(camera) } });
  assert.equal((await pick('camera')).status, 'selected');
  assert.equal((await pick('gallery')).status, 'selected');
  assert.deepEqual(properties, ['takePhoto', 'chooseFromGallery']);
});

test('the iOS system gallery bypasses Camera and an unavailable iOS camera stops before opening it', async () => {
  const file = new File([jpeg], 'photo.jpg', { type: 'image/jpeg' });
  const { pick, calls } = fixture({ dependencies: {
    checkCamera: async () => false,
    openSystemGallery: async () => ({ status: 'selected', file }),
  } });
  assert.deepEqual(await pick('gallery'), { status: 'selected', file });
  assert.deepEqual(await pick('camera'), { status: 'unavailable' });
  assert.deepEqual(calls, []);
});

test('a result from the iOS system gallery cannot reach a cancelled draft', async () => {
  const late = Promise.withResolvers();
  const owner = new AbortController();
  const { pick, calls } = fixture({ dependencies: {
    openSystemGallery: signal => {
      assert.equal(signal, owner.signal);
      return late.promise;
    },
  } });
  const pending = pick('gallery', owner.signal);
  owner.abort();
  late.resolve({ status: 'selected', file: new File([jpeg], 'photo.jpg') });
  assert.deepEqual(await pending, { status: 'cancelled' });
  assert.deepEqual(calls, []);
});
