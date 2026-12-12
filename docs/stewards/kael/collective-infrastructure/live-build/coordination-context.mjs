// This is an adapter for the existing LOCAL coordination store, not a Relay client.
// Imported labels, contracts, hashes, presence and leases are never authorization.
import { listPresence, verifyLedger, validateRecord } from '../coordinator.mjs';

const allowedId = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/;
const readRows = (db, kind) => db.prepare('SELECT record_json FROM records WHERE kind = ? ORDER BY record_id').all(kind).map(row => JSON.parse(row.record_json));

/** Read one explicitly selected contract and its local context. Performs no writes. */
export function readCoordinationContext(store, contractId, { nowMs = Date.now() } = {}) {
  if (!store?.db || !allowedId.test(contractId ?? '')) throw new TypeError('An explicit local contract ID is required');
  if (!Number.isFinite(nowMs)) throw new TypeError('nowMs must be finite');
  const db = store.db;
  const row = db.prepare('SELECT record_json FROM records WHERE kind = ? AND record_id = ?').get('work-contract', contractId);
  if (!row) throw Object.assign(new Error('Local contract not found'), { code: 'NOT_FOUND' });
  const contract = JSON.parse(row.record_json);
  const errors = validateRecord('work-contract', contract, { nowMs });
  if (errors.length) throw Object.assign(new Error('Stored contract failed validation'), { code: 'INVALID_LOCAL_RECORD', errors });
  const allProfiles = readRows(db, 'profile');
  const wanted = new Set([contract.makerProfileId, contract.checkerProfileId].filter(Boolean));
  for (const profile of allProfiles) if (wanted.has(profile.id) && profile.ownerHumanId) wanted.add(profile.ownerHumanId);
  const profiles = allProfiles.filter(profile => wanted.has(profile.id));
  const presence = listPresence(store, { nowMs }).filter(item => item.scope?.reference === contractId || item.activityRef === contractId);
  const leaseRow = db.prepare('SELECT actor_id, fencing_token, expires_at_ms FROM leases WHERE contract_id = ?').get(contractId);
  const lease = leaseRow && leaseRow.actor_id && leaseRow.expires_at_ms > nowMs
    ? { actorId: leaseRow.actor_id, fencingToken: leaseRow.fencing_token, expiresAt: new Date(leaseRow.expires_at_ms).toISOString(), authority: 'none' } : null;
  const handoffs = readRows(db, 'artifact-handoff').filter(item => item.contractId === contractId);
  const checkpoints = handoffs.flatMap(item => (item.evidence ?? []).map(evidence => ({ handoffId: item.handoffId, ...evidence, verification: 'REPORTED_NOT_INDEPENDENTLY_VERIFIED' })));
  const wishlist = readRows(db, 'wishlist-item');
  const lastRepoRow = db.prepare("SELECT payload_json FROM local_events WHERE event_type = 'repo.snapshot_local' ORDER BY id DESC LIMIT 1").get();
  const repoSnapshot = lastRepoRow ? JSON.parse(lastRepoRow.payload_json) : null;
  const ledger = verifyLedger(store);
  return {
    schema: 'hearth.local-coordination-context/1',
    contract, profiles, presence, lease, handoffs, checkpoints, wishlist, repoSnapshot, ledger,
    boundary: {
      source: 'LOCAL_COORDINATOR_ONLY', relay: 'NOT_CONNECTED', identities: 'SELF_ATTESTED_UNVERIFIED',
      independentReview: 'NOT_RUN', executionAuthority: 'NONE', sharingAuthority: 'NONE',
      ledgerIntegrity: ledger.valid ? 'UNSIGNED_HASH_CHAIN_ONLY' : 'INVALID_LOCAL_CHAIN',
    },
  };
}

/** Validate the checked-in templates with their actual runtime validator, without inserting them. */
export function verifyTemplateSet(templates, { nowMs } = {}) {
  if (!templates || typeof templates !== 'object') throw new TypeError('templates object required');
  const groups = [['profiles', 'profile'], ['wishlist', 'wishlist-item'], ['presence', 'presence'], ['contracts', 'work-contract'], ['handoffs', 'artifact-handoff']];
  const results = [];
  for (const [group, kind] of groups) {
    const values = templates[group];
    if (!Array.isArray(values) || values.length === 0) { results.push({ group, valid: false, errors: ['at least one example required'] }); continue; }
    values.forEach((value, index) => {
      const errors = validateRecord(kind, value, { nowMs });
      results.push({ group, index, valid: errors.length === 0, errors });
    });
  }
  return { valid: results.every(result => result.valid), evidenceClass: 'LOCAL_SCHEMA_CHECK_ONLY', approvalGranted: false, results };
}
