import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createReceipt } from '../../../packages/hearth-core/src/wasm4-check.js';
import { validateLocalWasmReceiptEnvelope, verifyLocalWasmReceiptEnvelope } from './local-wasm-receipt.mjs';

globalThis.KaelWasmReceiptBridge = { validateLocalWasmReceiptEnvelope, verifyLocalWasmReceiptEnvelope };
const require = createRequire(import.meta.url);
const { FORMAT, VERSION, createHandoff, validateHandoff, recheckHandoff } = require('./handoff-package.js');
const WASM = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);
const receiptOptions = { toolkitHead: 'NOT_RECORDED', recorderPrincipal: 'local-workbench-browser-unattributed' };

async function fixture({ includeBytes = false } = {}) {
  const receipt = await createReceipt(WASM, receiptOptions);
  const project = { id: 'project:handoff-test', title: 'Handoff test', summary: 'Local-only test project.', stage: 'active', tags: ['handoff'], evidenceClass: 'USER_LOCAL' };
  const artifact = { id: 'artifact:handoff-test', projectId: project.id, title: 'Cartridge', fileName: 'cartridge.wasm', mediaType: 'application/wasm', byteSize: WASM.byteLength, sha256: receipt.artifactSha256, sourceType: 'local-file', evidenceClass: 'USER_LOCAL_FILE' };
  const contract = { id: 'contract:handoff-test', projectId: project.id, title: 'Build contract', purpose: 'Test a portable local handoff.', agentTarget: 'Any chosen agent', reviewerTarget: 'Independent reviewer', version: 1, contentSha256: 'a'.repeat(64), scopeIn: ['Package report'], scopeOut: ['Live service'], inputs: ['Local project'], deliverables: ['Validated package'], acceptance: ['Hash rechecked'], stopConditions: ['Stop on mismatch'], riskLevel: 'low', status: 'draft', greenlight: { status: 'not_given' }, evidenceClass: 'USER_LOCAL' };
  const envelope = { format: 'hearthlands-kael-local-wasm4-receipt', version: 1, projectId: project.id, artifactId: artifact.id, evidenceClass: 'OBSERVED_LOCAL', mode: 'PARSE_ONLY', outcome: receipt.result === 'PASS' ? 'PARSE_ONLY_PASS' : 'PARSE_ONLY_FAIL', receipt };
  const result = {
    projectId: project.id,
    projectTitle: project.title,
    mode: 'OFFLINE_LOCAL_RECORD_EVALUATION',
    outcome: 'LOCAL_RECORDS_REVIEWABLE',
    checks: [{ id: 'artifact-evidence', title: 'Artifact bytes and provenance', state: 'PASS_LOCAL', evidenceClass: 'OBSERVED_LOCAL', detail: 'Local bytes checked.', sourceIds: [artifact.id] }],
    liveStatus: 'NOT_RUN',
    executionStatus: 'NOT_RUN',
    summary: 'Local record review only.',
    wasmReceiptCheck: { projectId: project.id, artifactId: artifact.id, mode: 'PARSE_ONLY', state: envelope.outcome, evidenceClass: 'OBSERVED_LOCAL', byteIntegrity: 'MATCH', detail: 'Exact local bytes were checked.', priorEnvelopeDisposition: 'NONE', envelope }
  };
  const pkg = createHandoff({ createdAt: '2026-12-12T09:00:00.000Z', project, contracts: [contract], artifact, result, artifactBytesBase64: includeBytes ? Buffer.from(WASM).toString('base64') : null });
  return { pkg, project, contract, artifact, result, envelope };
}

test('creates a closed, project-bound v1 handoff snapshot', async () => {
  const { pkg, project, contract, artifact } = await fixture();
  assert.equal(pkg.format, FORMAT);
  assert.equal(pkg.version, VERSION);
  assert.deepEqual(validateHandoff(pkg), []);
  assert.equal(pkg.contracts[0].projectId, project.id);
  assert.equal(pkg.artifact.projectId, project.id);
  assert.equal(pkg.artifactBytes, null);
  assert.equal(pkg.boundary.reportAuthenticity, 'NOT_RUN');
  assert.equal(pkg.flightCheck.liveStatus, 'NOT_RUN');
  assert.equal(pkg.flightCheck.executionStatus, 'NOT_RUN');
  assert.equal(pkg.contracts[0].id, contract.id);
  assert.equal(pkg.artifact.id, artifact.id);
});

test('metadata-only import remains IMPORTED_UNVERIFIED / NOT_RUN without matching bytes', async () => {
  const { pkg } = await fixture();
  const outcome = await recheckHandoff(pkg, null, verifyLocalWasmReceiptEnvelope);
  assert.equal(outcome.reportStatus, 'IMPORTED_UNVERIFIED');
  assert.equal(outcome.byteIntegrity, 'NOT_RUN');
  assert.equal(outcome.receiptState, 'NOT_RUN');
});

test('matching supplied bytes recompute the shared parse-only receipt without authenticating the report', async () => {
  const { pkg } = await fixture();
  const outcome = await recheckHandoff(pkg, WASM, verifyLocalWasmReceiptEnvelope);
  assert.equal(outcome.reportStatus, 'IMPORTED_UNVERIFIED');
  assert.equal(outcome.byteIntegrity, 'MATCH');
  assert.equal(outcome.receiptState, pkg.flightCheck.wasmReceiptCheck.envelope.outcome);
  assert.equal(outcome.evidenceClass, 'OBSERVED_LOCAL');
  assert.match(outcome.detail, /rest of the imported report remains unverified/);
});

test('embedded byte opt-in is validated and can be rechecked', async () => {
  const { pkg } = await fixture({ includeBytes: true });
  assert.equal(pkg.artifactBytes.encoding, 'base64');
  assert.deepEqual(validateHandoff(pkg), []);
  const bytes = new Uint8Array(Buffer.from(pkg.artifactBytes.data, 'base64'));
  const outcome = await recheckHandoff(pkg, bytes, verifyLocalWasmReceiptEnvelope);
  assert.equal(outcome.byteIntegrity, 'MATCH');
  assert.equal(outcome.receiptState, pkg.flightCheck.wasmReceiptCheck.envelope.outcome);
});

test('changed bytes cannot inherit the imported parse receipt', async () => {
  const { pkg } = await fixture();
  const changed = new Uint8Array([...WASM, 0]);
  const outcome = await recheckHandoff(pkg, changed, verifyLocalWasmReceiptEnvelope);
  assert.equal(outcome.byteIntegrity, 'MISMATCH');
  assert.equal(outcome.receiptState, 'NOT_RUN');
  assert.equal(outcome.reportStatus, 'IMPORTED_UNVERIFIED');
});

test('wrong project/artifact associations and undeclared properties are rejected without throwing', async () => {
  const { pkg } = await fixture();
  const wrongAssociation = structuredClone(pkg);
  wrongAssociation.artifact.projectId = 'project:other';
  assert.ok(validateHandoff(wrongAssociation).some((error) => error.includes('does not match project snapshot')));
  const withExtra = structuredClone(pkg);
  withExtra.unexpected = true;
  assert.ok(validateHandoff(withExtra).some((error) => error.includes('unexpected property')));
  const malformed = structuredClone(pkg);
  malformed.project = null;
  assert.ok(validateHandoff(malformed).some((error) => error.includes('expected object')));
});

test('tampered receipt claim is rejected by the shared verifier even when artifact bytes match', async () => {
  const { pkg } = await fixture();
  const tampered = structuredClone(pkg);
  tampered.flightCheck.wasmReceiptCheck.envelope.receipt.receiptId = 'b'.repeat(64);
  assert.deepEqual(validateHandoff(tampered), []);
  const outcome = await recheckHandoff(tampered, WASM, verifyLocalWasmReceiptEnvelope);
  assert.equal(outcome.reportStatus, 'IMPORTED_UNVERIFIED');
  assert.equal(outcome.receiptState, 'REJECTED');
});
