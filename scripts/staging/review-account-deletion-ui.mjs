import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { accountIds, buildCatalogData } from './commercial-ui-catalog.mjs';
import { openFixture } from './commercial-ui-fixture.mjs';

const origin = process.env.CALORI_ACCOUNT_UI_ORIGIN ?? 'http://127.0.0.1:4192';
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(process.env.PLAYWRIGHT_MODULE, 'Set PLAYWRIGHT_MODULE to the local Playwright index.mjs');
const output = resolve(process.argv[2] ?? 'mobile-artifacts/account-deletion-8c');
await mkdir(output, { recursive: true });
const { chromium, webkit } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const catalog = await buildCatalogData();

for (const scenario of [
  { language: 'es', theme: 'dark', width: 1440, engine: chromium, channel: 'chrome', evidence: 'desktop-es' },
  { language: 'en', theme: 'light', width: 390, engine: webkit, evidence: 'mobile-en' },
]) {
  const english = scenario.language === 'en';
  const browser = await scenario.engine.launch(scenario.channel ? { channel: scenario.channel } : {});
  try {
    const { page, context, state, password } = await openFixture(browser, catalog, origin, { ...scenario, account: 'free' });
    const history = 'calori:assistant:messages:';
    const owner = accountIds.free, control = accountIds.pro;
    await context.addInitScript(({ control, history }) => {
      localStorage.setItem(history + control + ':2026-12-14', 'Control intacto');
    }, { control, history });
    const support = english ? 'Request deletion by email' : 'Solicitar eliminación por correo';
    const trigger = english ? 'Delete my account' : 'Eliminar mi cuenta';
    const resume = english ? 'Check pending account deletion' : 'Consultar eliminación pendiente';
    const check = english ? 'Check and continue' : 'Comprobar y continuar';
    const complete = english ? 'Your Calori account has been deleted.' : 'Tu cuenta de Calori fue eliminada.';
    const submit = english ? 'Permanently delete account' : 'Eliminar la cuenta definitivamente';
    const cancel = english ? 'Cancel' : 'Cancelar';
    let enabled = false;
    const observed = [];
    let release;
    let accepted;
    await page.route(origin + '/api/account/deletion', async route => {
      const request = route.request();
      if (request.method() === 'GET') return route.fulfill({ json: { enabled } });
      const payload = request.postDataJSON();
      const names = Object.keys(payload).sort();
      assert.match(payload.operationId, /^[0-9a-f-]{36}$/);
      assert.match(payload.recoverySecret, /^[0-9a-f]{64}$/);
      observed.push(payload.action);
      if (payload.action === 'start') {
        assert.deepEqual(names, ['action', 'operationId', 'password', 'recoverySecret']);
        assert.equal(request.headers().authorization, 'Bearer synthetic-session-free');
        if (payload.password !== password)
          return route.fulfill({ status: 403, json: { code: 'verification_failed' } });
        accepted = { operationId: payload.operationId, recoverySecret: payload.recoverySecret };
        await new Promise(resolve => { release = resolve; });
        return route.fulfill({ status: 202, json: { status: 'pending' } });
      }
      assert.equal(request.headers().authorization, undefined);
      assert.deepEqual(payload, { action: 'resume', ...accepted });
      return route.fulfill({ status: 200, json: { status: 'completed' } });
    });
    await page.route('**/auth/v1/logout**', route => route.fulfill({ status: 404, json: { code: 'user_not_found' },
      headers: { 'access-control-allow-origin': origin } }));
    const nav = page.getByRole('navigation', { name: english ? 'Main navigation' : 'Navegación principal' });
    const showProfile = async () => {
      await page.goto(origin + '/app', { waitUntil: 'domcontentloaded' });
      await nav.getByRole('button', { name: english ? 'Profile' : 'Perfil', exact: true }).click();
      await page.getByRole('link', { name: support, exact: true }).waitFor();
    };
    const discovery = page.waitForResponse(response => response.url() === origin + '/api/account/deletion');
    await showProfile();
    assert.deepEqual(await (await discovery).json(), { enabled: false });
    assert.equal(await page.getByRole('button', { name: trigger, exact: true }).count(), 0);
    enabled = true;
    await showProfile();
    const button = page.getByRole('button', { name: trigger, exact: true });
    await button.click();
    const dialog = page.getByRole('dialog', { name: trigger, exact: true });
    await dialog.waitFor();
    assert.equal(await dialog.getByRole('button', { name: submit, exact: true }).isDisabled(), true);
    assert.equal(await dialog.getByRole('button', { name: cancel, exact: true }).evaluate(node => node === document.activeElement), true);
    await page.screenshot({ path: resolve(output, scenario.evidence + '-confirmation.png') });
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await button.evaluate(node => node === document.activeElement), true);
    assert.deepEqual(observed, []);
    const input = () => dialog.getByLabel(english ? 'Current password' : 'Contraseña actual', { exact: true });
    await button.click();
    await input().fill('incorrect-synthetic');
    await dialog.getByRole('checkbox').check();
    await dialog.getByRole('button', { name: submit, exact: true }).click();
    await dialog.getByRole('alert').waitFor();
    assert.match(await dialog.getByRole('alert').textContent(), english ? /verify your password/ : /verificar tu contraseña/);
    await input().fill(password);
    await dialog.getByRole('checkbox').check();
    await dialog.getByRole('button', { name: submit, exact: true }).click();
    await dialog.getByRole('status').filter({ hasText: english ? 'Deleting your account' : 'Procesando la eliminación' }).waitFor();
    assert.equal(await dialog.getByRole('button', { name: check, exact: true }).isDisabled(), true);
    await page.keyboard.press('Escape');
    assert.equal(await dialog.isVisible(), true);
    await page.waitForFunction(() => Object.keys(localStorage).some(key => key.startsWith('calori:account-deletion:')));
    release();
    await dialog.getByRole('status').filter({ hasText: english ? 'still pending' : 'todavía está pendiente' }).waitFor();
    assert.equal(await dialog.getByRole('button', { name: check, exact: true }).isEnabled(), true);
    if (english) await page.screenshot({ path: resolve(output, scenario.evidence + '-pending.png') });
    await showProfile();
    await page.getByRole('button', { name: resume, exact: true }).click();
    await dialog.getByRole('button', { name: check, exact: true }).click();
    await page.getByText(complete, { exact: true }).waitFor();
    assert.deepEqual(observed, ['start', 'start', 'resume']);
    const scoped = await page.evaluate(({ history, owner, control }) => ({
      mine: localStorage.getItem(history + owner + ':2026-12-14'),
      control: localStorage.getItem(history + control + ':2026-12-14'),
      auth: Object.keys(localStorage).filter(key => /^sb-.*-auth-token$/.test(key)).length,
      recovery: Object.keys(localStorage).filter(key => key.startsWith('calori:account-deletion:')).length,
    }), { history, owner, control });
    assert.deepEqual(scoped, { mine: null, control: 'Control intacto', auth: 0, recovery: 0 });
    assert.deepEqual(state.errors, []);
    console.log(scenario.evidence + ': gate, confirmation, cancel, invalid password, pending, reload, resume, old-session cleanup and B isolation passed');
  } finally { await browser.close(); }
}
