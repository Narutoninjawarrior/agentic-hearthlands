import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildHearthEmber } from '../../../../../packages/hearth-core/carts/hearth-ember.cart.mjs';
import { inspectCart } from '../../../../../packages/hearth-core/src/wasm4-check.js';
import { ReceiptStore, REVIEW_REQUIRED, CHECKED_NOT_APPROVAL, canonicalJson, integrationExample, runFixtureRegression } from './waterwheel.mjs';

const fixture = resolve(new URL('../../../../../packages/hearth-core/fixtures/bad-carts/bad-magic.wasm', import.meta.url).pathname);

test('integration example creates ordered, linked, replayable tree and explicit fork', () => {
  const store = new ReceiptStore();
  const result = integrationExample({ store });
  assert.equal(result.integrity.ok, true);
  assert.equal(result.fork.parentId, result.root.receiptId);
  assert.equal(result.fork.payload.originalReceiptId, result.root.receiptId);
  assert.deepEqual(store.replayModelOutput(result.model.receiptId, result.output.outputHash), { label: 'replayable', score: 1 });
});

test('missing parent, unknown replay, and tampering are rejected', () => {
  const store = new ReceiptStore();
  assert.throws(() => store.append({ parentId: 'not-a-receipt', kind: 'x' }), /parent receipt not found/);
  const root = store.append({ kind: 'root', payload: { n: 1 } });
  assert.throws(() => store.replayModelOutput(root.receiptId, '0'.repeat(64)), /not found/);
  store.db.exec('DROP TRIGGER wheel_receipts_no_update');
  store.db.prepare('UPDATE wheel_receipts SET payload_json=? WHERE receipt_id=?').run('{"n":2}', root.receiptId);
  const integrity = store.validate();
  assert.equal(integrity.ok, false);
  assert.ok(integrity.findings.some(item => item.code === 'CONTENT_HASH_MISMATCH'));
});

test('canonicalJson is strict, cycle-safe, and lexicographically orders integer-like keys', () => {
  assert.equal(canonicalJson({ '10': 'ten', '2': 'two', a: 1 }), '{"10":"ten","2":"two","a":1}');
  assert.throws(() => canonicalJson(undefined), /only JSON data/);
  assert.throws(() => canonicalJson(NaN), /finite/);
  assert.throws(() => canonicalJson(Infinity), /finite/);
  assert.throws(() => canonicalJson('\ud800'), /lone surrogates/);
  assert.throws(() => canonicalJson({ value: undefined }), /only JSON data/);
  const cycle = {}; cycle.self = cycle;
  assert.throws(() => canonicalJson(cycle), /cyclic/);
});

test('receipt, output, and regression rows are append-only', async () => {
  const store = new ReceiptStore();
  const root = store.append({ kind: 'root' });
  const output = store.recordModelOutput(root.receiptId, { stable: true });
  assert.throws(() => store.db.prepare('UPDATE wheel_receipts SET kind=? WHERE receipt_id=?').run('changed', root.receiptId), /append-only/);
  assert.throws(() => store.db.prepare('DELETE FROM wheel_receipts WHERE receipt_id=?').run(root.receiptId), /append-only/);
  assert.throws(() => store.db.prepare('UPDATE wheel_outputs SET output_json=? WHERE receipt_id=? AND output_hash=?').run('{}', root.receiptId, output.outputHash), /append-only/);
  assert.throws(() => store.db.prepare('DELETE FROM wheel_outputs WHERE receipt_id=? AND output_hash=?').run(root.receiptId, output.outputHash), /append-only/);
  await runFixtureRegression({ store, artifact: new Uint8Array(await readFile(fixture)), fixturePath: fixture, fixtureName: 'append-only-fixture', pipeline: 'test', checker: inspectCart });
  assert.throws(() => store.db.prepare('UPDATE wheel_regressions SET pipeline=?').run('changed'), /append-only/);
  assert.throws(() => store.db.prepare('DELETE FROM wheel_regressions').run(), /append-only/);
});

test('replay rejects tampered output after its trigger is explicitly dropped', () => {
  const store = new ReceiptStore();
  const root = store.append({ kind: 'root' });
  const output = store.recordModelOutput(root.receiptId, { stable: true });
  store.db.exec('DROP TRIGGER wheel_outputs_no_update');
  store.db.prepare('UPDATE wheel_outputs SET output_json=? WHERE receipt_id=? AND output_hash=?').run('{"stable":false}', root.receiptId, output.outputHash);
  assert.throws(() => store.replayModelOutput(root.receiptId, output.outputHash), /hash mismatch/);
});

test('failed regression insertion rolls back its receipt and regression row', async () => {
  const store = new ReceiptStore();
  store.db.exec("CREATE TRIGGER fail_regression_insert BEFORE INSERT ON wheel_regressions BEGIN SELECT RAISE(ABORT, 'forced regression failure'); END;");
  const bytes = new Uint8Array(await readFile(fixture));
  await assert.rejects(() => runFixtureRegression({ store, artifact: bytes, fixturePath: fixture, fixtureName: 'forced-rollback', pipeline: 'test', checker: inspectCart }), /forced regression failure/);
  assert.equal(store.db.prepare("SELECT COUNT(*) AS count FROM wheel_receipts WHERE kind='fixture-regression'").get().count, 0);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS count FROM wheel_regressions').get().count, 0);
});

test('regression pass is checked-not-approval and idempotent', async () => {
  const store = new ReceiptStore();
  const bytes = new Uint8Array(await readFile(fixture));
  let calls = 0;
  const checker = input => { calls++; return inspectCart(input); };
  const first = await runFixtureRegression({ store, artifact: bytes, fixturePath: fixture, fixtureName: 'bad-magic.wasm', pipeline: 'wasm4-parse', toolchain: 'test-toolchain', checker });
  const second = await runFixtureRegression({ store, artifact: bytes, fixturePath: fixture, fixtureName: 'bad-magic.wasm', pipeline: 'wasm4-parse', toolchain: 'test-toolchain', checker });
  assert.equal(first.status, CHECKED_NOT_APPROVAL);
  assert.equal(first.pass, true);
  assert.equal(first.halted, false);
  assert.equal(second.idempotent, true);
  assert.equal(calls, 2);
});

test('regression mismatch halts and emits a review packet without advancing baseline', async () => {
  const store = new ReceiptStore();
  const result = await runFixtureRegression({ store, artifact: buildHearthEmber(), fixturePath: fixture, fixtureName: 'bad-magic.wasm', pipeline: 'wasm4-parse', toolchain: 'test-toolchain' });
  assert.equal(result.status, REVIEW_REQUIRED);
  assert.equal(result.halted, true);
  assert.equal(result.reviewPacket.baselineAutoAdvanced, false);
  assert.equal(result.reviewPacket.approval, 'NOT_GRANTED');
  assert.deepEqual(result.reviewPacket.diff.actual, result.actual);
  assert.deepEqual(result.reviewPacket.diff.expected, result.expected);
});

test('caller-supplied SQLite database is honored', () => {
  const first = new ReceiptStore();
  const root = first.append({ kind: 'root' });
  const second = new ReceiptStore(first.db);
  assert.equal(second.get(root.receiptId).receiptId, root.receiptId);
});
