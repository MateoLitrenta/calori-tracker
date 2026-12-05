import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const runner = fileURLToPath(new URL('../scripts/staging/check-paddle-sandbox-portal.mjs', import.meta.url));
const token = 'fictional.portal.session';
const fakeSecret = 'pdl_ntfset_fictional_secret';
const fakeUrl = 'https://sandbox-customer-portal.paddle.com/fake-portal?token=' + token;
const details = 'page.waitForURL: ' + fakeUrl + ' auth=' + fakeSecret;
const fakePassword = '1234567890abcdef'.repeat(3);

function invoke(t, playwright) {
  const dir = mkdtempSync(join(tmpdir(), 'calori-portal-failure-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const module = join(dir, 'playwright.mjs');
  const credentials = join(dir, 'accounts.json');
  writeFileSync(module, playwright);
  writeFileSync(credentials, JSON.stringify({ b: fakePassword }), { mode: 0o600 });
  return spawnSync(process.execPath, ['--unhandled-rejections=strict', runner, 'b', 'inspect'], {
    encoding: 'utf8',
    timeout: 6000,
    env: {
      ...process.env,
      DEBUG: 'pw:api',
      PWDEBUG: '1',
      PLAYWRIGHT_MODULE: module,
      CALORI_PADDLE_ACCOUNTS_FILE: credentials,
    },
  });
}

test('the Sandbox portal runner hides error details when Playwright click and waiters fail together', t => {
  const result = invoke(t, `
const failure = ${JSON.stringify(details + ' password=' + fakePassword)};
if (process.env.DEBUG || process.env.PWDEBUG) throw new Error(failure);
const locator = {
  fill: async () => {},
  click: async () => {},
  getByRole: () => locator,
};
const authorization = 'Bearer synthetic.browser.identity';
function response(data) {
  return {
    ok: () => true,
    request: () => ({ headerValue: async () => authorization }),
    json: async () => data,
  };
}
let waiters = 0;
const page = {
  goto: async () => {},
  locator: () => locator,
  getByRole: (_role, options) => options.name === 'Gestionar suscripción'
    ? {click: async () => { throw new Error(failure); }}
    : locator,
  waitForResponse: async () => {
    waiters++;
    if (waiters === 1) return response({
      user: { email: 'calori-staging-b@example.test', id: 'a1234567-4321-4321-8321-a12345678901' },
      access_token: 'synthetic.browser.identity',
    });
    if (waiters === 2) return response({
      entitlements: {
        plan: 'pro',
        subscription: { status: 'active', billingPeriod: 'year', periodEndsAt: '2099-01-01T00:00:00Z' },
      },
      paddleSandbox: { portal: true },
    });
    throw new Error(failure);
  },
  waitForURL: () => new Promise((_resolve, reject) => setTimeout(() => reject(new Error(failure)), 15)),
};
const context = { route: async () => {}, newPage: async () => page };
const browser = {
  newContext: async () => context,
  close: async () => new Promise(resolve => setTimeout(resolve, 35)),
};
export const chromium = { launch: async () => browser };
`);

  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr.trim(), 'Se interrumpió la prueba abriendo Gestionar suscripción.');
});

test('the Sandbox portal runner hides credentials in unexpected asynchronous errors', t => {
  const result = invoke(t, `
export const chromium = {
  launch: async () => {
    queueMicrotask(() => { throw new Error(${JSON.stringify(details)}); });
    return new Promise(() => {});
  },
};
`);

  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr.trim(), 'Error inesperado en la prueba del portal de Paddle Sandbox.');
});
