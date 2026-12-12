import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createHash } from 'node:crypto';
import {
  BELLOW_SCHEMA_VERSION,
  buildDeclarativeDataPipeline,
  buildForm,
  build3DRoomScene,
  buildWasm4Metadata,
  validateBellows,
} from './bellows.mjs';

const HASH = 'a'.repeat(64);
const preconditions = [{ artifactId: 'artifact:source', sha256: HASH }];
const base = () => buildForm({ proposalId: 'proposal:test', intentId: 'intent:test', title: 'Contact', fields: [{ name: 'email', label: 'Email', type: 'text', required: true }], artifactPreconditions: preconditions });
const valid = () => base();
const errors = candidate => validateBellows(candidate).join('\n');

test('builders produce deterministic, inert, valid graphs', () => {
  const one = buildWasm4Metadata({ proposalId: 'proposal:wasm', intentId: 'intent:wasm', title: 'Tiny', palette: ['#000000', '#ffffff'], artifactPreconditions: preconditions });
  const two = buildWasm4Metadata({ proposalId: 'proposal:wasm', intentId: 'intent:wasm', title: 'Tiny', palette: ['#000000', '#ffffff'], artifactPreconditions: preconditions });
  assert.deepEqual(one, two);
  assert.deepEqual(validateBellows(one, { grantedCapabilities: one.capabilities }), []);
  const pipeline = buildDeclarativeDataPipeline({ proposalId: 'proposal:data', intentId: 'intent:data', summary: 'Map rows', steps: [{ action: 'pipeline.map', args: { inputArtifact: 'artifact:in', outputArtifact: 'artifact:out', projection: { name: 'label' } } }], artifactPreconditions: preconditions });
  assert.deepEqual(validateBellows(pipeline, { grantedCapabilities: pipeline.capabilities }), []);
  assert.equal(one.approvalGranted, undefined);
  assert.equal(one.traceAuthority, undefined);
});

test('rejects malicious tools, capabilities, components, actions, and URLs/HTML', () => {
  const candidate = valid();
  candidate.operations[0].action = 'tool.exec';
  candidate.operations[0].component = 'shell';
  candidate.operations[0].capabilities = ['admin:root'];
  candidate.operations[0].args.title = '<script>alert(1)</script> https://evil.invalid';
  const message = errors(candidate);
  assert.match(message, /action is not allowlisted/);
  assert.match(message, /component is not allowlisted/);
  assert.match(message, /capability is not allowlisted|capability was not granted/);
  const textMessage = errors({ ...valid(), operations: [{ ...valid().operations[0], args: { ...valid().operations[0].args, title: '<script>alert(1)</script> https://evil.invalid' } }] });
  assert.match(textMessage, /HTML, scripts/);
  assert.match(textMessage, /arbitrary URLs/);
});

test('rejects unknown fields and mismatched artifact hashes', () => {
  const candidate = valid();
  candidate.unexpected = true;
  candidate.artifactPreconditions = [{ artifactId: 'artifact:source', sha256: HASH }];
  candidate.operations[0].artifactHashes = { 'artifact:source': 'b'.repeat(64) };
  const message = errors(candidate);
  assert.match(message, /unknown field/);
  assert.match(message, /does not match a proposal artifact precondition/);
});

test('rejects cycles, unknown dependencies, and excessive dependency fanout', () => {
  const candidate = valid();
  candidate.operations.push({ ...candidate.operations[0], id: 'op:second', dependsOn: ['op:form'], args: { ...candidate.operations[0].args, formId: 'form:second' } });
  candidate.operations[0].dependsOn = ['op:second'];
  assert.match(errors(candidate), /contains a cycle/);
  candidate.operations[0].dependsOn = ['op:missing'];
  assert.match(errors(candidate), /unknown operation op:missing/);
  candidate.operations[0].dependsOn = Array.from({ length: 17 }, (_, i) => `op:${i}`);
  assert.match(errors(candidate), /at most 16/);
});

test('enforces argument bounds, hard limits, and aggregate budgets', () => {
  const candidate = valid();
  candidate.budget = { maxOperations: 1, maxCost: 0, maxBytes: 1 };
  candidate.operations[0].cost = 2;
  candidate.operations[0].bytes = 2;
  assert.match(errors(candidate), /aggregate operation cost exceeded/);
  assert.match(errors(candidate), /aggregate operation bytes exceeded/);
  candidate.operations[0].args.fields = Array.from({ length: 33 }, (_, i) => ({ name: `f${i}`, label: 'x', type: 'text', required: false }));
  assert.match(errors(candidate), /at most 32/);
  candidate.operations[0].args.fields = [{ name: 'x', label: 'x', type: 'text', required: false }];
  candidate.budget = { maxOperations: 1, maxCost: 1, maxBytes: 1024 };
  candidate.operations.push({ ...candidate.operations[0], id: 'op:extra', args: { ...candidate.operations[0].args, formId: 'form:extra' } });
  assert.match(errors(candidate), /aggregate operation count exceeded/);
});

test('requires granted capabilities and matching action/component types', () => {
  const candidate = valid();
  candidate.capabilities = [];
  candidate.operations[0].capabilities = [];
  candidate.operations[0].component = 'data-pipeline';
  assert.match(errors(candidate), /does not match action component/);
  assert.match(errors(candidate), /must include proposal:define-form/);
  const denied = valid();
  assert.match(validateBellows(denied, { grantedCapabilities: [] }).join('\n'), /capability was not granted/);
});

test('fails closed when trusted grants are omitted and requires proposal declarations', () => {
  assert.match(errors(valid()), /capability was not granted/);
  const candidate = valid();
  candidate.capabilities = [];
  assert.match(validateBellows(candidate, { grantedCapabilities: ['proposal:define-form'] }).join('\n'), /must be declared by proposal/);
});

test('requires every operation to bind every precondition and rejects duplicate IDs', () => {
  const missing = valid();
  missing.operations[0].artifactHashes = {};
  assert.match(errors(missing), /must bind proposal artifact precondition/);
  const duplicate = valid();
  duplicate.artifactPreconditions.push({ ...duplicate.artifactPreconditions[0] });
  assert.match(errors(duplicate), /duplicate artifact precondition id/);
  const empty = valid();
  empty.artifactPreconditions = [];
  assert.match(errors(empty), /expected 1\.\.32 preconditions/);
});

test('returns errors instead of throwing for malformed JSON-shaped structures', () => {
  for (const candidate of [
    { ...valid(), operations: [null] },
    { ...valid(), artifactPreconditions: null },
    { ...valid(), operations: [{ ...valid().operations[0], dependsOn: null }] },
    { ...valid(), operations: [{ ...valid().operations[0], dependsOn: {} }] },
  ]) assert.doesNotThrow(() => validateBellows(candidate));
  assert.match(validateBellows({ ...valid(), operations: [null] }).join('\n'), /expected an object/);
});

test('uses no write side effects', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'bellows-')); const before = fs.readdirSync(temp);
  validateBellows(valid());
  assert.deepEqual(fs.readdirSync(temp), before);
  fs.rmSync(temp, { recursive: true, force: true });
});

test('schema version is explicit and builders remain proposal-only', () => {
  assert.equal(valid().schemaVersion, BELLOW_SCHEMA_VERSION);
  assert.equal(Object.keys(valid()).includes('execute'), false);
});

test('Wayfinder Atelier manifest becomes a bounded, hash-bound inert 3D room proposal', () => {
  const source = fs.readFileSync(new URL('./worlds/wayfinder-atelier/scene-manifest.v1.json', import.meta.url));
  const room = JSON.parse(source);
  const proposal = build3DRoomScene({
    proposalId: 'proposal:wayfinder-atelier', intentId: 'intent:wayfinder-atelier',
    roomId: room.roomId, title: room.title, dimensions: room.dimensions, nodes: room.nodes,
    artifactPreconditions: [{ artifactId: 'artifact:wayfinder-scene', sha256: createHash('sha256').update(source).digest('hex') }],
  });
  assert.equal(proposal.intent.kind, 'scene3d-room');
  assert.equal(proposal.operations[0].component, 'scene3d');
  assert.deepEqual(validateBellows(proposal, { grantedCapabilities: proposal.capabilities }), []);
  assert.match(validateBellows(proposal).join('\n'), /capability was not granted/);
  const bad = structuredClone(proposal);
  bad.operations[0].args.nodes[0].position[0] = 500;
  assert.match(validateBellows(bad, { grantedCapabilities: bad.capabilities }).join('\n'), /position/);
});
