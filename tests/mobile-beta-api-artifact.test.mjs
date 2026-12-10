import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { betaNodeHandler, betaOrigin } from '../beta-api/handler.ts';

const expectedRoutes = ['/api/ai/chat', '/api/coach/goals', '/api/commercial/status', '/api/foods/barcode'];
const host = new URL(betaOrigin).host;

async function invoke(handler, { url, method = 'GET', headers = { host }, payload }) {
  const request = Object.assign(Readable.from(payload ? [Buffer.from(payload)] : []), { url, method, headers });
  const response = {
    writeHead(status, headers) { Object.assign(this, { status, headers, headersSent: true }); },
    end(body) { this.body = body.toString(); },
    destroy() { assert.fail('Incomplete response'); },
  };
  await handler(request, response);
  return response;
}

test('Beta adapter only forwards approved host and paths, preserves request payload and response headers', async () => {
  let calls = 0;
  const handler = betaNodeHandler({ async fetch(request) {
    calls++;
    assert.equal(request.url, betaOrigin + '/api/ai/chat?sample=1');
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.get('Authorization'), 'Bearer fixture');
    assert.deepEqual(await request.json(), { sample: true });
    return Response.json({ code: 'quota_exceeded' }, { status: 429, headers: { 'Retry-After': '60' } });
  } });
  for (const url of ['/', '/api/account/deletion', '/api/commercial/checkout', '/api/ai/chat/', '/api/%61i/chat',
    '//caloritracker.app/api/ai/chat', 'https://caloritracker.app/api/ai/chat']) {
    assert.equal((await invoke(handler, { url })).status, 404);
  }
  assert.equal((await invoke(handler, { url: '/api/ai/chat', headers: { host: 'caloritracker.app' } })).status, 404);
  assert.equal(calls, 0);
  const result = await invoke(handler, { url: '/api/ai/chat?sample=1', method: 'POST',
    headers: { host, authorization: 'Bearer fixture', 'content-type': 'application/json' }, payload: '{"sample":true}' });
  assert.equal(result.status, 429);
  assert.equal(result.headers['retry-after'], '60');
  assert.equal(calls, 1);
});

test('isolated Vercel artifact contains four Node functions and fails closed without a verified fingerprint', async t => {
  const script = fileURLToPath(new URL('../scripts/staging/build-mobile-beta-api.mjs', import.meta.url));
  const output = execFileSync(process.execPath, [script], { encoding: 'utf8' });
  const directory = output.match(/^Directorio de publicación independiente: (.+)$/m)?.[1].trim();
  assert.ok(directory);
  t.after(() => rm(directory, { recursive: true, force: true }));
  const artifact = join(directory, '.vercel', 'output');
  assert.deepEqual(JSON.parse(await readFile(join(artifact, 'config.json'), 'utf8')), { version: 3 });
  assert.deepEqual((await readdir(artifact)).sort(), ['config.json', 'functions']);
  const files = (await readdir(join(artifact, 'functions'), { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile());
  assert.equal(files.length, 8);
  for (const route of expectedRoutes) {
    const fn = join(artifact, 'functions', route.slice(1) + '.func');
    const index = join(fn, 'index.mjs');
    assert.deepEqual(JSON.parse(await readFile(join(fn, '.vc-config.json'), 'utf8')),
      { runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs' });
    assert.doesNotMatch(await readFile(index, 'utf8'), /ziclplqhbrpvcqjjqoau|sb_secret_[A-Za-z0-9_-]{10,}/);
    const { default: handler } = await import(pathToFileURL(index));
    assert.equal((await invoke(handler, { url: route })).status, 503);
    assert.equal((await invoke(handler, { url: '/api/commercial/checkout' })).status, 404);
  }
});
