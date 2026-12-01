import assert from 'node:assert/strict';
import { test } from 'node:test';
import { watchCoachSignal } from '../src/lib/coachSignalMeter.ts';

function fixture(t, { reduced = false, initial = 'running', denyResume = false } = {}) {
  const frames = new Map();
  let frameId = 0;
  const fixture = { amplitude: 0, streams: [], nodesReleased: 0, contextsClosed: 0, time: 0 };
  const path = { setAttribute: (_key, line) => { fixture.path = line; } };
  const meter = { dataset: {}, querySelector: () => path, removeAttribute() {}, setAttribute(_, label) { this.label = label; } };
  const stream = { getTracks: () => { throw new Error('The meter must never stop or request tracks'); } };
  class AudioContext {
    state = initial;
    constructor() { fixture.context = this; }
    createMediaStreamSource(input) {
      fixture.streams.push(input);
      return { connect() {}, disconnect() { fixture.nodesReleased++; } };
    }
    createAnalyser() {
      return { disconnect() { fixture.nodesReleased++; }, getFloatTimeDomainData(data) {
        for (let i = 0; i < data.length; i++) data[i] = fixture.amplitude * Math.sin(i * Math.PI / 8);
      } };
    }
    async resume() { if (denyResume) throw new Error('Blocked by the browser'); }
    async close() { this.state = 'closed'; fixture.contextsClosed++; }
  }
  for (const [key, value] of Object.entries({
    window: { AudioContext, matchMedia: () => ({ matches: reduced }) },
    requestAnimationFrame: cb => { frames.set(++frameId, cb); return frameId; },
    cancelAnimationFrame: id => frames.delete(id),
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => { if (original) Object.defineProperty(globalThis,key,original); else delete globalThis[key]; });
  }
  function samples(amplitude, times = 1) {
    fixture.amplitude = amplitude;
    for (let i = 0; i < times; i++) {
      fixture.time += reduced ? 200 : 32;
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach(cb => cb(fixture.time));
    }
  }
  return { fixture, meter, stream, frames, samples };
}

test('the waveform measures quiet and loud PCM on the same stream, settles to silence and releases once', t => {
  const {fixture: f, meter, stream, frames, samples} = fixture(t);
  const stop = watchCoachSignal(stream, meter);
  samples(0);
  assert.equal(meter.dataset.level, 'silent');
  const baseline = f.path;
  samples(.012);
  assert.equal(meter.dataset.level, 'low');
  assert.notEqual(f.path, baseline);
  const low = f.path;
  samples(.4);
  assert.equal(meter.dataset.level, 'active');
  assert.notEqual(f.path, low);
  samples(0,24);
  assert.equal(f.path, baseline);
  assert.equal(meter.dataset.level, 'silent');
  assert.deepEqual(f.streams,[stream]);
  stop(); stop();
  assert.equal(frames.size,0);
  assert.equal(meter.dataset.level,undefined);
  assert.equal(f.nodesReleased,2);
  assert.equal(f.contextsClosed,1);
});

test('reduced motion uses three stable levels and a suspended context cannot report silence', t => {
  const {fixture: f, meter, stream, frames, samples} = fixture(t, { reduced: true, initial: 'suspended' });
  const stop = watchCoachSignal(stream, meter);
  samples(0);
  assert.equal(frames.size,0);
  assert.equal(meter.dataset.level,undefined);
  f.context.state = 'running';
  f.context.onstatechange();
  samples(.3);
  const high = f.path;
  samples(.85,5);
  assert.equal(f.path, high);
  f.context.state = 'suspended';
  f.context.onstatechange();
  assert.equal(meter.dataset.level,undefined);
  assert.equal(frames.size,0);
  stop();
});

test('absence of Web Audio and a rejected resume keep the recorder available without synthetic signal', async t => {
  const { fixture: f, meter, stream, frames } = fixture(t, { initial: 'suspended', denyResume: true });
  watchCoachSignal(stream, meter);
  await Promise.resolve();
  assert.equal(f.contextsClosed,1);
  assert.equal(frames.size,0);
  assert.equal(meter.dataset.level,undefined);
  window.AudioContext = undefined;
  assert.equal(watchCoachSignal(stream,meter),undefined);
  assert.equal(f.streams.length,1);
});
