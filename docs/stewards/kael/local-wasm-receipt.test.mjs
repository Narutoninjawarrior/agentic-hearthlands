import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReceipt, sha256 } from '../../../packages/hearth-core/src/wasm4-check.js';
import {
  importLocalWasmReceiptClaim,
  inspectSelectedWasmArtifact,
  validateLocalWasmReceiptEnvelope,
  verifyLocalWasmReceiptEnvelope,
  WASM_RECEIPT_OPTIONS
} from './local-wasm-receipt.mjs';
import flightCheck from './flight-check-core.js';
import plan from './workboard-plan.generated.js';
import './cartridge-intake.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const readBytes = async (relative) => new Uint8Array(await readFile(resolve(root, relative)));
const cart = await readBytes('../../../packages/hearth-core/carts/out/hearth-ember.wasm');
const forbiddenImport = await readBytes('../../../packages/hearth-core/fixtures/bad-carts/forbidden-import.wasm');
const malformed = await readBytes('../../../packages/hearth-core/fixtures/bad-carts/bad-magic.wasm');
const project = { id: 'p:local', evidenceClass: 'USER_LOCAL' };
const makeArtifact = async (bytes = cart, overrides = {}) => ({
  id: 'a:cart', projectId: project.id, fileName: 'hearth-ember.wasm', sourceType: 'local-file', evidenceClass: 'USER_LOCAL_FILE',
  blobId: 'blob:cart', byteSize: bytes.byteLength, sha256: await sha256(bytes), ...overrides
});
const countedBlob = (bytes) => {
  let reads = 0;
  return { blob: { async arrayBuffer() { reads++; return Uint8Array.from(bytes).buffer; } }, reads: () => reads };
};

async function inspect(bytes = cart, artifactOverrides = {}) {
  const artifact = await makeArtifact(bytes, artifactOverrides);
  const tracked = countedBlob(bytes);
  const result = await inspectSelectedWasmArtifact({ projectId: project.id, project, artifact, blob: tracked.blob });
  return { artifact, result, reads: tracked.reads() };
}

test('positive cart receipt is PARSE_ONLY, bound to exact bytes, and snapshots the blob once', async () => {
  const { artifact, result, reads } = await inspect();
  assert.equal(reads, 1);
  assert.equal(result.state, 'PARSE_ONLY_PASS');
  assert.equal(result.evidenceClass, 'OBSERVED_LOCAL');
  assert.equal(result.byteIntegrity, 'MATCH');
  assert.equal(result.receipt.sizeBytes, cart.byteLength);
  assert.equal(result.receipt.artifactSha256, await sha256(cart));
  assert.equal(result.receipt.checkId, 'wasm4-parse');
  assert.equal(result.envelope.projectId, project.id);
  assert.equal(result.envelope.artifactId, artifact.id);
  assert.equal(result.envelope.outcome, 'PARSE_ONLY_PASS');
  assert.deepEqual(validateLocalWasmReceiptEnvelope(result.envelope), []);
  assert.deepEqual(await verifyLocalWasmReceiptEnvelope(result.envelope, project.id, artifact.id, cart), { ok: true, expected: result.receipt });
  assert.equal(result.receipt.recorderPrincipal, WASM_RECEIPT_OPTIONS.recorderPrincipal);
});

test('standalone intake and selected-artifact path produce identical canonical receipts', async () => {
  const { result } = await inspect();
  const standalone = await globalThis.KaelCartridgeIntake.inspect({ name: 'hearth-ember.wasm', arrayBuffer: async () => Uint8Array.from(cart).buffer });
  assert.deepEqual(result.receipt, standalone.receipt);
  assert.deepEqual(standalone.receipt, await createReceipt(cart, WASM_RECEIPT_OPTIONS));
});

test('malformed bytes produce a verified PARSE_ONLY_FAIL receipt, not a runtime claim', async () => {
  const { result, reads } = await inspect(malformed);
  assert.equal(reads, 1);
  assert.equal(result.state, 'PARSE_ONLY_FAIL');
  assert.equal(result.receipt.result, 'FAIL');
  assert.ok(result.receipt.findings.length > 0);
  assert.equal(result.envelope.outcome, 'PARSE_ONLY_FAIL');
  assert.equal(result.byteIntegrity, 'MATCH');
});

test('valid WASM with forbidden imports produces a policy-failing parse-only receipt', async () => {
  const { result } = await inspect(forbiddenImport);
  assert.equal(result.state, 'PARSE_ONLY_FAIL');
  assert.ok(result.receipt.findings.some((finding) => finding.code === 'FORBIDDEN_IMPORT'));
  assert.equal(result.receipt.result, 'FAIL');
});

test('saved size and digest bind the selected blob; changed bytes invalidate prior positive receipt', async () => {
  const initial = await inspect();
  const changed = Uint8Array.from([...cart, 0]);
  const artifact = { ...initial.artifact, wasmReceipt: initial.result.envelope };
  const tracked = countedBlob(changed);
  const result = await inspectSelectedWasmArtifact({ projectId: project.id, project, artifact, blob: tracked.blob });
  assert.equal(tracked.reads(), 1);
  assert.equal(result.state, 'GAP');
  assert.equal(result.byteIntegrity, 'MISMATCH');
  assert.equal(result.priorEnvelopeDisposition, 'NOT_REUSED_BYTES_CHANGED');
  assert.equal(result.envelope, undefined);
});

test('bad saved size or digest never yields a positive receipt', async () => {
  const wrongDigest = await inspect(cart, { sha256: 'f'.repeat(64) });
  assert.equal(wrongDigest.result.state, 'GAP');
  assert.equal(wrongDigest.result.byteIntegrity, 'MISMATCH');
  const wrongSize = await inspect(cart, { byteSize: cart.byteLength + 1 });
  assert.equal(wrongSize.result.state, 'GAP');
  assert.equal(wrongSize.result.byteIntegrity, 'MISMATCH');
});

test('stale prior receipt is rejected against changed bytes even when artifact metadata is refreshed', async () => {
  const initial = await inspect();
  const refreshedBytes = malformed;
  const artifact = await makeArtifact(refreshedBytes, { wasmReceipt: initial.result.envelope });
  const tracked = countedBlob(refreshedBytes);
  const result = await inspectSelectedWasmArtifact({ projectId: project.id, project, artifact, blob: tracked.blob });
  assert.equal(tracked.reads(), 1);
  assert.equal(result.byteIntegrity, 'MATCH');
  assert.equal(result.state, 'PARSE_ONLY_FAIL');
  assert.equal(result.priorEnvelopeDisposition, 'PRIOR_CLAIM_REJECTED:RECEIPT_MISMATCH');
  assert.notEqual(result.receipt.receiptId, initial.result.receipt.receiptId);
});

test('wrong project or artifact association is rejected before receipt verification', async () => {
  const { artifact, result } = await inspect();
  assert.equal((await verifyLocalWasmReceiptEnvelope(result.envelope, 'p:other', artifact.id, cart)).reason, 'WRONG_ASSOCIATION');
  assert.equal((await verifyLocalWasmReceiptEnvelope(result.envelope, project.id, 'a:other', cart)).reason, 'WRONG_ASSOCIATION');
  const crossProjectArtifact = { ...artifact, projectId: 'p:other', wasmReceipt: result.envelope };
  const crossProject = await inspectSelectedWasmArtifact({ projectId: project.id, project, artifact: crossProjectArtifact, blob: new Blob([cart]) });
  assert.equal(crossProject.state, 'GAP');
});

test('demo projects and demo artifacts cannot produce receipts', async () => {
  const artifact = await makeArtifact();
  const demoProject = { ...project, evidenceClass: 'ILLUSTRATIVE_DEMO' };
  const result = await inspectSelectedWasmArtifact({ projectId: demoProject.id, project: demoProject, artifact, blob: new Blob([cart]) });
  assert.equal(result.state, 'GAP');
  const demoArtifact = { ...artifact, evidenceClass: 'ILLUSTRATIVE_DEMO' };
  const demoArtifactResult = await inspectSelectedWasmArtifact({ projectId: project.id, project, artifact: demoArtifact, blob: new Blob([cart]) });
  assert.equal(demoArtifactResult.state, 'GAP');
});

test('missing bytes keep an imported receipt claim unverified and NOT_RUN', async () => {
  const { artifact, result } = await inspect();
  const importedArtifact = { ...artifact, sourceType: 'imported', evidenceClass: 'IMPORTED_UNVERIFIED', blobId: null, wasmReceipt: importLocalWasmReceiptClaim(result.envelope, project.id, artifact.id) };
  const imported = await inspectSelectedWasmArtifact({ projectId: project.id, project, artifact: importedArtifact, blob: null });
  assert.equal(imported.state, 'NOT_RUN');
  assert.equal(imported.evidenceClass, 'NOT_RUN');
  assert.equal(imported.receiptClaim.evidenceClass, 'IMPORTED_UNVERIFIED');
  assert.equal(imported.priorEnvelopeDisposition, 'UNVERIFIED_CLAIM');
});

test('imported claim is verified only when current matching bytes are available', async () => {
  const { artifact, result } = await inspect();
  const importedArtifact = { ...artifact, sourceType: 'imported', evidenceClass: 'IMPORTED_UNVERIFIED', wasmReceipt: importLocalWasmReceiptClaim(result.envelope, project.id, artifact.id) };
  const tracked = countedBlob(cart);
  const verified = await inspectSelectedWasmArtifact({ projectId: project.id, project, artifact: importedArtifact, blob: tracked.blob });
  assert.equal(tracked.reads(), 1);
  assert.equal(verified.state, 'PARSE_ONLY_PASS');
  assert.equal(verified.priorEnvelopeDisposition, 'IMPORTED_CLAIM_VERIFIED_AGAINST_BYTES');
  assert.equal(verified.envelope.evidenceClass, 'OBSERVED_LOCAL');
});

test('malformed envelope, altered canonical fields, and wrong association fail closed', async () => {
  const { artifact, result } = await inspect();
  assert.ok(validateLocalWasmReceiptEnvelope({ ...result.envelope, unexpected: true }).length);
  assert.equal((await verifyLocalWasmReceiptEnvelope({ ...result.envelope, receipt: { ...result.receipt, checkVersion: '999.0.0' } }, project.id, artifact.id, cart)).reason, 'RECEIPT_MISMATCH');
  assert.equal((await verifyLocalWasmReceiptEnvelope(result.envelope, project.id, artifact.id, null)).reason, 'MISSING_BYTES');
});

test('missing blobs and unavailable Web Crypto remain NOT_RUN', async () => {
  const artifact = await makeArtifact();
  const missing = await inspectSelectedWasmArtifact({ projectId: project.id, project, artifact, blob: null });
  assert.equal(missing.state, 'NOT_RUN');
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  try {
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: undefined });
    const result = await inspectSelectedWasmArtifact({ projectId: project.id, project, artifact, blob: new Blob([cart]) });
    assert.equal(result.state, 'NOT_RUN');
    assert.equal(result.envelope, undefined);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'crypto', descriptor);
    else delete globalThis.crypto;
  }
});

test('Flight-check keeps receipt separate and rejects wrong selected-project/artifact binding', () => {
  const bundle = { projects: [project, { ...project, id: 'p:other' }], artifacts: [{ id: 'a:cart', projectId: project.id, fileName: 'cart.wasm', sourceType: 'local-file', evidenceClass: 'USER_LOCAL_FILE', blobId: 'blob:cart' }] };
  const parseCheck = { projectId: project.id, artifactId: 'a:cart', mode: 'PARSE_ONLY', state: 'PARSE_ONLY_PASS', evidenceClass: 'OBSERVED_LOCAL', byteIntegrity: 'MATCH', detail: 'Local parser passed.' };
  const good = flightCheck.projectFlightCheck(bundle, project.id, {}, { selectedArtifactId: 'a:cart', wasmReceiptCheck: parseCheck });
  assert.equal(good.wasmReceiptCheck.state, 'PARSE_ONLY_PASS');
  assert.equal(good.executionStatus, 'NOT_RUN');
  assert.equal(plan.slices.length, 12);
  assert.ok(plan.slices.every((slice) => slice.implementationStatus === 'NOT_RUN'));
  const wrong = flightCheck.projectFlightCheck(bundle, project.id, {}, { selectedArtifactId: 'a:cart', wasmReceiptCheck: { ...parseCheck, projectId: 'p:other' } });
  assert.equal(wrong.wasmReceiptCheck.state, 'GAP');
  const crossProjectArtifact = flightCheck.projectFlightCheck(bundle, 'p:other', {}, { selectedArtifactId: 'a:cart', wasmReceiptCheck: parseCheck });
  assert.equal(crossProjectArtifact.wasmReceiptCheck.state, 'GAP');
  const noSelection = flightCheck.projectFlightCheck(bundle, project.id);
  assert.equal(noSelection.wasmReceiptCheck.state, 'NOT_RUN');
});

test('versioned receipt envelope round-trips as metadata without embedding file bytes', async () => {
  const { artifact, result } = await inspect();
  const bundle = JSON.parse(await readFile(resolve(root, 'demo-data.json'), 'utf8'));
  const projectId = 'demo-sprite-foundry';
  bundle.artifacts.push({
    id: 'test-local-cart', title: 'Local cart', kind: 'code', projectId, summary: 'Test fixture.', sourceType: 'local-file', evidenceClass: 'USER_LOCAL_FILE',
    fileName: 'hearth-ember.wasm', mediaType: 'application/wasm', byteSize: cart.byteLength, sha256: artifact.sha256, tags: [], createdAt: '2026-12-12T00:00:00.000Z', blobId: 'blob:test-cart',
    wasmReceipt: { ...result.envelope, projectId, artifactId: 'test-local-cart' }
  });
  const context = {};
  const source = await readFile(resolve(root, 'bundle-validation.js'), 'utf8');
  const { runInNewContext } = await import('node:vm');
  runInNewContext(source, context);
  assert.equal(context.KaelBundleValidation.validateBundle(bundle).length, 0);
  const indexOnlyExport = JSON.parse(JSON.stringify(bundle));
  assert.equal(indexOnlyExport.attachments.length, 0);
  const roundTrip = JSON.parse(JSON.stringify(indexOnlyExport));
  assert.equal(roundTrip.artifacts.at(-1).wasmReceipt.receipt.receiptId, result.receipt.receiptId);
  const importedClaim = importLocalWasmReceiptClaim(roundTrip.artifacts.at(-1).wasmReceipt, projectId, 'imported-cart');
  assert.equal(importedClaim.evidenceClass, 'IMPORTED_UNVERIFIED');
  assert.equal(importedClaim.artifactId, 'imported-cart');
  const badBinding = JSON.parse(JSON.stringify(bundle));
  badBinding.artifacts.at(-1).wasmReceipt.projectId = 'demo-community-atlas';
  assert.ok(context.KaelBundleValidation.validateBundle(badBinding).some((error) => error.includes('association')));
});
