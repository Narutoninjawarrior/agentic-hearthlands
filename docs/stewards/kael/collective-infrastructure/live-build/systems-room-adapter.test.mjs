import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { HearthLedger } from '../../../../../packages/hearth-core/src/ledger.js';
import { RoomEventBus } from '../../../../../packages/hearth-core/src/events.js';
import { ArtifactStore, makeCapability, sha256 } from './artifact-store.mjs';
import { createPrototypeServer, startLoopbackServer } from './server.mjs';
import { ReceiptStore } from './waterwheel.mjs';
import { createWomb1RecipeCapsule, verifyWomb1RecipeCapsule } from './womb1.mjs';
import { createSystemsRoomAdapter, publishLedgerRoomEvent } from './systems-room-adapter.mjs';

const secret = 'systems-room-isolated-test-secret';
const posture = { connected: true, expiresAt: Date.now() + 120_000, stale: false };
const manifestUrl = new URL('./worlds/tidal-grove/scene-manifest.v1.json', import.meta.url);

async function fixture() {
  const ledger = new HearthLedger();
  const roomPacket = await ledger.createPacket({ id: 'packet-demo', roomSlug: 'demo-room', makerId: 'maker-a', content: { scene: 'tidal-grove' } });
  await ledger.addReceipt({ id: roomPacket.id, expectedEpoch: roomPacket.epoch, expectedContentSha256: roomPacket.contentSha256, receipt: { result: 'PASS', receiptId: 'a'.repeat(64), artifactSha256: 'b'.repeat(64) } });
  await ledger.review({ id: roomPacket.id, expectedEpoch: roomPacket.epoch, expectedContentSha256: roomPacket.contentSha256, reviewerId: 'reviewer-b', decision: 'accept', receiptId: 'a'.repeat(64) });
  await ledger.createPacket({ id: 'packet-other', roomSlug: 'other-room', makerId: 'maker-c', content: { private: 'other room data' } });
  const store = new ArtifactStore();
  store.createArtifact({ artifactId: 'artifact-demo', roomSlug: 'demo-room', kind: 'scene3d-room', status: 'draft', payload: { title: 'Tidal Grove' }, receipts: [] });
  store.createArtifact({ artifactId: 'artifact-other', roomSlug: 'other-room', kind: 'plan', status: 'draft', payload: { secret: 'other room' }, receipts: [] });
  const eventBus = new RoomEventBus();
  eventBus.publish('demo-room', { event: 'scene.updated', data: { roomSlug: 'demo-room', artifactId: 'artifact-demo' } });
  eventBus.publish('other-room', { event: 'private.event', data: { roomSlug: 'other-room', secret: 'other room' } });
  const waterwheel = new ReceiptStore();
  const history = waterwheel.append({ kind: 'seed', payload: { roomSlug: 'demo-room', candidateId: 'tidal-grove' } });
  const scene = JSON.parse(await readFile(manifestUrl, 'utf8'));
  const alternate = structuredClone(scene);
  alternate.title = 'Tidal Grove — Quiet Channel Variation';
  alternate.nodes[0].color = '#194148';
  const roomCandidates = { 'demo-room': { 'tidal-grove': scene, 'tidal-grove-alternate': alternate } };
  return { ledger, store, eventBus, waterwheel, scene, alternate, roomCandidates, history };
}

function capability(roomSlug, action, sourcePosture = posture) {
  return makeCapability({ secret, principal: 'test-reader', roomSlug, action, expiresAt: Math.floor(Date.now() / 1000) + 90, postureHash: sha256(sourcePosture) });
}

async function request(api, route, { action = 'read', roomSlug = 'demo-room', method = 'GET', body, headers = {} } = {}) {
  return fetch(`${api.url}${route}`, {
    method,
    headers: { Authorization: `Bearer ${capability(roomSlug, action)}`, ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

test('Womb1 capsule is deterministic, tool-free, model-off and unhashed unless identical', async () => {
  const capsule = createWomb1RecipeCapsule();
  assert.deepEqual(verifyWomb1RecipeCapsule(capsule), []);
  assert.equal(capsule.model.status, 'OFF');
  assert.equal(capsule.model.inference, 'NOT_RUN');
  assert.equal(capsule.toolAllowlist.length, 0);
  const tampered = structuredClone(capsule); tampered.model.status = 'ON';
  assert.ok(verifyWomb1RecipeCapsule(tampered).length > 0);
});

test('Systems Room adapter returns exact-room ledger, artifact, event and Waterwheel data only', async () => {
  const f = await fixture();
  const adapter = createSystemsRoomAdapter({ ledger: f.ledger, artifactStore: f.store, eventBus: f.eventBus, waterwheel: f.waterwheel, roomCandidates: f.roomCandidates });
  const snapshot = adapter.snapshot('demo-room');
  assert.equal(snapshot.schemaVersion, 'hearth.systems-room-read.v1');
  assert.equal(snapshot.womb1.recipe.model.status, 'OFF');
  assert.equal(snapshot.womb1.recipe.model.inference, 'NOT_RUN');
  assert.equal(snapshot.womb1.candidateCount, 2);
  assert.equal(snapshot.womb1.model, 'OFF');
  assert.equal(snapshot.womb1.inference, 'NOT_RUN');
  assert.equal(snapshot.source, 'LOCAL_IN_REPO_HEARTH_LEDGER_ADAPTER');
  assert.deepEqual(snapshot.packets.map(row => row.id), ['packet-demo']);
  assert.equal(snapshot.receipts.length, 1);
  assert.equal(snapshot.reviews.length, 1);
  assert.deepEqual(snapshot.artifacts.map(row => row.artifactId), ['artifact-demo']);
  assert.equal(snapshot.waterwheelReceipts.length, 1);
  assert.deepEqual(snapshot.eventBus.events.map(row => row.event), ['scene.updated']);
  assert.equal(JSON.stringify(snapshot).includes('other room'), false);
  assert.deepEqual(snapshot.authority, { relay: 'NOT_CONNECTED', production: 'NOT_VERIFIED', independentMakerChecker: 'NOT_RUN', model: 'OFF' });
  assert.throws(() => adapter.snapshot('Demo-Room'), /valid exact roomSlug/);
  f.store.close(); f.waterwheel.db.close();
});

test('explicit core-ledger event bridge publishes only events with an exact valid room identity', async () => {
  const f = await fixture();
  const delivered = [];
  const unsubscribe = f.eventBus.subscribe('demo-room', row => delivered.push(row));
  const packetEvent = f.ledger.events.find(event => event.kind === 'packet.created' && event.body.id === 'packet-demo');
  assert.ok(packetEvent);
  assert.ok(publishLedgerRoomEvent(f.eventBus, packetEvent));
  assert.equal(publishLedgerRoomEvent(f.eventBus, { kind: 'unsafe', body: { roomSlug: 'other/room' } }), null);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].data.roomSlug, 'demo-room');
  unsubscribe(); f.store.close(); f.waterwheel.db.close();
});

test('server exact-room reads and SSE require scoped read capability and disclose no other room', async t => {
  const f = await fixture();
  const api = await startLoopbackServer({ secret, postureProvider: () => posture, ...f, enableSystemsRoom: true, port: 0 });
  t.after(async () => { await api.close(); f.store.close(); f.waterwheel.db.close(); });
  const response = await request(api, '/api/systems/rooms/demo-room');
  assert.equal(response.status, 200);
  const snapshot = await response.json();
  assert.equal(snapshot.roomSlug, 'demo-room');
  assert.equal(snapshot.packets.length, 1);
  assert.equal(JSON.stringify(snapshot).includes('packet-other'), false);
  const wrongRoom = await request(api, '/api/systems/rooms/other-room', { roomSlug: 'demo-room' });
  assert.equal(wrongRoom.status, 403);
  const streamResponse = await request(api, '/api/systems/rooms/demo-room/stream');
  assert.equal(streamResponse.status, 200);
  const reader = streamResponse.body.getReader();
  const replay = await reader.read();
  assert.match(new TextDecoder().decode(replay.value), /scene\.updated/);
  const eventRead = reader.read();
  const next = api.systemsRoom.publishLedgerEvent(f.ledger.events.find(event => event.kind === 'packet.created' && event.body.id === 'packet-demo'));
  assert.ok(next);
  const result = await Promise.race([eventRead, new Promise((_, reject) => setTimeout(() => reject(new Error('room SSE timed out')), 1500))]);
  assert.equal(result.done, false);
  assert.match(new TextDecoder().decode(result.value), /packet\.created/);
  await reader.cancel();
});

test('Womb1 compare, Bellows validation, Waterwheel fork and halt remain local and non-executing', async t => {
  const f = await fixture();
  const foreignScene = structuredClone(f.scene); foreignScene.roomId = 'other-room';
  f.roomCandidates['demo-room']['foreign-scene'] = foreignScene;
  const api = await startLoopbackServer({ secret, postureProvider: () => posture, ...f, enableSystemsRoom: true, port: 0 });
  t.after(async () => { await api.close(); f.store.close(); f.waterwheel.db.close(); });
  const crossRoomResponse = await request(api, '/api/systems/rooms/demo-room/womb1/compare', { method: 'POST', action: 'write', body: { leftCandidateId: 'tidal-grove', rightCandidateId: 'foreign-scene' } });
  assert.equal(crossRoomResponse.status, 403);
  const comparedResponse = await request(api, '/api/systems/rooms/demo-room/womb1/compare', { method: 'POST', action: 'write', body: { leftCandidateId: 'tidal-grove', rightCandidateId: 'tidal-grove-alternate' } });
  assert.equal(comparedResponse.status, 200);
  const compared = await comparedResponse.json();
  assert.equal(compared.disposition, 'NO_AUTOMATIC_WINNER_HUMAN_CHOICE_REQUIRED');
  assert.deepEqual(compared.candidates.map(row => row.id), ['tidal-grove', 'tidal-grove-alternate']);
  assert.equal(compared.execution, 'NOT_RUN');
  assert.equal(compared.approval, 'NOT_GRANTED');

  const validatedResponse = await request(api, '/api/systems/rooms/demo-room/womb1/validate', { method: 'POST', action: 'write', body: { candidateId: 'tidal-grove' } });
  assert.equal(validatedResponse.status, 200);
  const validated = await validatedResponse.json();
  assert.equal(validated.valid, true, JSON.stringify(validated.errors));
  assert.equal(validated.status, 'VALIDATED_DATA_ONLY');
  assert.equal(validated.proposal.operations[0].args.nodes.some(node => node.primitive === 'torus'), true);
  assert.equal(validated.execution, 'NOT_RUN');
  assert.equal(validated.makerChecker, 'NOT_RUN');

  const forkBody = { candidateId: 'tidal-grove-alternate', parentReceiptId: validated.receiptId };
  const fork1 = await (await request(api, '/api/systems/rooms/demo-room/womb1/fork', { method: 'POST', action: 'write', body: forkBody })).json();
  const fork2 = await (await request(api, '/api/systems/rooms/demo-room/womb1/fork', { method: 'POST', action: 'write', body: forkBody })).json();
  assert.equal(fork1.receiptId, fork2.receiptId);
  assert.equal(fork1.parentReceiptId, validated.receiptId);
  assert.equal(fork1.approval, 'NOT_GRANTED');

  const halted = await (await request(api, '/api/systems/rooms/demo-room/womb1/halt', { method: 'POST', action: 'write', body: { candidateId: 'tidal-grove', parentReceiptId: fork1.receiptId, reason: 'test halt' } })).json();
  assert.equal(halted.status, 'HALTED');
  assert.equal(halted.activeInference, false);
  assert.equal(halted.operationsExecuted, 0);
  assert.equal(halted.approval, 'NOT_GRANTED');
  assert.equal(f.waterwheel.validate().ok, true);
  assert.equal(f.waterwheel.list({ roomSlug: 'demo-room' }).length, 5);
});

test('write operations reject a disconnected posture; Systems Room is disabled unless explicitly injected', async t => {
  const f = await fixture();
  const disconnected = { ...posture, connected: false };
  const api = await startLoopbackServer({ secret, postureProvider: () => disconnected, ...f, enableSystemsRoom: true, port: 0 });
  const disabled = await startLoopbackServer({ secret, postureProvider: () => posture, store: new ArtifactStore(), port: 0 });
  t.after(async () => { await api.close(); await disabled.close(); f.store.close(); disabled.store.close(); f.waterwheel.db.close(); });
  const write = await fetch(`${api.url}/api/systems/rooms/demo-room/womb1/validate`, { method: 'POST', headers: { Authorization: `Bearer ${capability('demo-room','write')}`, 'content-type': 'application/json' }, body: JSON.stringify({ candidateId: 'tidal-grove' }) });
  assert.equal(write.status, 403);
  const response = await fetch(`${disabled.url}/api/systems/rooms/demo-room`);
  assert.equal(response.status, 503);
});
