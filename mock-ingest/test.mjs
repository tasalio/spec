import { spawn } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const server = spawn(process.execPath, [new URL('./server.mjs', import.meta.url).pathname, '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
const base = (await new Promise((ok) => server.stdout.once('data', ok))).toString().match(/http:\/\/\S+/)[0];
const key = { authorization: 'Bearer tsl_pk_test', 'content-type': 'application/json' };

try {
  let r = await fetch(`${base}/v1/batch`, { method: 'POST', headers: key, body: JSON.stringify({ batch: [{ name: 'a' }, { name: 'b' }] }) });
  assert.equal(r.status, 202);
  assert.deepEqual(await r.json(), { received: 2, rejected: 0, errors: [] });

  for (const authorization of [undefined, 'tsl_pk_test', 'Basic dXNlcg==']) {
    r = await fetch(`${base}/v1/batch`, { method: 'POST', headers: { 'content-type': 'application/json', ...(authorization && { authorization }) }, body: '{}' });
    assert.equal(r.status, 401);
  }
  r = await fetch(`${base}/v1/batch?_k=tsl_sk_test`, { method: 'POST', body: '{}' });
  assert.equal(r.status, 401);

  await fetch(`${base}/__respond`, { method: 'POST', body: JSON.stringify([{ endpoint: '/v1/errors', status: 429, headers: { 'retry-after': '30' } }]) });
  r = await fetch(`${base}/v1/batch`, { method: 'POST', headers: key, body: JSON.stringify({ batch: [] }) });
  assert.equal(r.status, 202);
  r = await fetch(`${base}/v1/errors`, { method: 'POST', headers: { ...key, 'content-encoding': 'gzip' }, body: gzipSync(JSON.stringify({ errors: [{}] })) });
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '30');

  await fetch(`${base}/__config`, { method: 'POST', body: JSON.stringify({ enabled: false }) });
  r = await fetch(`${base}/v1/config?_k=tsl_pk_test`);
  assert.deepEqual(await r.json(), { enabled: false });

  r = await fetch(`${base}/v1/check-ins/tok/start?rid=1`);
  assert.equal(r.status, 200);

  r = await fetch(`${base}/v1/sourcemaps`, { method: 'POST', headers: { authorization: 'Bearer tsl_pk_test', 'content-type': 'multipart/form-data; boundary=b' }, body: '--b\r\nContent-Disposition: form-data; name="file"; filename="a.js.map"\r\n\r\n{}\r\n--b--\r\n' });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).stored, 1);

  const seen = await (await fetch(`${base}/__requests`)).json();
  assert.deepEqual(seen.map((q) => q.path), ['/v1/batch', '/v1/batch', '/v1/batch', '/v1/batch', '/v1/batch', '/v1/batch', '/v1/errors', '/v1/config', '/v1/check-ins/tok/start', '/v1/sourcemaps']);
  assert.deepEqual(seen[6].body, { errors: [{}] });
  console.log('mock ingest ok');
} finally {
  server.kill();
}
