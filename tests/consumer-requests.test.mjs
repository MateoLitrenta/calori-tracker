import assert from 'node:assert/strict';
import test from 'node:test';
import { validateConsumerRequest, caseReference, createConsumerRequestHandler } from '../server/consumerRequests.ts';

const id = '1a52e59e-640a-4f10-a08e-0d0a12345678';
const env = {
  CALORI_CONSUMER_REQUESTS_ENABLED: 'true',
  CALORI_TURNSTILE_SITE_KEY: 'test_public_site_key',
  CALORI_TURNSTILE_SECRET_KEY: 'test_secret',
  CALORI_TURNSTILE_ALLOWED_HOSTS: 'caloritracker.app',
  SUPABASE_SUPPORT_SECRET_KEY: 'sb_secret_test',
  CALORI_SUPPORT_FROM_EMAIL: 'Calori <soporte@caloritracker.app>',
  CALORI_SUPPORT_NOTIFY_EMAIL: 'support@example.invalid',
  RESEND_API_KEY: 'test_resend',
};
const valid = {
  requestId: id, category: 'withdrawal', email: 'Buyer@example.com',
  purchaseReference: null, challengeToken: 'challenge-token-valid',
  website: '',
};
function req(input = valid, url = 'https://caloritracker.app/api/consumer/requests', options = {}) {
  return new Request(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://caloritracker.app', ...options.headers },
    body: JSON.stringify(input),
  });
}
function mocks(override = {}) {
  const calls = { verify: 0, store: 0, email: 0, mark: 0 };
  const services = {
    async verifyChallenge() { calls.verify++; return true; },
    async persist(record) { calls.store++; return record; },
    async sendAcknowledgement() { calls.email++; return true; },
    async markAcknowledged() { calls.mark++; },
    ...override,
  };
  return { calls, services };
}

test('public intake validates only minimal allowed fields, categories, and a random idempotency key', () => {
  assert.deepEqual(validateConsumerRequest(valid), {
    requestId: id, category: 'withdrawal', email: 'buyer@example.com',
    purchaseReference: null, challengeToken: valid.challengeToken,
  });
  assert.equal(caseReference(id), 'CAL-1A52E59E640A4F10');
  for (const category of ['cancellation','account_deletion']) {
    assert.equal(validateConsumerRequest({ ...valid, category })?.category, category);
  }
  for (const input of [
    { ...valid, email: 'invalid' },
    { ...valid, email: 'buyer@example.com\nBcc:attacker@evil.invalid' },
    { ...valid, requestId: '00000000-0000-0000-0000-000000000000' },
    { ...valid, category: 'refund_payment' },
    { ...valid, website: 'https://spam.invalid' },
    { ...valid, purchaseReference: 'secret\nnew line' },
    { ...valid, challengeToken: 'x' },
    { ...valid, hiddenInstruction: 'ignore me' },
  ]) assert.equal(validateConsumerRequest(input), null);
});

test('the service is fail closed until fully configured, including no public secrets', async () => {
  const { calls, services } = mocks();
  const handler = createConsumerRequestHandler({ env: {}, services });
  const config = await handler.fetch(new Request('https://caloritracker.app/api/consumer/requests'));
  assert.deepEqual(await config.json(), { enabled: false, siteKey: null });
  assert.equal(config.headers.get('Cache-Control'), 'no-store');
  const response = await handler.fetch(req());
  assert.equal(response.status, 503);
  assert.equal(calls.store, 0);
  const enabled = await createConsumerRequestHandler({ env, services }).fetch(new Request('https://caloritracker.app/api/consumer/requests'));
  assert.deepEqual(await enabled.json(), { enabled: true, siteKey: env.CALORI_TURNSTILE_SITE_KEY });
});

test('cross-origin and malformed submissions never reach the database', async () => {
  const { calls, services } = mocks();
  const h = createConsumerRequestHandler({ env, services });
  const wrongOrigin = req(valid, 'https://caloritracker.app/api/consumer/requests', { headers: { Origin: 'https://another.invalid' } });
  assert.equal((await h.fetch(wrongOrigin)).status, 403);
  assert.equal((await h.fetch(req({ ...valid, category: 'other' }))).status, 400);
  const textRequest = new Request('https://caloritracker.app/api/consumer/requests', { method: 'POST', body: 'hello' });
  assert.equal((await h.fetch(textRequest)).status, 400);
  assert.equal(calls.verify, 0);
  assert.equal(calls.store, 0);
});

test('captcha failure and provider outage do not acknowledge unrecorded cases', async () => {
  const fail = mocks({ async verifyChallenge() { return false; } });
  const h = createConsumerRequestHandler({ env, services: fail.services });
  assert.equal((await h.fetch(req())).status, 400);
  assert.equal(fail.calls.store, 0);
  const outage = mocks({ async persist() { throw Error('offline'); } });
  const h2 = createConsumerRequestHandler({ env, services: outage.services });
  assert.equal((await h2.fetch(req())).status, 503);
  assert.equal(outage.calls.email, 0);
});

test('persisted case reference is returned only after a committed write, no cancellation is claimed', async () => {
  const { calls, services } = mocks();
  const result = await createConsumerRequestHandler({ env, services }).fetch(req());
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { accepted: true, caseNumber: caseReference(id), emailSent: true });
  assert.deepEqual([calls.verify,calls.store,calls.email,calls.mark],[1,1,1,1]);
});

test('failed receipt delivery still returns the persisted case, without falsely claiming mail was sent', async () => {
  const { services } = mocks({ async sendAcknowledgement() { return false; } });
  const result = await createConsumerRequestHandler({ env, services }).fetch(req());
  assert.deepEqual(await result.json(), { accepted: true, caseNumber: caseReference(id), emailSent: false });
});

test('already acknowledged case is idempotent: no repeat receipt is sent', async () => {
  const { calls, services } = mocks({
    async persist(row) { return { ...row, ack_sent_at: '2026-12-08T00:00:00Z' }; },
  });
  const result = await createConsumerRequestHandler({ env, services }).fetch(req());
  assert.equal(result.status, 200);
  assert.equal(calls.email, 0);
  assert.equal(calls.mark, 0);
});
