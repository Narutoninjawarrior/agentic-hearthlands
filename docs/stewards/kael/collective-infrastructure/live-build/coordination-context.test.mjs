import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { addRecord, claimLease, openStore, setPresence } from '../coordinator.mjs';
import { readCoordinationContext, verifyTemplateSet } from './coordination-context.mjs';

const load = name => JSON.parse(readFileSync(fileURLToPath(new URL(`../templates/${name}`, import.meta.url)), 'utf8'));
const nowMs = Date.parse('2026-12-12T10:00:00Z');
function fixture() {
  const store = openStore(':memory:');
  for (const name of ['profile.human.v1.json', 'profile.agent.v1.json', 'profile.checker.v1.json']) addRecord(store, 'profile', load(name), { nowMs });
  addRecord(store, 'work-contract', load('work-contract.v1.json'), { nowMs });
  addRecord(store, 'artifact-handoff', load('artifact-handoff.v1.json'), { nowMs });
  addRecord(store, 'wishlist-item', load('wishlist.muse-code.v1.json')[0], { nowMs });
  setPresence(store, { ...load('presence.v1.json'), scope: { mode: 'local_only', reference: 'contract:local-coordination-v1' }, expiresAt: new Date(nowMs + 10000).toISOString() }, { nowMs });
  claimLease(store, 'contract:local-coordination-v1', 'agent:builder-example', 5, { nowMs });
  return store;
}

test('explicit selected local contract links relevant presence, owner, lease, handoff and checkpoints without modifying records', () => {
  const store = fixture();
  try {
    const before = store.db.prepare('SELECT COUNT(*) AS n FROM local_events').get().n;
    const out = readCoordinationContext(store, 'contract:local-coordination-v1', { nowMs });
    assert.equal(out.contract.contractId, 'contract:local-coordination-v1');
    assert.equal(out.profiles.length, 3);
    assert.equal(out.presence.length, 1);
    assert.equal(out.lease.fencingToken, 1);
    assert.equal(out.lease.authority, 'none');
    assert.equal(out.handoffs.length, 1);
    assert.equal(out.checkpoints[0].verification, 'REPORTED_NOT_INDEPENDENTLY_VERIFIED');
    assert.equal(out.wishlist.length, 1);
    assert.equal(out.boundary.relay, 'NOT_CONNECTED');
    assert.equal(out.boundary.independentReview, 'NOT_RUN');
    assert.equal(out.ledger.valid, true);
    assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM local_events').get().n, before);
    const expired = readCoordinationContext(store, 'contract:local-coordination-v1', { nowMs: nowMs + 10001 });
    assert.equal(expired.presence.length, 0); assert.equal(expired.lease, null);
    assert.throws(() => readCoordinationContext(store, 'contract:missing'), /not found/);
    assert.throws(() => readCoordinationContext(store, '../bad'), /explicit local contract ID/);
  } finally { store.db.close(); }
});

test('ledger tampering is clearly surfaced and not rebranded as evidence', () => {
  const store = fixture();
  try {
    store.db.exec('DROP TRIGGER local_events_no_update');
    store.db.prepare("UPDATE local_events SET payload_json='{}' WHERE id=1").run();
    const out = readCoordinationContext(store, 'contract:local-coordination-v1', { nowMs });
    assert.equal(out.ledger.valid, false);
    assert.equal(out.boundary.ledgerIntegrity, 'INVALID_LOCAL_CHAIN');
    assert.equal(out.boundary.executionAuthority, 'NONE');
  } finally { store.db.close(); }
});

test('template validator checks every kind, including all wishlist records, without approving', () => {
  const templates = {
    profiles: [load('profile.human.v1.json'), load('profile.agent.v1.json'), load('profile.checker.v1.json')],
    wishlist: load('wishlist.muse-code.v1.json'), presence: [load('presence.v1.json')],
    contracts: [load('work-contract.v1.json')], handoffs: [load('artifact-handoff.v1.json')],
  };
  const result = verifyTemplateSet(templates, { nowMs });
  assert.equal(result.valid, true); assert.equal(result.results.length, 26); assert.equal(result.approvalGranted, false);
  templates.contracts[0].allowedPaths = ['../outside'];
  const bad = verifyTemplateSet(templates, { nowMs });
  assert.equal(bad.valid, false); assert.match(bad.results.find(r => r.group === 'contracts').errors.join(), /safe relative/);
  assert.equal(verifyTemplateSet({}, { nowMs }).valid, false);
});
