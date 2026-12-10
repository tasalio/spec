import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { Agent, request } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const server = spawn(process.execPath, [new URL('./server.mjs', import.meta.url).pathname, '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
const base = (await new Promise((ok) => server.stdout.once('data', ok))).toString().match(/http:\/\/\S+/)[0];
const key = { authorization: 'Bearer tsl_pk_test', 'content-type': 'application/json' };
const secret = { authorization: 'Bearer tsl_sk_test', 'content-type': 'application/json' };
const respond = (entries) => fetch(`${base}/__respond`, { method: 'POST', body: JSON.stringify(entries) });
const batch = (signal) => fetch(`${base}/v1/batch`, { method: 'POST', headers: key, body: '{"batch":[{}]}', signal });

function post(path, agent = false) {
  return new Promise((ok, fail) => {
    const req = request(`${base}${path}`, { method: 'POST', agent, headers: key }, (res) => {
      const socket = res.socket;
      res.resume().on('end', () => ok({ status: res.statusCode, socket }));
    });
    req.on('error', fail).end('{"batch":[]}');
  });
}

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

  await fetch(`${base}/__reset`, { method: 'POST' });
  r = await fetch(`${base}/v1/check-ins`, { method: 'POST', headers: secret, body: JSON.stringify({ handle: 'nightly-sync', status: 'start', runId: 'r1' }) });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  r = await fetch(`${base}/v1/check-ins`, { method: 'POST', headers: key, body: JSON.stringify({ handle: 'nightly-sync', status: 'ok' }) });
  assert.deepEqual([r.status, (await r.json()).error], [403, 'otlp_scope_required']);
  r = await fetch(`${base}/v1/check-ins?_k=tsl_sk_test`, { method: 'POST', body: JSON.stringify({ handle: 'nightly-sync', status: 'ok' }) });
  assert.deepEqual([r.status, (await r.json()).error], [403, 'otlp_scope_required']);
  r = await fetch(`${base}/v1/check-ins`, { method: 'POST', headers: secret, body: JSON.stringify({ status: 'ok' }) });
  assert.deepEqual([r.status, (await r.json()).error], [400, 'handle_required']);
  r = await fetch(`${base}/v1/check-ins`, { method: 'POST', headers: secret, body: JSON.stringify({ handle: 'nightly-sync', status: 'done' }) });
  assert.deepEqual([r.status, (await r.json()).error], [400, 'invalid_status']);
  r = await fetch(`${base}/v1/check-ins`, { method: 'POST', body: '{}' });
  assert.equal(r.status, 401);
  assert.equal((await (await fetch(`${base}/__requests`)).json())[0].body.runId, 'r1');

  await respond([{ endpoint: '/v1/batch', fault: 'hang' }]);
  await assert.rejects(batch(AbortSignal.timeout(300)), { name: 'TimeoutError' });

  await respond([{ fault: 'headers-then-stall' }]);
  r = await batch(AbortSignal.timeout(300));
  assert.equal(r.status, 202);
  await assert.rejects(r.text(), { name: 'TimeoutError' });

  await respond([{ fault: 'drip', ms: 2 }]);
  let started = Date.now();
  r = await batch();
  assert.deepEqual(await r.json(), { received: 1, rejected: 0, errors: [] });
  assert.ok(Date.now() - started > 500, 'a dripped response takes one interval per byte');

  await respond([{ fault: 'reset' }]);
  await assert.rejects(batch(), TypeError);
  await respond([{ fault: 'garbage' }]);
  await assert.rejects(batch(), TypeError);

  await respond([{ fault: 'slow-accept', ms: 400 }]);
  started = Date.now();
  assert.equal((await post('/v1/batch')).status, 202);
  assert.ok(Date.now() - started >= 400, 'a slow accept holds the new connection');

  await respond([{ fault: 'close-idle-sockets', ms: 50 }]);
  const agent = new Agent({ keepAlive: true });
  const { status, socket } = await post('/v1/batch', agent);
  assert.equal(status, 202);
  await Promise.race([once(socket, 'close'), sleep(1000).then(() => assert.fail('the idle socket stayed open'))]);
  assert.equal((await post('/v1/batch', agent)).status, 202);
  agent.destroy();

  r = await batch();
  assert.equal(r.status, 202);
  console.log('mock ingest ok');
} finally {
  server.kill();
}
