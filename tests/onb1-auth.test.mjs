import test from 'node:test';
import assert from 'node:assert/strict';
import { onboardingHandoff } from '../src/lib/onboardingHandoff.ts';

const owner = 'synthetic-registration-a';
const nonce = crypto.randomUUID();
const answers = {
  goal: 'lose', name: 'Ana', sex: 'Femenino', birth: '1996-03-03',
  height: 165, weight: 69, target: 64, activity: 'light', frequency: 'few', sports: ['gym'],
  diet: 'vegetarian', extras: ['quick'], barriers: ['time'], pace: 'steady',
  coach: ['motivate'], reminders: false, consent: true,
};
const draft = { nonce, step: 'confirm', expires: Date.now() + 600_000, answers };
const preferences = {
  goal: 'lose', activity: 'light', frequency: 'few', sports: ['gym'], diet: 'vegetarian',
  extras: ['quick'], barriers: ['time'], pace: 'steady', coach: ['motivate'], reminders: false, target: 64,
};
const pending = { status: 'pending', nonce, owner, preferences: null };
const paywall = { status: 'paywall', nonce, owner, preferences };
const done = { status: 'done', owner, preferences };

function fixture(overrides = {}) {
  const calls = [];
  const cleared = [];
  let server = pending;
  const registration = onboardingHandoff(owner, {
    currentOwner: async () => owner,
    request: async params => {
      calls.push(params);
      if (params.p_action === 'complete') server = paywall;
      if (params.p_action === 'dismiss') server = done;
      return server;
    },
    read: async () => draft,
    clear: async id => { cleared.push(id); },
    ...overrides,
  });
  return { registration, calls, cleared };
}

test('ONB.1 email return commits once and enters free Home after the account-scoped dismissal', async () => {
  const { registration, calls, cleared } = fixture();
  assert.deepEqual(await registration.resume(), paywall);
  assert.deepEqual(calls[0], { p_action: 'read' });
  assert.deepEqual(calls[1], { p_action: 'complete', p_nonce: nonce, p_answers: answers,
    p_zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  assert.deepEqual(cleared, [nonce]);
  assert.deepEqual(await registration.resume(), paywall);
  await registration.dismiss(nonce);
  assert.deepEqual(calls.at(-1), { p_action: 'dismiss', p_nonce: nonce });
  assert.deepEqual(await registration.resume(), done);
  assert.equal(calls.filter(req => req.p_action === 'complete').length, 1);
});

test('ONB.1 explicit save requires the server ticket and consent, even with a valid session', async () => {
  const { registration, calls } = fixture();
  await assert.rejects(registration.complete(crypto.randomUUID(), draft));
  await assert.rejects(registration.complete(nonce, { ...draft, answers: { ...answers, consent: false } }));
  assert.equal(calls.length, 0);
  assert.deepEqual(await registration.complete(nonce, { ...draft, step: 'email' }), paywall);
});

test('ONB.1 mismatched, unavailable, expired or unfinished drafts never silently save or erase another user', async () => {
  for (const value of [null, { ...draft, nonce: crypto.randomUUID() }, { ...draft, step: 'email' },
    { ...draft, expires: Date.now() - 100 }, { ...draft, answers: { ...answers, target: 80 } }]) {
    const { registration, calls, cleared } = fixture({ read: async () => value });
    assert.deepEqual(await registration.resume(), pending);
    assert.deepEqual(calls, [{ p_action: 'read' }]);
    assert.deepEqual(cleared, []);
  }
});

test('ONB.1 a legacy or existing login never consumes an unrelated draft or triggers a paywall', async () => {
  for (const state of [{ status: 'legacy', owner, preferences: null }, done]) {
    let reads = 0;
    const { registration, cleared } = fixture({ read: async () => { reads++; return draft; },
      request: async () => state });
    assert.deepEqual(await registration.resume(), state);
    assert.equal(reads, 0);
    assert.deepEqual(cleared, []);
  }
});

test('ONB.1 owner changes and unexpected server receipts abort before saving or clearing any draft', async () => {
  let user = owner;
  const switched = fixture({ currentOwner: async () => user, read: async () => { user = 'B'; return draft; } });
  await assert.rejects(switched.registration.resume(), /Session changed/);
  await assert.rejects(switched.registration.dismiss(nonce), /Session changed/);
  assert.deepEqual(switched.calls, [{ p_action: 'read' }]);
  assert.deepEqual(switched.cleared, []);
  for (const result of [null, {}, { ...pending, owner: 'B' }, { ...paywall, nonce: crypto.randomUUID() },
    { ...paywall, preferences: null }, pending]) {
    const { registration, cleared } = fixture({ request: async () => result });
    await assert.rejects(registration.complete(nonce, draft));
    assert.deepEqual(cleared, []);
  }
});

test('ONB.1 ambiguous commit response retries the read before writing and recovers the persisted paywall', async () => {
  let saved = false;
  const calls = [];
  const { registration, cleared } = fixture({ request: async ({ p_action: action }) => {
    calls.push(action);
    if (action === 'complete') { saved = true; throw Error('synthetic response lost'); }
    return saved ? paywall : pending;
  } });
  await assert.rejects(registration.resume());
  assert.deepEqual(cleared, []);
  assert.deepEqual(await registration.resume(), paywall);
  assert.deepEqual(cleared, [nonce]);
  assert.deepEqual(calls, ['read', 'complete', 'read']);
});
