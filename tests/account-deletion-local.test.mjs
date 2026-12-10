import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearDeletedAccountStorage, createAccountDeletionTicket, discardAccountDeletionTicket,
  findAccountDeletionTicket, requestAccountDeletion } from '../src/lib/accountDeletion.ts';

const ownerA = '00000000-0000-4000-8000-00000000000a';
const ownerB = '00000000-0000-4000-8000-00000000000b';

function browserStorage(entries = []) {
  const values = new Map(entries);
  return {
    get length() { return values.size; },
    key: index => [...values.keys()][index] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

test('deletion recovery is stable across retries and scoped to its owner and device', () => {
  const session = browserStorage();
  const ticketA = createAccountDeletionTicket(ownerA, session);
  assert.match(ticketA.recoverySecret, /^[0-9a-f]{64}$/);
  assert.deepEqual(createAccountDeletionTicket(ownerA, session), ticketA);
  assert.equal(findAccountDeletionTicket(ownerB, session), null);
  const ticketB = createAccountDeletionTicket(ownerB, session);
  discardAccountDeletionTicket({ ...ticketA, operationId: ticketB.operationId }, session);
  assert.deepEqual(findAccountDeletionTicket(null, session), ticketA);
  discardAccountDeletionTicket(ticketA, session);
  assert.deepEqual(findAccountDeletionTicket(null, session), ticketB);
  const unavailable = { ...browserStorage(), setItem() { throw new Error('no session storage'); } };
  assert.throws(() => createAccountDeletionTicket(ownerA, unavailable));
});

test('confirmed deletion removes dated and legacy Coach history and presentation for A only', () => {
  const keyA = 'calori:assistant:messages:' + ownerA;
  const keyB = 'calori:assistant:messages:' + ownerB;
  const homeA = 'calori:home:presentation:v1:' + ownerA;
  const homeB = 'calori:home:presentation:v1:' + ownerB;
  const local = browserStorage([[keyA,'legacy'], [keyA + ':migrated','true'], [keyA + ':2026-12-09','old date'],
    [keyB + ':2026-12-09','B’s history'], ['calori-language','en'], ['calori-theme','light']]);
  const session = browserStorage([[homeA,'A'], [homeB,'B']]);
  const ticket = createAccountDeletionTicket(ownerA, session);
  clearDeletedAccountStorage(ownerA, local, session);
  clearDeletedAccountStorage(ownerA, local, session);
  assert.equal(local.getItem(keyA), null);
  assert.equal(local.getItem(keyA + ':migrated'), null);
  assert.equal(local.getItem(keyA + ':2026-12-09'), null);
  assert.equal(local.getItem(keyB + ':2026-12-09'), 'B’s history');
  assert.equal(local.getItem('calori-language'), 'en');
  assert.equal(local.getItem('calori-theme'), 'light');
  assert.equal(session.getItem(homeA), null);
  assert.equal(session.getItem(homeB), 'B');
  assert.deepEqual(findAccountDeletionTicket(ownerA, session), ticket);
});

test('account deletion preserves distinct missing, conflict, billing and manual review responses', async t => {
  const ticket = createAccountDeletionTicket(ownerA, browserStorage());
  let response;
  t.mock.method(globalThis, 'fetch', async () => response);
  for (const [status, code] of [[404, 'not_found'], [409, 'confirmation_conflict'],
    [409, 'commercial_blocked'], [409, 'manual_review']]) {
    response = Response.json({ code }, { status });
    assert.deepEqual(await requestAccountDeletion(ticket), { status: 'error', code });
  }
});
