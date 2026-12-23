import assert from 'node:assert/strict';
import test from 'node:test';
import { editBase, preferenceSession } from '../src/lib/personalPreferences.ts';

// Reads capture the row at dispatch, not delivery. A held write has already
// committed. Nothing here schedules a refresh on behalf of the controller.
function pair() {
  const initial = { diet: 'vegetarian', sports: ['gym'], frequency: 'regular' };
  const row = { owner: 'one', initial, revision: 0, overrides: {}, categoryRevisions: {}, conflict: false };
  const connect = () => {
    const traffic = [], queue = [];
    function hold() {
      const started = Promise.withResolvers(), reply = Promise.withResolvers();
      queue.push({ started, reply });
      return { started: started.promise, release: reply.resolve, fail: reply.reject };
    }
    const session = preferenceSession(row.owner, async (owner, cmd) => {
      assert.equal(owner, row.owner);
      const gate = queue.shift();
      traffic.push(cmd.op);
      const conflict = cmd.op === 'save' && cmd.revision !== row.revision;
      if (cmd.op === 'save' && !conflict) {
        const { category, value } = cmd;
        if (category === 'training') {
          if (value.frequency === 'none') row.pausedSports = (row.overrides.training ?? initial).sports;
          else delete row.pausedSports;
        }
        row.overrides[category] = value;
        row.categoryRevisions[category] = ++row.revision;
      }
      const snapshot = structuredClone({ ...row, conflict });
      if (gate) {
        gate.started.resolve();
        await gate.reply.promise;
      }
      return snapshot;
    });
    const stop = session.subscribe(() => {});
    const state = session.snapshot;
    const change = (key, value, base = editBase(key, state())) => state().save(key, value, base);
    return { state, stop, change, reload: state().reload, hold, traffic };
  };
  const a = connect(), b = connect();
  return { a, b, row, load: () => Promise.all([a.reload(), b.reload()]) };
}

test('UX.4B.3 · 100 focus returns during an older read converge without a second wake-up', async t => {
  const stats = { fresh: 0, initial: 0, readsB: 0, writesA: 0, writesB: 0 };
  // Virtual latency: vary both the time to commit and the delivery lag, with
  // explicit barriers. The last event always precedes the old reply.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (let i = 0; i < 100; i++) {
    const { a, b, load } = pair();
    await load();
    stats.initial += a.traffic.length + b.traffic.length;
    const old = b.hold(), first = b.reload();
    await old.started;
    const delay = 1 + (i * 53) % 101;
    setTimeout(old.release, delay + 1 + (i * 71) % 251);
    t.mock.timers.tick(delay);
    assert.equal(await a.change('food', { diet: 'vegan' }), 'saved');
    const focus = b.reload();
    t.mock.timers.tick(1 + (i * 71) % 251);
    await Promise.all([first, focus]);
    if (b.state().revision === 1 && b.state().values.diet === 'vegan') stats.fresh++;
    stats.readsB += b.traffic.slice(1).filter(op => op === 'read').length;
    stats.writesA += a.traffic.filter(op => op === 'save').length;
    stats.writesB += b.traffic.filter(op => op === 'save').length;
    a.stop();
    b.stop();
  }
  t.diagnostic(JSON.stringify(stats));
  assert.deepEqual(stats, { fresh: 100, initial: 200, readsB: 200, writesA: 100, writesB: 0 });
});

test('UX.4B.3 · a burst during a write triggers one read after its acknowledgement', async () => {
  const { a, b, load } = pair();
  await load();
  const ack = b.hold(), save = b.change('reminders', { reminders: true });
  await ack.started;
  await a.reload();
  assert.equal(await a.change('coach', { coach: ['training'] }), 'saved');
  for (let i = 0; i < 12; i++) void b.reload();
  assert.deepEqual(b.traffic, ['read', 'save']);
  ack.release();
  assert.equal(await save, 'saved');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(b.traffic, ['read', 'save', 'read']);
  assert.deepEqual(b.state().values, a.state().values);
});

test('UX.4B.3 · temporary read failure recovers without another focus event', async () => {
  const { a, b, load } = pair();
  await load();
  await a.change('food', {});
  const down = b.hold(), sync = b.reload();
  await down.started;
  down.fail(Error('transport'));
  await sync;
  assert.equal(b.state().values.diet, undefined);
  assert.deepEqual(b.traffic, ['read', 'read', 'read']);
});

test('UX.4B.3 · one trailing snapshot for a burst, including remote clears and paused sports', async () => {
  const { a, b, load } = pair();
  await load();
  const base = editBase('training', b.state());
  const old = b.hold();
  const initialBurst = Array.from({ length: 10 }, b.reload);
  await old.started;
  assert.equal(await a.change('food', {}), 'saved');
  assert.equal(await a.change('training', { frequency: 'none' }), 'saved');
  assert.equal(await a.change('pace', { pace: 'structured' }), 'saved');
  const wake = Array.from({ length: 20 }, b.reload);
  assert.deepEqual(b.traffic, ['read', 'read']);
  old.release();
  await Promise.all([...initialBurst, ...wake]);
  assert.equal(b.state().revision, 3);
  assert.deepEqual(b.state().values, { frequency: 'none', pace: 'structured' });
  assert.deepEqual(b.state().pausedSports, ['gym']);
  assert.deepEqual(base.values.sports, ['gym']);
  assert.equal(await b.change('training', { frequency: 'few' }, base), 'conflict');
  assert.deepEqual(b.traffic, ['read', 'read', 'read']);
});

test('UX.4B.3 · a signal during the trailing read is newer than both pending snapshots', async () => {
  const { a, b, load } = pair();
  await load();
  const first = b.hold(), second = b.hold();
  const done = b.reload();
  await first.started;
  await a.change('food', { diet: 'vegan' });
  void b.reload();
  first.release();
  await second.started;
  await a.change('food', { diet: 'other' });
  void b.reload();
  second.release();
  await done;
  assert.equal(b.state().values.diet, 'other');
  assert.deepEqual(b.traffic, ['read', 'read', 'read', 'read']);
});

test('UX.4B.3 · exhausted read retry retains confirmed data, with a new budget on reconnect', async () => {
  const { a, b, load } = pair();
  await load();
  const cached = b.state();
  const first = b.hold(), retry = b.hold();
  const done = b.reload();
  await first.started;
  first.fail(Object.assign(Error('unavailable'), { status: 503 }));
  await retry.started;
  assert.equal(b.state(), cached);
  retry.fail(Error('offline'));
  await done;
  assert.equal(b.state(), cached);
  assert.deepEqual(b.traffic, ['read', 'read', 'read']);
  await a.change('coach', { coach: ['goals'] });
  await b.reload();
  assert.deepEqual(b.state().values.coach, ['goals']);
  assert.equal(b.traffic.length, 4);
});

test('UX.4B.3 · no automatic retry on invalid data, ownership, authentication or throttling errors', async () => {
  for (const failure of [null, { owner: 'two' }, Error('session'), Error('forbidden'), Error('rate')]) {
    let reads = 0;
    const session = preferenceSession('one', async () => {
      reads++;
      if (failure instanceof Error) {
        if (failure.message === 'session') throw Object.assign(failure, { kind: 'session' });
        throw Object.assign(failure, { status: failure.message === 'rate' ? 429 : 403 });
      }
      return failure;
    });
    const stop = session.subscribe(() => {});
    await session.snapshot().reload();
    assert.equal(reads, 1);
    assert.equal(session.snapshot().status, 'error');
    stop();
  }
});

test('UX.4B.3 · verification retains its own receipt and defers all background signals until it finishes', async () => {
  const { a, b, load } = pair();
  await load();
  const base = editBase('food', b.state());
  const lost = b.hold(), write = b.change('food', { diet: 'any' }, base);
  await lost.started;
  const background = b.hold();
  void b.reload();
  lost.fail(Error('lost receipt'));
  assert.equal(await write, 'error');
  await background.started;
  background.release();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(b.state().revision, 1);
  const held = b.hold(), checking = b.state().verify(base);
  await held.started;
  await a.reload();
  await a.change('reminders', { reminders: true });
  void b.reload();
  void b.reload();
  held.release();
  assert.equal((await checking).verified.revision, 1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(b.state().revision, 2);
  assert.equal(b.state().values.reminders, true);
  assert.deepEqual(b.traffic, ['read', 'save', 'read', 'read', 'read']);
});

test('UX.4B.3 · a queued refresh survives preemption by a save and the old reply cannot roll back state', async () => {
  const { a, b, load } = pair();
  await load();
  const old = b.hold(), first = b.reload();
  await old.started;
  void b.reload();
  const ack = b.hold(), write = b.change('food', { diet: 'any' });
  await ack.started;
  await a.reload();
  await a.change('pace', { pace: 'steady' });
  ack.release();
  assert.equal(await write, 'saved');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(b.state().revision, 2);
  old.release();
  await first;
  assert.deepEqual(b.state().values, a.state().values);
  assert.deepEqual(b.traffic, ['read', 'read', 'save', 'read']);
});

test('UX.4B.3 · logout cancels in-flight reads, queued signals and retries across owners', async () => {
  for (const fail of [false, true]) {
    const { b, load } = pair();
    await load();
    const old = b.hold(), stale = b.reload();
    await old.started;
    void b.reload();
    b.stop();
    const next = preferenceSession('two', async () => ({
      owner: 'two', initial: {}, revision: 0, categoryRevisions: {}, overrides: {}, conflict: false,
    }));
    const close = next.subscribe(() => {});
    await next.snapshot().reload();
    if (fail) old.fail(Error('connection reset'));
    else old.release();
    await stale;
    assert.deepEqual(b.traffic, ['read', 'read']);
    assert.deepEqual(next.snapshot().values, {});
    close();
  }
});
