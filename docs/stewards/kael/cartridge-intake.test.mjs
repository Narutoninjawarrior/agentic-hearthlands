import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import './cartridge-intake.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const asFile = (name, bytes) => ({ name, arrayBuffer: async () => Uint8Array.from(bytes).buffer });

test('shared browser intake returns a local parse-only receipt for the known cart', async () => {
  const bytes = await readFile(resolve(root, '../../../packages/hearth-core/carts/out/hearth-ember.wasm'));
  const result = await globalThis.KaelCartridgeIntake.inspect(asFile('hearth-ember.wasm', bytes));
  assert.equal(result.evidenceClass, 'LOCAL_RECEIPT');
  assert.equal(result.mode, 'PARSE_ONLY');
  assert.equal(result.receipt.checkId, 'wasm4-parse');
  assert.equal(result.receipt.result, 'PASS');
  assert.equal(result.receipt.sizeBytes, bytes.length);
  assert.match(result.receipt.receiptId, /^[a-f0-9]{64}$/);
  assert.equal(result.receipt.recorderPrincipal, 'local-workbench-browser-unattributed');
});

test('browser intake reports malformed WASM as a local FAIL receipt and ignores other extensions', async () => {
  const malformed = await globalThis.KaelCartridgeIntake.inspect(asFile('broken.wasm', [0, 1, 2, 3]));
  assert.equal(malformed.evidenceClass, 'LOCAL_RECEIPT');
  assert.equal(malformed.receipt.result, 'FAIL');
  assert.ok(malformed.receipt.findings.length > 0);
  assert.equal(await globalThis.KaelCartridgeIntake.inspect(asFile('notes.txt', [0, 1])), null);
});
