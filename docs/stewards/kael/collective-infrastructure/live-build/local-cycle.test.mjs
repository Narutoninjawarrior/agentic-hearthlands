import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ArtifactStore } from './artifact-store.mjs';
import { ReceiptStore, sha256 } from './waterwheel.mjs';
import { runLocalFixtureCycle } from './local-cycle.mjs';
import { buildHearthEmber } from '../../../../../packages/hearth-core/carts/hearth-ember.cart.mjs';

const fixture = fileURLToPath(new URL('../../../../../packages/hearth-core/fixtures/bad-carts/bad-magic.wasm', import.meta.url));
test('a local artifact revision binds a proposal, parse check and linked receipt; replays are idempotent', async () => {
  const store = new ArtifactStore();
  const wheel = new ReceiptStore(store.db);
  try {
    const bytes = await readFile(fixture);
    const artifact = store.createArtifact({ artifactId: 'fixture:bad-magic', roomSlug: 'local-room', kind: 'evidence', status: 'draft', payload: { wasmBase64: bytes.toString('base64'), wasmSha256: sha256(bytes) } });
    const args = { artifactStore: store, wheel, artifactId: artifact.artifactId, expectedEpoch: artifact.epoch, expectedContentSha256: artifact.contentSha256 };
    const first = await runLocalFixtureCycle(args);
    assert.equal(first.check.status, 'CHECKED_NOT_APPROVAL');
    assert.equal(first.link.parentId, first.check.receiptId);
    assert.equal(first.link.payload.contentSha256, artifact.contentSha256);
    assert.equal(first.proposal.artifactPreconditions[0].sha256, artifact.contentSha256);
    assert.equal(first.approval, 'NOT_GRANTED');
    const second = await runLocalFixtureCycle(args);
    assert.equal(second.check.idempotent, true);
    assert.equal(second.link.receiptId, first.link.receiptId);
    assert.equal(wheel.validate().ok, true);
    await assert.rejects(() => runLocalFixtureCycle({ ...args, expectedEpoch: 999 }), /stale/);
    const bad = store.createArtifact({ artifactId: 'fixture:bad-digest', roomSlug: 'local-room', kind: 'evidence', status: 'draft', payload: { wasmBase64: bytes.toString('base64'), wasmSha256: '0'.repeat(64) } });
    const before = store.db.prepare('SELECT count(*) AS n FROM wheel_receipts').get().n;
    await assert.rejects(() => runLocalFixtureCycle({ ...args, artifactId: bad.artifactId, expectedEpoch: bad.epoch, expectedContentSha256: bad.contentSha256 }), /digest mismatch/);
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM wheel_receipts').get().n, before);
  } finally { store.close(); }
});

test('a parse-summary regression halts with a non-approval review packet bound to the artifact snapshot', async () => {
  const store = new ArtifactStore(); const wheel = new ReceiptStore(store.db);
  try {
    const bytes = Buffer.from(buildHearthEmber());
    const artifact = store.createArtifact({ artifactId: 'fixture:regression', roomSlug: 'local-room', kind: 'evidence', status: 'draft', payload: { wasmBase64: bytes.toString('base64'), wasmSha256: sha256(bytes) } });
    const result = await runLocalFixtureCycle({ artifactStore: store, wheel, artifactId: artifact.artifactId, expectedEpoch: artifact.epoch, expectedContentSha256: artifact.contentSha256 });
    assert.equal(result.check.status, 'REVIEW_REQUIRED');
    assert.equal(result.check.halted, true);
    assert.equal(result.check.reviewPacket.approval, 'NOT_GRANTED');
    assert.equal(result.link.payload.contentSha256, artifact.contentSha256);
    assert.equal(result.independentReview, 'NOT_RUN');
  } finally { store.close(); }
});
