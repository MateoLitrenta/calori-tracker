// Run only with an isolated local GoTrue + Mailpit. No credential or actual
// browser navigation is needed. The HTTPS origin is a callback value only.
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { createClient } from '@supabase/supabase-js';
import { renderBetaAuthReturn } from '../../build/mobileBetaAuthReturns.ts';
import { betaDistributionDestination, mobileAuthReturnPaths } from '../../build/mobileDistribution.ts';
import { createRecoveryPasswordWriter } from '../../src/lib/mobileRecoveryPassword.ts';
import { createMobileAuthController } from '../../src/lib/mobileAuth.ts';
import { attachMobileLifecycle } from '../../src/lib/mobileLifecycle.ts';
import { createNativeSupabaseFetch } from '../../src/lib/caloriApi.ts';

const authOrigin = 'http://127.0.0.1:58531';
const mailOrigin = 'http://127.0.0.1:58534';
const callbacks = {
  authCallback: betaDistributionDestination.apiOrigin + mobileAuthReturnPaths.callback,
  recoveryCallback: betaDistributionDestination.apiOrigin + mobileAuthReturnPaths.recovery,
};
const credentials = new Set();
const readMessages = new Set();
const evidence = [];
const diagnostics = [];
const log = console.log;
for (const level of ['debug', 'log', 'info', 'warn', 'error']) {
  console[level] = (...args) => diagnostics.push(args.map(String).join(' '));
}
const storageKey = 'calori-8d4b-test';
const localKey = 'synthetic-local-only';
const password = () => randomUUID() + 'Z9!';
let phase = 'local_preflight';

class CheckFailure extends Error {}
function check(condition, code) {
  if (!condition) throw new CheckFailure(code);
}

function report(test, result) {
  evidence.push({ test, ...result });
}

// A redirect is always received as data. Never send a request to its Location.
async function local(url, init) {
  const target = new URL(url);
  check([authOrigin, mailOrigin].includes(target.origin) && !target.username && !target.password,
    'non_local_destination');
  return fetch(target, { ...init, redirect: 'manual', signal: AbortSignal.timeout(8000) });
}

function device(memory = new Map()) {
  const events = [];
  const storage = {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: key => memory.delete(key),
  };
  const localConfig = { supabaseUrl: authOrigin, supabasePublishableKey: localKey };
  const transport = createNativeSupabaseFetch(localConfig,
    async ({ url, method, headers, data, disableRedirects }) => {
      const target = new URL(url);
      check(target.origin === authOrigin && target.pathname.startsWith('/auth/v1/') && disableRedirects,
        'unexpected_auth_transport');
      target.pathname = target.pathname.slice('/auth/v1'.length);
      if (data?.code_verifier) credentials.add(data.code_verifier);
      const response = await local(target, { method, headers, body: JSON.stringify(data) });
      return { status: response.status, headers: Object.fromEntries(response.headers), data: await response.text(), url };
    });
  const { auth } = createClient(authOrigin, localKey, {
    auth: { flowType: 'pkce', detectSessionInUrl: false, autoRefreshToken: false, persistSession: true, storageKey, storage },
    global: { fetch: transport },
  });
  const controller = createMobileAuthController(auth, () => {}, callbacks);
  const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
    events.push(event);
    if (session) {
      credentials.add(session.access_token);
      credentials.add(session.refresh_token);
    }
    controller.onAuthStateChange(event, session);
  });
  return {
    auth, controller, events, memory, writer: createRecoveryPasswordWriter(localConfig, transport),
    hasVerifier: () => memory.has(storageKey + '-code-verifier'),
    hasIndexedSlot: () => [...memory.keys()].some(key => key.includes('-flow-') && key.endsWith('-code-verifier')),
    async session() { return (await auth.getSession()).data.session; },
    async close() {
      subscription.unsubscribe();
      controller.dispose();
      await auth.stopAutoRefresh();
    },
  };
}

async function handoff(client, href, cold) {
  // Exercise the same controller for a cold getLaunchUrl and a warm appUrlOpen.
  let deliver;
  let handled;
  const stop = await attachMobileLifecycle({
    async addListener(name, listener) {
      if (name === 'appUrlOpen') deliver = listener;
      return { remove: async () => {} };
    },
    getLaunchUrl: async () => cold ? { url: href } : undefined,
    getState: async () => ({ isActive: true }),
  }, { startAutoRefresh: async () => {}, stopAutoRefresh: async () => {} }, {
    onUrl: url => { handled = client.controller.handleUrl(url); return handled; },
    onBack: () => false,
  });
  try {
    client.controller.finishLaunch();
    if (!cold) deliver({ url: href });
    check(handled, 'url_event_missing');
    return await handled;
  } finally { await stop(); }
}

async function latestEmail(email) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const inbox = await local(mailOrigin + '/api/v1/search?query=' + encodeURIComponent('to:' + email));
    check(inbox.ok, 'mailpit_search_failed');
    const message = (await inbox.json()).messages.find(item =>
      !readMessages.has(item.ID) && item.To.some(recipient => recipient.Address === email));
    if (!message) { await delay(150); continue; }
    readMessages.add(message.ID);
    const response = await local(mailOrigin + '/api/v1/message/' + encodeURIComponent(message.ID));
    const doc = JSDOM.fragment((await response.json()).HTML);
    const href = doc.querySelector('a')?.getAttribute('href');
    const otp = doc.querySelector('#otp')?.textContent.trim();
    const hash = doc.querySelector('#hash')?.textContent.trim();
    check(href && /^[0-9]{6}$/.test(otp) && hash?.length > 20, 'mail_template_mismatch');
    const url = new URL(href);
    check(url.origin === authOrigin && url.pathname === '/verify' && url.searchParams.get('token') === hash,
      'unexpected_confirmation_link');
    for (const secret of [otp, hash, href]) credentials.add(secret);
    const appLink = doc.querySelector('#app')?.getAttribute('href');
    check(Object.values(callbacks).includes(appLink), 'expected_clean_mobile_link');
    return { id: message.ID, href, otp, hash, appLink };
  }
  throw new CheckFailure('local_email_not_delivered');
}

async function signup() {
  const email = 'calori-' + randomUUID() + '@example.test';
  const currentPassword = password();
  credentials.add(currentPassword);
  const client = device();
  const { data, error } = await client.auth.signUp({
    email, password: currentPassword, options: { emailRedirectTo: callbacks.authCallback },
  });
  check(!error && data.user?.id && !data.session && client.hasVerifier(), 'signup_not_pending');
  return { client, email, currentPassword, owner: data.user.id, mail: await latestEmail(email) };
}

async function recover(account) {
  const client = device();
  const result = await client.auth.resetPasswordForEmail(account.email, { redirectTo: callbacks.recoveryCallback });
  check(!result.error && client.hasVerifier(), 'recovery_request_failed');
  const mail = await latestEmail(account.email);
  return { ...account, client, mail };
}

async function verifyLink(mail, expected, expectError = false) {
  const response = await local(mail.href);
  const location = response.headers.get('location');
  check(response.status === 303 && location, 'missing_verification_redirect');
  const result = new URL(location);
  check(result.origin + result.pathname === expected, 'unapproved_return_location');
  const code = result.searchParams.get('code');
  if (code) credentials.add(code);
  check(expectError ? !code && result.searchParams.has('error') : !!code && !result.hash,
    'unexpected_link_result');
  return result.href;
}

async function checkPasswordChange(client, owner, expectedEmail) {
  const access = client.controller.getState().access;
  const session = await client.session();
  check(access?.status === 'ready' && access.owner === owner && session?.user.id === owner,
    'recovery_not_granted_to_owner');
  const nextPassword = password();
  credentials.add(nextPassword);
  const change = await client.controller.updateRecoveryPassword(access, nextPassword, client.writer);
  check(!change.error, 'password_update_failed');
  const replay = await client.controller.updateRecoveryPassword(access, nextPassword, client.writer);
  check(replay.error?.status === 401, 'password_write_grant_reused');
  const login = device();
  const result = await login.auth.signInWithPassword({ email: expectedEmail, password: nextPassword });
  check(!result.error && result.data.user?.id === owner, 'password_not_persisted');
  await login.close();
  return nextPassword;
}

async function pkceTest(cold) {
  const account = await signup();
  const confirmation = await verifyLink(account.mail, callbacks.authCallback);
  const beforeExchange = new Map(account.client.memory);
  const other = device();
  await handoff(other, confirmation, cold);
  check(!(await other.session()) && other.controller.getState().status === 'failed', 'missing_verifier_accepted');
  await other.close();
  if (cold) {
    await account.client.close();
    account.client = device(account.client.memory);
  }
  await handoff(account.client, confirmation, cold);
  report(phase, { hasFixedVerifier: account.client.hasVerifier(), hasIndexedSlot: account.client.hasIndexedSlot() });
  check((await account.client.session())?.user.id === account.owner && !account.client.hasVerifier(),
    'signup_exchange_failed');
  check(await account.client.controller.handleUrl(confirmation) === 'duplicate', 'replayed_callback_accepted');
  // Restore a pre-exchange snapshot to distinguish server-side replay rejection
  // from Calori's duplicate handling or a missing local verifier.
  const restored = device(beforeExchange);
  const replay = await restored.auth.exchangeCodeForSession(new URL(confirmation).searchParams.get('code'));
  check(replay.error?.status === 404 && !replay.data.session && !await restored.session(), 'server_allowed_pkce_replay');
  report(phase, { replayHttp: replay.error.status });
  await restored.close();
  await verifyLink(account.mail, callbacks.authCallback, true);
  await account.client.close();
  const recovery = await recover(account);
  const redirect = await verifyLink(recovery.mail, callbacks.recoveryCallback);
  const foreign = device();
  await handoff(foreign, redirect, cold);
  check(!await foreign.session() && foreign.controller.getState().access?.status === 'expired',
    'foreign_recovery_accepted');
  await foreign.close();
  if (cold) {
    await recovery.client.close();
    recovery.client = device(recovery.client.memory);
  }
  await handoff(recovery.client, redirect, cold);
  account.currentPassword = await checkPasswordChange(recovery.client, account.owner, account.email);
  check(await recovery.client.controller.handleUrl(redirect) === 'duplicate', 'reused_recovery_accepted');
  await verifyLink(recovery.mail, callbacks.recoveryCallback, true);
  await recovery.client.close();
  report(phase, { signup: true, recovery: true, otherDeviceRejected: true, passwordChanged: true,
    linkReplayRejected: true, callbackDeduplicated: true, simulatedLifecycle: cold ? 'cold' : 'warm' });
  return account;
}

async function verifyShortCode(client, account, type) {
  return client.auth.verifyOtp({ email: account.email, token: account.mail.otp, type });
}

async function otpTest(useOtherDevice) {
  const account = await signup();
  const client = useOtherDevice ? device() : account.client;
  const mistyped = account.mail.otp.replace(/^./, digit => digit === '0' ? '1' : '0');
  const invalid = await client.auth.verifyOtp({ email: account.email, token: mistyped, type: 'email' });
  check(invalid.error?.status === 403 && !invalid.data.session && !await client.session(), 'incorrect_otp_accepted');
  const confirmation = await verifyShortCode(client, account, 'email');
  check(!confirmation.error && confirmation.data.session?.user.id === account.owner &&
    client.events.includes('SIGNED_IN'), 'otp_signup_failed');
  const reuseSignup = await verifyShortCode(client, account, 'email');
  check(reuseSignup.error && !reuseSignup.data.session, 'otp_signup_replay_accepted');
  await client.close();
  if (useOtherDevice) await account.client.close();
  const recovery = await recover(account);
  const recipient = useOtherDevice ? device() : recovery.client;
  const hasVerifier = recipient.hasVerifier();
  const verified = await verifyShortCode(recipient, recovery, 'recovery');
  check(!verified.error && verified.data.session?.user.id === account.owner &&
    recipient.events.includes('PASSWORD_RECOVERY'), 'otp_recovery_failed');
  // This probes provider semantics only. The production controller does not
  // treat an OTP event outside its own recovery exchange as permission to reset.
  check(recipient.controller.getState().access?.status !== 'ready', 'otp_granted_unsolicited_recovery');
  const next = password();
  credentials.add(next);
  const update = await recipient.auth.updateUser({ password: next });
  check(!update.error && update.data.user?.id === account.owner, 'otp_password_change_failed');
  const replay = await verifyShortCode(recipient, recovery, 'recovery');
  check(replay.error && !replay.data.session, 'otp_recovery_replay_accepted');
  report(phase, { verifiedEmail: true, incorrectOtpStatus: invalid.error.status, passwordChanged: true, otherDevice: useOtherDevice,
    hadVerifier: hasVerifier, recoveryEvent: true, reusable: false, existingSessionAfterReplay: !!await recipient.session() });
  await recipient.close();
  if (useOtherDevice) await recovery.client.close();
}

async function fallbackTest(account) {
  const pending = await signup();
  const firstRedirect = await verifyLink(pending.mail, callbacks.authCallback);
  const fallback = renderBetaAuthReturn(new Request(firstRedirect));
  check(fallback.status === 400 && !await pending.client.session(), 'signup_fallback_created_session');
  const normalLogin = await pending.client.auth.signInWithPassword({
    email: pending.email, password: pending.currentPassword,
  });
  check(!normalLogin.error && normalLogin.data.user?.id === pending.owner, 'signup_link_not_confirmed');
  report(phase, { signupConfirmedBeforeOpening: true, loginAfterMissedHandoff: true });
  await pending.client.close();
  const recovery = await recover(account);
  const clean = renderBetaAuthReturn(new Request(recovery.mail.appLink));
  check(clean.status === 200 && !clean.headers.has('location') &&
    clean.headers.get('cache-control') === 'no-store' && clean.headers.get('referrer-policy') === 'no-referrer',
    'clean_fallback_headers');
  const cleanHtml = await clean.text();
  const href = await verifyLink(recovery.mail, callbacks.recoveryCallback);
  const rejected = renderBetaAuthReturn(new Request(href));
  check(rejected.status === 400 && !rejected.headers.has('location') && await rejected.text() === cleanHtml &&
    ![...credentials].some(value => cleanHtml.includes(value)), 'public_fallback_reflected_secret');
  const stale = await verifyShortCode(recovery.client, recovery, 'recovery');
  check(stale.error && !stale.data.session, 'otp_reused_after_link');
  await recovery.client.close();
  report(phase, { cleanLink: clean.status, fallbackWithQuery: rejected.status,
    queryReachedFallback: true, reflectedSecrets: false, otpAfterClickAccepted: false });
  await delay(1100);
  const fresh = await recover(recovery);
  const result = await verifyShortCode(fresh.client, fresh, 'recovery');
  check(!result.error && result.data.session?.user.id === account.owner, 'fresh_fallback_otp_failed');
  report(phase, { freshOtpAccepted: true });
  await fresh.client.close();
}

async function hashTest() {
  const account = await signup();
  const verify = async (fixture, expected) => {
    const url = new URL('/verify', authOrigin);
    url.searchParams.set('type', expected === callbacks.authCallback ? 'signup' : 'recovery');
    url.searchParams.set('token', fixture.mail.hash);
    url.searchParams.set('redirect_to', expected);
    const href = await verifyLink({ href: url.href }, expected);
    await handoff(fixture.client, href, true);
    check((await fixture.client.session())?.user.id === fixture.owner, 'hash_user_mismatch');
    report(phase, { flow: expected === callbacks.authCallback ? 'confirmation' : 'recovery',
      length: fixture.mail.hash.length, prefixObserved: fixture.mail.hash.startsWith('pkce_'), sessionVerified: true });
  };
  await verify(account, callbacks.authCallback);
  await account.client.close();
  const recovery = await recover(account);
  await verify(recovery, callbacks.recoveryCallback);
  check(recovery.client.controller.getState().access?.status === 'ready', 'hash_recovery_failed');
  await recovery.client.close();
}

async function expirationTest(account) {
  const signupFixture = await signup();
  const recoveryFixture = await recover(account);
  await delay(24_000);
  for (const [fixture, emailType, target] of [[signupFixture, 'email', callbacks.authCallback],
    [recoveryFixture, 'recovery', callbacks.recoveryCallback]]) {
    const result = await verifyShortCode(fixture.client, fixture, emailType);
    check(result.error && !result.data.session, 'expired_otp_accepted');
    const expired = await verifyLink(fixture.mail, target, true);
    await handoff(fixture.client, expired, false);
    const state = fixture.client.controller.getState();
    check(!await fixture.client.session() && (state.access?.status === 'expired' || state.status === 'failed'),
      'expired_link_accepted');
    report(phase, { emailType, otpStatus: result.error.status, expiredLinkRejected: true });
    await fixture.client.close();
  }
}

async function checkCodeExpiry() {
  const fixture = await signup();
  const redirect = await verifyLink(fixture.mail, callbacks.authCallback);
  const code = new URL(redirect).searchParams.get('code');
  // GoTrue 2.199 enforces a minimum of 300 seconds independently of the email TTL.
  const waitSeconds = 310;
  const startedAt = Date.now();
  await delay(waitSeconds * 1000);
  check(fixture.client.hasVerifier(), 'verifier_unavailable');
  const expired = await fixture.client.auth.exchangeCodeForSession(code);
  report(phase, { elapsedSeconds: Math.floor((Date.now() - startedAt) / 1000), httpStatus: expired.error?.status, validVerifier: true,
    flowStateExpired: expired.error?.code === 'flow_state_expired', sessionCreated: !!expired.data.session });
  check(expired.error?.code === 'flow_state_expired' && !expired.data.session &&
    !await fixture.client.session(), 'pkce_expiry_not_confirmed');
  await fixture.client.close();
}

async function main() {
  check(process.argv[2] === '--local-only' && (process.argv.length === 3 ||
    (process.argv.length === 4 && process.argv[3] === '--code-expiry')), 'explicit_local_flag_required');
  check((await local(authOrigin + '/health')).ok && (await local(mailOrigin + '/api/v1/info')).ok, 'local_services_required');
  if (process.argv[3] === '--code-expiry') {
    phase = 'pkce_code_expiry';
    return checkCodeExpiry();
  }
  phase = 'pkce_warm';
  const first = await pkceTest(false);
  phase = 'pkce_cold';
  const second = await pkceTest(true);
  phase = 'otp_same_device';
  await otpTest(false);
  phase = 'otp_other_device';
  await otpTest(true);
  phase = 'switch_owner';
  const account = await recover(first);
  const href = await verifyLink(account.mail, callbacks.recoveryCallback);
  await handoff(account.client, href, false);
  const originalAccess = account.client.controller.getState().access;
  check(originalAccess?.status === 'ready', 'recovery_not_ready');
  check(!(await account.client.auth.signInWithPassword({ email: second.email, password: second.currentPassword })).error,
    'different_account_login_failed');
  check(account.client.controller.getState().access?.status === 'expired', 'account_change_not_invalidated');
  let writeAttempted = false;
  const denied = await account.client.controller.updateRecoveryPassword(originalAccess, password(),
    async () => { writeAttempted = true; return { error: null }; });
  check(!writeAttempted && denied.error?.status === 401, 'write_after_account_change');
  await account.client.close();
  report(phase, { revoked: true, writeAttempted });
  phase = 'hash_observation';
  await hashTest();
  phase = 'browser_fallback';
  await fallbackTest(second);
  phase = 'expiration';
  await expirationTest(first);
}

try {
  await main();
  const output = JSON.stringify({ passed: true, evidence });
  const sink = [output, ...diagnostics].join('\n');
  check(![...credentials].some(value => typeof value === 'string' && value && sink.includes(value)),
    'sensitive_diagnostic');
  log(output);
} catch (error) {
  log(JSON.stringify({ passed: false, phase, reason: error instanceof CheckFailure ? error.message : 'local_failure', evidence: error.message === 'sensitive_diagnostic' ? [] : evidence }));
  process.exitCode = 1;
}
