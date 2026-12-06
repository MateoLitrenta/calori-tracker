import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAndroidAuthStorage } from '../src/lib/androidAuthStorage.ts';

const url = 'http://10.0.2.2:54321';
const key = 'sb-10-auth-token';
const flowKey = `${key}-flow-syntheticFlow-code-verifier`;
const verifierIndex = `${key}-flows-code-verifier`;
const legacyKey = `${key}-code-verifier`;

function fixture(initialEntries = {}) {
  const old = new Map(Object.entries(initialEntries));
  const legacy = {
    get length() { return old.size; },
    key: index => [...old.keys()][index] ?? null,
    getItem: key => old.get(key) ?? null,
    removeItem: key => old.delete(key),
  };
  let saved;
  const calls = [];
  const bridge = {
    async initialize({namespace, legacy}) {
      calls.push('initialize');
      assert.equal(namespace, key);
      saved ??= new Map(Object.entries(legacy));
    },
    async get({key}) { return {value:saved.get(key)}; },
    async set({key, value}) { saved.set(key, value); },
    async remove({key}) { saved.delete(key); },
  };
  return { old, legacy, calls, bridge };
}

test('Android migrates only the configured Supabase session and pending PKCE keys', async () => {
  const {old, legacy, calls, bridge} = fixture({
    [key]:'synthetic session', [flowKey]:'synthetic flow verifier', [verifierIndex]:'["syntheticFlow"]',
    [legacyKey]:'synthetic compatibility verifier', [`${key}-user`]:'synthetic user',
    'sb-other-auth-token':'different namespace', [`${key}-other`]:'unrelated key', 'calori-theme':'dark',
  });
  const settings = createAndroidAuthStorage(url, bridge, legacy);
  assert.equal(settings.storageKey, key);
  assert.deepEqual(await Promise.all([
    settings.storage.getItem(key), settings.storage.getItem(flowKey), settings.storage.getItem(verifierIndex),
    settings.storage.getItem(legacyKey), settings.storage.getItem(`${key}-user`),
  ]), ['synthetic session', 'synthetic flow verifier', '["syntheticFlow"]', 'synthetic compatibility verifier', 'synthetic user']);
  assert.deepEqual(calls, ['initialize']);
  assert.deepEqual([...old.keys()], ['sb-other-auth-token', `${key}-other`, 'calori-theme']);
});

test('Android keeps the durable logout across another initialization even if WebView state is stale', async () => {
  const {old, legacy, bridge} = fixture({[key]:'stale synthetic session'});
  const first = createAndroidAuthStorage(url, bridge, legacy).storage;
  await first.setItem(key, 'new synthetic session');
  await first.removeItem(key);
  old.set(key, 'stale synthetic session');
  const reopened = createAndroidAuthStorage(url, bridge, legacy).storage;
  assert.equal(await reopened.getItem(key), null);
  assert.equal(old.has(key), false);
});

test('Android keeps the legacy copy when native initialization fails and permits a clean retry', async () => {
  const {old, legacy, bridge} = fixture({[key]:'synthetic session'});
  const initialize = bridge.initialize;
  let fail = true;
  bridge.initialize = async options => {
    if (fail) throw new Error('synthetic write failure');
    await initialize(options);
  };
  const { storage } = createAndroidAuthStorage(url, bridge, legacy);
  await assert.rejects(storage.getItem(key), /synthetic write failure/);
  assert.equal(old.get(key), 'synthetic session');
  fail = false;
  assert.equal(await storage.getItem(key), 'synthetic session');
  assert.equal(old.has(key), false);
});
