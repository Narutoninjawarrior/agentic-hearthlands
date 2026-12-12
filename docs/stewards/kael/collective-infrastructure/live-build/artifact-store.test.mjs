import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ArtifactError, ArtifactStore, ENVELOPE, makeCapability, sha256 } from './artifact-store.mjs';
import { startLoopbackServer } from './server.mjs';

const seed = { artifactId: 'a-1', roomSlug: 'room-a', kind: 'plan', status: 'draft', payload: { z: 1, a: ['x'] }, receipts: [] };
const secret = 'test-only-secret-never-persisted';
const posture = { connected: true, expiresAt: Date.now() + 60_000 };
async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'kael-artifact-'));
  const store = new ArtifactStore({ filename: join(dir, 'artifacts.sqlite') });
  const created = store.createArtifact(seed);
  return { dir, store, created };
}
function cap(roomSlug, action, principal = 'test-client', p = posture, ttl = 120) {
  return makeCapability({ secret, principal, roomSlug, action, expiresAt: Math.floor(Date.now() / 1000) + ttl, postureHash: sha256(p) });
}
const headers = (value, extra = {}) => ({ authorization: `Bearer ${value}`, ...extra });
async function clean(t, f, app) {
  t.after(async () => { if (app) await app.close(); f.store.close(); await rm(f.dir, { recursive: true, force: true }); });
}

test('canonical content is hashed and envelope is explicit, draft-only by default', async t => {
  const f = await fixture(); await clean(t, f);
  assert.equal(f.created.envelope, ENVELOPE);
  assert.equal(f.created.epoch, 1);
  assert.equal(f.created.parentContentSha256, null);
  assert.equal(f.created.status, 'draft');
  assert.equal(f.created.contentSha256, sha256({ roomSlug: seed.roomSlug, kind: seed.kind, status: seed.status, payload: seed.payload, receipts: [] }));
  assert.deepEqual(f.store.listRevisions('a-1'), [f.created]);
});

test('CAS conflict writes nothing; valid update appends a revision; revision rows reject updates/deletes', async t => {
  const f = await fixture(); await clean(t, f);
  assert.throws(() => f.store.updateArtifact('a-1', { payload: { changed: true } }, 1, '0'.repeat(64)), e => e.code === 'CONFLICT_409');
  assert.equal(f.store.listRevisions('a-1').length, 1);
  const next = f.store.updateArtifact('a-1', { payload: { changed: true }, status: 'in_review' }, 1, f.created.contentSha256);
  assert.equal(next.epoch, 2);
  assert.equal(next.parentContentSha256, f.created.contentSha256);
  assert.equal(f.store.listRevisions('a-1').length, 2);
  assert.throws(() => f.store.db.prepare('UPDATE artifact_revisions SET envelope_json=? WHERE artifact_id=?').run('{}', 'a-1'), /append-only/);
  assert.throws(() => f.store.db.prepare('DELETE FROM artifact_revisions WHERE artifact_id=?').run('a-1'), /append-only/);
});

test('allowlisted 3D scene artifacts are still draft-only; unsupported kinds and self-accepting statuses fail closed', async t => {
  const f = await fixture(); await clean(t, f);
  assert.throws(() => f.store.createArtifact({ ...seed, artifactId: 'bad', kind: 'unknown' }), /kind must be one/);
  assert.throws(() => f.store.updateArtifact('a-1', { status: 'accepted' }, 1, f.created.contentSha256), /status must be draft or in_review/);
  assert.throws(() => f.store.updateArtifact('a-1', { roomSlug: 'room-b' }, 1, f.created.contentSha256), /only payload and status/);
  assert.throws(() => f.store.updateArtifact('a-1', { kind: 'receipt' }, 1, f.created.contentSha256), /only payload and status/);
  assert.throws(() => f.store.updateArtifact('a-1', { receipts: [{ approval: true }] }, 1, f.created.contentSha256), /only payload and status/);
  const scene = f.store.createArtifact({ ...seed, artifactId: 'scene3d:atelier', kind: 'scene3d-room', payload: { manifestSha256: 'a'.repeat(64) } });
  assert.equal(scene.kind, 'scene3d-room');
  assert.equal(scene.status, 'draft');
});

test('HTTP paths require scoped capability and live posture; posture is principal-bound and offline reads remain available', async t => {
  const f = await fixture();
  const makerPosture = { connected: true, expiresAt: Date.now() + 60_000, connection: 'maker-seat' };
  let active = makerPosture;
  const app = await startLoopbackServer({ store: f.store, secret, postureProvider: principal => principal === 'maker' ? active : { connected: true, expiresAt: Date.now() + 60_000, connection: 'other-seat' } });
  await clean(t, f, app);
  let response = await fetch(`${app.url}/api/artifacts/a-1`, { headers: headers(cap('wrong-room', 'read', 'maker', makerPosture)) });
  assert.equal(response.status, 403);
  const staleSeat = cap('room-a', 'read', 'other', { connected: true, expiresAt: Date.now() + 60_000, connection: 'wrong-seat' });
  response = await fetch(`${app.url}/api/artifacts/a-1`, { headers: headers(staleSeat) });
  assert.equal(response.status, 403);
  response = await fetch(`${app.url}/api/artifacts/a-1`, { headers: headers(cap('room-a', 'read', 'maker', makerPosture)) });
  assert.equal(response.status, 200);
  active = { ...makerPosture, connected: false };
  const current = await response.json();
  response = await fetch(`${app.url}/api/artifacts/a-1`, { method: 'PATCH', headers: { ...headers(cap('room-a', 'write', 'maker', active)), 'content-type': 'application/json' }, body: JSON.stringify({ expectedEpoch: current.epoch, expectedContentSha256: current.contentSha256, patch: { payload: { blocked: true } } }) });
  assert.equal(response.status, 403);
  response = await fetch(`${app.url}/api/artifacts/a-1`, { headers: headers(cap('room-a', 'read', 'maker', active)) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).epoch, 1);
});

test('HTTP stale client receives 409 and no second revision', async t => {
  const f = await fixture(); const app = await startLoopbackServer({ store: f.store, secret, postureProvider: () => posture }); await clean(t, f, app);
  const token = cap('room-a', 'write');
  const body = { expectedEpoch: 1, expectedContentSha256: f.created.contentSha256, patch: { payload: { one: true } } };
  let response = await fetch(`${app.url}/api/artifacts/a-1`, { method: 'PATCH', headers: { ...headers(token), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal(response.status, 200);
  response = await fetch(`${app.url}/api/artifacts/a-1`, { method: 'PATCH', headers: { ...headers(token), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal(response.status, 409);
  assert.match((await response.json()).message, /stale/);
  assert.equal(f.store.listRevisions('a-1').length, 2);
});

test('SSE replay is artifact-scoped and sends a replay-gap resync signal', async t => {
  const f = await fixture(); const app = await startLoopbackServer({ store: f.store, secret, postureProvider: () => posture }); await clean(t, f, app);
  for (let i = 0; i < 131; i++) app.eventBus.publish('room-a', { event: 'artifact.revision', data: { artifactId: i === 130 ? 'a-1' : 'other', epoch: i + 1 } });
  const controller = new AbortController();
  const response = await fetch(`${app.url}/api/artifacts/a-1/stream`, { headers: { ...headers(cap('room-a', 'read')), 'last-event-id': '0' }, signal: controller.signal });
  assert.equal(response.status, 200);
  const reader = response.body.getReader();
  const part = new TextDecoder().decode((await reader.read()).value);
  assert.match(part, /event: replay-gap/);
  assert.match(part, /artifact\.revision/);
  assert.match(part, /"artifactId":"a-1"/);
  assert.doesNotMatch(part, /"artifactId":"other"/);
  await reader.cancel();
});

test('SSE connections close when their short-lived capability expires', async t => {
  const f = await fixture(); const app = await startLoopbackServer({ store: f.store, secret, postureProvider: () => posture }); await clean(t, f, app);
  const expiring = cap('room-a', 'read', 'test-client', posture, 2);
  const controller = new AbortController();
  const response = await fetch(`${app.url}/api/artifacts/a-1/stream`, { headers: headers(expiring), signal: controller.signal });
  const reader = response.body.getReader();
  const expired = await reader.read();
  assert.match(new TextDecoder().decode(expired.value), /capability-expired/);
  await reader.cancel();
});

test('no public token mint route exists and missing token fails closed', async t => {
  const f = await fixture(); const app = await startLoopbackServer({ store: f.store, secret, postureProvider: () => posture }); await clean(t, f, app);
  const mint = await fetch(`${app.url}/capabilities/mint`, { headers: { 'x-room-slug': 'room-a' } });
  assert.equal(mint.status, 404);
  const read = await fetch(`${app.url}/api/artifacts/a-1`);
  assert.equal(read.status, 401);
});

test('capabilities require posture binding and lifetime no longer than five minutes', () => {
  assert.throws(() => makeCapability({ secret, principal: 'x', roomSlug: 'room-a', action: 'read', expiresAt: Math.floor(Date.now() / 1000) + 60 }), /postureHash/);
  assert.throws(() => makeCapability({ secret, principal: 'x', roomSlug: 'room-a', action: 'read', expiresAt: Math.floor(Date.now() / 1000) + 301, postureHash: sha256(posture) }), /bounded expiry/);
});
