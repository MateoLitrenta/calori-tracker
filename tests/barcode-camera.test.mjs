import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barcodeCameraFailure, scanProductBarcode } from '../src/lib/barcodeCamera.ts';
import { createProductBarcodeDecoder } from '../src/lib/productBarcodeDecoder.ts';

const left = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const right = left.map(bits => bits.replace(/[01]/g, bit => bit === '0' ? '1' : '0'));
const alternate = right.map(bits => Array.from(bits).reverse().join(''));

function barcodeFrame(leftDigits, rightDigits, parity = 'LLLLLL') {
  const bars = '000000000000101' + Array.from(leftDigits, (digit, i) => (parity[i] === 'G' ? alternate : left)[digit]).join('') +
    '01010' + Array.from(rightDigits, digit => right[digit]).join('') + '101000000000000';
  const width = bars.length * 4;
  const height = 48;
  const grayscale = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) grayscale[y * width + x] = bars[Math.floor(x / 4)] === '1' ? 0 : 255;
  }
  return { grayscale, width, height };
}

test('decodes EAN-13, EAN-8 and UPC-A from synthetic camera frames', () => {
  const decode = createProductBarcodeDecoder();
  const fixtures = [
    { expected: '4006381333931', frame: barcodeFrame('006381', '333931', 'LGLLGG') },
    { expected: '96385074', frame: barcodeFrame('9638', '5074') },
    { expected: '036000291452', frame: barcodeFrame('036000', '291452') },
  ];
  for (const { expected, frame: { grayscale, width, height } } of fixtures) {
    assert.equal(decode(grayscale, width, height), expected);
  }
  const { grayscale, width, height } = barcodeFrame('9638', '5075');
  assert.equal(decode(grayscale, width, height), null, 'checksum errors do not reach the search field');
  assert.equal(decode(grayscale.fill(255), width, height), null);
});

function fakeMedia(t, getUserMedia) {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  t.after(() => {
    if (descriptor) Object.defineProperty(navigator, 'mediaDevices', descriptor);
    else Reflect.deleteProperty(navigator, 'mediaDevices');
  });
  const counts = { stopped: 0, paused: 0, played: 0 };
  const camera = { active: true, getTracks: () => [{ stop: () => { counts.stopped++; } }] };
  const video = {
    srcObject: null,
    pause: () => { counts.paused++; },
    play: () => { counts.played++; },
  };
  return { camera, counts, video };
}

test('stops an abandoned camera as soon as its pending permission request finishes', async t => {
  let allowCamera;
  let constraints;
  const { camera, counts, video } = fakeMedia(t, value => {
    constraints = value;
    return new Promise(resolve => { allowCamera = resolve; });
  });
  const controller = new AbortController();
  const result = scanProductBarcode(video, controller.signal, () => assert.fail('cancelled preview started'));
  assert.equal(constraints.audio, false);
  assert.equal(constraints.video.facingMode.ideal, 'environment');
  controller.abort();
  allowCamera(camera);
  assert.equal(await result, null);
  assert.equal(video.srcObject, null);
  assert.deepEqual(counts, { stopped: 1, paused: 0, played: 0 });
});

test('releases the mounted preview without waiting for playback to resolve', async t => {
  const { camera, counts, video } = fakeMedia(t, () => Promise.resolve(camera));
  let finishPlayback;
  video.play = () => {
    counts.played++;
    return new Promise(resolve => { finishPlayback = resolve; });
  };
  const controller = new AbortController();
  const result = scanProductBarcode(video, controller.signal, () => assert.fail('cancelled preview started'));
  await Promise.resolve();
  assert.equal(video.srcObject, camera);
  controller.abort();
  assert.equal(video.srcObject, null);
  assert.deepEqual(counts, { stopped: 1, paused: 1, played: 1 });
  finishPlayback();
  assert.equal(await result, null);
  assert.equal(counts.stopped, 1);
});

test('distinguishes denied permission from an unavailable camera', async t => {
  let failure = new DOMException('fixture denial', 'NotAllowedError');
  const { counts, video } = fakeMedia(t, () => Promise.reject(failure));
  const run = () => scanProductBarcode(video, new AbortController().signal, () => assert.fail('preview started'));
  await assert.rejects(run(), error => barcodeCameraFailure(error) === 'denied');
  failure = new DOMException('fixture unavailable', 'NotFoundError');
  await assert.rejects(run(), error => barcodeCameraFailure(error) === 'unavailable');
  assert.deepEqual(counts, { stopped: 0, paused: 0, played: 0 });
});
