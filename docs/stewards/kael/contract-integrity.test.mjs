import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createRequire } from 'node:module';

globalThis.crypto ??= webcrypto;
const require = createRequire(import.meta.url);
const integrity = require('./contract-integrity.js');

const contract = (overrides = {}) => ({
  id: 'c:local', projectId: 'p:local', title: 'Test contract', purpose: 'Verify local content binding.',
  agentTarget: 'Chosen builder', scopeIn: ['one scoped task'], scopeOut: ['no live integration'],
  inputs: ['selected local files'], deliverables: ['code and tests'], acceptance: ['tests pass'],
  checkpoints: ['record test output'], reviewerTarget: 'Independent reviewer', stopConditions: ['stop on unknown authority'],
  riskLevel: 'low', ...overrides
});
const bundle = (overrides = {}) => ({
  format: 'hearthlands-kael-workbench', version: 1, exportedAt: '2026-12-12T00:00:00.000Z',
  evidenceClass: 'LOCAL_WORKBENCH_EXPORT', projects: [], artifacts: [], contracts: [contract()],
  checkpoints: [], events: [], attachments: [], ...overrides
});

test('v1 bundle migration adds contract version/hash fields and invalidates unbound local greenlights', async () => {
  const old = bundle({ contracts: [contract({
    reviewerTarget: undefined, stopConditions: undefined,
    greenlight: { required: true, status: 'given_local', actor: 'Legacy browser user', at: '2026-12-11T00:00:00.000Z', note: 'Legacy local state.' },
    status: 'greenlit_local'
  })] });
  delete old.contracts[0].reviewerTarget;
  delete old.contracts[0].stopConditions;
  const migrated = await integrity.migrateBundle(old);
  const row = migrated.contracts[0];
  assert.equal(migrated.version, 2);
  assert.equal(row.version, 1);
  assert.equal(row.reviewerTarget, '');
  assert.deepEqual(row.stopConditions, []);
  assert.match(row.contentSha256, /^[a-f0-9]{64}$/);
  assert.equal(row.status, 'draft');
  assert.equal(row.greenlight.status, 'not_given');
  assert.equal(row.greenlight.contractVersion, null);
  assert.equal(row.greenlight.contentSha256, null);
  assert.equal(await integrity.contentSha256(row), row.contentSha256);
});

test('maker/reviewer identity comparison normalizes case and whitespace', () => {
  assert.equal(integrity.isIndependentTarget('  Kael   Builder ', 'kaelbuilder'), false);
  assert.equal(integrity.isIndependentTarget('Kael Builder', 'Muse Reviewer'), true);
  assert.equal(integrity.normalizeIdentity(' A B\tC '), 'abc');
});

test('a content edit creates a new version and invalidates the exact prior greenlight', async () => {
  const draft = contract({ version: 1 });
  draft.contentSha256 = await integrity.contentSha256(draft);
  draft.greenlight = integrity.bindGreenlight(draft, 'Local browser user', '2026-12-12T00:10:00.000Z');
  draft.status = 'greenlit_local';
  assert.equal(integrity.greenlightMatches(draft), true);
  const revised = await integrity.reviseContract(draft, { title: 'Changed scope' });
  assert.equal(revised.version, 2);
  assert.notEqual(revised.contentSha256, draft.contentSha256);
  assert.equal(revised.status, 'draft');
  assert.equal(revised.greenlight.status, 'not_given');
  assert.equal(revised.greenlight.contractVersion, null);
  assert.equal(integrity.greenlightMatches(revised), false);
  assert.equal(draft.greenlight.status, 'given_local');
});

test('v2 migration rejects content changed without a recomputed digest', async () => {
  const current = contract({ version: 1 });
  current.contentSha256 = await integrity.contentSha256(current);
  const currentBundle = bundle({ version: 2, contracts: [current] });
  assert.equal((await integrity.migrateBundle(currentBundle)).version, 2);
  current.title = 'Tampered after hashing';
  await assert.rejects(() => integrity.migrateBundle(currentBundle), /content SHA-256 mismatch/);
});
