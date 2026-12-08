import assert from 'node:assert/strict';
import test from 'node:test';
import { createConsumerRequestHandler } from '../server/consumerRequests.ts';

const env = {
  CALORI_CONSUMER_REQUESTS_ENABLED: 'true',
  CALORI_TURNSTILE_SITE_KEY: 'public_test_key',
  CALORI_TURNSTILE_SECRET_KEY: 'private_test_turnstile',
  CALORI_TURNSTILE_ALLOWED_HOSTS: 'caloritracker.app',
  SUPABASE_SUPPORT_SECRET_KEY: 'sb_secret_test_service',
  CALORI_SUPPORT_FROM_EMAIL: 'Calori <support@caloritracker.app>',
  CALORI_SUPPORT_NOTIFY_EMAIL: 'operator@example.invalid',
  RESEND_API_KEY: 'test_resend_key',
};
const payload = {
  category: 'cancellation', requestId: 'a8f09270-24fb-4fce-9f8a-1890ce80ac87',
  email: 'buyer@example.invalid', purchaseReference: 'txn_1234abc',
  website: '', challengeToken: 'valid-test-token',
};
const url = 'https://caloritracker.app/api/consumer/requests';
function request() {
  return new Request(url, { method: 'POST',
    headers: { Origin: 'https://caloritracker.app', 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
async function withFetch(mock, task) {
  const previous = globalThis.fetch;
  globalThis.fetch = mock;
  try { return await task(); }
  finally { globalThis.fetch = previous; }
}

test('integration: captcha, restricted Supabase write, two receipts and acknowledgment status', async () => {
  const calls = [];
  const stored = [];
  await withFetch(async (input, options = {}) => {
    const u = String(input);
    calls.push({ url: u, method: options.method || 'GET', headers: options.headers, body: String(options.body || '') });
    if (u.includes('siteverify')) {
      const body = String(options.body);
      assert.match(body, /private_test_turnstile/);
      assert.match(body, /valid-test-token/);
      return Response.json({ success: true, hostname: 'caloritracker.app' });
    }
    if (u.includes('/rest/v1/consumer_requests') && options.method === 'POST') {
      assert.equal(options.headers.apikey, env.SUPABASE_SUPPORT_SECRET_KEY);
      assert.match(options.headers.Prefer, /ignore-duplicates/);
      assert.equal(options.headers.Authorization, undefined);
      stored.push(JSON.parse(options.body));
      return Response.json([{ ...stored[0], ack_sent_at: null }], { status: 201 });
    }
    if (u.includes('api.resend.com/emails')) {
      assert.match(options.headers.Authorization, /test_resend_key/);
      const req = JSON.parse(options.body);
      assert.doesNotMatch(req.text, /datos de salud|card number|password/i);
      return Response.json({ id: 'mock_email_id' }, { status: 200 });
    }
    if (u.includes('/rest/v1/consumer_requests') && options.method === 'PATCH') {
      assert.equal(options.headers.apikey, env.SUPABASE_SUPPORT_SECRET_KEY);
      assert.ok(JSON.parse(options.body).ack_sent_at);
      return new Response(null, { status: 204 });
    }
    throw Error('unexpected external request: ' + u);
  }, async () => {
    const response = await createConsumerRequestHandler({ env }).fetch(request());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      accepted: true, caseNumber: 'CAL-A8F0927024FB4FCE', emailSent: true,
    });
  });
  assert.equal(stored.length, 1);
  assert.equal(stored[0].category, 'cancellation');
  assert.equal(stored[0].contact_email, 'buyer@example.invalid');
  assert.deepEqual(calls.map(x => x.method), ['POST','POST','POST','POST','PATCH']);
});

test('integration: invalid Turnstile hostname rejects without writes', async () => {
  let outbound = 0;
  await withFetch(async input => {
    outbound++;
    assert.match(String(input), /siteverify/);
    return Response.json({ success: true, hostname: 'attacker.invalid' });
  }, async () => {
    const res=await createConsumerRequestHandler({ env }).fetch(request());
    assert.equal(res.status,400);
    assert.deepEqual(await res.json(), { code:'verification_failed' });
  });
  assert.equal(outbound,1);
});

test('integration: transient storage failure never returns a fabricated case number', async () => {
  await withFetch(async (input) => {
    const u=String(input);
    if(u.includes('siteverify')) return Response.json({success:true,hostname:'caloritracker.app'});
    if(u.includes('consumer_requests')) return Response.json({ message:'unavailable' },{status:503});
    throw Error('unexpected request');
  }, async () => {
    const res=await createConsumerRequestHandler({env}).fetch(request());
    assert.equal(res.status,503);
    const body=await res.json();
    assert.deepEqual(body,{code:'request_unavailable'});
  });
});
