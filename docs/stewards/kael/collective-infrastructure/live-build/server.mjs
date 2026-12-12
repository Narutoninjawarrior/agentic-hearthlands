/** Security prototype only: not production authorization and not an independent maker-checker. */
import http from 'node:http';
import { ArtifactError, ArtifactStore, DEFAULT_AUDIENCE, API_VERSION, inspectCapability, verifyCapability, createDemoArtifact, sha256 } from './artifact-store.mjs';
import { RoomEventBus } from '../../../../../packages/hearth-core/src/events.js';

const json = (res, status, value) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(value)); };
const fail = (res, error) => json(res, error.status ?? 500, { error: error.code ?? 'INTERNAL_500', message: error.message });
const token = req => req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null;
const readBody = req => new Promise((resolve, reject) => {
  let data = '';
  req.setEncoding('utf8');
  req.on('data', chunk => { data += chunk; if (data.length > 1024 * 1024) reject(new ArtifactError('BODY_TOO_LARGE_413', 'request body exceeds 1 MiB', 413)); });
  req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new ArtifactError('BAD_JSON_400', 'request body must be valid JSON')); } });
  req.on('error', reject);
});

export function createPrototypeServer({ store = new ArtifactStore(), secret, postureProvider, eventBus = new RoomEventBus(), audience = DEFAULT_AUDIENCE, apiVersion = API_VERSION, allowDemoData = false } = {}) {
  if (!secret || typeof postureProvider !== 'function') throw new TypeError('explicit secret and postureProvider injection are required');
  const streams = new Set();
  const authorize = (req, roomSlug, action) => {
    const claims = inspectCapability(token(req), { secret, roomSlug, action, audience, apiVersion });
    const posture = postureProvider(claims.principal, roomSlug);
    if (!posture || typeof posture !== 'object' || typeof posture.expiresAt !== 'number' || !Number.isFinite(posture.expiresAt) || posture.expiresAt <= Date.now() || typeof posture.connected !== 'boolean') {
      throw new ArtifactError('POSTURE_REQUIRED_403', 'fresh principal- and room-scoped posture is required', 403);
    }
    if (action === 'write' && (!posture.connected || posture.stale === true)) throw new ArtifactError('POSTURE_REQUIRED_403', 'disconnected or stale posture is read-only', 403);
    return verifyCapability(token(req), { secret, roomSlug, action, audience, apiVersion, postureHash: sha256(posture) });
  };
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0] === 'api') parts.shift();
      if (parts[0] !== 'artifacts' || !parts[1]) throw new ArtifactError('NOT_FOUND_404', 'route not found', 404);
      let artifactId;
      try { artifactId = decodeURIComponent(parts[1]); } catch { throw new ArtifactError('BAD_REQUEST_400', 'artifactId encoding is invalid'); }
      const artifact = store.getArtifact(artifactId);
      const roomSlug = artifact?.roomSlug ?? (req.method === 'PATCH' ? String(req.headers['x-room-slug'] ?? '').trim() : '');
      if (!roomSlug) throw new ArtifactError('ROOM_REQUIRED_400', 'roomSlug is required for scoped access');
      const action = req.method === 'PATCH' ? 'write' : 'read';
      const capability = authorize(req, roomSlug, action);
      if (req.method === 'GET' && parts[2] === 'revisions') return json(res, 200, { artifactId, roomSlug, revisions: store.listRevisions(artifactId) });
      if (req.method === 'GET' && parts[2] === 'stream') {
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive' });
        streams.add(res);
        let done = false;
        let unsubscribe = () => {};
        let expiryTimer;
        const cleanup = () => { if (done) return; done = true; clearTimeout(expiryTimer); unsubscribe(); streams.delete(res); };
        res.on('close', cleanup);
        const cursor = Number(req.headers['last-event-id'] ?? 0);
        const replay = eventBus.readSince(roomSlug, Number.isSafeInteger(cursor) ? cursor : 0);
        if (replay.dropped) res.write(`event: replay-gap\ndata: ${JSON.stringify({ dropped: replay.dropped, resync: 'GET current artifact and revisions' })}\n\n`);
        for (const event of replay.events.filter(row => row.data?.artifactId === artifactId)) res.write(`id: ${event.id}\nevent: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`);
        unsubscribe = eventBus.subscribe(roomSlug, event => {
          if (!done && event.data?.artifactId === artifactId) res.write(`id: ${event.id}\nevent: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`);
        });
        const expiresInMs = Math.max(1, capability.exp * 1000 - Date.now());
        expiryTimer = setTimeout(() => { if (!done) { res.write('event: capability-expired\ndata: {"reconnect":"fresh capability required"}\n\n'); res.end(); } cleanup(); }, expiresInMs);
        expiryTimer.unref?.();
        return;
      }
      if (req.method === 'GET' && parts.length === 2) {
        if (!artifact) throw new ArtifactError('NOT_FOUND_404', 'artifact not found', 404);
        return json(res, 200, artifact);
      }
      if (req.method === 'PATCH' && parts.length === 2) {
        const body = await readBody(req);
        const updated = store.updateArtifact(artifactId, body.patch ?? {}, Number(body.expectedEpoch), body.expectedContentSha256);
        eventBus.publish(updated.roomSlug, { event: 'artifact.revision', data: updated });
        return json(res, 200, updated);
      }
      throw new ArtifactError('NOT_FOUND_404', 'route not found', 404);
    } catch (error) { fail(res, error); }
  });
  if (allowDemoData && !store.getArtifact('demo-artifact')) {
    const demo = createDemoArtifact(store);
    eventBus.publish(demo.roomSlug, { event: 'artifact.revision', data: demo });
  }
  return {
    server, store, eventBus,
    close: () => new Promise(resolve => { for (const stream of streams) stream.destroy(); server.close(resolve); }),
  };
}

export async function startLoopbackServer(options = {}) {
  const instance = createPrototypeServer(options);
  await new Promise((resolve, reject) => { instance.server.once('error', reject); instance.server.listen(options.port ?? 0, '127.0.0.1', resolve); });
  const address = instance.server.address();
  return { ...instance, port: address.port, url: `http://127.0.0.1:${address.port}` };
}

export const endpointShapes = Object.freeze({
  get: 'GET /api/artifacts/:artifactId (legacy /artifacts also supported)',
  patch: 'PATCH /api/artifacts/:artifactId body {expectedEpoch,expectedContentSha256,patch:{payload,status}}',
  revisions: 'GET /api/artifacts/:artifactId/revisions',
  stream: 'GET /api/artifacts/:artifactId/stream; per-artifact room scope, Last-Event-ID replay, replay-gap resync, and connection closes at capability expiry',
});
