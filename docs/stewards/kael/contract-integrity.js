(function attachContractIntegrity(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KaelContractIntegrity = Object.freeze(api);
})(typeof globalThis === 'object' ? globalThis : this, function createContractIntegrity() {
  'use strict';

  const CONTENT_FIELDS = Object.freeze(['id', 'projectId', 'title', 'purpose', 'agentTarget', 'scopeIn', 'scopeOut', 'inputs', 'deliverables', 'acceptance', 'checkpoints', 'reviewerTarget', 'stopConditions', 'riskLevel']);
  const normalizeIdentity = (value) => String(value ?? '').trim().toLowerCase().replace(/\s+/g, '');
  const normalize = (value) => Array.isArray(value) ? value.map(normalize) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, normalize(value[key])])) : value;
  const contractContent = (contract) => Object.fromEntries(CONTENT_FIELDS.map((key) => [key, contract?.[key] ?? null]));
  const canonicalContent = (contract) => JSON.stringify(normalize(contractContent(contract)));

  async function contentSha256(contract) {
    if (!globalThis.crypto?.subtle) throw new Error('Web Crypto SHA-256 is unavailable');
    const bytes = new TextEncoder().encode(canonicalContent(contract));
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  const isIndependentTarget = (agentTarget, reviewerTarget) => !!normalizeIdentity(agentTarget) && !!normalizeIdentity(reviewerTarget) && normalizeIdentity(agentTarget) !== normalizeIdentity(reviewerTarget);
  const greenlightMatches = (contract) => contract?.greenlight?.status === 'given_local' && Number.isInteger(contract.version) && contract.greenlight.contractVersion === contract.version && typeof contract.contentSha256 === 'string' && contract.greenlight.contentSha256 === contract.contentSha256;
  const clearedGreenlight = (note) => ({ required: true, status: 'not_given', actor: null, at: null, contractVersion: null, contentSha256: null, note });
  const bindGreenlight = (contract, actor, at) => ({ required: true, status: 'given_local', actor, at, contractVersion: contract.version, contentSha256: contract.contentSha256, note: 'Human confirmed locally for this exact contract version and content hash; no agent was assigned.' });

  async function reviseContract(contract, patch) {
    const candidate = { ...contract, ...patch };
    const previousContent = canonicalContent(contract);
    const nextContent = canonicalContent(candidate);
    if (previousContent === nextContent) return candidate;
    const version = (Number.isInteger(contract.version) && contract.version > 0 ? contract.version : 1) + 1;
    const contentSha256Value = await contentSha256(candidate);
    return {
      ...candidate,
      version,
      contentSha256: contentSha256Value,
      status: 'draft',
      greenlight: clearedGreenlight('Contract content changed; prior local greenlight invalidated.'),
    };
  }

  async function migrateBundle(bundle) {
    if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) throw new Error('Expected a workbench bundle object');
    if (bundle.format !== 'hearthlands-kael-workbench' || ![1, 2].includes(bundle.version)) throw new Error('Unsupported workbench bundle format/version');
    const migrated = JSON.parse(JSON.stringify(bundle));
    const legacy = migrated.version === 1;
    migrated.contracts = Array.isArray(migrated.contracts) ? migrated.contracts : [];
    for (const contract of migrated.contracts) {
      contract.reviewerTarget ??= '';
      contract.stopConditions ??= [];
      if (legacy && (!Number.isInteger(contract.version) || typeof contract.contentSha256 !== 'string')) {
        contract.version = 1;
        contract.contentSha256 = await contentSha256(contract);
        contract.status = 'draft';
        contract.greenlight = clearedGreenlight('Migrated from v1; prior local greenlight was not bound to contract content and has been invalidated.');
      } else {
        if (!Number.isInteger(contract.version) || contract.version < 1) throw new Error(`Invalid contract version: ${contract.id || 'unknown'}`);
        const actual = await contentSha256(contract);
        if (actual !== contract.contentSha256) throw new Error(`Contract content SHA-256 mismatch: ${contract.id || 'unknown'}`);
        if (contract.greenlight?.status === 'given_local' && !greenlightMatches(contract)) {
          contract.status = 'draft';
          contract.greenlight = clearedGreenlight('Contract version or content changed; prior local greenlight invalidated.');
        }
      }
      if (legacy && contract.greenlight?.status === 'given_local') {
        contract.status = 'draft';
        contract.greenlight = clearedGreenlight('Migrated from v1; prior local greenlight was not bound to contract content and has been invalidated.');
      }
      if (contract.greenlight && contract.greenlight.status === 'not_given') {
        contract.greenlight.contractVersion ??= null;
        contract.greenlight.contentSha256 ??= null;
      }
    }
    migrated.version = 2;
    migrated.attachments ??= [];
    return migrated;
  }

  return Object.freeze({ CONTENT_FIELDS, normalizeIdentity, contractContent, canonicalContent, contentSha256, isIndependentTarget, greenlightMatches, bindGreenlight, reviseContract, migrateBundle, clearedGreenlight });
});
