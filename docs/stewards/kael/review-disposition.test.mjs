import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
import { createReceipt } from '../../../packages/hearth-core/src/wasm4-check.js';
import { validateLocalWasmReceiptEnvelope, verifyLocalWasmReceiptEnvelope } from './local-wasm-receipt.mjs';

if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
globalThis.KaelWasmReceiptBridge = { validateLocalWasmReceiptEnvelope, verifyLocalWasmReceiptEnvelope };
const require = createRequire(import.meta.url);
const { createHandoff } = require('./handoff-package.js');
globalThis.KaelHandoffPackage = require('./handoff-package.js');
const review = require('./review-disposition.js');
const WASM = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);

async function fixture() {
  const receipt = await createReceipt(WASM, { toolkitHead: 'NOT_RECORDED', recorderPrincipal: 'local-review-test' });
  const project = { id: 'project:review-test', title: 'Review test', summary: 'Local-only test.', stage: 'active', tags: ['review'], evidenceClass: 'USER_LOCAL' };
  const artifact = { id: 'artifact:review-test', projectId: project.id, title: 'Cart', fileName: 'cart.wasm', mediaType: 'application/wasm', byteSize: WASM.byteLength, sha256: receipt.artifactSha256, sourceType: 'local-file', evidenceClass: 'USER_LOCAL_FILE' };
  const contract = { id: 'contract:review-test', projectId: project.id, title: 'Build and inspect', purpose: 'Verify exact-revision local review behavior.', agentTarget: 'Muse Code', reviewerTarget: 'Independent reviewer', version: 3, contentSha256: 'a'.repeat(64), scopeIn: ['Inspect package'], scopeOut: ['Dispatch'], inputs: ['Local handoff'], deliverables: ['Review record'], acceptance: ['Exact digest binding'], stopConditions: ['Stop on mismatch'], riskLevel: 'low', status: 'draft', greenlight: { status: 'not_given' }, evidenceClass: 'USER_LOCAL' };
  const envelope = { format: 'hearthlands-kael-local-wasm4-receipt', version: 1, projectId: project.id, artifactId: artifact.id, evidenceClass: 'OBSERVED_LOCAL', mode: 'PARSE_ONLY', outcome: receipt.result === 'PASS' ? 'PARSE_ONLY_PASS' : 'PARSE_ONLY_FAIL', receipt };
  const result = {
    projectId: project.id,
    projectTitle: project.title,
    mode: 'OFFLINE_LOCAL_RECORD_EVALUATION',
    outcome: 'LOCAL_RECORDS_REVIEWABLE',
    checks: [{ id: 'artifact-check', title: 'Artifact check', state: 'PASS_LOCAL', evidenceClass: 'OBSERVED_LOCAL', detail: 'Test bytes were checked.', sourceIds: [artifact.id] }],
    liveStatus: 'NOT_RUN',
    executionStatus: 'NOT_RUN',
    summary: 'Local record review only.',
    wasmReceiptCheck: { projectId: project.id, artifactId: artifact.id, mode: 'PARSE_ONLY', state: envelope.outcome, evidenceClass: 'OBSERVED_LOCAL', byteIntegrity: 'MATCH', detail: 'Test receipt.', priorEnvelopeDisposition: 'NONE', envelope }
  };
  const pkg = createHandoff({ createdAt: '2026-12-12T10:00:00.000Z', project, contracts: [contract], artifact, result, artifactBytesBase64: Buffer.from(WASM).toString('base64') });
  const packageSha256 = await review.packageDigest(pkg);
  const outcome = { byteIntegrity: 'MATCH', receiptState: envelope.outcome };
  return { pkg, packageSha256, outcome, contract };
}

const baseInput = (value) => ({
  pkg: value.pkg,
  packageSha256: value.packageSha256,
  contractIndex: 0,
  decision: 'request-changes',
  reviewerIdentity: 'Rae Reviewer',
  importerSeparationAttested: true,
  rationale: 'Reviewed this exact package and identified a needed scope correction.',
  outcome: value.outcome,
  createdAt: '2026-12-12T10:30:00.000Z',
  id: 'review:test-1'
});

test('canonical JSON hashing ignores object key order but preserves array order', async () => {
  const value = await fixture();
  const reversed = Object.fromEntries(Object.entries(value.pkg).reverse());
  assert.equal(await review.packageDigest(reversed), value.packageSha256);
  const changed = structuredClone(value.pkg);
  changed.project.tags = ['review', 'second-tag'];
  const reorderedTags = structuredClone(changed);
  reorderedTags.project.tags.reverse();
  assert.notEqual(await review.packageDigest(changed), await review.packageDigest(reorderedTags));
});

test('package digest changes when the exact package or contract revision changes', async () => {
  const value = await fixture();
  const changed = structuredClone(value.pkg);
  changed.contracts[0].version += 1;
  assert.notEqual(await review.packageDigest(changed), value.packageSha256);
});

test('creates a disposition bound to package, artifact, and exact contract revision', async () => {
  const value = await fixture();
  const record = await review.createDisposition(baseInput(value));
  assert.deepEqual(review.validateDisposition(record, { packageSha256: value.packageSha256, pkg: value.pkg }), []);
  assert.equal(record.projectId, value.pkg.project.id);
  assert.equal(record.artifactSha256, value.pkg.artifact.sha256);
  assert.deepEqual(record.contract, {
    id: value.contract.id,
    version: value.contract.version,
    contentSha256: value.contract.contentSha256,
    agentTarget: value.contract.agentTarget,
    reviewerTarget: value.contract.reviewerTarget
  });
  assert.equal(record.evidenceClass, 'LOCAL_SELF_ATTESTATION');
  assert.equal(record.authority, 'LOCAL_UNAUTHENTICATED');
  assert.equal(review.appliesTo(record, value.packageSha256, value.contract), true);
});

test('a reviewer cannot be the declared agent target, even with case and whitespace changes', async () => {
  const value = await fixture();
  await assert.rejects(review.createDisposition({ ...baseInput(value), reviewerIdentity: '  muse   code ' }), /must differ from the declared agent target/);
});

test('an explicit not-importer/maker self-attestation is required', async () => {
  const value = await fixture();
  await assert.rejects(review.createDisposition({ ...baseInput(value), importerSeparationAttested: false }), /must attest they are not the importer or maker/);
});

test('greenlight_local requires a matching local artifact size and SHA-256', async () => {
  const value = await fixture();
  const input = { ...baseInput(value), decision: 'greenlight_local' };
  const record = await review.createDisposition(input);
  assert.equal(record.decision, 'greenlight_local');
  await assert.rejects(review.createDisposition({ ...input, outcome: { byteIntegrity: 'NOT_RUN' } }), /requires a locally rechecked matching artifact/);
  const noDigestPkg = structuredClone(value.pkg);
  noDigestPkg.artifact.sha256 = null;
  noDigestPkg.artifactBytes = null;
  noDigestPkg.flightCheck.wasmReceiptCheck = { projectId: noDigestPkg.project.id, artifactId: noDigestPkg.artifact.id, mode: 'PARSE_ONLY', state: 'NOT_RUN', evidenceClass: 'NOT_RUN', byteIntegrity: 'NOT_RUN', detail: 'No receipt included.', priorEnvelopeDisposition: null, envelope: null };
  const noDigestInput = { ...input, pkg: noDigestPkg, packageSha256: await review.packageDigest(noDigestPkg) };
  await assert.rejects(review.createDisposition(noDigestInput), /requires a locally rechecked matching artifact/);
});

test('request-changes and block remain available before matching bytes are supplied', async () => {
  const value = await fixture();
  for (const decision of ['request-changes', 'block']) {
    const record = await review.createDisposition({ ...baseInput(value), decision, outcome: { byteIntegrity: 'NOT_RUN' } });
    assert.equal(record.decision, decision);
  }
});

test('a mismatched package digest cannot receive a disposition', async () => {
  const value = await fixture();
  await assert.rejects(review.createDisposition({ ...baseInput(value), packageSha256: 'b'.repeat(64) }), /package changed before the review was recorded/);
});

test('a saved disposition does not apply to a later package or contract revision', async () => {
  const value = await fixture();
  const record = await review.createDisposition(baseInput(value));
  const revised = structuredClone(value.pkg);
  revised.contracts[0].version += 1;
  revised.contracts[0].contentSha256 = 'c'.repeat(64);
  const revisedDigest = await review.packageDigest(revised);
  assert.equal(review.appliesTo(record, revisedDigest, revised.contracts[0]), false);
  assert.ok(review.validateDisposition(record, { packageSha256: revisedDigest, pkg: revised }).length > 0);
});

test('closed record validation rejects extra fields and forged artifact bindings', async () => {
  const value = await fixture();
  const record = await review.createDisposition(baseInput(value));
  assert.ok(review.validateDisposition({ ...record, serverApproved: true }).some((error) => error.includes('Unexpected property')));
  const forged = { ...record, artifactId: 'artifact:other' };
  assert.ok(review.validateDisposition(forged, { packageSha256: value.packageSha256, pkg: value.pkg }).some((error) => error.includes('project/artifact binding')));
  assert.equal(review.appliesTo(forged, value.packageSha256, value.contract, value.pkg), false);
});
