import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  addRecord,
  captureRepoSnapshot,
  claimLease,
  heartbeatLease,
  listPresence,
  openStore,
  releaseLease,
  setPresence,
  validateRecord,
  verifyLedger,
} from './coordinator.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES = path.join(HERE, 'templates');
const load = name => JSON.parse(fs.readFileSync(path.join(TEMPLATES, name), 'utf8'));
const at = value => Date.parse(value);

function fixtureStore() {
  const store = openStore(':memory:');
  const profiles = load('profiles.v1.json');
  for (const profile of profiles) addRecord(store, 'profile', profile, { nowMs: at('2026-12-12T00:00:00.000Z') });
  addRecord(store, 'profile', {
    schemaVersion: 'hearthlands.profile.v1',
    id: 'agent:checker-example',
    label: 'Checker agent (example only)',
    identityKind: 'agent',
    ownerHumanId: 'human:owner-example',
    authState: 'self_attested_local',
    visibility: 'local_only',
    roles: ['checker'],
    createdAt: '2026-12-12T00:00:00.000Z',
    notes: 'Unverified local identity label for tests.',
  }, { nowMs: at('2026-12-12T00:00:00.000Z') });
  addRecord(store, 'work-contract', load('work-contract.v1.json'), { nowMs: at('2026-12-12T00:00:00.000Z') });
  return store;
}

test('all supplied templates validate and the wishlist contains all 20 Muse items', () => {
  const profiles = load('profiles.v1.json');
  assert.equal(profiles.length, 2);
  for (const profile of profiles) assert.deepEqual(validateRecord('profile', profile), []);

  const wishlist = load('wishlist.muse-code.v1.json');
  assert.equal(wishlist.length, 20);
  assert.deepEqual(wishlist.map(item => item.id), Array.from({ length: 20 }, (_, index) => `MUSE-${String(index + 1).padStart(2, '0')}`));
  for (const item of wishlist) assert.deepEqual(validateRecord('wishlist-item', item), []);

  const presence = load('presence.v1.json');
  assert.deepEqual(validateRecord('presence', presence, { nowMs: at('2026-12-12T10:00:00.000Z') }), []);
  assert.deepEqual(validateRecord('work-contract', load('work-contract.v1.json')), []);
  assert.deepEqual(validateRecord('artifact-handoff', load('artifact-handoff.v1.json')), []);
});

test('strict schemas reject unknown keys and agent profiles without a named human owner', () => {
  const profile = load('profiles.v1.json')[1];
  const missingOwner = { ...profile, ownerHumanId: null };
  assert.match(validateRecord('profile', missingOwner).join('\n'), /agent profiles must name a human owner/);
  const extraField = { ...load('profiles.v1.json')[0], authority: 'admin' };
  assert.match(validateRecord('profile', extraField).join('\n'), /unexpected field/);
});

test('work contracts reject traversal, absolute, drive, and backslash paths', () => {
  const contract = load('work-contract.v1.json');
  for (const unsafePath of ['../outside', '/etc/passwd', 'C:/Windows/secrets', 'docs\\..\\secret']) {
    const candidate = { ...contract, allowedPaths: [unsafePath] };
    assert.match(validateRecord('work-contract', candidate).join('\n'), /safe relative POSIX path/);
  }
});

test('artifact handoffs reject unsafe or duplicate paths and unverified authentication claims', () => {
  const handoff = load('artifact-handoff.v1.json');
  assert.match(validateRecord('artifact-handoff', { ...handoff, artifacts: [{ ...handoff.artifacts[0], path: '../outside' }] }).join('\n'), /safe relative POSIX path/);
  assert.match(validateRecord('artifact-handoff', { ...handoff, artifacts: [handoff.artifacts[0], handoff.artifacts[0]] }).join('\n'), /duplicate artifact path/);
  const externalClaim = { ...handoff, review: { state: 'pending', identityAssurance: 'authenticated_external' } };
  assert.match(validateRecord('artifact-handoff', externalClaim).join('\n'), /allowed set/);
});

test('presence is local-only, profile-bound, and expires from the active lane list', () => {
  const store = fixtureStore();
  try {
    const nowMs = at('2026-12-12T10:00:00.000Z');
    const record = {
      schemaVersion: 'hearthlands.presence.v1',
      profileId: 'agent:builder-example',
      laneId: 'local:coordination',
      status: 'working',
      scope: { mode: 'local_only', reference: 'contract:local-coordination-v1' },
      expiresAt: new Date(nowMs + 10_000).toISOString(),
    };
    assert.equal(setPresence(store, record, { nowMs }).evidenceClass, 'self_attested_local');
    assert.equal(setPresence(store, { ...record, laneId: 'local:review', status: 'idle' }, { nowMs }).laneId, 'local:review');
    assert.equal(listPresence(store, { nowMs }).length, 2);
    assert.equal(listPresence(store, { nowMs: nowMs + 10_001 }).length, 0);
    assert.throws(() => setPresence(store, { ...record, scope: { mode: 'public' } }, { nowMs }), /only local_only/);
    assert.throws(() => setPresence(store, { ...record, profileId: 'agent:missing' }, { nowMs }), /unknown local profile/);
  } finally {
    store.db.close();
  }
});

test('claim leases expire, increment fencing tokens, and reject stale heartbeat/release', () => {
  const store = fixtureStore();
  try {
    const nowMs = at('2026-12-12T10:00:00.000Z');
    const first = claimLease(store, 'contract:local-coordination-v1', 'agent:builder-example', 5, { nowMs });
    assert.equal(first.fencingToken, 1);
    assert.equal(first.authority, 'none');
    assert.throws(() => claimLease(store, 'contract:local-coordination-v1', 'agent:checker-example', 5, { nowMs: nowMs + 1 }), /lease busy/);

    const second = claimLease(store, 'contract:local-coordination-v1', 'agent:checker-example', 5, { nowMs: nowMs + 5_001 });
    assert.equal(second.fencingToken, 2);
    assert.throws(() => heartbeatLease(store, first.contractId, first.actorId, first.fencingToken, 5, { nowMs: nowMs + 5_002 }), /stale or mismatched lease/);
    assert.throws(() => releaseLease(store, first.contractId, first.actorId, first.fencingToken, { nowMs: nowMs + 5_002 }), /stale or mismatched lease/);
    assert.equal(heartbeatLease(store, second.contractId, second.actorId, second.fencingToken, 5, { nowMs: nowMs + 5_002 }).fencingToken, 2);
    assert.equal(releaseLease(store, second.contractId, second.actorId, second.fencingToken, { nowMs: nowMs + 5_003 }).authority, 'none');
    assert.equal(verifyLedger(store).valid, true);
  } finally {
    store.db.close();
  }
});

test('hash-linked local event ledger verifies intact rows and detects payload tampering', () => {
  const store = fixtureStore();
  try {
    assert.equal(verifyLedger(store).valid, true);
    store.db.exec('DROP TRIGGER local_events_no_update');
    store.db.prepare('UPDATE local_events SET payload_json = ? WHERE id = 1').run('{}');
    const result = verifyLedger(store);
    assert.equal(result.valid, false);
    assert.match(result.error, /hash mismatch/);
    assert.equal(result.evidenceClass, undefined);
  } finally {
    store.db.close();
  }
});

test('repo stream uses read-only Git metadata and preserves unusual filenames in local-only path detail', t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-coordinator-repo-'));
  const repo = path.join(temp, 'repo');
  fs.mkdirSync(repo);
  const store = openStore(':memory:');
  try {
    execFileSync('git', ['-C', repo, 'init', '-q']);
    execFileSync('git', ['-C', repo, 'config', 'user.name', 'Test Fixture']);
    execFileSync('git', ['-C', repo, 'config', 'user.email', 'fixture@example.invalid']);
    fs.writeFileSync(path.join(repo, 'tracked.txt'), 'committed\n');
    execFileSync('git', ['-C', repo, 'add', 'tracked.txt']);
    execFileSync('git', ['-C', repo, 'commit', '-qm', 'fixture']);
    const unusualName = 'untracked\nname.txt';
    fs.writeFileSync(path.join(repo, unusualName), 'local only\n');

    const snapshot = captureRepoSnapshot(store, repo, { includePaths: true, nowMs: at('2026-12-12T10:00:00.000Z') });
    assert.equal(snapshot.clean, false);
    assert.equal(snapshot.changedPathCount, 1);
    assert.equal(snapshot.untrackedCount, 1);
    assert.deepEqual(snapshot.changedPaths, [unusualName]);
    assert.equal(snapshot.evidenceClass, 'observed_local_git_metadata_only');
    assert.equal(snapshot.executedBuildOrTests, false);
    assert.match(snapshot.observedCommand, /-z$/);
    assert.equal(verifyLedger(store).valid, true);

    const hiddenPaths = captureRepoSnapshot(store, repo, { includePaths: false, nowMs: at('2026-12-12T10:00:01.000Z') });
    assert.equal(hiddenPaths.pathVisibility, 'omitted');
    assert.equal(Object.hasOwn(hiddenPaths, 'changedPaths'), false);
  } finally {
    store.db.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('CLI validates a work contract without running code or granting approval', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-coordinator-cli-'));
  try {
    const cliPath = path.join(HERE, 'coordinator.mjs');
    const dbPath = path.join(temp, 'state.sqlite');
    const contractPath = path.join(TEMPLATES, 'work-contract.v1.json');
    const result = spawnSync(process.execPath, [cliPath, '--db', dbPath, 'verify', 'work-contract', contractPath], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const output = JSON.parse(result.stdout);
    assert.equal(output.valid, true);
    assert.equal(output.codeExecuted, false);
    assert.equal(output.network, false);
    assert.equal(output.approvalGranted, false);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
