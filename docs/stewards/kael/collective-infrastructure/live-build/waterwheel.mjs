import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { inspectCart } from '../../../../../packages/hearth-core/src/wasm4-check.js';

export const WATERWHEEL_VERSION = '0.1.0-local';
export const CHECKED_NOT_APPROVAL = 'CHECKED_NOT_APPROVAL';
export const REVIEW_REQUIRED = 'REVIEW_REQUIRED';

const textEncoder = new TextEncoder();
const hex = value => Buffer.from(value).toString('hex');

export function canonicalJson(value) {
  const active = new WeakSet();
  const serialize = input => {
    if (input === null) return 'null';
    if (typeof input === 'string') {
      if ([...input].some(character => {
        const code = character.codePointAt(0);
        return code >= 0xd800 && code <= 0xdfff;
      })) throw new TypeError('JSON strings must not contain lone surrogates');
      return JSON.stringify(input);
    }
    if (typeof input === 'boolean') return input ? 'true' : 'false';
    if (typeof input === 'number') {
      if (!Number.isFinite(input)) throw new TypeError('JSON numbers must be finite');
      return JSON.stringify(input);
    }
    if (typeof input !== 'object') throw new TypeError('value must contain only JSON data');
    if (active.has(input)) throw new TypeError('cyclic JSON value is not supported');
    active.add(input);
    try {
      if (Array.isArray(input)) {
        const items = [];
        for (let index = 0; index < input.length; index++) {
          if (!Object.hasOwn(input, index)) throw new TypeError('sparse arrays are not valid JSON data');
          items.push(serialize(input[index]));
        }
        return `[${items.join(',')}]`;
      }
      const prototype = Object.getPrototypeOf(input);
      if (prototype !== Object.prototype && prototype !== null) throw new TypeError('value must contain only JSON objects');
      return `{${Object.keys(input).sort().map(key => `${serialize(key)}:${serialize(input[key])}`).join(',')}}`;
    } finally {
      active.delete(input);
    }
  };
  return serialize(value);
}

export function sha256(value) {
  const bytes = typeof value === 'string' ? textEncoder.encode(value) : value instanceof Uint8Array ? value : new Uint8Array(value);
  return createHash('sha256').update(bytes).digest('hex');
}

function assertHash(value, field = 'hash') {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) throw new TypeError(`${field} must be a lowercase SHA-256 hex digest`);
}
function clone(value) { return JSON.parse(canonicalJson(value)); }
function asBytes(value) { return value instanceof Uint8Array ? value : new Uint8Array(value); }

export class ReceiptStore {
  constructor(db = new DatabaseSync(':memory:')) {
    this.db = db;
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS wheel_receipts (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        receipt_id TEXT NOT NULL UNIQUE,
        parent_id TEXT REFERENCES wheel_receipts(receipt_id),
        kind TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        content_hash TEXT NOT NULL UNIQUE
      );
      CREATE TABLE IF NOT EXISTS wheel_outputs (
        receipt_id TEXT NOT NULL REFERENCES wheel_receipts(receipt_id),
        output_hash TEXT NOT NULL,
        output_json TEXT NOT NULL,
        PRIMARY KEY (receipt_id, output_hash)
      );
      CREATE TABLE IF NOT EXISTS wheel_regressions (
        regression_key TEXT PRIMARY KEY,
        artifact_hash TEXT NOT NULL,
        pipeline TEXT NOT NULL,
        fixture_hash TEXT NOT NULL,
        toolchain TEXT NOT NULL,
        result_json TEXT NOT NULL,
        review_packet_json TEXT
      );
      CREATE TRIGGER IF NOT EXISTS wheel_receipts_no_update
        BEFORE UPDATE ON wheel_receipts BEGIN
        SELECT RAISE(ABORT, 'wheel_receipts is append-only');
      END;
      CREATE TRIGGER IF NOT EXISTS wheel_receipts_no_delete
        BEFORE DELETE ON wheel_receipts BEGIN
        SELECT RAISE(ABORT, 'wheel_receipts is append-only');
      END;
      CREATE TRIGGER IF NOT EXISTS wheel_outputs_no_update
        BEFORE UPDATE ON wheel_outputs BEGIN
        SELECT RAISE(ABORT, 'wheel_outputs is append-only');
      END;
      CREATE TRIGGER IF NOT EXISTS wheel_outputs_no_delete
        BEFORE DELETE ON wheel_outputs BEGIN
        SELECT RAISE(ABORT, 'wheel_outputs is append-only');
      END;
      CREATE TRIGGER IF NOT EXISTS wheel_regressions_no_update
        BEFORE UPDATE ON wheel_regressions BEGIN
        SELECT RAISE(ABORT, 'wheel_regressions is append-only');
      END;
      CREATE TRIGGER IF NOT EXISTS wheel_regressions_no_delete
        BEFORE DELETE ON wheel_regressions BEGIN
        SELECT RAISE(ABORT, 'wheel_regressions is append-only');
      END;
    `);
    this._savepointCounter = 0;
  }

  withTransaction(work) {
    const nested = this.db.isTransaction;
    const savepoint = `waterwheel_${++this._savepointCounter}`;
    if (nested) this.db.exec(`SAVEPOINT ${savepoint}`);
    else this.db.exec('BEGIN');
    try {
      const result = work();
      if (nested) this.db.exec(`RELEASE SAVEPOINT ${savepoint}`);
      else this.db.exec('COMMIT');
      return result;
    } catch (error) {
      try {
        if (nested) {
          this.db.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
          this.db.exec(`RELEASE SAVEPOINT ${savepoint}`);
        } else this.db.exec('ROLLBACK');
      } catch { /* preserve the original failure */ }
      throw error;
    }
  }

  append({ parentId = null, kind, payload = {} }) {
    if (typeof kind !== 'string' || !kind) throw new TypeError('kind is required');
    if (parentId !== null && !this.get(parentId)) throw new Error(`parent receipt not found: ${parentId}`);
    const normalized = clone(payload);
    const contentHash = sha256(canonicalJson({ parentId, kind, payload: normalized }));
    const receiptId = sha256(canonicalJson({ contentHash, waterwheel: WATERWHEEL_VERSION }));
    this.db.prepare('INSERT INTO wheel_receipts (receipt_id,parent_id,kind,payload_json,content_hash) VALUES (?,?,?,?,?)')
      .run(receiptId, parentId, kind, canonicalJson(normalized), contentHash);
    return this.get(receiptId);
  }

  fork(originalId, { kind = 'fork', payload = {} } = {}) {
    const original = this.get(originalId);
    if (!original) throw new Error(`original receipt not found: ${originalId}`);
    const forkPayload = { originalReceiptId: originalId, original: original.payload, ...clone(payload) };
    const contentHash = sha256(canonicalJson({ parentId: originalId, kind, payload: forkPayload }));
    const receiptId = sha256(canonicalJson({ contentHash, waterwheel: WATERWHEEL_VERSION }));
    return this.get(receiptId) ?? this.append({ parentId: originalId, kind, payload: forkPayload });
  }

  list({ roomSlug } = {}) {
    const rows = this.db.prepare('SELECT seq,receipt_id,parent_id,kind,payload_json,content_hash FROM wheel_receipts ORDER BY seq ASC').all();
    return rows.map(row => ({ seq: row.seq, receiptId: row.receipt_id, parentId: row.parent_id, kind: row.kind, payload: JSON.parse(row.payload_json), contentHash: row.content_hash }))
      .filter(receipt => roomSlug === undefined || receipt.payload?.roomSlug === roomSlug);
  }

  recordModelOutput(receiptId, output) {
    if (!this.get(receiptId)) throw new Error(`receipt not found: ${receiptId}`);
    const outputJson = canonicalJson(output);
    const outputHash = sha256(outputJson);
    this.db.prepare('INSERT OR IGNORE INTO wheel_outputs (receipt_id,output_hash,output_json) VALUES (?,?,?)').run(receiptId, outputHash, outputJson);
    return { receiptId, outputHash, output: clone(output) };
  }

  replayModelOutput(receiptId, outputHash) {
    assertHash(outputHash, 'outputHash');
    const row = this.db.prepare('SELECT output_json FROM wheel_outputs WHERE receipt_id=? AND output_hash=?').get(receiptId, outputHash);
    if (!row) throw new Error(`recorded model output not found: ${receiptId}/${outputHash}`);
    let output;
    try { output = JSON.parse(row.output_json); } catch { throw new Error(`recorded model output is malformed: ${receiptId}/${outputHash}`); }
    let recomputed;
    try { recomputed = sha256(canonicalJson(output)); } catch { throw new Error(`recorded model output is invalid: ${receiptId}/${outputHash}`); }
    if (recomputed !== outputHash) throw new Error(`recorded model output hash mismatch: ${receiptId}/${outputHash}`);
    return output;
  }

  get(receiptId) {
    const row = this.db.prepare('SELECT seq,receipt_id,parent_id,kind,payload_json,content_hash FROM wheel_receipts WHERE receipt_id=?').get(receiptId);
    if (!row) return null;
    return { seq: row.seq, receiptId: row.receipt_id, parentId: row.parent_id, kind: row.kind, payload: JSON.parse(row.payload_json), contentHash: row.content_hash };
  }

  validate() {
    const rows = this.db.prepare('SELECT seq,receipt_id,parent_id,kind,payload_json,content_hash FROM wheel_receipts ORDER BY seq ASC').all();
    const findings = [];
    let previousSeq = 0;
    for (const row of rows) {
      if (row.seq <= previousSeq) findings.push({ code: 'ORDER_VIOLATION', receiptId: row.receipt_id });
      previousSeq = row.seq;
      if (row.parent_id !== null) {
        const parent = rows.find(candidate => candidate.receipt_id === row.parent_id);
        if (!parent) findings.push({ code: 'MISSING_PARENT', receiptId: row.receipt_id, parentId: row.parent_id });
        else if (parent.seq >= row.seq) findings.push({ code: 'PARENT_ORDER_VIOLATION', receiptId: row.receipt_id, parentId: row.parent_id });
      }
      const expected = sha256(canonicalJson({ parentId: row.parent_id, kind: row.kind, payload: JSON.parse(row.payload_json) }));
      if (expected !== row.content_hash) findings.push({ code: 'CONTENT_HASH_MISMATCH', receiptId: row.receipt_id });
      const expectedId = sha256(canonicalJson({ contentHash: row.content_hash, waterwheel: WATERWHEEL_VERSION }));
      if (expectedId !== row.receipt_id) findings.push({ code: 'RECEIPT_ID_MISMATCH', receiptId: row.receipt_id });
    }
    return { ok: findings.length === 0, findings, count: rows.length };
  }
}

export async function runFixtureRegression({ store, artifact, fixturePath, fixtureName, pipeline, toolchain = 'UNSPECIFIED', checker = inspectCart }) {
  if (!(store instanceof ReceiptStore)) throw new TypeError('store must be a ReceiptStore');
  if (typeof pipeline !== 'string' || !pipeline) throw new TypeError('pipeline is required');
  if (typeof fixturePath !== 'string' || !fixturePath) throw new TypeError('fixturePath is required');
  if (typeof fixtureName !== 'string' || !fixtureName) throw new TypeError('fixtureName is required');
  if (typeof checker !== 'function') throw new TypeError('checker must be a function; no arbitrary command execution is performed');
  const artifactBytes = asBytes(artifact);
  const fixtureBytes = new Uint8Array(await readFile(fixturePath));
  const artifactHash = sha256(artifactBytes);
  const fixtureHash = sha256(fixtureBytes);
  const regressionKey = sha256(canonicalJson({ artifactHash, pipeline, fixtureName, fixtureHash, toolchain }));
  const prior = store.db.prepare('SELECT result_json,review_packet_json FROM wheel_regressions WHERE regression_key=?').get(regressionKey);
  if (prior) return { ...JSON.parse(prior.result_json), idempotent: true, reviewPacket: prior.review_packet_json ? JSON.parse(prior.review_packet_json) : null };

  const actual = checker(artifactBytes);
  const expected = checker(fixtureBytes);
  const actualSummary = { result: actual.result, findings: actual.findings };
  const expectedSummary = { result: expected.result, findings: expected.findings };
  const pass = canonicalJson(actualSummary) === canonicalJson(expectedSummary);
  const result = { regressionKey, artifactHash, fixtureHash, fixtureName, pipeline, toolchain, status: pass ? CHECKED_NOT_APPROVAL : REVIEW_REQUIRED, halted: !pass, pass, actual: actualSummary, expected: expectedSummary };
  const reviewPacket = pass ? null : { type: 'WATERWHEEL_REVIEW_PACKET', regressionKey, halted: true, diagnosis: 'Artifact checker output differs from the pinned fixture output.', diff: { actual: actualSummary, expected: expectedSummary }, baselineAutoAdvanced: false, approval: 'NOT_GRANTED' };
  const persisted = store.withTransaction(() => {
    const existing = store.db.prepare('SELECT result_json,review_packet_json FROM wheel_regressions WHERE regression_key=?').get(regressionKey);
    if (existing) return { ...JSON.parse(existing.result_json), idempotent: true, reviewPacket: existing.review_packet_json ? JSON.parse(existing.review_packet_json) : null };
    const receipt = store.append({ kind: 'fixture-regression', payload: { ...result, reviewPacket } });
    const value = { ...result, receiptId: receipt.receiptId };
    store.db.prepare('INSERT INTO wheel_regressions (regression_key,artifact_hash,pipeline,fixture_hash,toolchain,result_json,review_packet_json) VALUES (?,?,?,?,?,?,?)')
      .run(regressionKey, artifactHash, pipeline, fixtureHash, toolchain, canonicalJson(value), reviewPacket ? canonicalJson(reviewPacket) : null);
    return { ...value, idempotent: false, reviewPacket };
  });
  return persisted;
}

export function integrationExample({ store = new ReceiptStore() } = {}) {
  const root = store.append({ kind: 'artifact-observed', payload: { artifact: 'example.wasm', source: 'local-fixture' } });
  const model = store.append({ parentId: root.receiptId, kind: 'model-observation', payload: { model: 'recorded-only', mode: 'replay' } });
  const output = store.recordModelOutput(model.receiptId, { label: 'replayable', score: 1 });
  const fork = store.fork(root.receiptId, { payload: { branch: 'safe-alternative' } });
  return { root, model, output, fork, integrity: store.validate() };
}
