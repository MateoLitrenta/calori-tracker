import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { createServer as createViteServer } from 'vite';
import { disposablePostgres, delay } from '../../tests/helpers/security-postgres.mjs';
import { startPostgrest } from '../../tests/helpers/local-postgrest.mjs';

// Official Supabase Auth v2.199.0. All processes and application traffic stay
// on the disposable runner. Only the model response is replaced in the flow.
const authImage = 'supabase/gotrue@sha256:85c8323c05854ba911a8b2968c513e7e1b4cf7ebf75a30124ae923e7127cf01f';
const dbName = 'coach_auth_rehearsal';
const publishableKey = 'synthetic-local-publishable-key';
const rehearsalTextLimit = 16;
const independentConfirmationRequests = 8;
const stagingDir = 'supabase/proposals/staging-v9-1';
const oldProjection = 'id,user_id,type,target,step_threshold,start_date,end_date,status,version,created_at,updated_at';
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const localUrl = port => 'http://127.0.0.1:' + port;
const sqlFile = path => readFileSync(path, 'utf8');
const goalProposals = reply => reply.goalProposals ?? (reply.goalProposal ? [reply.goalProposal] : []);
const specs = reply => goalProposals(reply)
  .map(({ activity, target, startDate, endDate }) => [activity, target, startDate, endDate]);

async function listen(server, port = 0) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return localUrl(server.address().port);
}

async function startAuth(t, pg, gatewayUrl, secret) {
  const name = 'calori-coach-auth-' + randomUUID();
  const reservation = createServer();
  const authUrl = await listen(reservation);
  await new Promise(resolve => reservation.close(resolve));
  const env = {
    GOTRUE_API_HOST: '127.0.0.1',
    GOTRUE_API_PORT: new URL(authUrl).port,
    API_EXTERNAL_URL: gatewayUrl + '/auth/v1',
    GOTRUE_SITE_URL: gatewayUrl,
    GOTRUE_DB_DRIVER: 'postgres',
    GOTRUE_DB_DATABASE_URL: 'postgresql://supabase_auth_admin@127.0.0.1:' + pg.port + '/' + dbName + '?sslmode=disable',
    GOTRUE_DB_NAMESPACE: 'auth',
    GOTRUE_JWT_SECRET: secret,
    GOTRUE_JWT_ISSUER: gatewayUrl + '/auth/v1',
    GOTRUE_JWT_AUD: 'authenticated',
    GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
    GOTRUE_JWT_ADMIN_ROLES: 'service_role',
    GOTRUE_JWT_EXP: '3600',
    GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true',
    GOTRUE_MAILER_AUTOCONFIRM: 'true',
  };
  const dockerHost = ['--host', 'unix:///var/run/docker.sock'];
  const docker = (args, options) => execFileSync('docker', [...dockerHost, ...args],
    { encoding: 'utf8', ...options });
  t.after(() => {
    try { docker(['rm', '--force', name], { timeout: 15000, stdio: 'ignore' }); }
    catch { /* An unsuccessful launch can leave no matching container. */ }
  });
  docker(['run', '--detach', '--network', 'host', '--name', name,
    ...Object.keys(env).flatMap(key => ['--env', key]), authImage],
  { env: { ...process.env, ...env }, timeout: 180000 });
  let readiness;
  for (let i = 0; i < 120; i += 1) {
    try {
      const response = await fetch(authUrl + '/health', { signal: AbortSignal.timeout(1000) });
      await response.body?.cancel();
      if (response.ok) return authUrl;
      readiness = 'HTTP ' + response.status;
    } catch (error) { readiness = error.cause?.code ?? error.name; }
    await delay(250);
  }
  const state = docker(['inspect', '--format', '{{.State.Status}} {{.State.ExitCode}}', name], { timeout: 5000 }).trim();
  const logs = spawnSync('docker', [...dockerHost, 'logs', '--tail', '20', name], { timeout: 5000, encoding: 'utf8' });
  throw new Error(`Local GoTrue did not become ready (${readiness}, ${state}).\n` + [logs.stdout, logs.stderr].join('\n')
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, '[local connection]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[JWT]')
    .replaceAll(secret, '[local signing secret]'));
}

function installLegacyApplication(sql) {
  // GoTrue owns the users table, sessions and auth.uid() implementation.
  // The file provides only the unused Storage schema required by the baseline.
  const fixture = sqlFile('tests/fixtures/staging-platform-contract.sql');
  sql(`grant usage on schema auth to anon,authenticated,service_role;
  grant execute on function auth.uid() to anon,authenticated,service_role;
  ` + fixture.slice(fixture.indexOf('create schema storage;')));

  const legacy = sqlFile(join(stagingDir, '010_bootstrap.psql'))
    .split(/\r?\n/)
    .flatMap(line => {
      if (line.startsWith('set calori.')) return [line];
      const include = /^\\ir (.+)$/.exec(line)?.[1];
      return include && !include.includes('coach_goal_lifecycle') && !include.includes('preflight')
        ? [sqlFile(join(stagingDir, include))]
        : [];
    });
  sql(legacy.join('\n'));
}

async function signup(base, alias, email = 'coach-rehearsal-' + alias + '@example.com') {
  const password = randomBytes(24).toString('hex');
  const client = createClient(base, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signUp({ email, password });
  assert.equal(error?.code, undefined, error?.message);
  const { session, user } = data;
  assert.match(user?.id ?? '', /^[0-9a-f-]{36}$/);
  assert.ok(session?.access_token, 'GoTrue did not issue a session');
  const claims = JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url'));
  assert.equal(claims.sub, user.id);
  assert.equal(claims.iss, base + '/auth/v1');
  assert.equal(claims.role, 'authenticated');
  return { id: user.id, jwt: session.access_token, email, password };
}

function seedLegacy(sql, a, b) {
  const ids = Object.fromEntries(['fulfilled', 'missing', 'empty', 'steps', 'ambiguous', 'cancelled', 'b'].map(name => [name, randomUUID()]));
  sql(`
    insert into public.profiles(id,user_id,name,age,gender,height_cm,weight_kg,goal,activity_level,onboarding_completed)
    values ('${a.id}','${a.id}','Ensayo A',30,'Masculino',170,70,'Mantenimiento','Sedentario',true),
           ('${b.id}','${b.id}','Ensayo B',30,'Masculino',170,70,'Mantenimiento','Sedentario',true);
    alter table public.coach_goals disable trigger coach_goal_change;
    insert into public.coach_goals(id,user_id,type,target,start_date,end_date,status,step_threshold,updated_at) values
      ('${ids.fulfilled}','${a.id}','workout_sessions',12,'2026-11-01','2026-11-30','active',null,'2026-11-01 12:00Z'),
      ('${ids.missing}','${a.id}','workout_sessions',12,'2026-11-01','2026-11-29','active',null,'2026-11-01 12:00Z'),
      ('${ids.empty}','${a.id}','workout_sessions',12,'2026-10-01','2026-10-31','active',null,'2026-10-01 12:00Z'),
      ('${ids.steps}','${a.id}','step_days',7,'2026-11-01','2026-11-30','active',5000,'2026-11-01 12:00Z'),
      ('${ids.ambiguous}','${a.id}','workout_sessions',12,'2026-09-01','2026-09-30','active',null,'2026-09-01 12:00Z'),
      ('${ids.cancelled}','${a.id}','workout_sessions',12,'2026-11-01','2026-11-30','cancelled',null,'2026-11-03 12:00Z'),
      ('${ids.b}','${b.id}','workout_sessions',12,'2026-11-01','2026-11-30','active',null,'2026-11-01 12:00Z');
    alter table public.coach_goals enable trigger coach_goal_change;
    insert into public.daily_logs(user_id,date,steps)
      select '${a.id}', date '2026-11-01' + day - 1, case when day <= 3 then 6000 else 0 end
      from generate_series(1,14) day;
    insert into public.daily_logs(user_id,date) values ('${b.id}','2026-11-01');
    insert into public.workouts(user_id,daily_log_id,date,activity_name)
      select d.user_id,d.id,d.date,activity.name from public.daily_logs d
      cross join lateral (values ('Gimnasio'),
        (case when extract(day from d.date) <= 8 then 'Correr' end)) activity(name)
      where d.user_id='${a.id}' and activity.name is not null;
  `);
  return ids;
}

async function json(url, owner, init = {}, status = 200) {
  const response = await fetch(url, { ...init, headers: {
    'Content-Type': 'application/json', ...init.headers,
    ...(owner ? { Authorization: 'Bearer ' + owner.jwt, apikey: publishableKey } : {}),
  } });
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify({ url: new URL(url).pathname, status: response.status, error: body?.code }));
  return body;
}

function installCandidate(sql, ids) {
  const lifecycle = sqlFile(join(stagingDir, '010_bootstrap.psql')).match(/^\\ir (.*coach_goal_lifecycle\.sql)$/m)?.[1];
  assert.ok(lifecycle, 'Candidate migration not listed in staging bootstrap');
  sql(sqlFile(join(stagingDir, lifecycle)));
  const realClock = sql("select pg_get_functiondef('coach_private.today()'::regprocedure)");
  const setDay = day => sql(`create or replace function coach_private.today() returns date
    language sql stable security invoker set search_path='' as $$ select date '${day}' $$`);
  // Historical goal types for this fixture only, before they are finalized.
  sql(`alter table public.coach_goals disable trigger coach_goal_change;
    update public.coach_goals set activity = case id
      when '${ids.fulfilled}' then 'gym' when '${ids.missing}' then 'running'
      when '${ids.ambiguous}' then 'walking' end
    where id in ('${ids.fulfilled}','${ids.missing}','${ids.ambiguous}');
    alter table public.coach_goals enable trigger coach_goal_change;
    insert into public.daily_logs(user_id,date)
      select user_id,date '2026-09-28' from public.coach_goals where id='${ids.ambiguous}';
    insert into public.workouts(user_id,daily_log_id,date,activity_name)
      select d.user_id,d.id,d.date,'Actividad sintética sin clasificar'
      from public.daily_logs d join public.coach_goals g on g.id='${ids.ambiguous}' and g.user_id=d.user_id
      where d.date='2026-09-28';
  `);
  return { setDay, restore: () => sql(realClock) };
}

async function browserLogin(browser, base, account, t) {
  const context = await browser.newContext({ locale: 'es-AR' });
  t.after(() => context.close());
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === base ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  await page.goto(base + '/login');
  await page.locator('#auth-email').fill(account.email);
  await page.locator('#auth-password').fill(account.password);
  const login = page.waitForResponse(response => response.url().includes('/auth/v1/token?grant_type=password'));
  await page.locator('form button[type=submit]').click();
  assert.equal((await login).status(), 200);
  await page.waitForURL('**/app');
  return page;
}

test('Coach 3F.1 with real GoTrue, PostgREST, PostgreSQL, RLS and Chromium', { timeout: 240000 }, async t => {
  assert.equal(process.platform, 'linux', 'Run this rehearsal on Linux with a local Docker socket');
  const bin = process.env.SECURITY_TEST_POSTGREST_BIN;
  const playwright = process.env.PLAYWRIGHT_MODULE;
  assert.ok(bin && existsSync(bin), 'Set SECURITY_TEST_POSTGREST_BIN to the real test executable');
  assert.ok(playwright && existsSync(playwright), 'Set PLAYWRIGHT_MODULE to playwright-core/index.mjs');
  const pg = await disposablePostgres(t);
  // GoTrue's upstream Auth RLS migration grants read privileges to this role.
  pg.sql(`create role postgres nologin;
    create role supabase_auth_admin login;
    create role pgrst_login login noinherit; create role anon; create role authenticated;
    create role service_role bypassrls; grant anon,authenticated,service_role to pgrst_login;
    create database ${dbName};`);
  const sql = query => pg.sql(query, dbName);
  sql(`create schema auth authorization supabase_auth_admin;
    alter role supabase_auth_admin in database ${dbName} set search_path = auth;`);
  const secret = randomBytes(48).toString('hex');
  const handlers = new Map();
  let vite;
  const gateway = createServer(async (incoming, outgoing) => {
    try {
      const path = new URL(incoming.url, base).pathname;
      const target = path.startsWith('/auth/v1/') ? authUrl + incoming.url.slice('/auth/v1'.length)
        : path.startsWith('/rest/v1/') ? postgrest.url + incoming.url.slice('/rest/v1'.length) : undefined;
      const handler = handlers.get(path);
      if (target || handler) {
        const chunks = [];
        for await (const chunk of incoming) chunks.push(chunk);
        const headers = new Headers(incoming.headers);
        headers.delete('host');
        headers.delete('connection');
        headers.set('accept-encoding', 'identity');
        const method = incoming.method;
        const request = new Request(target ?? base + incoming.url, {
          method, headers, body: ['GET', 'HEAD'].includes(method) ? undefined : Buffer.concat(chunks),
        });
        const response = target ? await fetch(request, { redirect: 'error' }) : await handler.fetch(request);
        const responseHeaders = new Headers(response.headers);
        for (const name of ['content-encoding', 'content-length', 'transfer-encoding']) responseHeaders.delete(name);
        outgoing.writeHead(response.status, Object.fromEntries(responseHeaders));
        outgoing.end(Buffer.from(await response.arrayBuffer()));
      } else if (vite) vite.middlewares(incoming, outgoing);
      else outgoing.writeHead(404).end();
    } catch (error) {
      console.error('Local rehearsal gateway:', error.message);
      outgoing.writeHead(502).end();
    }
  });
  t.after(() => new Promise(resolve => gateway.close(resolve)));
  const base = await listen(gateway);
  const authUrl = await startAuth(t, pg, base, secret);
  installLegacyApplication(sql);
  let postgrest;
  const a = await signup(base, 'a');
  const b = await signup(base, 'b');
  const ids = seedLegacy(sql, a, b);
  const clock = installCandidate(sql, ids);
  postgrest = await startPostgrest(t, pg, dbName, bin, { secret });

  const nativeFetch = globalThis.fetch;
  const realOrigins = new Set([base, authUrl, postgrest.url]);
  let modelCalls = 0;
  let modelReply = {
    reply: 'Preparé los objetivos que pediste. Podés confirmar cada uno.',
    actions: [], presentation: 'none',
  };
  globalThis.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin === 'https://generativelanguage.googleapis.com') {
      modelCalls += 1;
      return Promise.resolve(Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(modelReply) }] } }] }));
    }
    assert.ok(realOrigins.has(url.origin), 'Unexpected network destination: ' + url.hostname);
    return nativeFetch(input, init);
  };
  t.after(() => { globalThis.fetch = nativeFetch; });
  // This executable owns its process and does not load an environment file.
  process.env.AI_COACH_GOALS_ENABLED = 'true';
  process.env.AI_TEXT_DAILY_LIMIT = String(rehearsalTextLimit);
  // Only model calls are intercepted. Mark the measurements as synthetic.
  process.env.CALORI_MOBILE_LAB_ACK = 'synthetic-only';
  process.env.GEMINI_API_KEY = 'synthetic-coach-rehearsal';
  process.env.SUPABASE_AI_SECRET_KEY = postgrest.token(a.id, { role: 'service_role' });
  vite = await createViteServer({
    envFile: false,
    plugins: [{
      name: 'isolated-coach-rehearsal',
      enforce: 'pre',
      transform(_source, id) {
        if (!id.replaceAll('\\', '/').endsWith('/src/lib/supabaseConfig.ts')) return;
        return 'export const supabaseUrl = ' + JSON.stringify(base) + ';'
          + 'export const supabasePublishableKey = ' + JSON.stringify(publishableKey) + ';';
      },
    }],
    server: { middlewareMode: true, hmr: false },
  });
  t.after(() => vite.close());
  handlers.set('/api/coach/goals', (await vite.ssrLoadModule('/api/coach/goals.ts')).default);
  handlers.set('/api/ai/chat', (await vite.ssrLoadModule('/api/ai/chat.ts')).default);
  const rest = base + '/rest/v1/coach_goals';
  const goalsAPI = base + '/api/coach/goals';
  const chatAPI = base + '/api/ai/chat';
  const goalRows = (owner, query = '') => json(rest + '?select=' + oldProjection + query, owner);

  await t.test('legacy projection and November automatic closure through the authenticated API', async () => {
    const legacy = await goalRows(a);
    assert.equal(legacy.find(goal => goal.id === ids.fulfilled)?.status, 'active');
    assert.equal(legacy.find(goal => goal.id === ids.cancelled)?.status, 'cancelled');
    assert.equal(legacy.find(goal => goal.id === ids.cancelled)?.version, 1);
    clock.setDay('2026-11-30');
    await json(goalsAPI, a);
    assert.equal((await goalRows(a, '&id=eq.' + ids.fulfilled))[0]?.status, 'active');
    clock.setDay('2026-12-01');
    const { goals } = await json(goalsAPI + '?view=history', a);
    const results = Object.fromEntries(goals.map(goal => [goal.id, goal.result]));
    const expected = {
      fulfilled: ['fulfilled', 14, 117, 0, 14],
      missing: ['not_reached', 8, 67, 0, 14],
      empty: ['not_reached', 0, 0, 0, 0],
      steps: ['not_reached', 3, 43, 0, 3],
      ambiguous: ['insufficient_evidence', 0, 0, 1, 0],
    };
    for (const [name, values] of Object.entries(expected)) {
      const result = results[ids[name]];
      assert.ok(result, 'Result missing: ' + name);
      const { outcome, registered, percentage, unresolvedEntries, observedDays } = result;
      assert.deepEqual([outcome, registered, percentage, unresolvedEntries, observedDays], values, name);
    }
    assert.equal((await goalRows(a, '&id=eq.' + ids.fulfilled))[0]?.status, 'closed');
    assert.equal((await goalRows(b))[0]?.status, 'active', 'Account A must not finalize account B');
    assert.equal(modelCalls, 0);
    clock.restore();
  });

  const { chromium } = await import(pathToFileURL(playwright));
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  await t.test('natural language, local recall, independent confirmation, and Profile history', async sub => {
    const page = await browserLogin(browser, base, a, sub);
    await button(page, 'Coach').click();
    const log = page.getByRole('log', { name: 'Conversación con Coach' });
    let chatRequests = 0;
    let goalWrites = 0;
    page.on('request', request => {
      if (request.method() !== 'POST') return;
      if (request.url() === base + '/api/ai/chat') chatRequests += 1;
      if (request.url() === goalsAPI) goalWrites += 1;
    });
    const active = async () => (await goalRows(a, '&status=eq.active')).length;
    const sheet = page.getByRole('dialog', { name: 'Mis objetivos' });
    await button(page, 'Mis objetivos').click();
    await button(sheet, 'Nuevo objetivo').click();
    await sheet.getByLabel('Actividad').selectOption('swimming');
    await sheet.getByLabel('Período').selectOption('month');
    await sheet.getByLabel('Cantidad de sesiones').fill('4');
    await button(sheet, 'Revisar objetivo').click();
    const confirmation = sheet.getByRole('group', { name: 'Confirmación de objetivo' });
    assert.match(await confirmation.textContent(), /4 sesiones de Natación/);
    assert.equal(await active(), 0);
    await button(confirmation, 'Aceptar objetivo').click();
    await sheet.getByText('Objetivo guardado.').waitFor();
    assert.equal(await active(), 1);
    await button(sheet, 'Cerrar formulario').click();
    assert.equal(modelCalls, 0, 'The Coach and manual confirmation should not call the model');

    // Use the reviewed wording with the month currently in scope.
    const [startDate, endDate] = sql(`select date_trunc('month', coach_private.today()::timestamp)::date,
      (date_trunc('month', coach_private.today()::timestamp) + interval '1 month - 1 day')::date`).split('|');
    const month = new Intl.DateTimeFormat('es-AR', { month: 'long', timeZone: 'UTC' })
      .format(new Date(startDate + 'T12:00:00Z'));
    const ask = async (text, expectedModelCalls = 1) => {
      const calls = modelCalls;
      await page.getByRole('textbox', { name: 'Mensaje para Coach' }).fill(text);
      const reply = page.waitForResponse(response => response.url() === chatAPI);
      await button(page, 'Enviar mensaje').click();
      const response = await reply;
      const payload = await response.json();
      assert.equal(response.status(), 200, 'Conversation API failed: ' + JSON.stringify(payload));
      await page.getByRole('status', { name: 'Coach está respondiendo' }).waitFor({ state: 'hidden' });
      assert.equal(modelCalls - calls, expectedModelCalls);
      assert.equal(await log.locator('.coach-goal-card').count(), 0,
        'A request to create goals should not show progress for unrelated goals');
      return payload;
    };
    const proposals = page.getByRole('group', { name: 'Confirmación de objetivo' });
    const gym = proposals.filter({ hasText: 'sesiones de Gimnasio' });
    const running = proposals.filter({ hasText: 'sesiones de Correr' });
    const recall = async (expected, remaining) => {
      const replies = log.getByRole('group', { name: 'Coach', exact: true });
      const priorReplies = await replies.count();
      const before = [chatRequests, goalWrites, modelCalls];
      await page.getByRole('textbox', { name: 'Mensaje para Coach' }).fill('me los pasas');
      await button(page, 'Enviar mensaje').click();
      await replies.nth(priorReplies).getByText(expected, { exact: true }).waitFor();
      assert.equal(await proposals.count(), remaining);
      assert.deepEqual([chatRequests, goalWrites, modelCalls], before,
        'Recalling pending cards does not send a request or write a goal');
    };

    assert.deepEqual(specs(await ask('Este mes me gustaría ir 10 veces al gimnasio y salir a correr otras 8 veces', 0)),
      [['gym', 10, startDate, endDate], ['running', 8, startDate, endDate]]);
    await button(gym, 'Descartar propuesta').click();
    await button(running, 'Descartar propuesta').click();
    await running.waitFor({ state: 'detached' });
    assert.deepEqual(specs(await ask('Quiero ponerme como meta ir al gimnasio 15 veces antes de fin de mes', 0)),
      [['gym', 15, sql('select coach_private.today()'), endDate]]);
    await button(gym, 'Descartar propuesta').click();
    await gym.waitFor({ state: 'detached' });
    assert.equal(await active(), 1);

    assert.deepEqual(specs(await ask('Quiero crear un nuevo objetivo')), []);
    assert.deepEqual(specs(await ask(`Mi objetivo sería que en ${month} quiero ir 12 veces al gimnasio`, 0)),
      [['gym', 12, startDate, endDate]]);
    await gym.waitFor();
    await button(gym, 'Descartar propuesta').click();
    await gym.waitFor({ state: 'detached' });
    assert.equal(await active(), 1, 'Declining a proposal does not write');

    const firstMonth = month === 'diciembre' ? 'dicimebre' : month;
    const multiple = await ask(`quiero cargar 2 nuevos objetivos, una que sea ir 12 veces al gimansio durante ${firstMonth} y otro que sea hacer 12 sesiones de runing durante ${month}`, 0);
    assert.deepEqual(specs(multiple), [['gym', 12, startDate, endDate], ['running', 12, startDate, endDate]]);
    await gym.waitFor();
    await running.waitFor();
    assert.equal(await proposals.count(), 2);
    for (const card of [gym, running]) {
      assert.deepEqual(await card.locator('time').evaluateAll(nodes => nodes.map(node => node.dateTime)),
        [startDate, endDate]);
    }
    assert.equal(await active(), 1, 'Proposals should not write before confirmation');
    await recall('Siguen pendientes 2 propuestas en esta conversación.', 2);
    await button(gym, 'Editar propuesta').click();
    const editor = page.getByRole('group', { name: 'Edición de objetivo', exact: true });
    await editor.getByLabel('Cantidad de sesiones').fill('13');
    await button(editor, 'Revisar cambios').click();
    await gym.getByText('13 sesiones de Gimnasio', { exact: true }).waitFor();
    await running.getByText('12 sesiones de Correr', { exact: true }).waitFor();
    assert.equal(await active(), 1, 'Editing a pending goal leaves storage unchanged');
    await button(gym, 'Aceptar objetivo').click();
    await gym.waitFor({ state: 'detached' });
    await running.waitFor();
    assert.equal(await active(), 2);
    assert.equal(goalWrites, 2, 'Only the manual and first conversational confirmation have written');
    await recall('Sigue pendiente una propuesta en esta conversación.', 1);
    await running.getByText('12 sesiones de Correr', { exact: true }).waitFor();
    await button(running, 'Aceptar objetivo').click();
    await running.waitFor({ state: 'detached' });
    assert.equal(goalWrites, 3, 'Two separate confirmations add exactly two writes');
    await recall('No quedan propuestas de objetivos pendientes en esta conversación.', 0);
    const current = await json(rest + '?select=activity,target&status=eq.active&order=activity', a);
    assert.deepEqual(current, [
      { activity: 'gym', target: 13 }, { activity: 'running', target: 12 }, { activity: 'swimming', target: 4 },
    ]);
    const stored = await json(rest + '?select=id,activity&status=eq.active&activity=in.(gym,running)&order=activity', a);
    assert.deepEqual(stored.map(row => row.id), multiple.goalProposals.map(proposal => proposal.id));
    await button(page, 'Mis objetivos').click();
    await sheet.getByRole('article', { name: '13 entrenamientos', exact: true }).filter({ hasText: 'Gimnasio' }).waitFor();
    await sheet.getByRole('article', { name: '12 entrenamientos', exact: true }).filter({ hasText: 'Correr' }).waitFor();
    await button(sheet, 'Cerrar formulario').click();

    const conflict = await ask('Quiero 7 sesiones de gimnasio y 9 de running este mes', 0);
    assert.deepEqual(specs(conflict), []);
    assert.equal(conflict.goalDecision?.matches.length, 2);
    assert.deepEqual(specs(await ask('Crear uno nuevo', 0)),
      [['gym', 7, startDate, endDate], ['running', 9, startDate, endDate]]);
    await gym.waitFor();
    await running.waitFor();
    await button(gym, 'Descartar propuesta').click();
    await gym.waitFor({ state: 'detached' });
    await recall('Sigue pendiente una propuesta en esta conversación.', 1);
    await running.getByText('9 sesiones de Correr', { exact: true }).waitFor();
    await button(running, 'Descartar propuesta').click();
    await running.waitFor({ state: 'detached' });
    await recall('No quedan propuestas de objetivos pendientes en esta conversación.', 0);
    assert.equal(await active(), 3, 'Discarding either proposal leaves both accepted goals intact');
    const revision = await ask('Quiero modificar mi objetivo de gimnasio a 15 sesiones este mes', 0);
    assert.equal(revision.goalProposal?.operation, 'update');
    assert.equal(revision.goalProposal?.id, multiple.goalProposals[0].id);
    assert.equal(revision.goalProposal?.target, 15);
    await button(gym, 'Descartar propuesta').click();
    await gym.waitFor({ state: 'detached' });
    const incomplete = await ask('Me gustaría establecer dos objetivos deportivos.');
    assert.deepEqual(specs(incomplete), []);
    assert.match(incomplete.reply, /\S/);
    assert.doesNotMatch(incomplete.reply, /preparé los objetivos|podés confirmar cada uno/iu);
    assert.equal(await proposals.count(), 0, 'A model promise without evidence must not create cards');
    assert.equal(modelCalls, 2, 'Only the two incomplete goal requests require the simulated provider');
    assert.equal(chatRequests, independentConfirmationRequests + 1);
    assert.equal(goalWrites, 3);
    await button(page, 'Perfil').click();
    const history = page.locator('details.profile-achievements');
    await history.getByText('Logros e historial', { exact: true }).click();
    const featured = history.getByRole('group', { name: 'Último logro' }).locator('[data-goal-result=fulfilled]');
    await featured.waitFor();
    assert.match(await featured.textContent(), /14\/12.*117 %/);
    const disclosure = history.locator('.profile-achievements-history');
    const accomplished = disclosure.locator('[data-goal-result=fulfilled]');
    await accomplished.waitFor();
    assert.match(await accomplished.textContent(), /14\/12.*117 %/);
    assert.match(await disclosure.locator('[data-goal-result=insufficient_evidence]').textContent(), /Evidencia insuficiente/);
    await button(disclosure, 'No alcanzados').click();
    await disclosure.getByText('67 %', { exact: false }).first().waitFor();
    const unmet = disclosure.locator('[data-goal-result=not_reached]').filter({ hasText: '67 %' });
    assert.match(await unmet.textContent(), /No alcanzado.*Según tus registros de Calori/);
    assert.equal(await accomplished.count(), 0);
    assert.match(await featured.textContent(), /14\/12.*117 %/);
  });

  await t.test('pending decisions preserve user intent and recheck the matching goal', async sub => {
    const owner = await signup(base, 'decisions');
    sql(`insert into public.profiles(id,user_id,name,age,gender,height_cm,weight_kg,goal,activity_level,onboarding_completed)
      values ('${owner.id}','${owner.id}','Ensayo de decisiones',30,'Masculino',170,70,'Mantenimiento','Sedentario',true)`);
    const [today, end] = sql(`select coach_private.today(),
      (date_trunc('month', coach_private.today()::timestamp) + interval '1 month - 1 day')::date`).split('|');
    const original = { id: randomUUID(), operation: 'accept', type: 'workout_sessions',
      activity: 'gym', target: 10, startDate: today, endDate: end, stepThreshold: null };
    const save = (proposal, status = 200) => json(goalsAPI, owner, { method: 'POST', body: JSON.stringify({ proposal }) }, status);
    await save(original);
    const read = async () => {
      const { goals } = await json(goalsAPI, owner);
      return goals.map(({ id, target, version }) => ({ id, target, version })).sort((left, right) => left.target - right.target);
    };
    const page = await browserLogin(browser, base, owner, sub);
    let confirmationRequests = 0;
    page.on('request', request => {
      if (request.url() === goalsAPI && request.method() === 'POST') confirmationRequests++;
    });
    await button(page, 'Coach').click();
    const decision = page.getByRole('group', { name: 'Decisión sobre el objetivo', exact: true });
    const gymCard = page.getByRole('group', { name: 'Confirmación de objetivo', exact: true }).filter({ hasText: 'sesiones de Gimnasio' });
    const responseAfter = async (send, expectedModelCalls) => {
      const before = modelCalls;
      const wait = page.waitForResponse(response => response.url() === chatAPI);
      await send();
      const response = await wait;
      assert.equal(response.status(), 200);
      await page.getByRole('status', { name: 'Coach está respondiendo' }).waitFor({ state: 'hidden' });
      if (expectedModelCalls !== undefined) assert.equal(modelCalls - before, expectedModelCalls);
      return { body: await response.json(), request: response.request().postDataJSON() };
    };
    const type = (text, expectedModelCalls) => responseAfter(async () => {
      await page.getByRole('textbox', { name: 'Mensaje para Coach' }).fill(text);
      await button(page, 'Enviar mensaje').click();
    }, expectedModelCalls);
    const select = async (label, choice) => {
      const response = await responseAfter(() => button(decision, label).click(), 0);
      assert.equal(response.request.goalDecision?.choice, choice);
      return response.body;
    };
    const prompt = 'Quiero ponerme como meta ir al gimnasio 15 veces antes de fin de mes';
    const startDecision = async (target = 15) => {
      const response = await type(target === 15 ? prompt : `Quiero ponerme como meta ir al gimnasio ${target} veces antes de fin de mes`, 0);
      assert.deepEqual(specs(response.body), []);
      assert.equal(response.body.goalDecision?.matches.length, 1);
      const [{ existing, requested }] = response.body.goalDecision.matches;
      assert.deepEqual([existing.id, existing.activity, requested.activity, requested.target, requested.startDate, requested.endDate],
        [original.id, 'gym', 'gym', target, today, end]);
      await decision.waitFor();
      return response;
    };
    const discard = async (card = gymCard) => {
      await button(card, 'Descartar propuesta').click();
      await card.waitFor({ state: 'detached' });
    };
    const assertCreate = async result => {
      assert.deepEqual(specs(result), [['gym', 15, today, end]]);
      assert.equal(result.goalDecision, undefined);
      assert.equal(result.goalProposal?.operation, 'accept');
      assert.notEqual(result.goalProposal?.id, original.id);
      await decision.waitFor({ state: 'detached' });
      await gymCard.waitFor();
    };

    const baseline = await read();
    assert.deepEqual(baseline, [{ id: original.id, target: 10, version: 1 }]);
    const opening = await startDecision();
    assert.equal(opening.body.goalDecision.matches[0].existing.version, 1);
    await decision.getByText('Objetivo existente', { exact: true }).waitFor();
    await decision.getByText('Nueva cantidad solicitada', { exact: true }).waitFor();
    const token = opening.body.goalDecision.token;
    // The affirmative and an unrelated answer preserve the structured state.
    for (const answer of ['si', 'todavía no estoy seguro']) {
      const unresolved = await type(answer, 0);
      assert.equal(unresolved.request.goalDecision?.token, token);
      assert.equal(unresolved.request.goalDecision?.choice, undefined);
      assert.equal(unresolved.body.goalDecision?.token, token);
      assert.deepEqual(specs(unresolved.body), []);
      await decision.waitFor();
    }
    const newGoal = await type('crear', 0);
    assert.equal(newGoal.request.goalDecision?.token, token);
    assert.equal(newGoal.request.goalDecision?.choice, undefined);
    await assertCreate(newGoal.body);
    await discard();

    await startDecision();
    await assertCreate((await type('si quiero crear uno nuevo', 0)).body);
    await discard();
    await startDecision();
    const naturalUpdate = (await type('bueno modifiquemoslo', 0)).body.goalProposal;
    assert.deepEqual([naturalUpdate?.operation, naturalUpdate?.id, naturalUpdate?.target, naturalUpdate?.expectedVersion],
      ['update', original.id, 15, 1]);
    await decision.waitFor({ state: 'detached' });
    await discard();
    await startDecision();
    const additionalUpdate = (await type('prefiero cambiar el que tengo', 0)).body.goalProposal;
    assert.deepEqual(additionalUpdate, naturalUpdate);
    await discard();
    assert.deepEqual(await read(), baseline, 'Preparing or discarding proposals does not write rows');

    const activeDecision = await startDecision();
    const continuation = { ...activeDecision.request, messages: [{ role: 'user', text: 'crear' }],
      goalDecision: { token: activeDecision.body.goalDecision.token, choice: 'create' } };
    assert.match(continuation.goalConversationId, /^[\da-f-]{36}$/);
    for (const [account, request] of [[b, continuation], [owner, { ...continuation, goalConversationId: randomUUID() }]]) {
      const calls = modelCalls;
      const rejected = await json(chatAPI, account, { method: 'POST', body: JSON.stringify(request) });
      assert.deepEqual(specs(rejected), []);
      assert.equal(rejected.goalDecision, undefined);
      assert.equal(modelCalls, calls);
    }
    const cancelled = await select('Cancelar', 'cancel');
    assert.deepEqual(specs(cancelled), []);
    assert.equal(cancelled.goalDecision, undefined);
    await decision.waitFor({ state: 'detached' });
    const late = await type('modificar');
    assert.equal(late.request.goalDecision, undefined);
    assert.equal(late.body.goalDecision, undefined);
    assert.deepEqual(specs(late.body), []);
    assert.deepEqual(await read(), baseline, 'Cancelling and a later answer produce no writes');
    assert.equal(confirmationRequests, 0);

    await startDecision();
    await button(page, 'Nueva conversación').click();
    await decision.waitFor({ state: 'detached' });
    const reset = await type('uno nuevo');
    assert.equal(reset.request.goalDecision, undefined);
    assert.equal(reset.body.goalDecision, undefined);
    assert.deepEqual(specs(reset.body), []);
    await startDecision();
    const replacement = await type('Quiero hacer 6 sesiones de fútbol este mes', 0);
    assert.equal(replacement.body.goalProposal?.activity, 'football');
    assert.equal(replacement.body.goalDecision, undefined);
    await decision.waitFor({ state: 'detached' });
    await discard(page.getByRole('group', { name: 'Confirmación de objetivo', exact: true }).filter({ hasText: 'sesiones de Fútbol' }));

    await startDecision();
    const change = (target, expectedVersion) => ({ ...original, operation: 'update', target, expectedVersion });
    await save(change(11, 1));
    const stale = await select('Modificar objetivo', 'update');
    assert.deepEqual(specs(stale), []);
    assert.equal(stale.goalDecision, undefined);
    await decision.waitFor({ state: 'detached' });
    assert.deepEqual(await read(), [{ id: original.id, target: 11, version: 2 }]);
    await startDecision();
    const update = (await select('Modificar objetivo', 'update')).goalProposal;
    assert.deepEqual([update?.operation, update?.id, update?.target, update?.expectedVersion], ['update', original.id, 15, 2]);
    await save(change(12, 2));
    await save(update, 409);
    await discard();
    assert.deepEqual(await read(), [{ id: original.id, target: 12, version: 3 }]);

    await startDecision(14);
    const fresh = (await select('Modificar objetivo', 'update')).goalProposal;
    assert.deepEqual([fresh?.operation, fresh?.id, fresh?.target, fresh?.expectedVersion], ['update', original.id, 14, 3]);
    assert.deepEqual(await read(), [{ id: original.id, target: 12, version: 3 }]);
    const confirmUpdate = page.waitForResponse(response => response.url() === goalsAPI && response.request().method() === 'POST');
    await button(gymCard, 'Confirmar modificación').click();
    assert.equal((await confirmUpdate).status(), 200);
    await gymCard.waitFor({ state: 'detached' });
    assert.deepEqual(await read(), [{ id: original.id, target: 14, version: 4 }]);

    const beforeCreate = await startDecision();
    const created = await select('Crear otro objetivo', 'create');
    await assertCreate(created);
    const replay = () => json(chatAPI, owner, { method: 'POST', body: JSON.stringify({ ...beforeCreate.request,
      messages: [{ role: 'user', text: 'crear' }], goalDecision: { token: beforeCreate.body.goalDecision.token, choice: 'create' } }) });
    const callsBeforeReplay = modelCalls;
    assert.equal((await replay()).goalProposal?.id, created.goalProposal.id);
    const saved = page.waitForResponse(response => response.url() === goalsAPI && response.request().method() === 'POST');
    await button(gymCard, 'Aceptar objetivo').click();
    assert.equal((await saved).status(), 200);
    await gymCard.waitFor({ state: 'detached' });
    await save(created.goalProposal);
    const resolved = await replay();
    assert.deepEqual(specs(resolved), []);
    assert.equal(resolved.goalDecision, undefined);
    assert.equal(modelCalls, callsBeforeReplay);
    assert.deepEqual(await read(), [{ id: original.id, target: 14, version: 4 }, { id: created.goalProposal.id, target: 15, version: 1 }]);
    const duplicate = (await type(prompt, 0)).body;
    assert.deepEqual(specs(duplicate), []);
    assert.equal(duplicate.goalDecision, undefined);
    const multiple = (await type('Quiero ponerme como meta ir al gimnasio 18 veces antes de fin de mes', 0)).body;
    assert.equal(multiple.goalDecision?.canModify, false);
    await decision.waitFor();
    assert.equal(await button(decision, 'Modificar objetivo').isEnabled(), false);
    const naturalCancel = await type('cancelar', 0);
    assert.equal(naturalCancel.body.goalDecision, undefined);
    await decision.waitFor({ state: 'detached' });
    assert.equal(confirmationRequests, 2, 'Only the two explicit browser confirmations request a write');
    assert.equal((await read()).length, 2);
  });

  await t.test('second real password session and restrictive RLS for reads and writes', async sub => {
    const callsBefore = modelCalls;
    assert.deepEqual(await goalRows(b, '&user_id=eq.' + a.id), []);
    assert.deepEqual(await json(rest + '?id=eq.' + ids.fulfilled, b, {
      method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ target: 13 }),
    }), []);
    const today = sql('select coach_private.today()');
    await json(rest, b, { method: 'POST', body: JSON.stringify({
      id: randomUUID(), user_id: a.id, type: 'workout_sessions', target: 1,
      start_date: today, end_date: today,
    }) }, 403);
    assert.equal((await goalRows(a, '&id=eq.' + ids.fulfilled))[0]?.target, 12);
    await json(goalsAPI, null, {}, 401);
    clock.setDay('2026-12-01');
    sub.after(clock.restore);
    const page = await browserLogin(browser, base, b, sub);
    await button(page, 'Perfil').click();
    const section = page.locator('details.profile-achievements');
    await section.getByText('Logros e historial', { exact: true }).click();
    const { goals } = await json(goalsAPI + '?view=history', b);
    assert.deepEqual(goals.map(goal => goal.id), [ids.b]);
    await section.locator('[data-goal-result=not_reached]').waitFor();
    assert.equal(await section.locator('[data-goal-result=fulfilled]').count(), 0);
    assert.equal(modelCalls, callsBefore);
  });

  await t.test('English batch has independent confirmations with a real local authenticated session', async () => {
    const owner = await signup(base, 'english-batch');
    sql(`insert into public.profiles(id,user_id,name,age,gender,height_cm,weight_kg,goal,activity_level,onboarding_completed)
      values ('${owner.id}','${owner.id}','English rehearsal',30,'Masculino',170,70,'Mantenimiento','Sedentario',true)`);
    const [today, start, end] = sql(`select coach_private.today(),
      date_trunc('month', coach_private.today()::timestamp)::date,
      (date_trunc('month', coach_private.today()::timestamp) + interval '1 month - 1 day')::date`).split('|');
    const goalConversationId = randomUUID();
    const prompt = { role: 'user', text: 'I want to go to the gym 12 times and run 8 times this month.' };
    const chat = messages => json(chatAPI, owner, { method: 'POST', body: JSON.stringify({ language: 'en', today, goalConversationId, messages }) });
    const read = async () => (await json(goalsAPI, owner)).goals.map(({ id }) => id).sort();
    const confirm = async proposal => (await json(goalsAPI, owner, { method: 'POST', body: JSON.stringify({ proposal }) })).goal;

    const before = modelCalls;
    const proposed = await chat([prompt]);
    assert.equal(modelCalls - before, 0);
    assert.deepEqual(specs(proposed), [['gym', 12, start, end], ['running', 8, start, end]]);
    assert.match(proposed.reply, /I prepared 2 separate goals.*confirm them individually/);
    assert.deepEqual(proposed.actions, []);
    assert.deepEqual(await read(), []);

    const acknowledged = await chat([prompt, { role: 'bot', text: proposed.reply }, { role: 'user', text: 'Yes.' }]);
    assert.deepEqual(goalProposals(acknowledged), []);
    assert.deepEqual(acknowledged.actions, []);
    assert.deepEqual(await read(), [], 'A brief chat acknowledgement must not confirm either proposal');

    const [gym, run] = goalProposals(proposed);
    assert.notEqual(gym.id, run.id);
    assert.equal((await confirm(gym)).id, gym.id);
    assert.deepEqual(await read(), [gym.id]);
    assert.equal((await confirm(run)).id, run.id);
    assert.deepEqual(await read(), [gym.id, run.id].sort());
    assert.deepEqual(await goalRows(b, '&user_id=eq.' + owner.id), []);
  });

  await t.test('commercial status, authorization and idempotency through GoTrue and PostgREST', async sub => {
    const priorSchemaFlag = process.env.CALORI_COMMERCIAL_REQUIRE_SCHEMA;
    const priorModelReply = modelReply;
    const statusPath = '/api/commercial/status';
    sub.after(() => {
      if (priorSchemaFlag === undefined) delete process.env.CALORI_COMMERCIAL_REQUIRE_SCHEMA;
      else process.env.CALORI_COMMERCIAL_REQUIRE_SCHEMA = priorSchemaFlag;
      modelReply = priorModelReply;
      handlers.delete(statusPath);
    });

    const [free, pro, ultra] = await Promise.all(['free', 'pro', 'ultra'].map(plan => signup(base, 'commercial-' + plan)));
    for (const migration of ['001_catalog.sql', '002_ai_quota.sql', '003_catalog_read.sql',
      '004_paddle_checkout.sql', '005_paddle_events.sql', '006_paddle_renewals.sql', '007_paddle_recovery.sql']) {
      sql(sqlFile(join('supabase/proposals/commercial-v7-a', migration)));
    }
    sql(`insert into commercial_private.subscriptions
      (user_id,plan_id,price_id,billing_period,status,source,period_starts_at,period_ends_at) values
      ('${pro.id}','pro','pro-month-usd-v1','month','active','manual',now()-interval '1 day',now()+interval '29 days'),
      ('${ultra.id}','ultra','ultra-month-usd-v1','month','active','manual',now()-interval '1 day',now()+interval '29 days');`);
    const post = (body, headers) => ({ method: 'POST', headers, body: JSON.stringify(body) });
    const rpc = name => base + '/rest/v1/rpc/' + name;
    const service = { jwt: process.env.SUPABASE_AI_SECRET_KEY };
    // The migration sends NOTIFY asynchronously. Probe a new read-only RPC with
    // the local service token before asking a browser role to exercise its ACL.
    async function waitForCommercialRpc(name, args) {
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const result = await fetch(rpc(name), {
          ...post(args), signal: AbortSignal.timeout(3000),
          headers: { apikey: publishableKey, 'Content-Type': 'application/json', Authorization: 'Bearer ' + service.jwt },
        });
        const body = await result.json();
        if (result.ok) return body;
        assert.equal(result.status, 404);
        assert.equal(body.code, 'PGRST202');
        await delay(100);
      }
      assert.fail(`PostgREST did not reload the RPC schema for ${name}`);
    }
    await waitForCommercialRpc('get_commercial_status', { p_user_id: free.id });

    handlers.set(statusPath, (await vite.ssrLoadModule('/api/commercial/status.ts')).default);
    const status = base + statusPath;
    process.env.CALORI_COMMERCIAL_REQUIRE_SCHEMA = 'true';
    assert.deepEqual(await json(status, free), { enabled: false });
    await json(status, null, {}, 401);

    sql('update commercial_private.settings set enabled = true where singleton;');
    const lookup = account => json(`${status}?user_id=${ultra.id}&p_user_id=${ultra.id}&plan=ultra`, account);
    for (const [account, plan, daily, monthly, periods] of [
      [free, 'free', 2, 30, []], [pro, 'pro', 10, 100, [7]], [ultra, 'ultra', 30, 200, [7, 14, 30]],
    ]) {
      const effective = await lookup(account);
      assert.equal(effective.enabled, true);
      assert.equal(effective.entitlements.plan, plan);
      assert.deepEqual(effective.entitlements.catalog.map(item => item.plan), ['free', 'pro', 'ultra']);
      assert.equal(effective.entitlements.catalog.find(item => item.plan === plan).limits.daily, daily);
      assert.deepEqual(effective.entitlements.capabilities.analysisDays, periods);
      assert.deepEqual(effective.usage.daily, { limit: daily, used: 0, remaining: daily });
      assert.deepEqual(effective.usage.monthly, { limit: monthly, used: 0, remaining: monthly });
    }

    const deniedRead = await json(rpc('get_commercial_entitlements'), free, post({ p_user_id: ultra.id }), 403);
    assert.equal(deniedRead.code, '42501');
    const deniedStatus = await json(rpc('get_commercial_status'), free, post({ p_user_id: ultra.id }), 403);
    assert.equal(deniedStatus.code, '42501');
    const deniedReserve = await json(rpc('reserve_commercial_ai'), free, post({
      p_user_id: free.id, p_operation_id: randomUUID(), p_modality: 'text', p_operation: 'meal_estimate', p_fingerprint: 'b'.repeat(64),
    }), 403);
    assert.equal(deniedReserve.code, '42501');

    const before = modelCalls;
    const deniedCoach = await json(chatAPI, free, post({ language: 'en', today: sql('select coach_private.today()'),
      messages: [{ role: 'user', text: 'What is my calorie balance today?' }] }), 403);
    assert.equal(deniedCoach.code, 'commercial_feature_unavailable');
    assert.equal(modelCalls, before);

    modelReply = { estimated: true, calories: 210, description: 'Cooked lentils', assumptions: ['One cooked serving'] };
    const entry = post({ mode: 'estimate', estimateType: 'meal', language: 'en', text: 'Cooked lentils' }, { 'Idempotency-Key': randomUUID() });
    assert.deepEqual(await json(chatAPI, free, entry), modelReply);
    const repeated = await json(chatAPI, free, entry, 409);
    assert.equal(repeated.code, 'commercial_duplicate');
    assert.equal(modelCalls, before + 1);
    assert.deepEqual((await lookup(free)).usage.daily, { limit: 2, used: 1, remaining: 1 });
    assert.deepEqual((await lookup(ultra)).usage.daily, { limit: 30, used: 0, remaining: 30 });

    // Exercise the Paddle boundary with genuine local identities and service-role RPC calls.
    // The provider IDs are synthetic. This rehearsal does not contact Paddle.
    const sandbox = await signup(base, 'paddle', 'calori-staging-a@example.test');
    const priceId = 'pri_' + 'p'.repeat(26);
    const productId = 'pro_' + 'p'.repeat(26);
    const customerId = 'ctm_' + 'p'.repeat(26);
    const transactionId = 'txn_' + 'p'.repeat(26);
    const subscriptionId = 'sub_' + 'p'.repeat(26);
    const eventId = 'evt_' + 'p'.repeat(26);
    sql(`insert into commercial_private.paddle_prices (environment,internal_price_id,product_id,price_id)
      values ('sandbox','pro-month-usd-v1','${productId}','${priceId}')`);
    const call = (identity, name, args, status) => json(rpc(name), identity, post(args), status);
    const reservation = { p_user_id: sandbox.id, p_plan: 'pro', p_interval: 'month', p_market: 'US' };
    const record = { p_event_id: eventId, p_event_type: 'transaction.completed',
      p_occurred_at: new Date().toISOString(), p_entity_id: transactionId };
    for (const [name, args] of [
      ['reserve_paddle_checkout', reservation], ['get_paddle_customer', { p_user_id: sandbox.id }],
      ['record_paddle_event', record], ['apply_paddle_event', { p_event_id: eventId, p_snapshot: {} }],
      ['get_paddle_recovery_event', { p_event_id: eventId }], ['recover_paddle_event', { p_event_id: eventId, p_snapshot: {} }],
    ]) {
      assert.equal((await call(free, name, args, 403)).code, '42501');
    }
    assert.deepEqual(await call(service, 'reserve_paddle_checkout', { ...reservation, p_user_id: free.id }),
      { status: 'unavailable' }, 'Ordinary app accounts cannot enter Sandbox checkout');
    const reservations = await Promise.all([
      call(service, 'reserve_paddle_checkout', reservation), call(service, 'reserve_paddle_checkout', reservation),
    ]);
    assert.deepEqual(reservations.map(result => result.status).sort(), ['busy', 'reserved']);
    const purchase = reservations.find(result => result.status === 'reserved');
    assert.deepEqual([purchase.status, purchase.priceId, purchase.amountCents], ['reserved', priceId, 399]);
    assert.equal(await call(service, 'bind_paddle_customer', {
      p_checkout_id: purchase.checkoutId, p_customer_id: customerId,
    }), true);
    assert.equal(await call(service, 'attach_paddle_checkout', {
      p_checkout_id: purchase.checkoutId, p_customer_id: customerId, p_transaction_id: transactionId,
    }), true);
    assert.equal(await call(service, 'get_paddle_customer', { p_user_id: sandbox.id }), null);

    const [startsAt, endsAt] = sql(`select (now()-interval '1 day')::text,(now()+interval '1 month - 1 day')::text`).split('|');
    const snapshot = { source: 'transaction', transactionOrigin: 'api', transactionId, subscriptionId, customerId,
      productId, priceId, currency: 'USD', interval: 'month', frequency: 1, quantity: 1, unitAmountCents: 399,
      paymentState: 'paid', subscriptionStatus: 'active', providerUpdatedAt: record.p_occurred_at,
      subscriptionUpdatedAt: record.p_occurred_at, periodStartsAt: startsAt, periodEndsAt: endsAt,
      subscriptionPeriodStartsAt: startsAt, subscriptionPeriodEndsAt: endsAt };
    assert.deepEqual(await call(service, 'record_paddle_event', record), { status: 'pending' });
    assert.equal((await lookup(sandbox)).entitlements.plan, 'free');
    const application = { p_event_id: eventId, p_snapshot: snapshot };
    const applications = await Promise.all([
      call(service, 'apply_paddle_event', application), call(service, 'apply_paddle_event', application),
    ]);
    assert.deepEqual(applications.map(result => result.status).sort(), ['applied', 'duplicate']);
    assert.deepEqual(await call(service, 'record_paddle_event', record), { status: 'duplicate' });
    assert.deepEqual(await call(service, 'get_paddle_customer', { p_user_id: sandbox.id }), { customerId, subscriptionId });
    assert.equal(await call(service, 'get_paddle_customer', { p_user_id: free.id }), null);
    const original = (await lookup(sandbox)).entitlements;
    assert.equal(original.plan, 'pro');

    // Apply over a paid subscription. The HTTP transport to RevenueCat is tested separately with a mock.
    sql(sqlFile(join('supabase/proposals/commercial-v7-a', '008_revenuecat_paddle.sql')));
    const claimSync = 'claim_revenuecat_paddle_sync';
    const settleSync = 'settle_revenuecat_paddle_sync';
    const syncSelection = { p_subscription_id: subscriptionId };
    assert.deepEqual(await waitForCommercialRpc(claimSync, { p_subscription_id: 'sub_' + 'z'.repeat(26) }), { status: 'empty' });
    assert.equal((await call(free, claimSync, syncSelection, 403)).code, '42501');
    assert.equal((await call(free, settleSync, {
      ...syncSelection, p_lease_token: randomUUID(), p_outcome: 'synced',
    }, 403)).code, '42501');
    const claims = await Promise.all([call(service, claimSync, syncSelection), call(service, claimSync, syncSelection)]);
    assert.deepEqual(claims.map(result => result.status).sort(), ['claimed', 'empty']);
    const job = claims.find(result => result.status === 'claimed');
    assert.deepEqual([job.environment, job.subscriptionId, job.appUserId, job.priceId],
      ['sandbox', subscriptionId, purchase.appUserId, priceId]);
    assert.deepEqual(await call(service, settleSync, {
      ...syncSelection, p_lease_token: job.leaseToken, p_outcome: 'synced',
    }), { status: 'synced' });

    async function applyNotice(id, type, entityId, notice) {
      assert.deepEqual(await call(service, 'record_paddle_event', {
        p_event_id: id, p_event_type: type, p_entity_id: entityId, p_occurred_at: notice.providerUpdatedAt,
      }), { status: 'pending' });
      assert.deepEqual(await call(service, 'apply_paddle_event', { p_event_id: id, p_snapshot: notice }), { status: 'applied' });
    }
    const [renewalStart, renewalEnd, nextBillingDate] = sql(`select (now()-interval '1 minute')::text,
      (now()+interval '1 month - 1 minute')::text,(now()+interval '2 days')::text`).split('|');
    const calendarUpdatedAt = new Date(Date.parse(record.p_occurred_at) + 1000).toISOString();
    await applyNotice('evt_' + 'q'.repeat(26), 'subscription.updated', subscriptionId, {
      ...snapshot, source: 'subscription', paymentState: 'pending', providerUpdatedAt: calendarUpdatedAt,
      subscriptionPeriodEndsAt: renewalStart,
    });
    assert.equal((await lookup(sandbox)).entitlements.subscription.id, original.subscription.id);
    const renewalId = 'txn_' + 'q'.repeat(26);
    const completedAt = new Date(Date.parse(record.p_occurred_at) + 2000).toISOString();
    const rescheduledAt = new Date(Date.parse(record.p_occurred_at) + 3000).toISOString();
    await applyNotice('evt_' + 's'.repeat(26), 'subscription.updated', subscriptionId, {
      ...snapshot, source: 'subscription', paymentState: 'pending', providerUpdatedAt: rescheduledAt,
      subscriptionPeriodStartsAt: renewalStart, subscriptionPeriodEndsAt: nextBillingDate,
    });
    assert.equal((await lookup(sandbox)).entitlements.subscription.id, original.subscription.id);
    await applyNotice('evt_' + 'r'.repeat(26), 'transaction.completed', renewalId, {
      ...snapshot, transactionId: renewalId, transactionOrigin: 'subscription_recurring',
      providerUpdatedAt: completedAt, subscriptionUpdatedAt: rescheduledAt, periodStartsAt: renewalStart,
      periodEndsAt: renewalEnd, subscriptionPeriodStartsAt: renewalStart, subscriptionPeriodEndsAt: nextBillingDate,
    });
    const renewed = (await lookup(sandbox)).entitlements;
    assert.equal(renewed.plan, 'pro');
    assert.notEqual(renewed.subscription.id, original.subscription.id);
    assert.equal(new Date(renewed.subscription.periodEndsAt).toISOString(), new Date(renewalEnd).toISOString());
    assert.equal(sql(`select superseded_by_transaction_id from commercial_private.paddle_payments
      where environment='sandbox' and transaction_id='${transactionId}'`), renewalId);
    assert.equal(new Date(sql(`select provider_period_ends_at::text from commercial_private.paddle_subscriptions
      where environment='sandbox' and subscription_id='${subscriptionId}'`)).toISOString(), new Date(nextBillingDate).toISOString());
    assert.deepEqual(await call(service, claimSync, syncSelection), { status: 'empty' });
    assert.deepEqual((await lookup(free)).usage.daily, { limit: 2, used: 1, remaining: 1 });
  });
});
