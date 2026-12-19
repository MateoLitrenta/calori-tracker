import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { openUpgradeInbox } from '../scripts/staging/paddle-upgrade-inbox.mjs';
import { upgradeInboxHandlers } from '../server/paddle/webhooks.ts';

const permit = { intent: randomUUID(), subscription: 'sub_' + 'a'.repeat(26), webhookSecret: 'fixture' };
function delivery(fields = {}) {
  const body = JSON.stringify({
    event_id: 'evt_' + 'e'.repeat(26), event_type: 'transaction.completed', occurred_at: new Date().toISOString(),
    data: { id: 'txn_' + 't'.repeat(26), origin: 'subscription_update', subscription_id: permit.subscription,
      custom_data: { calori_upgrade_intent_id: permit.intent }, privateField: 'sensitive' }, ...fields,
  });
  const ts = Math.floor(Date.now() / 1000);
  const digest = createHmac('sha256', permit.webhookSecret).update(ts + ':' + body).digest('hex');
  return new Request('http://127.0.0.1:4230/api/commercial/paddle/webhook', {
    method: 'POST', headers: { 'Paddle-Signature': 'ts=' + ts + ';h1=' + digest }, body,
  });
}
test('authenticated upgrade needs durable acceptance and rejects simulator identifiers', async () => {
  const fail = upgradeInboxHandlers(permit, () => { throw Error('disk full'); });
  assert.equal((await fail.fetch(delivery())).status, 503);
  const saved = [];
  const receiver = upgradeInboxHandlers(permit, value => saved.push(value));
  for (const fields of [{event_id: 'ntfsimevt_' + 'a'.repeat(26)}, {notification_id: 'ntfsimntf_' + 'b'.repeat(26)}]) {
    assert.equal((await receiver.fetch(delivery(fields))).status, 400);
  }
  assert.equal(saved.length, 0);
  assert.equal((await receiver.fetch(delivery())).status, 200);
  assert.equal(saved.length, 1);
  assert.ok(!JSON.stringify(saved).includes('sensitive'));
});
test('crash before reconciliation, duplicate delivery, timeout, retry and subsequent restart', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'inbox-test-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const event = {id: 'first', type: 'transaction.completed'};
  const src = "import {openUpgradeInbox} from './scripts/staging/paddle-upgrade-inbox.mjs';" +
    'openUpgradeInbox(' + JSON.stringify(permit) + ',' + JSON.stringify(dir) + ').persist(' + JSON.stringify(event) + ');process.exit(0)';
  assert.equal(spawnSync(process.execPath, ['--input-type=module', '-e', src]).status, 0);
  const inbox = openUpgradeInbox(permit, dir);
  inbox.persist(event);
  assert.throws(() => inbox.persist({...event, type: 'transaction.paid'}));
  let calls = 0;
  await inbox.drain(async value => { calls++; assert.deepEqual(value, event); throw Error('timeout'); });
  assert.equal(calls, 1);
  inbox.persist({id: 'second'});
  await inbox.drain(async value => { calls++; return value.id === 'second'; });
  assert.equal(calls, 2);
  inbox.close();
  await wait(1100);
  const resumed = openUpgradeInbox(permit, dir);
  const seen = [];
  await resumed.drain(async value => { seen.push(value); return true; });
  resumed.persist(event);
  await resumed.drain(async value => { seen.push(value); return true; });
  assert.deepEqual(seen, [event]);
  resumed.close();
});
