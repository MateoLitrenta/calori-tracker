import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { accountIds, clock } from './commercial-ui-catalog.mjs';
import { fixtures } from './fixtures.mjs';

const day = clock.slice(0, 10);
const names = { free:'Alex Rivera', pro:'Ariel Núñez', ultra:'Morgan Lee', expired:'Sol Vega', downgrade:'Cameron Paz',
  photo:'Toni Márquez', audio:'Riley Paz', monthly:'Noa Soto', legacy:'Jordan Reyes' };
const password = 'synthetic-browser-only';
const buckets = ['daily','monthly','photoDaily','audioDaily'];
const authHost = /supabaseUrl\s*=\s*'https:\/\/([a-z0-9.]+)'/.exec(
  await readFile(new URL('../../src/lib/supabaseConfig.ts', import.meta.url), 'utf8'))?.[1];
assert.ok(authHost?.endsWith('.supabase.co'));

function sessionFor(key) {
  const user = { id: accountIds[key], aud: 'authenticated', role:'authenticated', email: key + '@calori.test',
    user_metadata: {}, app_metadata: {provider:'email'}, identities: [], created_at: '2026-11-15T12:00:00Z' };
  return { access_token: 'synthetic-session-' + key, refresh_token: 'synthetic-refresh-' + key,
    token_type: 'bearer', expires_in: 3600, expires_at: Date.parse(clock) / 1000 + 3600, user };
}

function fixtureFor(key) {
  const id = accountIds[key];
  const data = fixtures(id, key, day);
  const profile = { ...data.profile, name: names[key], onboarding_completed: true, avatar_path: null };
  const records = data.days.map(record => ({
    ...record, version: '1',
    meals: data.meals.filter(meal => meal.daily_log_id === record.id).map(meal => ({
      ...meal, description: 'Comida sintética de ' + names[key], photo_path: null,
    })),
    workouts: data.workouts.filter(workout => workout.daily_log_id === record.id),
  }));
  return { id, profile, records, generation: randomUUID(), session: sessionFor(key), name: names[key] };
}

export function changeBucket(state, key, name, value) {
  const bucket = state.statuses[key].usage[name];
  bucket.used = value;
  bucket.remaining = Math.max(0, bucket.limit - value);
}

export async function openFixture(browser, catalog, origin, settings, recordVideo) {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const { account, language, theme, width } = settings;
  const accounts = Object.fromEntries(Object.keys(accountIds).map(key => [key, fixtureFor(key)]));
  const state = { statuses: structuredClone(catalog.statuses), accounts, calls: [], blocked: [], errors: [], writes: [],
    statusOverrides: new Map(), nextAI: null, nextGoal: null, mealMacrosWritable: settings.mealMacrosWritable === true,
    recordWriteAttempts: 0, nextRecordWriteConflict: false };
  const height = width === 320 ? 720 : width <= 640 ? 852 : 940;
  const context = await browser.newContext({ locale:language === 'es' ? 'es-AR' : 'en-US', colorScheme:theme,
    timezoneId:'America/Buenos_Aires', viewport:{width,height}, reducedMotion:'reduce', serviceWorkers:'block',
    ...(recordVideo ? { recordVideo } : {}) });
  const cors = { 'access-control-allow-origin': origin,
    'access-control-allow-methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers':'authorization,apikey,x-client-info,x-supabase-api-version,content-type,accept,accept-profile,content-profile,prefer' };
  const storageKey = 'sb-' + authHost.split('.')[0] + '-auth-token';
  await context.addInitScript(({ origin,storageKey,theme,language,session }) => {
    if (location.origin !== origin) return;
    if (!sessionStorage.getItem('calori-7b-fixture-installed')) {
      localStorage.setItem(storageKey, JSON.stringify(session));
      localStorage.setItem('calori-language', language);
      localStorage.setItem('calori-theme', theme);
      localStorage.setItem('calori:assistant:messages:' + session.user.id + ':2026-12-14', JSON.stringify([
        { id:'synthetic-history-question',role:'user',text:'Consulta anterior sintética' },
        { id:'synthetic-history-answer',role:'bot',text:'Esta respuesta anterior sigue disponible.' },
      ]));
      sessionStorage.setItem('calori-7b-fixture-installed','yes');
    }
  }, { origin,storageKey,theme,language,session:accounts[account].session });
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const auth = request.headers().authorization;
    const owner = Object.keys(accounts).find(key => 'Bearer ' + accounts[key].session.access_token === auth);
    const data = accounts[owner];
    const answer = (json,status=200,headers={}) => route.fulfill({ status, json, headers:{ ...cors,...headers } });
    if (url.origin === origin) {
      if (!url.pathname.startsWith('/api/')) return route.continue();
      state.calls.push({ method, path:url.pathname, owner });
      if (!data) return answer({code:'unauthorized'},401);
      if (url.pathname === '/api/commercial/status' && method === 'GET') {
        const overrides = state.statusOverrides.get(owner);
        const override = overrides?.shift();
        if (override?.wait) await override.wait;
        if (override?.error) return answer({ code:'commercial_unavailable' },503);
        const response = answer(override?.snapshot ?? state.statuses[owner]);
        return override?.wait ? response.catch(() => undefined) : response;
      }
      if (url.pathname === '/api/coach/goals' && method === 'GET') {
        return answer({ goals:[], hasMore:false, completedCount:0 });
      }
      if (url.pathname === '/api/coach/goals' && method === 'POST') {
        return state.nextGoal ? answer(state.nextGoal.body,state.nextGoal.status) : answer({code:'goals_disabled'},503);
      }
      if (url.pathname === '/api/ai/chat' && method === 'POST') {
        const scenario = state.nextAI;
        state.nextAI = null;
        if (!scenario) return answer({code:'commercial_feature_unavailable'},403);
        const input = request.postDataJSON();
        if (scenario.valid) assert.ok(scenario.valid(input), 'unexpected AI fixture operation');
        if (scenario.consume) for (const bucket of scenario.consume) {
          assert.ok(buckets.includes(bucket));
          changeBucket(state,owner,bucket,state.statuses[owner].usage[bucket].used+1);
        }
        return answer(scenario.body,scenario.status ?? 200,{
          ...(scenario.retryAfter ? {'retry-after':String(scenario.retryAfter)} : {}),
          ...(scenario.consume ? {'x-calori-usage-changed':'1'} : {}),
        });
      }
    }
    if (url.hostname === authHost) {
      if (method === 'OPTIONS') return route.fulfill({ status:204, headers:cors });
      if (url.pathname === '/auth/v1/token' && method === 'POST' && url.searchParams.get('grant_type') === 'password') {
        const login = request.postDataJSON();
        const key = login.email?.split('@')[0];
        if (accounts[key]?.session.user.email !== login.email || login.password !== password) return answer({ code:'invalid_credentials' },400);
        return answer(accounts[key].session);
      }
      if (url.pathname === '/auth/v1/logout' && data && method === 'POST') return route.fulfill({ status:204, headers:cors });
      if (data) {
        if (url.pathname === '/auth/v1/user' && method === 'GET') return answer(data.session.user);
        if (url.pathname === '/rest/v1/profiles' && method === 'GET') return answer([data.profile]);
        if (url.pathname === '/rest/v1/rpc/calori_record_snapshot_v1' && method === 'POST')
          return answer({ protocol:'atomic', generation:data.generation, records:data.records,
            ...(state.mealMacrosWritable ? { mealMacrosWritable: true } : {}) });
        if (url.pathname === '/rest/v1/rpc/calori_save_daily_record_v1' && method === 'POST') {
          state.recordWriteAttempts += 1;
          if (state.nextRecordWriteConflict) {
            state.nextRecordWriteConflict = false;
            return answer({ code:'PT409' },409);
          }
          const { p_operation_id, p_date, p_expected_version, p_generation, p_day } = request.postDataJSON();
          const record = data.records.find(row => row.date === p_date);
          assert.ok(record && p_expected_version === record.version && p_generation === data.generation);
          const bind = (row => ({...row, user_id:data.id, daily_log_id:record.id}));
          Object.assign(record,p_day,{ version:String(Number(record.version)+1),
            meals:p_day.meals.map(bind), workouts:p_day.workouts.map(bind) });
          state.writes.push({ owner, operation:p_operation_id, day:p_date });
          return answer({ operation_id:p_operation_id, generation:data.generation, day_id:record.id, version:record.version });
        }
      }
    }
    state.blocked.push({ method, hostname:url.hostname, path:url.pathname });
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(14000);
  await page.clock.setFixedTime(new Date(clock));
  page.on('pageerror', error => state.errors.push(error.message));
  return { page, context, state, password };
}
