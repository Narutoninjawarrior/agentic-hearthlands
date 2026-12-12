#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_VERSION = 1;
const MAX_RECORD_BYTES = 2 * 1024 * 1024;
const SCHEMAS = {
  profile: 'profile.v1.schema.json',
  'wishlist-item': 'wishlist-item.v1.schema.json',
  presence: 'presence.v1.schema.json',
  'work-contract': 'work-contract.v1.schema.json',
  'artifact-handoff': 'artifact-handoff.v1.schema.json',
};
const ID_FIELDS = {
  profile: 'id',
  'wishlist-item': 'id',
  presence: 'profileId',
  'work-contract': 'contractId',
  'artifact-handoff': 'handoffId',
};

function defaultDatabasePath() {
  if (process.env.HEARTHLANDS_STATE_DIR) return path.join(process.env.HEARTHLANDS_STATE_DIR, 'coordination.sqlite');
  if (process.env.XDG_STATE_HOME) return path.join(process.env.XDG_STATE_HOME, 'hearthlands', 'coordination.sqlite');
  if (process.env.LOCALAPPDATA) return path.join(process.env.LOCALAPPDATA, 'Hearthlands', 'coordination.sqlite');
  return path.join(os.homedir(), '.local', 'state', 'hearthlands', 'coordination.sqlite');
}

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function sha256(value) {
  return createHash('sha256').update(typeof value === 'string' ? value : canonicalJson(value)).digest('hex');
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function jsonTypeMatches(value, expected) {
  const types = Array.isArray(expected) ? expected : [expected];
  return types.some(type => {
    if (type === 'null') return value === null;
    if (type === 'object') return isPlainObject(value);
    if (type === 'array') return Array.isArray(value);
    if (type === 'integer') return Number.isInteger(value);
    if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
    if (type === 'string') return typeof value === 'string';
    if (type === 'boolean') return typeof value === 'boolean';
    return false;
  });
}

function validateSchemaNode(value, schema, at = '$', errors = [], depth = 0) {
  if (depth > 24) {
    errors.push(`${at}: maximum nesting depth is 24`);
    return errors;
  }
  if (schema.type && !jsonTypeMatches(value, schema.type)) {
    errors.push(`${at}: expected ${Array.isArray(schema.type) ? schema.type.join('|') : schema.type}`);
    return errors;
  }
  if (Object.hasOwn(schema, 'const') && value !== schema.const) errors.push(`${at}: must equal ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${at}: value is not in the allowed set`);
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${at}: shorter than ${schema.minLength} characters`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${at}: longer than ${schema.maxLength} characters`);
    if (schema.pattern && !(new RegExp(schema.pattern)).test(value)) errors.push(`${at}: does not match required pattern`);
    if (schema.format === 'date-time' && (!Number.isFinite(Date.parse(value)) || !/^\d{4}-\d\d-\d\dT/.test(value))) errors.push(`${at}: expected an ISO date-time`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${at}: below minimum ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${at}: above maximum ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${at}: needs at least ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${at}: exceeds ${schema.maxItems} items`);
    if (schema.uniqueItems) {
      const canonicalItems = value.map(canonicalJson);
      if (new Set(canonicalItems).size !== canonicalItems.length) errors.push(`${at}: items must be unique`);
    }
    if (schema.items) value.forEach((item, index) => validateSchemaNode(item, schema.items, `${at}[${index}]`, errors, depth + 1));
  }
  if (isPlainObject(value)) {
    for (const field of schema.required ?? []) if (!Object.hasOwn(value, field)) errors.push(`${at}.${field}: required field is missing`);
    if (schema.additionalProperties === false && schema.properties) {
      for (const key of Object.keys(value)) if (!Object.hasOwn(schema.properties, key)) errors.push(`${at}.${key}: unexpected field`);
    }
    if (schema.properties) {
      for (const [key, childSchema] of Object.entries(schema.properties)) {
        if (Object.hasOwn(value, key)) validateSchemaNode(value[key], childSchema, `${at}.${key}`, errors, depth + 1);
      }
    }
  }
  return errors;
}

function safeRelativePath(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes('\0')) return false;
  if (path.posix.isAbsolute(value) || path.win32.isAbsolute(value) || value.startsWith('~')) return false;
  const parts = value.split('/');
  return !parts.some(part => part === '..' || part === '.');
}

export function validateRecord(kind, value, { nowMs = Date.now() } = {}) {
  const schemaName = SCHEMAS[kind];
  if (!schemaName) return [`unsupported record kind: ${kind}`];
  const schemaPath = path.join(HERE, 'schemas', schemaName);
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const errors = validateSchemaNode(value, schema);
  if (!isPlainObject(value)) return errors;

  if (kind === 'profile' && value.identityKind === 'agent' && !value.ownerHumanId) {
    errors.push('$.ownerHumanId: agent profiles must name a human owner; this is a claim, not verified identity');
  }
  if (kind === 'profile' && value.identityKind === 'human' && value.ownerHumanId !== null) {
    errors.push('$.ownerHumanId: human profile must use null');
  }
  if (kind === 'presence' && value.scope?.mode !== 'local_only') errors.push('$.scope.mode: only local_only is supported');
  if (kind === 'work-contract') {
    if (value.checkerProfileId && value.checkerProfileId === value.makerProfileId) errors.push('$.checkerProfileId: checker label must differ from maker label; identity is not authenticated');
    for (const [field, entries] of [['allowedPaths', value.allowedPaths], ['forbiddenPaths', value.forbiddenPaths]]) {
      if (Array.isArray(entries)) entries.forEach((entry, index) => {
        if (!safeRelativePath(entry)) errors.push(`$.${field}[${index}]: must be a safe relative POSIX path without traversal`);
      });
    }
  }
  if (kind === 'artifact-handoff' && Array.isArray(value.artifacts)) {
    const paths = new Set();
    value.artifacts.forEach((artifact, index) => {
      if (isPlainObject(artifact) && !safeRelativePath(artifact.path)) errors.push(`$.artifacts[${index}].path: must be a safe relative POSIX path without traversal`);
      if (isPlainObject(artifact) && typeof artifact.path === 'string') {
        if (paths.has(artifact.path)) errors.push(`$.artifacts[${index}].path: duplicate artifact path`);
        paths.add(artifact.path);
      }
    });
  }
  if (kind === 'artifact-handoff' && value.review && value.review.checkerProfileId === value.makerProfileId) {
    errors.push('$.review.checkerProfileId: checker label must differ from maker label; identity is not authenticated');
  }
  if (kind === 'presence') {
    const expires = Date.parse(value.expiresAt);
    const now = Number(nowMs);
    if (Number.isFinite(expires) && expires <= now) errors.push('$.expiresAt: presence has already expired');
    if (Number.isFinite(expires) && expires - now > 24 * 60 * 60 * 1000) errors.push('$.expiresAt: presence may last no more than 24 hours');
  }
  return errors;
}

export function openStore(databasePath = defaultDatabasePath()) {
  if (databasePath !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000; PRAGMA trusted_schema = OFF;');
  if (databasePath !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (version > SCHEMA_VERSION) {
    db.close();
    throw new Error(`database schema ${version} is newer than this CLI supports (${SCHEMA_VERSION})`);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS records (
      kind TEXT NOT NULL,
      record_id TEXT NOT NULL,
      record_json TEXT NOT NULL,
      content_sha256 TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY(kind, record_id)
    );
    CREATE TABLE IF NOT EXISTS presence (
      profile_id TEXT NOT NULL,
      scope_key TEXT NOT NULL,
      record_json TEXT NOT NULL,
      expires_at_ms INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(profile_id, scope_key)
    );
    CREATE TABLE IF NOT EXISTS leases (
      contract_id TEXT PRIMARY KEY,
      actor_id TEXT,
      fencing_token INTEGER NOT NULL,
      expires_at_ms INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS local_events (
      id INTEGER PRIMARY KEY,
      event_type TEXT NOT NULL,
      aggregate_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      previous_hash TEXT NOT NULL,
      event_hash TEXT NOT NULL UNIQUE
    );
    CREATE TRIGGER IF NOT EXISTS local_events_no_update
      BEFORE UPDATE ON local_events BEGIN SELECT RAISE(ABORT, 'local event rows are append-only'); END;
    CREATE TRIGGER IF NOT EXISTS local_events_no_delete
      BEFORE DELETE ON local_events BEGIN SELECT RAISE(ABORT, 'local event rows are append-only'); END;
    PRAGMA user_version = ${SCHEMA_VERSION};
  `);
  return { db, databasePath };
}

function withImmediateTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const value = fn();
    db.exec('COMMIT;');
    return value;
  } catch (error) {
    try { db.exec('ROLLBACK;'); } catch { /* already rolled back */ }
    throw error;
  }
}

function appendEvent(db, eventType, aggregateId, payload, createdAt = new Date().toISOString()) {
  const last = db.prepare('SELECT event_hash FROM local_events ORDER BY id DESC LIMIT 1').get();
  const previousHash = last?.event_hash ?? '';
  const id = db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM local_events').get().next_id;
  const record = { id, previousHash, eventType, aggregateId, createdAt, payload };
  const eventHash = sha256(canonicalJson(record));
  db.prepare(`INSERT INTO local_events
    (id, event_type, aggregate_id, created_at, payload_json, previous_hash, event_hash)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(id, eventType, aggregateId, createdAt, canonicalJson(payload), previousHash, eventHash);
  return { id, eventHash, previousHash };
}

function recordId(kind, value) {
  return value[ID_FIELDS[kind]];
}

function validateOrThrow(kind, value, options) {
  const errors = validateRecord(kind, value, options);
  if (errors.length) throw new Error(`invalid ${kind}: ${errors.join('; ')}`);
}

function insertRecord(db, kind, value, { nowMs = Date.now() } = {}) {
  validateOrThrow(kind, value, { nowMs });
  const id = recordId(kind, value);
  const json = canonicalJson(value);
  const digest = sha256(json);
  const createdAt = new Date(nowMs).toISOString();
  db.prepare('INSERT INTO records(kind, record_id, record_json, content_sha256, created_at) VALUES(?, ?, ?, ?, ?)')
    .run(kind, id, json, digest, createdAt);
  appendEvent(db, `${kind}.added`, id, { contentSha256: digest }, createdAt);
  return { kind, id, contentSha256: digest, createdAt };
}

export function addRecord(store, kind, value, options = {}) {
  const { db } = store;
  return withImmediateTransaction(db, () => insertRecord(db, kind, value, options));
}

function lookupRecord(db, kind, id) {
  const row = db.prepare('SELECT record_json, content_sha256 FROM records WHERE kind = ? AND record_id = ?').get(kind, id);
  return row ? { ...JSON.parse(row.record_json), contentSha256: row.content_sha256 } : null;
}

function assertLocalProfile(db, actorId) {
  const row = db.prepare('SELECT record_json FROM records WHERE kind = ? AND record_id = ?').get('profile', actorId);
  if (!row) throw new Error(`unknown local profile ${actorId}; add a profile record first`);
  return JSON.parse(row.record_json);
}

export function setPresence(store, value, { nowMs = Date.now() } = {}) {
  validateOrThrow('presence', value, { nowMs });
  const { db } = store;
  assertLocalProfile(db, value.profileId);
  const expiresAtMs = Date.parse(value.expiresAt);
  const scopeKey = `${value.scope.reference ?? 'local'}::${value.laneId}`;
  const createdAt = new Date(nowMs).toISOString();
  return withImmediateTransaction(db, () => {
    db.prepare(`INSERT INTO presence(profile_id, scope_key, record_json, expires_at_ms, updated_at)
      VALUES(?, ?, ?, ?, ?)
      ON CONFLICT(profile_id, scope_key) DO UPDATE SET
        record_json = excluded.record_json,
        expires_at_ms = excluded.expires_at_ms,
        updated_at = excluded.updated_at`)
      .run(value.profileId, scopeKey, canonicalJson(value), expiresAtMs, createdAt);
    appendEvent(db, 'presence.set_local', value.profileId, { laneId: value.laneId, status: value.status, scopeKey, expiresAt: value.expiresAt, evidenceClass: 'self_attested_local' }, createdAt);
    return { profileId: value.profileId, laneId: value.laneId, status: value.status, scopeKey, expiresAt: value.expiresAt, evidenceClass: 'self_attested_local' };
  });
}

export function listPresence(store, { nowMs = Date.now() } = {}) {
  return store.db.prepare('SELECT record_json FROM presence WHERE expires_at_ms > ? ORDER BY profile_id, scope_key').all(nowMs).map(row => JSON.parse(row.record_json));
}

function requireActiveContract(db, contractId) {
  const row = db.prepare('SELECT record_json FROM records WHERE kind = ? AND record_id = ?').get('work-contract', contractId);
  if (!row) throw new Error(`unknown work contract ${contractId}`);
  const contract = JSON.parse(row.record_json);
  if (!['open', 'ready', 'in_progress'].includes(contract.state)) throw new Error(`contract state ${contract.state} cannot be claimed`);
  return contract;
}

export function claimLease(store, contractId, actorId, ttlSeconds = 300, { nowMs = Date.now() } = {}) {
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 5 || ttlSeconds > 3600) throw new Error('lease TTL must be an integer from 5 to 3600 seconds');
  const { db } = store;
  requireActiveContract(db, contractId);
  assertLocalProfile(db, actorId);
  return withImmediateTransaction(db, () => {
    const current = db.prepare('SELECT actor_id, fencing_token, expires_at_ms FROM leases WHERE contract_id = ?').get(contractId);
    if (current && current.expires_at_ms > nowMs) throw new Error(`lease busy until ${new Date(current.expires_at_ms).toISOString()}`);
    const fencingToken = (current?.fencing_token ?? 0) + 1;
    const expiresAtMs = nowMs + ttlSeconds * 1000;
    const updatedAt = new Date(nowMs).toISOString();
    db.prepare(`INSERT INTO leases(contract_id, actor_id, fencing_token, expires_at_ms, updated_at)
      VALUES(?, ?, ?, ?, ?)
      ON CONFLICT(contract_id) DO UPDATE SET actor_id = excluded.actor_id,
        fencing_token = excluded.fencing_token, expires_at_ms = excluded.expires_at_ms,
        updated_at = excluded.updated_at`)
      .run(contractId, actorId, fencingToken, expiresAtMs, updatedAt);
    appendEvent(db, 'lease.claimed_local', contractId, { actorId, fencingToken, expiresAt: new Date(expiresAtMs).toISOString(), authority: 'none' }, updatedAt);
    return { contractId, actorId, fencingToken, expiresAt: new Date(expiresAtMs).toISOString(), authority: 'none' };
  });
}

export function heartbeatLease(store, contractId, actorId, fencingToken, ttlSeconds = 300, { nowMs = Date.now() } = {}) {
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 5 || ttlSeconds > 3600) throw new Error('lease TTL must be an integer from 5 to 3600 seconds');
  const { db } = store;
  return withImmediateTransaction(db, () => {
    const current = db.prepare('SELECT actor_id, fencing_token, expires_at_ms FROM leases WHERE contract_id = ?').get(contractId);
    if (!current || current.actor_id !== actorId || current.fencing_token !== fencingToken || current.expires_at_ms <= nowMs) {
      throw new Error('stale or mismatched lease; heartbeat refused');
    }
    const expiresAtMs = nowMs + ttlSeconds * 1000;
    const updatedAt = new Date(nowMs).toISOString();
    db.prepare('UPDATE leases SET expires_at_ms = ?, updated_at = ? WHERE contract_id = ? AND actor_id = ? AND fencing_token = ?')
      .run(expiresAtMs, updatedAt, contractId, actorId, fencingToken);
    appendEvent(db, 'lease.heartbeat_local', contractId, { actorId, fencingToken, expiresAt: new Date(expiresAtMs).toISOString(), authority: 'none' }, updatedAt);
    return { contractId, actorId, fencingToken, expiresAt: new Date(expiresAtMs).toISOString(), authority: 'none' };
  });
}

export function releaseLease(store, contractId, actorId, fencingToken, { nowMs = Date.now() } = {}) {
  const { db } = store;
  return withImmediateTransaction(db, () => {
    const current = db.prepare('SELECT actor_id, fencing_token, expires_at_ms FROM leases WHERE contract_id = ?').get(contractId);
    if (!current || current.actor_id !== actorId || current.fencing_token !== fencingToken || current.expires_at_ms <= nowMs) {
      throw new Error('stale or mismatched lease; release refused');
    }
    const updatedAt = new Date(nowMs).toISOString();
    db.prepare('UPDATE leases SET actor_id = NULL, expires_at_ms = ?, updated_at = ? WHERE contract_id = ? AND fencing_token = ?')
      .run(nowMs, updatedAt, contractId, fencingToken);
    appendEvent(db, 'lease.released_local', contractId, { actorId, fencingToken, authority: 'none' }, updatedAt);
    return { contractId, actorId, fencingToken, releasedAt: updatedAt, authority: 'none' };
  });
}

export function verifyLedger(store) {
  const rows = store.db.prepare('SELECT id, event_type, aggregate_id, created_at, payload_json, previous_hash, event_hash FROM local_events ORDER BY id').all();
  let previousHash = '';
  for (const row of rows) {
    if (row.previous_hash !== previousHash) return { valid: false, checked: row.id, error: `event ${row.id} previous hash mismatch` };
    const payload = JSON.parse(row.payload_json);
    const event = { id: row.id, previousHash, eventType: row.event_type, aggregateId: row.aggregate_id, createdAt: row.created_at, payload };
    const expected = sha256(canonicalJson(event));
    if (row.event_hash !== expected) return { valid: false, checked: row.id, error: `event ${row.id} hash mismatch` };
    previousHash = row.event_hash;
  }
  return { valid: true, checked: rows.length, lastHash: previousHash, evidenceClass: 'local_hash_chain_not_signed' };
}

function runGit(root, args) {
  return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 2 * 1024 * 1024 }).trimEnd();
}

function runGitRaw(root, args) {
  return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 2 * 1024 * 1024 });
}

export function captureRepoSnapshot(store, rootPath = process.cwd(), { includePaths = false, nowMs = Date.now() } = {}) {
  const root = path.resolve(rootPath);
  const top = runGit(root, ['rev-parse', '--show-toplevel']);
  const branch = runGit(top, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const commit = runGit(top, ['rev-parse', 'HEAD']);
  const status = runGitRaw(top, ['status', '--porcelain=v1', '--branch', '--untracked-files=all', '-z']);
  const entries = status.split('\0').filter(Boolean);
  const changeEntries = entries.filter(entry => !entry.startsWith('## '));
  let stagedCount = 0;
  let unstagedCount = 0;
  let untrackedCount = 0;
  const changedPaths = [];
  for (let index = 0; index < changeEntries.length; index += 1) {
    const entry = changeEntries[index];
    const code = entry.slice(0, 2);
    const filePath = entry.slice(3);
    if (code === '??') { untrackedCount += 1; changedPaths.push(filePath); continue; }
    if (code[0] !== ' ' && code[0] !== '?') stagedCount += 1;
    if (code[1] !== ' ' && code[1] !== '?') unstagedCount += 1;
    changedPaths.push(filePath);
    if (/[RC]/.test(code)) index += 1;
  }
  const capturedAt = new Date(nowMs).toISOString();
  const snapshot = {
    schemaVersion: 'hearthlands.repo-snapshot.v1',
    root: top,
    branch,
    commit,
    clean: changeEntries.length === 0,
    changedPathCount: changeEntries.length,
    stagedCount,
    unstagedCount,
    untrackedCount,
    pathVisibility: includePaths ? 'included-local-only' : 'omitted',
    ...(includePaths ? { changedPaths } : {}),
    observedCommand: 'git status --porcelain=v1 --branch --untracked-files=all -z',
    capturedAt,
    evidenceClass: 'observed_local_git_metadata_only',
    executedBuildOrTests: false,
  };
  withImmediateTransaction(store.db, () => {
    appendEvent(store.db, 'repo.snapshot_local', commit, snapshot, capturedAt);
  });
  return snapshot;
}

function readJsonFile(filePath) {
  const absolute = path.resolve(filePath);
  const stat = fs.statSync(absolute);
  if (!stat.isFile() || stat.size > MAX_RECORD_BYTES) throw new Error(`input must be a file no larger than ${MAX_RECORD_BYTES} bytes`);
  return JSON.parse(fs.readFileSync(absolute, 'utf8'));
}

function print(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function listRecords(store, kind) {
  return store.db.prepare('SELECT record_json FROM records WHERE kind = ? ORDER BY record_id').all(kind).map(row => JSON.parse(row.record_json));
}

function parseOptions(argv) {
  const options = { db: defaultDatabasePath(), root: process.cwd(), actor: undefined, fence: undefined, ttl: 300, limit: 40, includePaths: false };
  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--include-paths') { options.includePaths = true; continue; }
    if (['--db', '--root', '--actor', '--fence', '--ttl', '--limit'].includes(arg)) {
      const next = argv[index + 1];
      if (!next) throw new Error(`${arg} requires a value`);
      const key = arg.slice(2);
      options[key] = ['ttl', 'limit', 'fence'].includes(key) ? Number(next) : next;
      index += 1;
    } else positional.push(arg);
  }
  if (!Number.isInteger(options.ttl) || options.ttl < 5 || options.ttl > 3600) throw new Error('--ttl must be 5..3600 seconds');
  if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 200) throw new Error('--limit must be 1..200');
  if (options.fence !== undefined && (!Number.isSafeInteger(options.fence) || options.fence < 1)) throw new Error('--fence must be a positive integer');
  return { options, positional };
}

function usage() {
  return [
    'Hearthlands local coordination kit (Node 22.5+; SQLite is local only)',
    '  node coordinator.mjs [--db FILE] init',
    '  node coordinator.mjs verify <profile|wishlist-item|presence|work-contract|artifact-handoff> FILE',
    '  node coordinator.mjs verify ledger',
    '  node coordinator.mjs profile add FILE | profile list',
    '  node coordinator.mjs wishlist import FILE | wishlist list',
    '  node coordinator.mjs presence set FILE | presence list',
    '  node coordinator.mjs contract add FILE | contract list | contract show ID',
    '  node coordinator.mjs handoff add FILE',
    '  node coordinator.mjs claim CONTRACT_ID --actor PROFILE_ID [--ttl SECONDS]',
    '  node coordinator.mjs heartbeat CONTRACT_ID --actor PROFILE_ID --fence TOKEN [--ttl SECONDS]',
    '  node coordinator.mjs release CONTRACT_ID --actor PROFILE_ID --fence TOKEN',
    '  node coordinator.mjs repo stream [--root REPOSITORY] [--include-paths]',
    '  node coordinator.mjs events tail [--limit N]',
    'Records are local and self-declared. Claims coordinate a local task only; they grant no authorization.',
  ].join('\n');
}

export function main(argv = process.argv.slice(2)) {
  const { options, positional } = parseOptions(argv);
  const [area, action, arg1] = positional;
  if (!area || area === 'help' || area === '--help' || area === '-h') {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }
  const store = openStore(options.db);
  try {
    if (area === 'init') {
      print({ initialized: true, databasePath: options.db, schemaVersion: SCHEMA_VERSION, identity: 'unverified_local', network: false });
      return 0;
    }
    if (area === 'verify') {
      if (action === 'ledger') {
        const result = verifyLedger(store);
        print(result);
        if (!result.valid) return 1;
        return 0;
      }
      if (!SCHEMAS[action] || !arg1) throw new Error('usage: verify <record-kind> FILE or verify ledger');
      const value = readJsonFile(arg1);
      const errors = validateRecord(action, value);
      print({ valid: errors.length === 0, recordKind: action, evidenceClass: 'local_schema_and_semantic_check_only', codeExecuted: false, network: false, approvalGranted: false, errors });
      return errors.length ? 1 : 0;
    }
    if (area === 'profile' && action === 'add' && arg1) {
      print(addRecord(store, 'profile', readJsonFile(arg1)));
      return 0;
    }
    if (area === 'profile' && action === 'list') {
      print(listRecords(store, 'profile').map(profile => ({ id: profile.id, label: profile.label, identityKind: profile.identityKind, authState: profile.authState, visibility: profile.visibility })));
      return 0;
    }
    if (area === 'wishlist' && action === 'import' && arg1) {
      const values = readJsonFile(arg1);
      if (!Array.isArray(values) || values.length > 500) throw new Error('wishlist import expects a JSON array of at most 500 items');
      for (const value of values) validateOrThrow('wishlist-item', value);
      const results = withImmediateTransaction(store.db, () => values.map(value => insertRecord(store.db, 'wishlist-item', value)));
      print({ imported: results.length, records: results });
      return 0;
    }
    if (area === 'wishlist' && action === 'list') {
      print(listRecords(store, 'wishlist-item'));
      return 0;
    }
    if (area === 'presence' && action === 'set' && arg1) {
      print(setPresence(store, readJsonFile(arg1)));
      return 0;
    }
    if (area === 'presence' && action === 'list') {
      print(listPresence(store));
      return 0;
    }
    if (area === 'contract' && action === 'add' && arg1) {
      print(addRecord(store, 'work-contract', readJsonFile(arg1)));
      return 0;
    }
    if (area === 'contract' && action === 'list') {
      print(listRecords(store, 'work-contract').map(contract => ({ contractId: contract.contractId, title: contract.title, state: contract.state, makerProfileId: contract.makerProfileId, checkerProfileId: contract.checkerProfileId })));
      return 0;
    }
    if (area === 'contract' && action === 'show' && arg1) {
      const record = lookupRecord(store.db, 'work-contract', arg1);
      if (!record) throw new Error(`unknown work contract ${arg1}`);
      print(record);
      return 0;
    }
    if (area === 'handoff' && action === 'add' && arg1) {
      print(addRecord(store, 'artifact-handoff', readJsonFile(arg1)));
      return 0;
    }
    if (area === 'claim' && action) {
      if (!options.actor) throw new Error('claim requires --actor PROFILE_ID');
      print(claimLease(store, area === 'claim' ? action : '', options.actor, options.ttl));
      return 0;
    }
    if (area === 'heartbeat' && action) {
      if (!options.actor || !options.fence) throw new Error('heartbeat requires --actor PROFILE_ID and --fence TOKEN');
      print(heartbeatLease(store, action, options.actor, options.fence, options.ttl));
      return 0;
    }
    if (area === 'release' && action) {
      if (!options.actor || !options.fence) throw new Error('release requires --actor PROFILE_ID and --fence TOKEN');
      print(releaseLease(store, action, options.actor, options.fence));
      return 0;
    }
    if (area === 'repo' && action === 'stream') {
      print(captureRepoSnapshot(store, options.root, { includePaths: options.includePaths }));
      return 0;
    }
    if (area === 'events' && action === 'tail') {
      const rows = store.db.prepare('SELECT id, event_type, aggregate_id, created_at, payload_json, previous_hash, event_hash FROM local_events ORDER BY id DESC LIMIT ?').all(options.limit).reverse();
      print(rows.map(row => ({ id: row.id, eventType: row.event_type, aggregateId: row.aggregate_id, createdAt: row.created_at, payload: JSON.parse(row.payload_json), previousHash: row.previous_hash, eventHash: row.event_hash })));
      return 0;
    }
    throw new Error(usage());
  } finally {
    store.db.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.stderr.write(`error: ${error.message}\n`);
    process.exitCode = 1;
  }
}
