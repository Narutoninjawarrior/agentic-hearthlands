(function attachHandoffPackage(root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KaelHandoffPackage = Object.freeze(api);
})(typeof globalThis === 'object' ? globalThis : this, function createHandoffPackage(root) {
  'use strict';

  const FORMAT = 'hearthlands-kael-flightcheck-handoff';
  const VERSION = 1;
  const MAX_FILE_BYTES = 3 * 1024 * 1024;
  const MAX_HANDOFF_BYTES = 16 * 1024 * 1024;
  const ID = /^[A-Za-z0-9._:-]{1,120}$/;
  const SHA = /^[a-f0-9]{64}$/;
  const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
  const EVIDENCE = ['OBSERVED_LOCAL', 'OBSERVED_SOURCE', 'PROPOSED', 'IMPORTED_UNVERIFIED', 'ILLUSTRATIVE_DEMO', 'DIRECT_TEST', 'NOT_RUN'];
  const CHECK_STATES = ['PASS_LOCAL', 'SELF_RECORDED', 'GAP', 'BLOCKED', 'UNVERIFIED', 'ILLUSTRATIVE', 'NOT_RUN'];
  const RECEIPT_STATES = ['PARSE_ONLY_PASS', 'PARSE_ONLY_FAIL', 'NOT_RUN', 'GAP'];
  const RECEIPT_EVIDENCE = ['OBSERVED_LOCAL', 'IMPORTED_UNVERIFIED', 'NOT_RUN'];
  const BYTE_STATES = ['MATCH', 'MISMATCH', 'NOT_RUN'];
  const exact = (value, fields, path, errors) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) { errors.push(`${path}: expected object`); return false; }
    for (const field of fields) if (!Object.hasOwn(value, field)) errors.push(`${path}: missing ${field}`);
    for (const field of Object.keys(value)) if (!fields.includes(field)) errors.push(`${path}: unexpected property ${field}`);
    return true;
  };
  const str = (value, path, errors, max = 10000, min = 0) => {
    if (typeof value !== 'string') { errors.push(`${path}: expected string`); return; }
    if (value.length < min || value.length > max) errors.push(`${path}: string length is out of range`);
  };
  const id = (value, path, errors, nullable = false) => {
    if (nullable && value === null) return;
    if (typeof value !== 'string' || !ID.test(value)) errors.push(`${path}: invalid ID`);
  };
  const dateTime = (value, path, errors) => {
    str(value, path, errors, 80, 1);
    if (typeof value === 'string' && (!/^\d{4}-\d\d-\d\dT.+(?:Z|[+-]\d\d:\d\d)$/.test(value) || Number.isNaN(Date.parse(value)))) errors.push(`${path}: invalid date-time`);
  };
  const stringArray = (value, path, errors, maxItems = 100, maxLength = 1000) => {
    if (!Array.isArray(value) || value.length > maxItems) { errors.push(`${path}: expected an array of at most ${maxItems} strings`); return; }
    value.forEach((item, index) => str(item, `${path}[${index}]`, errors, maxLength));
  };

  function validateHandoff(pkg) {
    const errors = [];
    const top = ['format', 'version', 'createdAt', 'evidenceClass', 'project', 'contracts', 'artifact', 'artifactBytes', 'flightCheck', 'boundary'];
    if (!exact(pkg, top, '$', errors)) return errors;
    if (pkg.format !== FORMAT || pkg.version !== VERSION || pkg.evidenceClass !== 'LOCAL_HANDOFF_EXPORT') errors.push('$: unsupported handoff format/version/evidenceClass');
    dateTime(pkg.createdAt, '$.createdAt', errors);

    const projectKeys = ['id', 'title', 'summary', 'stage', 'tags', 'evidenceClass'];
    const projectValid = exact(pkg.project, projectKeys, '$.project', errors);
    if (projectValid) {
      id(pkg.project.id, '$.project.id', errors); str(pkg.project.title, '$.project.title', errors, 120, 1); str(pkg.project.summary, '$.project.summary', errors, 10000);
      if (!['idea', 'active', 'paused', 'complete'].includes(pkg.project.stage)) errors.push('$.project.stage: unsupported stage');
      stringArray(pkg.project.tags, '$.project.tags', errors, 40, 48);
      if (!['USER_LOCAL', 'IMPORTED_UNVERIFIED', 'ILLUSTRATIVE_DEMO'].includes(pkg.project.evidenceClass)) errors.push('$.project.evidenceClass: unsupported evidence class');
    }

    const contractKeys = ['id', 'projectId', 'title', 'purpose', 'agentTarget', 'reviewerTarget', 'version', 'contentSha256', 'scopeIn', 'scopeOut', 'inputs', 'deliverables', 'acceptance', 'stopConditions', 'riskLevel', 'status', 'greenlightStatus', 'evidenceClass'];
    if (!Array.isArray(pkg.contracts) || pkg.contracts.length > 100) errors.push('$.contracts: expected at most 100 contract snapshots');
    else pkg.contracts.forEach((contract, index) => {
      const path = `$.contracts[${index}]`;
      if (!exact(contract, contractKeys, path, errors)) return;
      id(contract.id, `${path}.id`, errors); id(contract.projectId, `${path}.projectId`, errors); str(contract.title, `${path}.title`, errors, 160, 1); str(contract.purpose, `${path}.purpose`, errors);
      if (projectValid && contract.projectId !== pkg.project.id) errors.push(`${path}.projectId: does not match project snapshot`);
      str(contract.agentTarget, `${path}.agentTarget`, errors, 120); str(contract.reviewerTarget, `${path}.reviewerTarget`, errors, 120);
      if (!Number.isInteger(contract.version) || contract.version < 1) errors.push(`${path}.version: expected positive integer`);
      if (typeof contract.contentSha256 !== 'string' || !SHA.test(contract.contentSha256)) errors.push(`${path}.contentSha256: expected SHA-256`);
      for (const key of ['scopeIn', 'scopeOut', 'inputs', 'deliverables', 'acceptance', 'stopConditions']) stringArray(contract[key], `${path}.${key}`, errors, 30, 500);
      if (!['low', 'medium', 'high'].includes(contract.riskLevel)) errors.push(`${path}.riskLevel: unsupported risk level`);
      if (!['draft', 'ready_for_greenlight', 'greenlit_local', 'in_progress_local', 'review_local', 'complete_local', 'blocked_local'].includes(contract.status)) errors.push(`${path}.status: unsupported contract status`);
      if (!['not_given', 'given_local'].includes(contract.greenlightStatus)) errors.push(`${path}.greenlightStatus: unsupported local greenlight status`);
      if (!['USER_LOCAL', 'IMPORTED_UNVERIFIED', 'ILLUSTRATIVE_DEMO'].includes(contract.evidenceClass)) errors.push(`${path}.evidenceClass: unsupported evidence class`);
    });

    const artifactKeys = ['id', 'projectId', 'title', 'fileName', 'mediaType', 'byteSize', 'sha256', 'sourceType', 'evidenceClass'];
    const artifactValid = exact(pkg.artifact, artifactKeys, '$.artifact', errors);
    if (artifactValid) {
      id(pkg.artifact.id, '$.artifact.id', errors); id(pkg.artifact.projectId, '$.artifact.projectId', errors);
      str(pkg.artifact.title, '$.artifact.title', errors, 160, 1); str(pkg.artifact.fileName, '$.artifact.fileName', errors, 255, 1); str(pkg.artifact.mediaType, '$.artifact.mediaType', errors, 120);
      if (!/\.wasm$/i.test(pkg.artifact.fileName)) errors.push('$.artifact.fileName: expected a .wasm artifact');
      if (!Number.isInteger(pkg.artifact.byteSize) || pkg.artifact.byteSize < 0 || pkg.artifact.byteSize > MAX_FILE_BYTES) errors.push('$.artifact.byteSize: outside the 3 MiB artifact limit');
      if (pkg.artifact.sha256 !== null && (typeof pkg.artifact.sha256 !== 'string' || !SHA.test(pkg.artifact.sha256))) errors.push('$.artifact.sha256: expected null or SHA-256');
      if (!['local-file', 'imported'].includes(pkg.artifact.sourceType)) errors.push('$.artifact.sourceType: unsupported source type');
      if (!['USER_LOCAL_FILE', 'IMPORTED_UNVERIFIED'].includes(pkg.artifact.evidenceClass)) errors.push('$.artifact.evidenceClass: unsupported evidence class');
      if (projectValid && pkg.artifact.projectId !== pkg.project.id) errors.push('$.artifact.projectId: does not match project snapshot');
    }

    if (pkg.artifactBytes === null) {
      // Metadata-only handoffs explicitly require external bytes for a recheck.
    } else if (exact(pkg.artifactBytes, ['encoding', 'data'], '$.artifactBytes', errors)) {
      if (pkg.artifactBytes.encoding !== 'base64') errors.push('$.artifactBytes.encoding: expected base64');
      str(pkg.artifactBytes.data, '$.artifactBytes.data', errors, 4194304);
      if (typeof pkg.artifactBytes.data === 'string') {
        if (!BASE64.test(pkg.artifactBytes.data)) errors.push('$.artifactBytes.data: invalid Base64');
        const padding = pkg.artifactBytes.data.endsWith('==') ? 2 : pkg.artifactBytes.data.endsWith('=') ? 1 : 0;
        const decoded = Math.floor(pkg.artifactBytes.data.length * 3 / 4) - padding;
        if (artifactValid && decoded !== pkg.artifact.byteSize) errors.push('$.artifactBytes.data: decoded size does not match artifact.byteSize');
      }
      if (artifactValid && !pkg.artifact.sha256) errors.push('$.artifactBytes: embedded bytes require an artifact SHA-256');
    }

    const flightKeys = ['projectId', 'projectTitle', 'mode', 'outcome', 'checks', 'liveStatus', 'executionStatus', 'summary', 'wasmReceiptCheck'];
    if (exact(pkg.flightCheck, flightKeys, '$.flightCheck', errors)) {
      id(pkg.flightCheck.projectId, '$.flightCheck.projectId', errors);
      if (projectValid && pkg.flightCheck.projectId !== pkg.project.id) errors.push('$.flightCheck.projectId: does not match project snapshot');
      if (pkg.flightCheck.projectTitle !== null) str(pkg.flightCheck.projectTitle, '$.flightCheck.projectTitle', errors, 120);
      if (projectValid && pkg.flightCheck.projectTitle !== pkg.project.title) errors.push('$.flightCheck.projectTitle: does not match project snapshot');
      if (pkg.flightCheck.mode !== 'OFFLINE_LOCAL_RECORD_EVALUATION') errors.push('$.flightCheck.mode: unsupported evaluation mode');
      if (!['PROJECT_NOT_SELECTED', 'LOCAL_INPUTS_NEEDED', 'LOCAL_RECORDS_REVIEWABLE'].includes(pkg.flightCheck.outcome)) errors.push('$.flightCheck.outcome: unsupported outcome');
      if (!Array.isArray(pkg.flightCheck.checks) || pkg.flightCheck.checks.length > 40) errors.push('$.flightCheck.checks: expected at most 40 checks');
      else pkg.flightCheck.checks.forEach((check, index) => {
        const path = `$.flightCheck.checks[${index}]`;
        if (!exact(check, ['id', 'title', 'state', 'evidenceClass', 'detail', 'sourceIds'], path, errors)) return;
        id(check.id, `${path}.id`, errors); str(check.title, `${path}.title`, errors, 200, 1);
        if (!CHECK_STATES.includes(check.state)) errors.push(`${path}.state: unsupported check state`);
        if (!EVIDENCE.includes(check.evidenceClass)) errors.push(`${path}.evidenceClass: unsupported evidence class`);
        str(check.detail, `${path}.detail`, errors, 10000); stringArray(check.sourceIds, `${path}.sourceIds`, errors, 3000, 120);
      });
      if (pkg.flightCheck.liveStatus !== 'NOT_RUN' || pkg.flightCheck.executionStatus !== 'NOT_RUN') errors.push('$.flightCheck: liveStatus and executionStatus must remain NOT_RUN');
      str(pkg.flightCheck.summary, '$.flightCheck.summary', errors, 2000, 1);

      const receiptKeys = ['projectId', 'artifactId', 'mode', 'state', 'evidenceClass', 'byteIntegrity', 'detail', 'priorEnvelopeDisposition', 'envelope'];
      const receipt = pkg.flightCheck.wasmReceiptCheck;
      if (exact(receipt, receiptKeys, '$.flightCheck.wasmReceiptCheck', errors)) {
        id(receipt.projectId, '$.flightCheck.wasmReceiptCheck.projectId', errors, true);
        id(receipt.artifactId, '$.flightCheck.wasmReceiptCheck.artifactId', errors, true);
        if ((projectValid && receipt.projectId !== pkg.project.id) || (artifactValid && receipt.artifactId !== pkg.artifact.id)) errors.push('$.flightCheck.wasmReceiptCheck: project/artifact association does not match the handoff');
        if (receipt.mode !== 'PARSE_ONLY') errors.push('$.flightCheck.wasmReceiptCheck.mode: expected PARSE_ONLY');
        if (!RECEIPT_STATES.includes(receipt.state)) errors.push('$.flightCheck.wasmReceiptCheck.state: unsupported state');
        if (!RECEIPT_EVIDENCE.includes(receipt.evidenceClass)) errors.push('$.flightCheck.wasmReceiptCheck.evidenceClass: unsupported evidence class');
        if (!BYTE_STATES.includes(receipt.byteIntegrity)) errors.push('$.flightCheck.wasmReceiptCheck.byteIntegrity: unsupported state');
        str(receipt.detail, '$.flightCheck.wasmReceiptCheck.detail', errors, 4000, 1);
        if (receipt.priorEnvelopeDisposition !== null) str(receipt.priorEnvelopeDisposition, '$.flightCheck.wasmReceiptCheck.priorEnvelopeDisposition', errors, 200);
        if (receipt.envelope !== null) {
          const bridge = root.KaelWasmReceiptBridge;
          if (typeof bridge?.validateLocalWasmReceiptEnvelope !== 'function') errors.push('$.flightCheck.wasmReceiptCheck.envelope: shared receipt validator unavailable');
          else {
            const envelopeErrors = bridge.validateLocalWasmReceiptEnvelope(receipt.envelope);
            envelopeErrors.forEach((error) => errors.push(`$.flightCheck.wasmReceiptCheck.envelope: ${error}`));
            if ((projectValid && receipt.envelope.projectId !== pkg.project.id) || (artifactValid && receipt.envelope.artifactId !== pkg.artifact.id)) errors.push('$.flightCheck.wasmReceiptCheck.envelope: wrong project/artifact association');
            if (artifactValid && receipt.envelope.receipt && (receipt.envelope.receipt.artifactSha256 !== pkg.artifact.sha256 || receipt.envelope.receipt.sizeBytes !== pkg.artifact.byteSize)) errors.push('$.flightCheck.wasmReceiptCheck.envelope: receipt digest/size does not match artifact snapshot');
          }
        }
        if (receipt.state === 'PARSE_ONLY_PASS' && (!receipt.envelope || receipt.envelope.outcome !== 'PARSE_ONLY_PASS')) errors.push('$.flightCheck.wasmReceiptCheck: PASS requires a matching parse-only PASS receipt');
        if (receipt.state === 'PARSE_ONLY_FAIL' && (!receipt.envelope || receipt.envelope.outcome !== 'PARSE_ONLY_FAIL')) errors.push('$.flightCheck.wasmReceiptCheck: FAIL requires a matching parse-only FAIL receipt');
      }
    }

    const boundaryKeys = ['identityAndRoomAuthorization', 'runtimeExecution', 'agentDispatch', 'independentReview', 'livePosture', 'liveEvents', 'reportAuthenticity'];
    if (exact(pkg.boundary, boundaryKeys, '$.boundary', errors)) for (const key of boundaryKeys) if (pkg.boundary[key] !== 'NOT_RUN') errors.push(`$.boundary.${key}: must remain NOT_RUN`);
    return errors;
  }

  function contractSnapshot(contract) {
    return {
      id: contract.id, projectId: contract.projectId, title: contract.title, purpose: contract.purpose, agentTarget: contract.agentTarget,
      reviewerTarget: contract.reviewerTarget, version: contract.version, contentSha256: contract.contentSha256,
      scopeIn: contract.scopeIn ?? [], scopeOut: contract.scopeOut ?? [], inputs: contract.inputs ?? [],
      deliverables: contract.deliverables ?? [], acceptance: contract.acceptance ?? [], stopConditions: contract.stopConditions ?? [],
      riskLevel: contract.riskLevel, status: contract.status, greenlightStatus: contract.greenlight?.status ?? 'not_given',
      evidenceClass: contract.evidenceClass ?? 'IMPORTED_UNVERIFIED'
    };
  }

  function createHandoff({ createdAt, project, contracts, artifact, result, artifactBytesBase64 = null }) {
    if (!project || !artifact || !result) throw new Error('A project, selected .wasm artifact, and local Flight-check result are required.');
    const sourceCheck = result.wasmReceiptCheck ?? {};
    const envelope = sourceCheck.envelope ?? null;
    const pkg = {
      format: FORMAT,
      version: VERSION,
      createdAt,
      evidenceClass: 'LOCAL_HANDOFF_EXPORT',
      project: { id: project.id, title: project.title, summary: project.summary, stage: project.stage, tags: project.tags ?? [], evidenceClass: project.evidenceClass },
      contracts: (contracts ?? []).map(contractSnapshot),
      artifact: { id: artifact.id, projectId: artifact.projectId, title: artifact.title, fileName: artifact.fileName, mediaType: artifact.mediaType || 'application/octet-stream', byteSize: artifact.byteSize, sha256: artifact.sha256 ?? null, sourceType: artifact.sourceType, evidenceClass: artifact.evidenceClass },
      artifactBytes: artifactBytesBase64 === null ? null : { encoding: 'base64', data: artifactBytesBase64 },
      flightCheck: {
        projectId: result.projectId,
        projectTitle: result.projectTitle,
        mode: result.mode,
        outcome: result.outcome,
        checks: (result.checks ?? []).map((check) => ({ id: check.id, title: check.title, state: check.state, evidenceClass: check.evidenceClass, detail: check.detail, sourceIds: check.sourceIds ?? [] })),
        liveStatus: result.liveStatus,
        executionStatus: result.executionStatus,
        summary: result.summary,
        wasmReceiptCheck: {
          projectId: sourceCheck.projectId ?? null,
          artifactId: sourceCheck.artifactId ?? artifact.id,
          mode: sourceCheck.mode ?? 'PARSE_ONLY',
          state: sourceCheck.state ?? 'NOT_RUN',
          evidenceClass: sourceCheck.evidenceClass ?? 'NOT_RUN',
          byteIntegrity: sourceCheck.byteIntegrity ?? 'NOT_RUN',
          detail: sourceCheck.detail || 'No local receipt observation was recorded.',
          priorEnvelopeDisposition: sourceCheck.priorEnvelopeDisposition ?? null,
          envelope
        }
      },
      boundary: {
        identityAndRoomAuthorization: 'NOT_RUN',
        runtimeExecution: 'NOT_RUN',
        agentDispatch: 'NOT_RUN',
        independentReview: 'NOT_RUN',
        livePosture: 'NOT_RUN',
        liveEvents: 'NOT_RUN',
        reportAuthenticity: 'NOT_RUN'
      }
    };
    const errors = validateHandoff(pkg);
    if (errors.length) throw new Error(errors[0]);
    return pkg;
  }

  async function sha256(bytes) {
    if (!root.crypto?.subtle) throw new Error('Web Crypto SHA-256 is unavailable.');
    const digest = await root.crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  async function recheckHandoff(pkg, bytes, verifyEnvelope) {
    const errors = validateHandoff(pkg);
    if (errors.length) return { reportStatus: 'REJECTED', byteIntegrity: 'NOT_RUN', receiptState: 'NOT_RUN', evidenceClass: 'IMPORTED_UNVERIFIED', detail: `Handoff rejected: ${errors[0]}` };
    if (!(bytes instanceof Uint8Array)) return { reportStatus: 'IMPORTED_UNVERIFIED', byteIntegrity: 'NOT_RUN', receiptState: 'NOT_RUN', evidenceClass: 'IMPORTED_UNVERIFIED', detail: 'No matching artifact bytes were supplied; imported report and receipt remain unverified/NOT_RUN.' };
    if (bytes.byteLength !== pkg.artifact.byteSize || !pkg.artifact.sha256) return { reportStatus: 'IMPORTED_UNVERIFIED', byteIntegrity: 'MISMATCH', receiptState: 'NOT_RUN', evidenceClass: 'IMPORTED_UNVERIFIED', detail: 'Supplied bytes do not match the reported artifact size or no saved digest is available.' };
    let actualSha256;
    try { actualSha256 = await sha256(bytes); }
    catch (error) { return { reportStatus: 'IMPORTED_UNVERIFIED', byteIntegrity: 'NOT_RUN', receiptState: 'NOT_RUN', evidenceClass: 'IMPORTED_UNVERIFIED', detail: String(error?.message || error) }; }
    if (actualSha256 !== pkg.artifact.sha256) return { reportStatus: 'IMPORTED_UNVERIFIED', byteIntegrity: 'MISMATCH', receiptState: 'NOT_RUN', evidenceClass: 'IMPORTED_UNVERIFIED', detail: 'Supplied bytes have a different SHA-256; the imported receipt was not reused.' };
    const envelope = pkg.flightCheck.wasmReceiptCheck.envelope;
    if (!envelope) return { reportStatus: 'IMPORTED_UNVERIFIED', byteIntegrity: 'MATCH', receiptState: 'NOT_RUN', evidenceClass: 'OBSERVED_LOCAL', detail: 'Byte size and SHA-256 match locally, but the package contains no receipt to recheck.' };
    if (typeof verifyEnvelope !== 'function') return { reportStatus: 'IMPORTED_UNVERIFIED', byteIntegrity: 'MATCH', receiptState: 'NOT_RUN', evidenceClass: 'NOT_RUN', detail: 'Matching bytes were observed, but the shared receipt verifier is unavailable.' };
    const verification = await verifyEnvelope(envelope, pkg.project.id, pkg.artifact.id, bytes);
    if (!verification?.ok) return { reportStatus: 'IMPORTED_UNVERIFIED', byteIntegrity: 'MATCH', receiptState: 'REJECTED', evidenceClass: 'OBSERVED_LOCAL', detail: `Bytes match, but the shared receipt verifier rejected the imported claim (${verification?.reason || 'unknown reason'}).` };
    return {
      reportStatus: 'IMPORTED_UNVERIFIED',
      byteIntegrity: 'MATCH',
      receiptState: envelope.outcome,
      evidenceClass: 'OBSERVED_LOCAL',
      detail: `This browser matched the exact artifact size/SHA-256 and recomputed ${envelope.receipt.checkId}@${envelope.receipt.checkVersion}. The rest of the imported report remains unverified; this is parse-only, not execution or authorization.`
    };
  }

  return Object.freeze({ FORMAT, VERSION, MAX_FILE_BYTES, MAX_HANDOFF_BYTES, validateHandoff, createHandoff, recheckHandoff });
});
