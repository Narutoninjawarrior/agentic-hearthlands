import http from 'node:http';
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HearthLedger } from '../../../../../../packages/hearth-core/src/ledger.js';
import { ArtifactStore, makeCapability, sha256 } from '../artifact-store.mjs';
import { startLoopbackServer } from '../server.mjs';
import { ReceiptStore } from '../waterwheel.mjs';
import { buildWaterwheelSceneData } from '../waterwheel-3d/make_demo.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
await writeFile(path.join(root, 'waterwheel-3d/data/waterwheel-demo.v1.json'), `${JSON.stringify(buildWaterwheelSceneData(), null, 2)}\n`);
const secret = 'ephemeral-browser-test-secret-not-a-user-credential';
const posture = { connected: true, expiresAt: Date.now() + 180_000, stale: false };
const store = new ArtifactStore();
store.createArtifact({ artifactId: 'demo-artifact', roomSlug: 'demo-room', kind: 'plan', status: 'draft', payload: { title: 'Browser test draft' }, receipts: [] });
const ledger = new HearthLedger();
await ledger.createPacket({ id: 'browser-room-packet', roomSlug: 'demo-room', makerId: 'browser-fixture-maker', content: { world: 'tidal-grove' } });
const waterwheel = new ReceiptStore();
waterwheel.append({ kind: 'browser-world-seed', payload: { roomSlug: 'demo-room', candidateId: 'tidal-grove' } });
const scene = JSON.parse(await readFile(path.join(root, 'worlds/tidal-grove/scene-manifest.v1.json'), 'utf8'));
const alternate = structuredClone(scene); alternate.title = 'Tidal Grove — Alternate Channel'; alternate.nodes[0].color = '#194148';
const api = await startLoopbackServer({
  store, secret, postureProvider: () => posture, ledger, waterwheel, enableSystemsRoom: true,
  roomCandidates: { 'demo-room': { 'tidal-grove': scene, 'tidal-grove-alternate': alternate } }, port: 0,
});
api.eventBus.publish('demo-room', { event: 'world.snapshot', data: { roomSlug: 'demo-room', source: 'browser-fixture' } });
const capabilities = Object.fromEntries(['read', 'write'].map(action => [action, makeCapability({ secret, principal: 'browser-test-client', roomSlug: 'demo-room', action, expiresAt: Math.floor(Date.now() / 1000) + 120, postureHash: sha256(posture) })]));
let apiOnline = true;
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' };

const web = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/__test/drop-api' && req.method === 'POST') {
      if (apiOnline) { apiOnline = false; await api.close(); }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"dropped":true}'); return;
    }
    if (url.pathname.startsWith('/api/')) {
      if (!apiOnline) { res.writeHead(503, { 'content-type': 'application/json' }); res.end('{"error":"TEST_BACKEND_STOPPED"}'); return; }
      const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await new Promise(resolve => { const chunks=[]; req.on('data', c => chunks.push(c)); req.on('end', () => resolve(Buffer.concat(chunks))); });
      const upstream = await fetch(new URL(req.url, api.url), { method: req.method, headers: { authorization: req.headers.authorization ?? '', 'content-type': req.headers['content-type'] ?? 'application/json', accept: req.headers.accept ?? '*/*', 'last-event-id': req.headers['last-event-id'] ?? '' }, body });
      const contentType = upstream.headers.get('content-type') ?? 'application/json';
      res.writeHead(upstream.status, { 'content-type': contentType, 'cache-control': 'no-store', ...(upstream.headers.get('connection') ? { connection: upstream.headers.get('connection') } : {}) });
      if (contentType.includes('text/event-stream')) {
        const reader = upstream.body.getReader();
        res.on('close', () => reader.cancel().catch(() => {}));
        try { while (true) { const { done, value } = await reader.read(); if (done) break; if (!res.write(Buffer.from(value))) await new Promise(resolve => res.once('drain', resolve)); } } finally { res.end(); }
        return;
      }
      res.end(Buffer.from(await upstream.arrayBuffer())); return;
    }
    const requested = decodeURIComponent(url.pathname === '/' ? '/viewer/' : url.pathname);
    const file = path.resolve(root, `.${requested}`);
    if (file !== root && !file.startsWith(`${root}${path.sep}`)) { res.writeHead(403); res.end(); return; }
    const target = requested.endsWith('/') ? path.join(file, 'index.html') : file;
    const content = await readFile(target);
    res.writeHead(200, { 'content-type': mime[path.extname(target)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); res.end(content);
  } catch (error) { if (!res.headersSent) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end(`not found: ${error.message}`); } else res.destroy(error); }
});
await new Promise(resolve => web.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${web.address().port}/viewer/`;
console.log(`viewer URL: ${url}`);
const runner = spawn('python3', [path.join(here, 'browser-smoke.py')], {
  stdio: 'inherit',
  env: { ...process.env, KAEL_TEST_VIEWER_URL: url, KAEL_TEST_CAPABILITIES: JSON.stringify(capabilities), KAEL_TEST_OUTPUT_DIR: path.join(root, 'evidence') },
});
const exitCode = await new Promise(resolve => runner.on('exit', code => resolve(code ?? 1)));
await new Promise(resolve => web.close(resolve));
if (apiOnline) await api.close();
store.close(); waterwheel.db.close();
if (exitCode !== 0) process.exitCode = exitCode;
