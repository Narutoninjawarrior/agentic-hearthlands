(function attachReviewDisposition(root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KaelReviewDisposition = Object.freeze(api);
})(typeof globalThis === 'object' ? globalThis : this, function createReviewDisposition(root) {
  'use strict';

  const FORMAT = 'hearthlands-local-review-disposition';
  const VERSION = 1;
  const ID = /^[A-Za-z0-9._:-]{1,120}$/;
  const SHA256 = /^[a-f0-9]{64}$/;
  const DECISIONS = Object.freeze(['request-changes', 'block', 'greenlight_local']);
  const RECORD_FIELDS = Object.freeze([
    'format', 'version', 'id', 'packageSha256', 'projectId', 'artifactId', 'artifactSha256', 'artifactByteSize',
    'contract', 'decision', 'reviewerIdentity', 'importerSeparationAttested', 'rationale', 'createdAt', 'evidenceClass', 'authority'
  ]);
  const CONTRACT_FIELDS = Object.freeze(['id', 'version', 'contentSha256', 'agentTarget', 'reviewerTarget']);
  const normalizeIdentity = (value) => String(value ?? '').trim().toLowerCase().replace(/\s+/g, '');

  function stableStringify(value) {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new Error('Package contains a non-finite number.');
      return JSON.stringify(value);
    }
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    if (value && typeof value === 'object') {
      const keys = Object.keys(value).sort();
      return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
    }
    throw new Error('Package contains a value that cannot be canonically hashed.');
  }

  async function sha256(text) {
    if (!root.crypto?.subtle) throw new Error('Web Crypto SHA-256 is unavailable.');
    const digest = await root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  async function packageDigest(pkg) {
    const validator = root.KaelHandoffPackage;
    if (typeof validator?.validateHandoff !== 'function') throw new Error('The handoff package validator is unavailable.');
    const errors = validator.validateHandoff(pkg);
    if (errors.length) throw new Error(`Cannot bind review to an invalid package: ${errors[0]}`);
    return sha256(stableStringify(pkg));
  }

  function validateDisposition(record, expected = {}) {
    const errors = [];
    if (!record || typeof record !== 'object' || Array.isArray(record)) return ['Expected a disposition record object.'];
    for (const field of RECORD_FIELDS) if (!Object.hasOwn(record, field)) errors.push(`Missing ${field}.`);
    for (const field of Object.keys(record)) if (!RECORD_FIELDS.includes(field)) errors.push(`Unexpected property ${field}.`);
    if (record.format !== FORMAT || record.version !== VERSION) errors.push('Unsupported disposition format/version.');
    if (typeof record.id !== 'string' || !ID.test(record.id)) errors.push('Invalid disposition ID.');
    if (typeof record.packageSha256 !== 'string' || !SHA256.test(record.packageSha256)) errors.push('Invalid package SHA-256.');
    if (typeof record.projectId !== 'string' || !ID.test(record.projectId)) errors.push('Invalid project ID.');
    if (typeof record.artifactId !== 'string' || !ID.test(record.artifactId)) errors.push('Invalid artifact ID.');
    if (record.artifactSha256 !== null && (typeof record.artifactSha256 !== 'string' || !SHA256.test(record.artifactSha256))) errors.push('Invalid artifact SHA-256.');
    if (!Number.isInteger(record.artifactByteSize) || record.artifactByteSize < 0) errors.push('Invalid artifact byte size.');
    if (!record.contract || typeof record.contract !== 'object' || Array.isArray(record.contract)) errors.push('Expected one contract revision binding.');
    else {
      for (const field of CONTRACT_FIELDS) if (!Object.hasOwn(record.contract, field)) errors.push(`Missing contract.${field}.`);
      for (const field of Object.keys(record.contract)) if (!CONTRACT_FIELDS.includes(field)) errors.push(`Unexpected contract property ${field}.`);
      if (typeof record.contract.id !== 'string' || !ID.test(record.contract.id)) errors.push('Invalid contract ID.');
      if (!Number.isInteger(record.contract.version) || record.contract.version < 1) errors.push('Invalid contract version.');
      if (typeof record.contract.contentSha256 !== 'string' || !SHA256.test(record.contract.contentSha256)) errors.push('Invalid contract content SHA-256.');
      for (const field of ['agentTarget', 'reviewerTarget']) if (typeof record.contract[field] !== 'string' || record.contract[field].length > 120) errors.push(`Invalid contract.${field}.`);
      if (typeof record.contract.agentTarget === 'string' && typeof record.reviewerIdentity === 'string'
        && normalizeIdentity(record.contract.agentTarget) === normalizeIdentity(record.reviewerIdentity)) errors.push('Reviewer identity must differ from the declared agent target.');
      if (typeof record.contract.reviewerTarget === 'string' && !record.contract.reviewerTarget.trim()) errors.push('The contract must name a reviewer target.');
    }
    if (!DECISIONS.includes(record.decision)) errors.push('Unsupported disposition decision.');
    if (typeof record.reviewerIdentity !== 'string' || record.reviewerIdentity.trim().length < 2 || record.reviewerIdentity.length > 120) errors.push('Reviewer identity must contain 2–120 characters.');
    if (record.importerSeparationAttested !== true) errors.push('The reviewer must attest they are not the importer or maker.');
    if (typeof record.rationale !== 'string' || record.rationale.trim().length < 10 || record.rationale.length > 3000) errors.push('Rationale must contain 10–3000 characters.');
    if (typeof record.createdAt !== 'string' || !/^\d{4}-\d\d-\d\dT.+(?:Z|[+-]\d\d:\d\d)$/.test(record.createdAt) || Number.isNaN(Date.parse(record.createdAt))) errors.push('Invalid disposition timestamp.');
    if (record.evidenceClass !== 'LOCAL_SELF_ATTESTATION' || record.authority !== 'LOCAL_UNAUTHENTICATED') errors.push('Disposition must remain marked as a local, unauthenticated self-attestation.');

    if (expected.packageSha256 && record.packageSha256 !== expected.packageSha256) errors.push('Disposition is bound to a different package revision.');
    if (expected.pkg) {
      const pkg = expected.pkg;
      if (record.projectId !== pkg.project.id || record.artifactId !== pkg.artifact.id || record.artifactSha256 !== pkg.artifact.sha256 || record.artifactByteSize !== pkg.artifact.byteSize) errors.push('Disposition project/artifact binding does not match the package.');
      const sourceContract = pkg.contracts.find((item) => item.id === record.contract?.id && item.version === record.contract?.version && item.contentSha256 === record.contract?.contentSha256);
      if (!sourceContract || sourceContract.agentTarget !== record.contract.agentTarget || sourceContract.reviewerTarget !== record.contract.reviewerTarget) errors.push('Disposition contract revision does not match the package.');
    }
    return errors;
  }

  async function createDisposition({
    pkg, packageSha256, contractIndex, decision, reviewerIdentity, importerSeparationAttested,
    rationale, outcome, createdAt = new Date().toISOString(), id
  }) {
    const actualDigest = await packageDigest(pkg);
    if (packageSha256 !== actualDigest) throw new Error('The imported package changed before the review was recorded.');
    if (!Number.isInteger(contractIndex) || contractIndex < 0 || contractIndex >= pkg.contracts.length) throw new Error('Choose one contract snapshot from this package.');
    const sourceContract = pkg.contracts[contractIndex];
    if (!DECISIONS.includes(decision)) throw new Error('Choose request-changes, block, or greenlight_local.');
    if (typeof reviewerIdentity !== 'string' || reviewerIdentity.trim().length < 2) throw new Error('Enter the reviewer name or role.');
    if (normalizeIdentity(reviewerIdentity) === normalizeIdentity(sourceContract.agentTarget)) throw new Error('The reviewer must differ from the declared agent target.');
    if (!sourceContract.reviewerTarget?.trim()) throw new Error('The contract must name an independent reviewer target before disposition.');
    if (importerSeparationAttested !== true) throw new Error('The reviewer must attest they are not the importer or maker.');
    if (typeof rationale !== 'string' || rationale.trim().length < 10) throw new Error('Add a review rationale of at least 10 characters.');
    if (decision === 'greenlight_local' && (outcome?.byteIntegrity !== 'MATCH' || !pkg.artifact.sha256)) {
      throw new Error('Local greenlight requires a locally rechecked matching artifact size and SHA-256.');
    }
    const record = {
      format: FORMAT,
      version: VERSION,
      id,
      packageSha256: actualDigest,
      projectId: pkg.project.id,
      artifactId: pkg.artifact.id,
      artifactSha256: pkg.artifact.sha256,
      artifactByteSize: pkg.artifact.byteSize,
      contract: {
        id: sourceContract.id,
        version: sourceContract.version,
        contentSha256: sourceContract.contentSha256,
        agentTarget: sourceContract.agentTarget,
        reviewerTarget: sourceContract.reviewerTarget
      },
      decision,
      reviewerIdentity: reviewerIdentity.trim(),
      importerSeparationAttested: true,
      rationale: rationale.trim(),
      createdAt,
      evidenceClass: 'LOCAL_SELF_ATTESTATION',
      authority: 'LOCAL_UNAUTHENTICATED'
    };
    const errors = validateDisposition(record, { packageSha256: actualDigest, pkg });
    if (errors.length) throw new Error(errors[0]);
    return record;
  }

  function appliesTo(record, packageSha256, contract, pkg = null) {
    return validateDisposition(record, { packageSha256, ...(pkg ? { pkg } : {}) }).length === 0
      && record?.contract?.id === contract?.id
      && record?.contract?.version === contract?.version
      && record?.contract?.contentSha256 === contract?.contentSha256;
  }

  return Object.freeze({ FORMAT, VERSION, DECISIONS, stableStringify, packageDigest, validateDisposition, createDisposition, appliesTo });
});
