import { createReceipt, verifyReceipt } from '../../../packages/hearth-core/src/wasm4-check.js';

export const LOCAL_WASM_RECEIPT_FORMAT = 'hearthlands-kael-local-wasm4-receipt';
export const LOCAL_WASM_RECEIPT_VERSION = 1;
export const WASM_RECEIPT_OPTIONS = Object.freeze({
  toolkitHead: 'NOT_RECORDED',
  recorderPrincipal: 'local-workbench-browser-unattributed'
});

const shaPattern = /^[a-f0-9]{64}$/;
const allowedEnvelopeKeys = ['format', 'version', 'projectId', 'artifactId', 'evidenceClass', 'mode', 'outcome', 'receipt'];
const allowedReceiptKeys = ['artifactSha256', 'sizeBytes', 'checkId', 'checkVersion', 'result', 'findings', 'logSha256', 'toolkitHead', 'recorderPrincipal', 'receiptId'];
const exactKeys = (value, expected) => value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));

export function validateLocalWasmReceiptEnvelope(envelope) {
  if (!exactKeys(envelope, allowedEnvelopeKeys)) return ['envelope has unexpected or missing fields'];
  if (envelope.format !== LOCAL_WASM_RECEIPT_FORMAT || envelope.version !== LOCAL_WASM_RECEIPT_VERSION) return ['unsupported receipt envelope format/version'];
  if (typeof envelope.projectId !== 'string' || !envelope.projectId || typeof envelope.artifactId !== 'string' || !envelope.artifactId) return ['projectId and artifactId are required'];
  if (!['OBSERVED_LOCAL', 'IMPORTED_UNVERIFIED'].includes(envelope.evidenceClass)) return ['unsupported receipt evidenceClass'];
  if (envelope.mode !== 'PARSE_ONLY') return ['receipt mode must be PARSE_ONLY'];
  const receipt = envelope.receipt;
  if (!exactKeys(receipt, allowedReceiptKeys)) return ['canonical receipt has unexpected or missing fields'];
  if (!shaPattern.test(receipt.artifactSha256) || !shaPattern.test(receipt.logSha256) || !shaPattern.test(receipt.receiptId)) return ['receipt digests must be lowercase SHA-256'];
  if (!Number.isInteger(receipt.sizeBytes) || receipt.sizeBytes < 0 || receipt.sizeBytes > 3 * 1024 * 1024) return ['receipt sizeBytes is outside the Workbench artifact limit'];
  if (receipt.checkId !== 'wasm4-parse' || typeof receipt.checkVersion !== 'string' || !receipt.checkVersion) return ['receipt checker ID/version is invalid'];
  if (!['PASS', 'FAIL'].includes(receipt.result)) return ['receipt result must be PASS or FAIL'];
  if (!Array.isArray(receipt.findings) || receipt.findings.some((item) => !exactKeys(item, ['code', 'detail']) || typeof item.code !== 'string' || typeof item.detail !== 'string')) return ['receipt findings must be code/detail objects'];
  if (typeof receipt.toolkitHead !== 'string' || typeof receipt.recorderPrincipal !== 'string') return ['receipt recorder fields must be strings'];
  const expectedOutcome = receipt.result === 'PASS' ? 'PARSE_ONLY_PASS' : 'PARSE_ONLY_FAIL';
  if (envelope.outcome !== expectedOutcome) return ['receipt outcome does not match canonical result'];
  return [];
}

export async function verifyLocalWasmReceiptEnvelope(envelope, projectId, artifactId, bytes) {
  const shapeErrors = validateLocalWasmReceiptEnvelope(envelope);
  if (shapeErrors.length) return { ok: false, reason: 'INVALID_ENVELOPE', errors: shapeErrors };
  if (envelope.projectId !== projectId || envelope.artifactId !== artifactId) return { ok: false, reason: 'WRONG_ASSOCIATION' };
  if (!(bytes instanceof Uint8Array)) return { ok: false, reason: 'MISSING_BYTES' };
  try {
    const verification = await verifyReceipt(envelope.receipt, bytes, WASM_RECEIPT_OPTIONS);
    return verification.ok ? { ok: true, expected: verification.expected } : { ok: false, reason: 'RECEIPT_MISMATCH', expected: verification.expected };
  } catch (error) {
    return { ok: false, reason: 'VERIFICATION_UNAVAILABLE', detail: String(error?.message || error) };
  }
}

export function importLocalWasmReceiptClaim(envelope, projectId, artifactId) {
  const errors = validateLocalWasmReceiptEnvelope(envelope);
  if (errors.length) throw new Error(errors.join('; '));
  return {
    ...envelope,
    projectId,
    artifactId,
    evidenceClass: 'IMPORTED_UNVERIFIED'
  };
}

export async function inspectSelectedWasmArtifact({ projectId, project, artifact, blob }) {
  const base = {
    projectId: typeof projectId === 'string' ? projectId : null,
    artifactId: artifact?.id ?? null,
    mode: 'PARSE_ONLY',
    evidenceClass: 'NOT_RUN',
    state: 'NOT_RUN',
    byteIntegrity: 'NOT_RUN',
    detail: '',
    receiptClaim: artifact?.wasmReceipt ?? null,
    priorEnvelopeDisposition: artifact?.wasmReceipt ? 'UNVERIFIED_CLAIM' : 'NONE'
  };
  if (!projectId || !project || project.id !== projectId) return { ...base, state: 'GAP', detail: 'Select one explicit project record; no project fallback is used.' };
  if (project.evidenceClass === 'ILLUSTRATIVE_DEMO') return { ...base, state: 'GAP', detail: 'Illustrative demo projects cannot produce a local artifact receipt.' };
  if (!artifact || artifact.projectId !== projectId || artifact.evidenceClass === 'ILLUSTRATIVE_DEMO') return { ...base, state: 'GAP', detail: 'Select one non-demo artifact linked to the selected project.' };
  if (!/\.wasm$/i.test(String(artifact.fileName ?? ''))) return { ...base, state: 'GAP', detail: 'The selected artifact is not a .wasm file.' };
  if (!['local-file', 'imported'].includes(artifact.sourceType)) return { ...base, state: 'GAP', detail: 'The selected artifact is not a browser-local or imported file record.' };
  if (!artifact.blobId || !blob) return { ...base, state: 'NOT_RUN', detail: 'Matching file bytes are not present in this browser; any imported receipt remains unverified.' };
  if (!artifact.sha256 || !shaPattern.test(artifact.sha256)) return { ...base, state: 'NOT_RUN', detail: 'The artifact has no valid saved SHA-256 to bind the current local bytes to its record.' };
  if (!Number.isInteger(artifact.byteSize) || artifact.byteSize < 0) return { ...base, state: 'NOT_RUN', detail: 'The artifact has no valid saved byte size to bind the current local bytes to its record.' };
  if (!globalThis.crypto?.subtle) return { ...base, state: 'NOT_RUN', detail: 'Web Crypto SHA-256 is unavailable; no receipt was created or reused.' };
  if (typeof blob.arrayBuffer !== 'function') return { ...base, state: 'GAP', detail: 'The local blob cannot provide a byte snapshot.' };

  let bytes;
  try {
    // One immutable-by-ownership snapshot is shared by digest, receipt creation, and verification.
    bytes = new Uint8Array(await blob.arrayBuffer());
  } catch (error) {
    return { ...base, state: 'GAP', detail: `Local bytes could not be read: ${String(error?.message || error)}` };
  }

  let receipt;
  try {
    receipt = await createReceipt(bytes, WASM_RECEIPT_OPTIONS);
  } catch (error) {
    return { ...base, state: 'NOT_RUN', detail: `The shared checker could not create a receipt: ${String(error?.message || error)}` };
  }

  if (artifact.byteSize !== bytes.byteLength || artifact.sha256 !== receipt.artifactSha256) {
    return {
      ...base,
      state: 'GAP',
      byteIntegrity: 'MISMATCH',
      detail: `Current local bytes do not match the artifact record (saved ${artifact.byteSize} bytes/${artifact.sha256}; current ${bytes.byteLength} bytes/${receipt.artifactSha256}). No prior positive receipt was reused.`,
      priorEnvelopeDisposition: artifact.wasmReceipt ? 'NOT_REUSED_BYTES_CHANGED' : 'NONE'
    };
  }

  let priorEnvelopeDisposition = 'NONE';
  if (artifact.wasmReceipt) {
    const prior = await verifyLocalWasmReceiptEnvelope(artifact.wasmReceipt, projectId, artifact.id, bytes);
    priorEnvelopeDisposition = prior.ok
      ? (artifact.wasmReceipt.evidenceClass === 'IMPORTED_UNVERIFIED' ? 'IMPORTED_CLAIM_VERIFIED_AGAINST_BYTES' : 'PRIOR_RECEIPT_VERIFIED_AGAINST_BYTES')
      : `PRIOR_CLAIM_REJECTED:${prior.reason}`;
  }

  let verification;
  try {
    verification = await verifyReceipt(receipt, bytes, WASM_RECEIPT_OPTIONS);
  } catch (error) {
    return { ...base, state: 'NOT_RUN', byteIntegrity: 'MATCH', priorEnvelopeDisposition, detail: `Shared receipt verification was unavailable: ${String(error?.message || error)}` };
  }
  if (!verification.ok) return { ...base, state: 'NOT_RUN', byteIntegrity: 'MATCH', priorEnvelopeDisposition, detail: 'The shared receipt verifier rejected its receipt; no positive state was emitted.' };

  const outcome = receipt.result === 'PASS' ? 'PARSE_ONLY_PASS' : 'PARSE_ONLY_FAIL';
  const envelope = {
    format: LOCAL_WASM_RECEIPT_FORMAT,
    version: LOCAL_WASM_RECEIPT_VERSION,
    projectId,
    artifactId: artifact.id,
    evidenceClass: 'OBSERVED_LOCAL',
    mode: 'PARSE_ONLY',
    outcome,
    receipt
  };
  return {
    ...base,
    evidenceClass: 'OBSERVED_LOCAL',
    state: outcome,
    byteIntegrity: 'MATCH',
    detail: receipt.result === 'PASS'
      ? `Exact local bytes matched the saved artifact digest and size, then passed ${receipt.checkId}@${receipt.checkVersion}. Parse only; no instantiation or execution.`
      : `Exact local bytes matched the saved artifact digest and size, then failed ${receipt.checkId}@${receipt.checkVersion}. See the stable findings; no instantiation or execution.`,
    receiptClaim: null,
    priorEnvelopeDisposition,
    envelope,
    receipt
  };
}
