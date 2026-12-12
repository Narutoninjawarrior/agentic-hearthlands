// Trusted, in-process fixture wiring only. This is not an HTTP route or execution authority.
import { fileURLToPath } from 'node:url';
import { buildWasm4Metadata, validateBellows } from './bellows.mjs';
import { WATERWHEEL_VERSION, canonicalJson, sha256, runFixtureRegression } from './waterwheel.mjs';

const BAD_MAGIC = fileURLToPath(new URL('../../../../../packages/hearth-core/fixtures/bad-carts/bad-magic.wasm', import.meta.url));
const CAPABILITY = 'proposal:describe-wasm4';

/** A sample connected data flow. It records no approval and calls no model or external agent. */
export async function runLocalFixtureCycle({ artifactStore, wheel, artifactId, expectedEpoch, expectedContentSha256, coordinationContext = null }) {
  const artifact = artifactStore.getArtifact(artifactId);
  if (!artifact) throw new Error('artifact not found');
  if (artifact.epoch !== expectedEpoch || artifact.contentSha256 !== expectedContentSha256) throw Object.assign(new Error('artifact revision is stale'), { code: 'CONFLICT_409' });
  const source = artifact.payload?.wasmBase64;
  if (typeof source !== 'string' || source.length > 100000 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(source)) throw new Error('artifact payload must contain bounded canonical base64 WASM bytes');
  const bytes = Buffer.from(source, 'base64');
  if (bytes.toString('base64') !== source || bytes.length > 65536 || sha256(bytes) !== artifact.payload?.wasmSha256) throw new Error('artifact bytes or declared digest mismatch');
  if (coordinationContext && coordinationContext.boundary?.source !== 'LOCAL_COORDINATOR_ONLY') throw new Error('invalid local coordination context');
  const proposal = buildWasm4Metadata({
    proposalId: 'proposal:local-wasm-metadata', intentId: 'intent:local-fixture-check', title: 'Local fixture comparison',
    palette: ['#000000', '#ffffff'],
    artifactPreconditions: [{ artifactId, sha256: artifact.contentSha256 }],
    capabilities: [CAPABILITY],
  });
  const errors = validateBellows(proposal, { grantedCapabilities: [CAPABILITY] });
  if (errors.length) throw new Error(`invalid inert proposal: ${errors.join('; ')}`);
  const again = artifactStore.getArtifact(artifactId);
  if (!again || again.epoch !== expectedEpoch || again.contentSha256 !== expectedContentSha256) throw Object.assign(new Error('artifact revision changed before check'), { code: 'CONFLICT_409' });
  const check = await runFixtureRegression({ store: wheel, artifact: bytes, fixturePath: BAD_MAGIC, fixtureName: 'bad-magic.wasm', pipeline: 'wasm4-parse-summary-v1', toolchain: 'hearth-core-wasm4-check-1.0.0' });
  const payload = {
    artifactId, epoch: artifact.epoch, contentSha256: artifact.contentSha256, wasmSha256: artifact.payload.wasmSha256,
    regressionKey: check.regressionKey, proposal, coordinationContractId: coordinationContext?.contract?.contractId ?? null,
    interpretation: 'LOCAL_FIXTURE_CHECK_ONLY', approval: 'NOT_GRANTED', independentReview: 'NOT_RUN',
  };
  // Deterministic ID permits reuse of the same link without mutating its prior record.
  const parentId = check.receiptId; const kind = 'artifact-fixture-link';
  const contentHash = sha256(canonicalJson({ parentId, kind, payload }));
  const receiptId = sha256(canonicalJson({ contentHash, waterwheel: WATERWHEEL_VERSION }));
  const link = wheel.get(receiptId) ?? wheel.append({ parentId, kind, payload });
  return { artifact: { artifactId, epoch: artifact.epoch, contentSha256: artifact.contentSha256 }, proposal, check, link, approval: 'NOT_GRANTED', independentReview: 'NOT_RUN', relay: 'NOT_CONNECTED' };
}
