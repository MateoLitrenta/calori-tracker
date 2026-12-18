import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { createClient } from '@supabase/supabase-js';
import { createMobileAuthController, parseMobileAuthCallback } from '../src/lib/mobileAuth.ts';
import { createNativeSupabaseFetch } from '../src/lib/caloriApi.ts';
import { createRecoveryPasswordWriter } from '../src/lib/mobileRecoveryPassword.ts';
import { attachMobileLifecycle } from '../src/lib/mobileLifecycle.ts';
import { dispatchNativeBack, NATIVE_BACK_EVENT } from '../src/lib/nativeNavigation.ts';
import { resolveEntryRoute } from '../src/utils/entryRoute.ts';
import { attachNativeLegal } from '../src/lib/nativeLegal.ts';

test('ONB.1 terms and privacy use only the four packaged documents and can close without leaving the native app', async () => {
  const dom = new JSDOM('<a target="_blank">Calori</a>', { url: 'https://localhost/register' });
  const { document, HTMLDialogElement, Event, MouseEvent } = dom.window;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
  const detach = attachNativeLegal(document);
  const anchor = document.querySelector('a');
  for (const name of ['terms', 'terms-en', 'privacy', 'privacy-en']) {
    const path = '/legal/' + name + '.html';
    assert.match(await readFile(new URL('../public' + path, import.meta.url), 'utf8'), /<h1>/);
    anchor.href = path;
    anchor.click();
    const frame = document.querySelector('dialog[open] iframe');
    assert.equal(frame.getAttribute('src'), path);
    assert.equal(frame.getAttribute('sandbox'), '');
    assert.equal(frame.referrerPolicy, 'no-referrer');
    document.querySelector('dialog button').click();
    assert.equal(document.querySelector('dialog'), null);
  }
  anchor.href = 'https://foreign.invalid/legal/privacy.html';
  anchor.addEventListener('click', event => event.preventDefault());
  anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(document.querySelector('dialog'), null);
  detach();
  dom.window.close();
});

const session = (id, sessionId = 'synthetic-session', revision = 1) => ({
  user: { id },
  access_token: 'fixture.' + Buffer.from(JSON.stringify({ sub: id, session_id: sessionId, revision })).toString('base64url') + '.fixture',
});
const callback = (path = 'callback', code = 'synthetic-code-123') => `calorilab://auth/${path}?code=${code}`;

test('the shared client preserves web defaults and injects the local bridge only into a configured native build', async t => {
  const dataModule = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
  const source = await readFile(new URL('../src/lib/supabase.ts', import.meta.url), 'utf8');
  globalThis.__mobileClientCreations = 0;
  t.after(() => { delete globalThis.__mobileClientCreations; });
  const mobile = { apiOrigin: 'http://10.0.2.2:8787', supabaseUrl: 'http://10.0.2.2:54321', supabasePublishableKey: 'synthetic-public-key' };
  const loadClient = (environment, native, platform = 'ios') => {
    const imports = {
      '@capacitor/core': dataModule(`export const Capacitor = { getPlatform: () => ${JSON.stringify(platform)} };`),
      './androidAuthStorage.ts': dataModule('export function createAndroidAuthStorage(url) { return { storageKey: url, storage: {} }; }'),
      '@supabase/supabase-js': dataModule('export function createClient(...args) { globalThis.__mobileClientCreations++; return { args }; }'),
      './supabaseConfig.ts': dataModule('export const supabaseUrl = "https://web.example.test"; export const supabasePublishableKey = "web-public-key";'),
      './mobileEnvironment.ts': dataModule(`export const getMobileEnvironment = () => (${JSON.stringify(environment)}); export const isNativePlatform = () => ${native};`),
      './caloriApi.ts': dataModule('export function createNativeSupabaseFetch() { return function nativeLabFetch() {}; }'),
    };
    return import(dataModule(source.replace(/from ['"]([^'"]+)['"]/g, (_, specifier) => `from ${JSON.stringify(imports[specifier])}`)));
  };
  const web = (await loadClient(null, false)).supabase.args;
  assert.deepEqual(web, ['https://web.example.test', 'web-public-key', undefined]);
  const preview = (await loadClient(mobile, false)).supabase.args;
  assert.equal(preview[0], mobile.supabaseUrl);
  assert.deepEqual(preview[2].auth, { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true });
  assert.equal(preview[2].global, undefined);
  const native = (await loadClient(mobile, true)).supabase.args;
  assert.equal(native[0], mobile.supabaseUrl);
  assert.equal(native[1], mobile.supabasePublishableKey);
  assert.equal(native[2].global.fetch.name, 'nativeLabFetch');
  assert.equal(native[2].auth.storage, undefined);
  const android = (await loadClient(mobile, true, 'android')).supabase.args;
  assert.deepEqual(android[2].auth.storage, {});
  assert.equal(android[2].auth.storageKey, mobile.supabaseUrl);
  assert.equal(android[2].global.fetch.name, 'nativeLabFetch');
  const before = globalThis.__mobileClientCreations;
  await assert.rejects(loadClient(null, true), /Missing Calori mobile configuration/);
  assert.equal(globalThis.__mobileClientCreations, before, 'a wrong native bundle never instantiates the remote client');
});

test('mobile starts in access, onboarding or Home while web public routing stays unchanged', () => {
  for (const path of ['/', '/app', '/onboarding', '/unknown']) {
    assert.equal(resolveEntryRoute(path, false, undefined, true), '/login');
    assert.equal(resolveEntryRoute(path, false), '/');
  }
  assert.equal(resolveEntryRoute('/register', false, undefined, true), '/register');
  assert.equal(resolveEntryRoute('/', true, false, true), '/onboarding');
  assert.equal(resolveEntryRoute('/login', true, true, true), '/app');
});

test('native callbacks require the registered origin/path and a single PKCE code', () => {
  assert.deepEqual(parseMobileAuthCallback(callback('recovery') + '&sb_flow_id=flow_123456'), {
    flow: 'recovery', code: 'synthetic-code-123', flowId: 'flow_123456',
  });
  assert.deepEqual(parseMobileAuthCallback(callback()), { flow: 'access', code: 'synthetic-code-123' });
  for (const value of [
    'https://auth/recovery?code=synthetic-code-123', 'calorilab://other/recovery?code=synthetic-code-123',
    'calorilab://user@auth/recovery?code=synthetic-code-123', 'calorilab://auth:80/recovery?code=synthetic-code-123',
    'calorilab://auth/reset-password?code=synthetic-code-123', 'calorilab://auth/recovery/',
    'calorilab://auth/recovery?type=recovery', 'calorilab://auth/recovery?access_token=secret&refresh_token=secret',
    callback('recovery') + '#access_token=secret&type=recovery', callback() + '&code=second-code',
    callback() + '&sb_flow_id=short', callback() + '&sb_flow_id=flow_123456&sb_flow_id=flow_789123',
    callback() + '&type=recovery', callback() + '&redirect_to=https://example.com', 'broken-url',
    callback().replace('code=', 'co\tde='), callback('recovery', 'synthetic-\ncode-123'), callback() + ' ',
  ]) assert.equal(parseMobileAuthCallback(value), null, value);
  assert.deepEqual(parseMobileAuthCallback('calorilab://auth/recovery?error=expired&error_description=private-info'), { flow: 'recovery', error: true });
  assert.deepEqual(parseMobileAuthCallback('calorilab://auth/recovery#error=access_denied&error_code=otp_expired'), { flow: 'recovery', error: true });
  assert.equal(parseMobileAuthCallback('calorilab://auth/recovery#error=expired&access_token=secret'), null);
});

test('a real GoTrue expiry callback with duplicated errors shows generic feedback without exchanging', async () => {
  const params = 'error=access_denied&error_code=otp_expired&error_description=Synthetic+expired+link';
  const recovery = 'calorilab://auth/recovery?' + params;
  const fragment = '#' + params + '&sb=';
  let exchanges = 0;
  const controller = createMobileAuthController({ exchangeCodeForSession: async () => {
    exchanges++;
    return { data: { session: null }, error: null };
  } }, () => {});
  assert.equal(await controller.handleUrl(recovery + fragment), 'handled');
  assert.deepEqual(controller.getState(), { screen: 'recovery', access: { status: 'expired' } });
  for (const forged of [
    recovery + '&code=synthetic-code-123' + fragment,
    recovery.replace('otp_expired', 'different_error') + fragment,
    recovery + fragment + 'unexpected',
    recovery + fragment + '&sb=',
    recovery + fragment + '&access_token=fictitious',
  ]) assert.equal(await controller.handleUrl(forged), 'ignored');
  assert.equal(exchanges, 0);
  controller.dispose();
});

test('an expired signup flow from a cold Android Beta launch stays signed out and reports expiration', async () => {
  const callbacks = {
    authCallback: 'https://beta.example.test/mobile/auth/callback',
    recoveryCallback: 'https://beta.example.test/mobile/auth/recovery',
  };
  const storage = new Map();
  let challenge;
  let exchanges = 0;
  const makeClient = () => createClient('http://127.0.0.1:54321', 'synthetic-public-key', {
    auth: { flowType: 'pkce', detectSessionInUrl: false, autoRefreshToken: false, storageKey: 'android-confirmation-test',
      storage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) } },
    global: { fetch: async (input, options) => {
      const url = new URL(input);
      const body = JSON.parse(options.body);
      if (url.pathname.endsWith('/resend')) {
        assert.equal(url.searchParams.get('redirect_to'), callbacks.authCallback);
        assert.equal(body.code_challenge_method, 's256');
        challenge = body.code_challenge;
        return Response.json({});
      }
      assert.equal(url.pathname, '/auth/v1/token');
      assert.equal(url.searchParams.get('grant_type'), 'pkce');
      assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'), challenge);
      exchanges++;
      return Response.json({ code: 'flow_state_expired', msg: 'Synthetic provider detail' },
        { status: 422, headers: { 'x-supabase-api-version': '2024-01-01' } });
    } },
  });
  const sender = makeClient();
  const delivery = await sender.auth.resend({ type: 'signup', email: 'synthetic@example.test',
    options: { emailRedirectTo: callbacks.authCallback } });
  assert.equal(delivery.error, null);

  const revived = makeClient();
  const controller = createMobileAuthController(revived.auth, () => {}, callbacks);
  const url = callbacks.authCallback + '?code=synthetic-server-auth-code';
  try {
    await controller.handleUrl(url);
    controller.finishLaunch();
    assert.equal(exchanges, 1);
    assert.equal((await revived.auth.getSession()).data.session, null);
    assert.deepEqual(controller.getState(), { screen: 'callback', status: 'expired' });
    assert.equal(await controller.handleUrl(url), 'duplicate');
    assert.equal(exchanges, 1);
  } finally {
    controller.dispose();
    await revived.auth.stopAutoRefresh();
  }
});

test('cold and warm deliveries exchange one code once, including its PKCE flow ID', async () => {
  const calls = [];
  let finish;
  const controller = createMobileAuthController({
    exchangeCodeForSession: (...args) => { calls.push(args); return new Promise(resolve => { finish = resolve; }); },
  }, () => {});
  const url = callback() + '&sb_flow_id=flow_123456';
  const first = controller.handleUrl(url);
  assert.equal(await controller.handleUrl(url), 'duplicate');
  assert.equal(await controller.handleUrl(callback('callback', 'different-code-123')), 'busy');
  finish({ data: { session: session('synthetic-user') }, error: null });
  await first;
  assert.deepEqual(controller.getState(), { screen: 'app' });
  assert.equal(await controller.handleUrl(url), 'duplicate');
  assert.deepEqual(calls, [['synthetic-code-123', { flowId: 'flow_123456' }]]);
  controller.dispose();
});

test('an existing session or a forged recovery path never grants password recovery', async () => {
  let calls = 0;
  let controller;
  controller = createMobileAuthController({ exchangeCodeForSession: async () => {
    calls++;
    controller.onAuthStateChange('SIGNED_IN', session('synthetic-user'));
    return { data: { session: session('synthetic-user') }, error: null };
  } }, () => {});
  controller.onAuthStateChange('INITIAL_SESSION', session('synthetic-user'));
  controller.finishLaunch();
  assert.deepEqual(controller.getState(), { screen: 'app' });
  assert.equal(await controller.handleUrl('calorilab://auth/recovery?type=recovery'), 'ignored');
  assert.equal(calls, 0);
  await controller.handleUrl(callback('recovery'));
  assert.deepEqual(controller.getState(), { screen: 'recovery', access: { status: 'expired' } });
  controller.dispose();
});

test('verified recovery requires the same owner and is invalidated by logout or account change', async () => {
  let controller;
  controller = createMobileAuthController({ exchangeCodeForSession: async () => {
    controller.onAuthStateChange('PASSWORD_RECOVERY', session('synthetic-user'));
    return { data: { session: session('synthetic-user') }, error: null };
  } }, () => {});
  await controller.handleUrl(callback('recovery'));
  assert.deepEqual(controller.getState(), { screen: 'recovery', access: { status: 'ready', owner: 'synthetic-user' } });
  controller.onAuthStateChange('TOKEN_REFRESHED', session('synthetic-user'));
  assert.equal(controller.getState().access.status, 'ready');
  controller.onAuthStateChange('SIGNED_IN', session('another-user'));
  assert.equal(controller.getState().access.status, 'expired');
  await controller.handleUrl(callback('recovery', 'another-synthetic-code'));
  controller.onAuthStateChange('SIGNED_OUT', null);
  assert.equal(controller.getState().access.status, 'expired');
  controller.dispose();
});

test('a competing login or second recovery during PKCE permanently invalidates the pending reset', async () => {
  const a = session('A');
  const b = session('B');
  const otherA = session('A', 'new-session');
  for (const [events, result] of [
    [[['SIGNED_IN', b], ['PASSWORD_RECOVERY', a]], a],
    [[['PASSWORD_RECOVERY', a], ['PASSWORD_RECOVERY', b]], b],
    [[['PASSWORD_RECOVERY', a], ['SIGNED_IN', otherA]], a],
    [[['PASSWORD_RECOVERY', a]], otherA],
    [[['PASSWORD_RECOVERY', { user: { id: 'A' } }]], a],
  ]) {
    const states = [];
    const controller = createMobileAuthController({ exchangeCodeForSession: async () => {
      for (const [event, current] of events) controller.onAuthStateChange(event, current);
      return { data: { session: result }, error: null };
    } }, state => states.push(state));
    await controller.handleUrl(callback('recovery'));
    assert.equal(controller.getState().access.status, 'expired');
    assert.ok(!states.some(state => state.access?.status === 'ready'));
    controller.dispose();
  }
});

test('a refresh or refocus preserves recovery but another session of the same account revokes it', async () => {
  const a = session('A');
  const states = [];
  const controller = createMobileAuthController({ exchangeCodeForSession: async () => {
    controller.onAuthStateChange('PASSWORD_RECOVERY', a);
    return { data: { session: a }, error: null };
  } }, state => states.push(state));
  await controller.handleUrl(callback('recovery'));
  controller.onAuthStateChange('TOKEN_REFRESHED', session('A', 'synthetic-session', 2));
  controller.onAuthStateChange('SIGNED_IN', session('A', 'synthetic-session', 2));
  assert.equal(controller.getState().access.status, 'ready');
  controller.onAuthStateChange('SIGNED_IN', session('A', 'new-session'));
  controller.onAuthStateChange('PASSWORD_RECOVERY', a);
  assert.equal(controller.getState().access.status, 'expired');
  assert.doesNotMatch(JSON.stringify(states), /fixture|synthetic-session|new-session/);
  controller.dispose();
});

const localAuth = { supabaseUrl: 'http://127.0.0.1:54321', supabasePublishableKey: 'synthetic-only' };
async function verifiedReset(currentSession) {
  const controller = createMobileAuthController({
    exchangeCodeForSession: async () => {
      const verified = session('A');
      controller.onAuthStateChange('PASSWORD_RECOVERY', verified);
      return { data: { session: verified }, error: null };
    },
    getSession: async () => ({ data: { session: currentSession }, error: null }),
  }, () => {});
  await controller.handleUrl(callback('recovery'));
  const { access } = controller.getState();
  assert.equal(access.status, 'ready');
  return { controller, access };
}

test('a different stored session or a change before native dispatch blocks the password PUT', async () => {
  const original = session('A');
  for (const current of [null, session('B'), session('A', 'other-session'), original]) {
    const { controller, access } = await verifiedReset(current);
    let attempts = 0;
    let writes = 0;
    const transport = createNativeSupabaseFetch(localAuth, async () => { writes++; });
    const writer = createRecoveryPasswordWriter(localAuth, (url, options) => {
      attempts++;
      const pending = transport(url, options);
      controller.onAuthStateChange('SIGNED_IN', session('B'));
      return pending;
    });
    const result = await controller.updateRecoveryPassword(access, 'synthetic-password', writer);
    assert.equal(result.error.status, 401);
    assert.equal(attempts, current === original ? 1 : 0);
    assert.equal(writes, 0);
    assert.equal(controller.getState().access.status, 'expired');
    controller.dispose();
  }
});

test('a dispatched password change remains pinned to A and cannot succeed in the UI after switching to B', async () => {
  const { controller, access } = await verifiedReset(session('A'));
  let writes = 0;
  let sentToA = false;
  const writer = createRecoveryPasswordWriter(localAuth, createNativeSupabaseFetch(localAuth, async request => {
    writes++;
    controller.onAuthStateChange('SIGNED_IN', session('B'));
    sentToA = request.headers.authorization === 'Bearer ' + session('A').access_token;
    return { status: 200, headers: {}, url: request.url, data: { id: 'A' } };
  }));
  const result = await controller.updateRecoveryPassword(access, 'synthetic-password', writer);
  assert.equal(writes, 1);
  assert.equal(sentToA, true);
  assert.equal(result.error.status, 401);
  assert.equal(controller.getState().access.status, 'expired');
  controller.dispose();
});

test('a refreshed recovery session can retry a weak password, then consumes the grant once', async () => {
  const renewed = session('A', 'synthetic-session', 2);
  const { controller, access } = await verifiedReset(renewed);
  controller.onAuthStateChange('TOKEN_REFRESHED', renewed);
  const requests = [];
  const writer = createRecoveryPasswordWriter(localAuth, createNativeSupabaseFetch(localAuth, async request => {
    requests.push({ url: request.url, method: request.method, redirects: !request.disableRedirects,
      refreshed: request.headers.authorization === 'Bearer ' + renewed.access_token, fields: Object.keys(request.data) });
    return requests.length === 1
      ? { status: 422, headers: {}, url: request.url, data: { code: 'weak_password', message: 'private detail' } }
      : { status: 200, headers: {}, url: request.url, data: { id: 'A' } };
  }));
  const save = () => controller.updateRecoveryPassword(access, 'synthetic-password', writer);
  assert.deepEqual(await save(), { error: { status: 422, code: 'weak_password' } });
  const first = save();
  assert.equal((await save()).error.status, 401);
  assert.deepEqual(await first, { error: null });
  assert.equal((await save()).error.status, 401);
  assert.deepEqual(requests, Array(2).fill({ url: localAuth.supabaseUrl + '/auth/v1/user', method: 'PUT',
    redirects: false, refreshed: true, fields: ['password'] }));
  controller.dispose();
});

test('failed, wrong-owner and canceled exchanges expose no provider details and cannot grant recovery', async () => {
  for (const mode of ['failed', 'wrong-owner', 'signed-out', 'disposed']) {
    const states = [];
    let controller;
    controller = createMobileAuthController({ exchangeCodeForSession: async () => {
      controller.onAuthStateChange('PASSWORD_RECOVERY', session('synthetic-user'));
      if (mode === 'failed') throw new Error('private callback URL and token');
      if (mode === 'signed-out') controller.onAuthStateChange('SIGNED_OUT', null);
      if (mode === 'disposed') controller.dispose();
      return { data: { session: session(mode === 'wrong-owner' ? 'another-user' : 'synthetic-user') }, error: null };
    } }, value => states.push(value));
    await controller.handleUrl(callback('recovery'));
    assert.ok(!states.some(state => state.access?.status === 'ready'), mode);
    assert.ok(!JSON.stringify(states).includes('private'));
    if (mode !== 'disposed') assert.equal(controller.getState().access.status, 'expired');
    controller.dispose();
  }
});

test('real Auth SDK keeps the PKCE recovery marker local and verifies the matching verifier before enabling reset', async () => {
  const storage = new Map();
  const requests = [];
  let recover;
  const owner = '00000000-0000-4000-8000-000000000001';
  const user = { id: owner, aud: 'authenticated', email: 'synthetic@example.test', role: 'authenticated',
    app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const client = createClient('http://127.0.0.1:54321', 'synthetic-anon-key', {
    auth: { flowType: 'pkce', detectSessionInUrl: false, autoRefreshToken: false, storageKey: 'mobile-auth-test',
      storage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) } },
    global: { fetch: async (input, options) => {
      const url = new URL(input);
      const body = JSON.parse(options.body);
      requests.push({ pathname: url.pathname, body });
      if (url.pathname.endsWith('/recover')) {
        recover = { redirect: new URL(url.searchParams.get('redirect_to')), challenge: body.code_challenge };
        return new Response('{}', { status: 200 });
      }
      assert.equal(url.searchParams.get('grant_type'), 'pkce');
      assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'), recover.challenge);
      return Response.json({ access_token: session(owner).access_token, refresh_token: 'synthetic-refresh', expires_in: 3600,
        token_type: 'bearer', user });
    } },
  });
  const controller = createMobileAuthController(client.auth, () => {});
  const { data: { subscription } } = client.auth.onAuthStateChange(controller.onAuthStateChange);
  try {
    await client.auth.resetPasswordForEmail(user.email, { redirectTo: 'calorilab://auth/recovery' });
    assert.equal(recover.redirect.origin, 'null');
    assert.equal(recover.redirect.pathname, '/recovery');
    assert.equal(recover.redirect.href, 'calorilab://auth/recovery');
    recover.redirect.searchParams.set('code', 'synthetic-server-auth-code');
    await controller.handleUrl(recover.redirect.href);
    assert.deepEqual(controller.getState(), { screen: 'recovery', access: { status: 'ready', owner } });
    assert.equal(requests.length, 2);
    assert.equal(requests[1].body.auth_code, 'synthetic-server-auth-code');
    assert.equal(storage.has('mobile-auth-test-code-verifier'), false);
    assert.equal(await controller.handleUrl(recover.redirect.href), 'duplicate');
    assert.equal(requests.length, 2);
  } finally { controller.dispose(); subscription.unsubscribe(); await client.auth.stopAutoRefresh(); }
});

test('real Auth SDK rejects an expired or foreign-device PKCE flow before any token request', async () => {
  let requests = 0;
  const client = createClient('http://127.0.0.1:54321', 'synthetic-anon-key', {
    auth: { flowType: 'pkce', detectSessionInUrl: false, autoRefreshToken: false, persistSession: false },
    global: { fetch: async () => { requests++; throw new Error('must not call'); } },
  });
  const controller = createMobileAuthController(client.auth, () => {});
  const { data: { subscription } } = client.auth.onAuthStateChange(controller.onAuthStateChange);
  try {
    await controller.handleUrl(callback('recovery') + '&sb_flow_id=missing_flow_id');
    assert.equal(requests, 0);
    assert.deepEqual(controller.getState(), { screen: 'recovery', access: { status: 'expired' } });
  } finally { controller.dispose(); subscription.unsubscribe(); await client.auth.stopAutoRefresh(); }
});

test('native lifecycle registers before launch, pauses refresh in background and removes all listeners', async () => {
  const listeners = new Map();
  const calls = [];
  let requests = 0;
  const controller = createMobileAuthController({ exchangeCodeForSession: async () => {
    requests++; return { data: { session: session('synthetic-user') }, error: null };
  } }, () => {});
  const app = {
    addListener: async (name, listener) => { listeners.set(name, listener); return { remove: async () => listeners.delete(name) }; },
    getState: async () => ({ isActive: true }),
    getLaunchUrl: async () => {
      assert.equal(listeners.size, 3);
      listeners.get('appUrlOpen')({ url: callback() });
      return { url: callback() };
    },
    minimizeApp: async () => calls.push('minimize'),
  };
  let consumed = true;
  const dispose = await attachMobileLifecycle(app, {
    startAutoRefresh: async () => calls.push('start'), stopAutoRefresh: async () => calls.push('stop'),
  }, { onUrl: controller.handleUrl, onBack: () => consumed });
  assert.equal(requests, 1);
  listeners.get('appStateChange')({ isActive: false });
  listeners.get('appStateChange')({ isActive: true });
  await new Promise(setImmediate);
  listeners.get('backButton')({ canGoBack: true });
  assert.ok(!calls.includes('minimize'));
  consumed = false;
  listeners.get('backButton')({ canGoBack: true });
  assert.deepEqual(calls, ['start', 'stop', 'start', 'minimize']);
  await dispose();
  assert.equal(listeners.size, 0);
  assert.equal(calls.at(-1), 'stop');
  controller.dispose();
});

test('a background event cannot be overtaken by an earlier pending refresh start', async () => {
  const listeners = new Map();
  let running = false;
  let finish;
  const dispose = await attachMobileLifecycle({
    addListener: async (name, listener) => { listeners.set(name, listener); return { remove: async () => listeners.delete(name) }; },
    getState: async () => ({ isActive: false }), getLaunchUrl: async () => undefined,
  }, {
    startAutoRefresh: async () => { await new Promise(resolve => { finish = resolve; }); running = true; },
    stopAutoRefresh: async () => { running = false; },
  }, { onUrl: async () => {}, onBack: () => true });
  listeners.get('appStateChange')({ isActive: true });
  await new Promise(setImmediate);
  listeners.get('appStateChange')({ isActive: false });
  finish();
  await new Promise(setImmediate);
  assert.equal(running, false);
  await dispose();
});

test('native lifecycle cleans partial registration after plugin failure', async () => {
  let removed = 0;
  let stopped = 0;
  await assert.rejects(attachMobileLifecycle({
    addListener: async name => {
      if (name === 'backButton') throw new Error('private native detail');
      return { remove: async () => { removed++; } };
    },
  }, { stopAutoRefresh: async () => { stopped++; } }, { onUrl: async () => {}, onBack: () => false }), /Native app initialization failed/);
  assert.equal(removed, 2);
  assert.equal(stopped, 1);
});

test('Android back cancels dialogs and keyboard focus before navigation or minimization', t => {
  const dom = new JSDOM('<dialog open></dialog><input type="text">');
  const prior = { Event: globalThis.Event, KeyboardEvent: globalThis.KeyboardEvent, HTMLElement: globalThis.HTMLElement };
  Object.assign(globalThis, { Event: dom.window.Event, KeyboardEvent: dom.window.KeyboardEvent, HTMLElement: dom.window.HTMLElement });
  t.after(() => { Object.assign(globalThis, prior); dom.window.close(); });
  const { window } = dom;
  const { document } = window;
  const dialog = document.querySelector('dialog');
  let canceled = 0;
  dialog.addEventListener('cancel', event => { event.preventDefault(); canceled++; });
  assert.equal(dispatchNativeBack(document, window), true);
  assert.equal(canceled, 1);
  assert.equal(dialog.open, true, 'a pending dialog may prevent dismissal');
  dialog.remove();
  const input = document.querySelector('input');
  input.focus();
  assert.equal(dispatchNativeBack(document, window), true);
  assert.notEqual(document.activeElement, input);
  const prevent = event => event.preventDefault();
  window.addEventListener(NATIVE_BACK_EVENT, prevent);
  assert.equal(dispatchNativeBack(document, window), true);
  window.removeEventListener(NATIVE_BACK_EVENT, prevent);
  assert.equal(dispatchNativeBack(document, window), false);
});
