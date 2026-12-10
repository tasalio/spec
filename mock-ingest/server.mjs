#!/usr/bin/env node
import { createServer, STATUS_CODES } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { gunzipSync } from 'node:zlib';

const port = Number(process.env.PORT ?? process.argv[2] ?? 4318);
let requests = [];
let script = [];
let config = {};

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'Authorization, Content-Type, Content-Encoding',
  'access-control-max-age': '86400',
  'access-control-expose-headers': 'Retry-After, X-RateLimit-Categories',
};

function defaults(path, body) {
  if (path === '/v1/config') return { status: 200, body: config, headers: { 'cache-control': 'public, max-age=60' } };
  if (path.startsWith('/v1/check-ins/')) return { status: 200, body: { ok: true } };
  if (path === '/v1/check-ins') {
    if (!body?.handle) return { status: 400, body: { error: 'handle_required' } };
    if (!['start', 'ok', 'fail'].includes(body.status)) return { status: 400, body: { error: 'invalid_status' } };
    return { status: 200, body: { ok: true } };
  }
  if (path === '/v1/sourcemaps') return { status: 201, body: { stored: (String(body).match(/filename="/g) ?? []).length, duplicates: 0, evicted: 0, artifacts: [] } };
  if (path === '/v1/sourcemaps/check') return { status: 200, body: { stored: [], limits: { maxFileBytes: 20971520, maxPartBytes: 20971520, maxRequestBytes: 62914560, maxBatchBytes: 16777216, concurrency: 4, compression: ['gzip'] } } };
  if (path === '/v1/logs' || path === '/v1/traces' || path === '/v1/metrics') return { status: 200, body: {} };
  const items = body?.batch ?? body?.errors ?? body?.identify ?? [];
  return { status: 202, body: { received: Array.isArray(items) ? items.length : 0, rejected: 0, errors: [] } };
}

function send(res, { status, body, headers = {} }) {
  res.writeHead(status, { ...CORS, 'content-type': 'application/json', ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

function drip(socket, { status, body, headers = {} }, ms) {
  const text = body === undefined ? '' : JSON.stringify(body);
  const head = Object.entries({ ...CORS, 'content-type': 'application/json', ...headers, 'content-length': Buffer.byteLength(text), connection: 'close' });
  const bytes = Buffer.from(`HTTP/1.1 ${status} ${STATUS_CODES[status]}\r\n${head.map(([k, v]) => `${k}: ${v}\r\n`).join('')}\r\n${text}`);
  let sent = 0;
  const timer = setInterval(() => {
    if (socket.destroyed) return clearInterval(timer);
    socket.write(bytes.subarray(sent, ++sent));
    if (sent === bytes.length) { clearInterval(timer); socket.end(); }
  }, ms);
}

function parse(raw, encoding) {
  const text = (encoding === 'gzip' ? gunzipSync(raw) : raw).toString('utf8');
  try { return JSON.parse(text); } catch { return text; }
}

const server = createServer({ requestTimeout: 0 }, async (req, res) => {
  const url = new URL(req.url, 'http://mock');
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks);
  if (req.method === 'OPTIONS') return send(res, { status: 204 });

  if (url.pathname === '/__requests') return send(res, { status: 200, body: requests });
  if (url.pathname === '/__reset') { requests = []; script = []; config = {}; return send(res, { status: 204 }); }
  if (url.pathname === '/__respond') { script.push(...[].concat(JSON.parse(raw.toString() || '[]'))); return send(res, { status: 204 }); }
  if (url.pathname === '/__config') { config = JSON.parse(raw.toString() || '{}'); return send(res, { status: 204 }); }

  let body;
  try { body = raw.length ? parse(raw, req.headers['content-encoding'] ?? url.searchParams.get('compression')) : undefined; } catch { return send(res, { status: 400, body: { error: 'invalid_gzip' } }); }
  const path = url.pathname.replace(/\/$/, '');
  requests.push({ method: req.method, path, query: Object.fromEntries(url.searchParams), headers: req.headers, body, at: Date.now() });

  const bearer = /^Bearer \S+$/.test(req.headers.authorization ?? '');
  const key = url.searchParams.get('_k');
  if (path === '/v1/check-ins' && (key || bearer) && !(req.headers.authorization ?? '').startsWith('Bearer tsl_sk_')) {
    return send(res, { status: 403, body: { error: 'otlp_scope_required' } });
  }
  if (!bearer && !key?.startsWith('tsl_pk_') && !path.startsWith('/v1/check-ins/')) {
    return send(res, { status: 401, body: { error: 'missing_api_key' } });
  }
  const i = script.findIndex((r) => r.fault !== 'slow-accept' && (!r.endpoint || r.endpoint === path));
  const { fault, ms, ...scripted } = i === -1 ? {} : script.splice(i, 1)[0];
  const answer = 'status' in scripted ? { body: {}, ...scripted } : defaults(path, body);
  const socket = req.socket;
  if (fault === 'hang') return;
  if (fault === 'reset') return socket.resetAndDestroy();
  if (fault === 'garbage') return socket.end('\0\x7fnot http at all\r\n\r\n');
  if (fault === 'drip') return drip(socket, answer, ms ?? 1000);
  if (fault === 'headers-then-stall') {
    res.writeHead(answer.status, { ...CORS, 'content-type': 'application/json', 'content-length': '1024', ...answer.headers });
    return res.flushHeaders();
  }
  if (fault === 'close-idle-sockets') res.on('finish', () => setTimeout(() => socket.destroy(), ms ?? 100));
  send(res, answer);
});

// Accepting through a paused TCP server lets a scripted slow-accept hold a new connection before HTTP sees it.
const front = createTcpServer({ pauseOnConnect: true }, (socket) => {
  const i = script.findIndex((r) => r.fault === 'slow-accept');
  const wait = i === -1 ? 0 : (script.splice(i, 1)[0].ms ?? 5000);
  setTimeout(() => { server.emit('connection', socket); socket.resume(); }, wait);
});
front.listen(port, () => console.log(`tasalio mock ingest on http://localhost:${front.address().port}`));
