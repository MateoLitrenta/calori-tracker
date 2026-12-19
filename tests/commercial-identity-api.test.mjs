import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test from 'node:test';

const config = new URL('../src/lib/supabaseConfig.ts', import.meta.url).href;
const database = 'http://127.0.0.1:56321';
const hooks = registerHooks({
  load(url, context, next) {
    if (url === config) return {
      format: 'module', shortCircuit: true,
      source: "export let supabaseUrl='http://127.0.0.1:56321'; export const supabasePublishableKey='fixture', setUrl=url=>{supabaseUrl=url};",
    };
    return next(url, context);
  },
});
const { setUrl } = await import(config);
const { default: identity } = await import('../api/commercial/identity.ts');
hooks.deregister();

test('7D.1 authenticates the owner online, refuses selectors and never trusts a client UUID', async t => {
  const original = process.env;
  process.env = { SUPABASE_AI_SECRET_KEY: 'sb_secret_fixture', CALORI_COMMERCIAL_REQUIRE_SCHEMA: 'true',
    CALORI_COMMERCIAL_IDENTITY_MODE: 'synthetic-only' };
  t.after(() => { process.env = original; setUrl(database); });
  const a = randomUUID(), b = randomUUID(), appA = randomUUID(), appB = randomUUID();
  const origin = 'http://127.0.0.1:4230';
  const calls = [];
  let user = a, malformed = false;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push(url);
    if (url === database + '/auth/v1/user') return Response.json({ id: user, user_metadata: { appUserId: appB } });
    assert.equal(url, database + '/rest/v1/rpc/resolve_commercial_identity');
    assert.equal(init.headers.apikey, process.env.SUPABASE_AI_SECRET_KEY);
    assert.equal(init.headers.Authorization, undefined);
    assert.deepEqual(JSON.parse(init.body), { p_user_id: user });
    return Response.json({ appUserId: malformed ? user : user === a ? appA : appB, userId: user, other: appB });
  });
  const post = ({ sub = a, query = '', body, method = 'POST', from = origin, authorized = true } = {}) => {
    const claims = { sub, role: 'authenticated', aud: 'authenticated', iss: database + '/auth/v1',
      exp: Math.floor(Date.now()/1000) + 600, appUserId: appB };
    const token = 'fixture.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.signature';
    return identity.fetch(new Request(origin + '/api/commercial/identity' + query, { method, body,
      headers: { Origin: from, ...(authorized ? { Authorization: 'Bearer ' + token } : {}) } }));
  };
  for (const options of [{ query: '?environment=production' }, { query: '?userId=' + b },
    { body: JSON.stringify({ appUserId: appB }) }, { from: 'https://other.invalid' }]) {
    assert.equal((await post(options)).status, 400);
  }
  assert.equal((await post({ method: 'GET' })).status, 405);
  assert.equal((await post({ authorized: false })).status, 401);
  process.env.VERCEL_ENV = 'preview';
  assert.equal((await post()).status, 404);
  delete process.env.VERCEL_ENV;
  setUrl('https://hosted.invalid');
  assert.equal((await post()).status, 404);
  setUrl(database);
  delete process.env.CALORI_COMMERCIAL_IDENTITY_MODE;
  assert.equal((await post()).status, 404);
  process.env.CALORI_COMMERCIAL_IDENTITY_MODE = 'synthetic-only';
  assert.deepEqual(calls, []);
  assert.equal((await post({ sub: b })).status, 401);
  assert.deepEqual(calls, [database + '/auth/v1/user']);
  for (const [subject, expected] of [[a,appA],[b,appB],[a,appA]]) {
    user = subject;
    const response = await post({ sub: subject });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await response.json(), { appUserId: expected });
  }
  malformed = true;
  assert.equal((await post()).status, 503);
});
