(() => {
  'use strict';

  const MAX_FILE_BYTES = 3 * 1024 * 1024;
  const ID_PATTERN = /^[A-Za-z0-9._:-]+$/;
  const SHA_PATTERN = /^[a-f0-9]{64}$/;
  const DATE_PATTERN = /^\d{4}-\d\d-\d\dT.+(?:Z|[+-]\d\d:\d\d)$/;
  const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
  const evidenceClasses = ['ILLUSTRATIVE_DEMO', 'USER_LOCAL', 'IMPORTED_UNVERIFIED'];
  const recordEvidenceClasses = ['ILLUSTRATIVE_DEMO', 'USER_LOCAL', 'IMPORTED_UNVERIFIED'];
  const artifactEvidenceClasses = ['ILLUSTRATIVE_DEMO', 'USER_LOCAL_FILE', 'IMPORTED_UNVERIFIED'];
  const artifactKinds = ['document', 'image', 'model', 'code', 'audio', 'video', 'other'];
  const projectStages = ['idea', 'active', 'paused', 'complete'];
  const contractStatuses = ['draft', 'ready_for_greenlight', 'greenlit_local', 'in_progress_local', 'review_local', 'complete_local', 'blocked_local'];
  const checkpointStatuses = ['planned', 'recorded_local', 'blocked_local'];
  const eventTypes = ['seeded', 'created', 'updated', 'greenlit_local', 'checkpoint_recorded', 'imported', 'exported', 'file_added'];
  const entityTypes = ['workbench', 'project', 'artifact', 'contract', 'checkpoint'];

  function validateBundle(data) {
    const errors = [];
    const add = (path, message) => errors.push(`${path}: ${message}`);
    const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
    const object = (value, path, required, allowed = required) => {
      if (!isObject(value)) { add(path, 'expected object'); return false; }
      for (const key of required) if (!Object.hasOwn(value, key)) add(path, `missing required ${key}`);
      for (const key of Object.keys(value)) if (!allowed.includes(key)) add(path, `unexpected property ${key}`);
      return true;
    };
    const string = (value, path, { min = 0, max = Infinity, pattern = null, nullable = false } = {}) => {
      if (nullable && value === null) return true;
      if (typeof value !== 'string') { add(path, 'expected string'); return false; }
      if (value.length < min) add(path, `shorter than ${min}`);
      if (value.length > max) add(path, `longer than ${max}`);
      if (pattern && !pattern.test(value)) add(path, 'invalid format');
      return true;
    };
    const enumValue = (value, path, options) => { if (!options.includes(value)) add(path, `expected one of ${options.join(', ')}`); };
    const id = (value, path, nullable = false) => string(value, path, { min: 1, max: 120, pattern: ID_PATTERN, nullable });
    const dateTime = (value, path, nullable = false) => {
      if (nullable && value === null) return;
      string(value, path, { min: 1 });
      if (typeof value === 'string' && (!DATE_PATTERN.test(value) || Number.isNaN(Date.parse(value)))) add(path, 'expected date-time');
    };
    const tags = (value, path) => {
      if (!Array.isArray(value)) { add(path, 'expected array'); return; }
      if (value.length > 40) add(path, 'more than 40 items');
      value.forEach((tag, i) => string(tag, `${path}[${i}]`, { min: 1, max: 48 }));
    };
    const shortText = (value, path) => string(value, path, { max: 500 });
    const text = (value, path) => string(value, path, { max: 10000 });
    const stringList = (value, path, maxItemLength, maxItems = 30) => {
      if (!Array.isArray(value)) { add(path, 'expected array'); return; }
      if (value.length > maxItems) add(path, `more than ${maxItems} items`);
      value.forEach((item, i) => string(item, `${path}[${i}]`, { max: maxItemLength }));
    };
    const evidence = (value, path) => enumValue(value, path, evidenceClasses);
    const unique = (rows, path, seen) => rows.forEach((row, index) => {
      if (row && typeof row.id === 'string') {
        if (seen.has(row.id)) add(`${path}[${index}].id`, `duplicate ID ${row.id}`);
        seen.add(row.id);
      }
    });
    const wasmReceiptEnvelope = (value, path, artifact) => {
      const envelopeKeys = ['format', 'version', 'projectId', 'artifactId', 'evidenceClass', 'mode', 'outcome', 'receipt'];
      if (!object(value, path, envelopeKeys)) return;
      if (value.format !== 'hearthlands-kael-local-wasm4-receipt' || value.version !== 1) add(path, 'unsupported local WASM receipt format/version');
      id(value.projectId, `${path}.projectId`); id(value.artifactId, `${path}.artifactId`);
      if (value.projectId !== artifact.projectId || value.artifactId !== artifact.id) add(path, 'receipt project/artifact association does not match its artifact record');
      enumValue(value.evidenceClass, `${path}.evidenceClass`, ['OBSERVED_LOCAL', 'IMPORTED_UNVERIFIED']);
      if (value.mode !== 'PARSE_ONLY') add(`${path}.mode`, 'expected PARSE_ONLY');
      enumValue(value.outcome, `${path}.outcome`, ['PARSE_ONLY_PASS', 'PARSE_ONLY_FAIL']);
      const receiptPath = `${path}.receipt`;
      const receiptKeys = ['artifactSha256', 'sizeBytes', 'checkId', 'checkVersion', 'result', 'findings', 'logSha256', 'toolkitHead', 'recorderPrincipal', 'receiptId'];
      if (!object(value.receipt, receiptPath, receiptKeys)) return;
      for (const key of ['artifactSha256', 'logSha256', 'receiptId']) string(value.receipt[key], `${receiptPath}.${key}`, { pattern: SHA_PATTERN });
      if (!Number.isInteger(value.receipt.sizeBytes) || value.receipt.sizeBytes < 0 || value.receipt.sizeBytes > MAX_FILE_BYTES) add(`${receiptPath}.sizeBytes`, 'expected integer from 0 through 3 MiB');
      if (value.receipt.checkId !== 'wasm4-parse') add(`${receiptPath}.checkId`, 'expected wasm4-parse');
      string(value.receipt.checkVersion, `${receiptPath}.checkVersion`, { min: 1, max: 60 });
      enumValue(value.receipt.result, `${receiptPath}.result`, ['PASS', 'FAIL']);
      if (!Array.isArray(value.receipt.findings)) add(`${receiptPath}.findings`, 'expected array');
      else {
        if (value.receipt.findings.length > 10000) add(`${receiptPath}.findings`, 'more than 10,000 items');
        value.receipt.findings.forEach((finding, findingIndex) => {
          const findingPath = `${receiptPath}.findings[${findingIndex}]`;
          if (object(finding, findingPath, ['code', 'detail'])) { string(finding.code, `${findingPath}.code`, { min: 1, max: 100 }); string(finding.detail, `${findingPath}.detail`, { max: 2000 }); }
        });
      }
      if (value.receipt.toolkitHead !== 'NOT_RECORDED' || value.receipt.recorderPrincipal !== 'local-workbench-browser-unattributed') add(receiptPath, 'receipt recorder options do not match the browser-local unattributed contract');
      const expectedOutcome = value.receipt.result === 'PASS' ? 'PARSE_ONLY_PASS' : 'PARSE_ONLY_FAIL';
      if (value.outcome !== expectedOutcome) add(path, 'receipt outcome does not match canonical result');
    };

    if (!object(data, '$', ['format', 'version', 'exportedAt', 'evidenceClass', 'projects', 'artifacts', 'contracts', 'checkpoints', 'events', 'attachments'])) return errors;
    enumValue(data.format, '$.format', ['hearthlands-kael-workbench']);
    if (data.version !== 2) add('$.version', 'expected 2; migrate v1 bundles before validation');
    dateTime(data.exportedAt, '$.exportedAt');
    enumValue(data.evidenceClass, '$.evidenceClass', ['LOCAL_WORKBENCH_EXPORT']);
    const collections = ['projects', 'artifacts', 'contracts', 'checkpoints', 'events', 'attachments'];
    for (const key of collections) if (!Array.isArray(data[key])) add(`$.${key}`, 'expected array');
    if (collections.some((key) => !Array.isArray(data[key]))) return errors;

    const records = [...data.projects, ...data.artifacts, ...data.contracts, ...data.checkpoints];
    if (records.length > 3000) add('$', 'more than 3,000 indexed records');
    const recordIds = new Set();
    const allIds = new Set();
    const projectById = new Map();
    const contractById = new Map();

    data.projects.forEach((row, index) => {
      const path = `$.projects[${index}]`;
      if (!object(row, path, ['id', 'title', 'summary', 'stage', 'tags', 'evidenceClass', 'createdAt'])) return;
      id(row.id, `${path}.id`); unique([row], path, recordIds); allIds.add(row.id);
      string(row.title, `${path}.title`, { min: 1, max: 120 }); text(row.summary, `${path}.summary`);
      enumValue(row.stage, `${path}.stage`, projectStages); tags(row.tags, `${path}.tags`); evidence(row.evidenceClass, `${path}.evidenceClass`); dateTime(row.createdAt, `${path}.createdAt`);
      projectById.set(row.id, row);
    });

    data.artifacts.forEach((row, index) => {
      const path = `$.artifacts[${index}]`;
      const artifactFields = ['id', 'title', 'kind', 'projectId', 'summary', 'sourceType', 'evidenceClass', 'fileName', 'mediaType', 'byteSize', 'sha256', 'tags', 'createdAt', 'blobId'];
      if (!object(row, path, artifactFields, [...artifactFields, 'wasmReceipt'])) return;
      id(row.id, `${path}.id`); unique([row], path, recordIds); allIds.add(row.id);
      string(row.title, `${path}.title`, { min: 1, max: 160 }); enumValue(row.kind, `${path}.kind`, artifactKinds);
      id(row.projectId, `${path}.projectId`, true); if (row.projectId && !projectById.has(row.projectId)) add(`${path}.projectId`, 'project is missing from bundle');
      text(row.summary, `${path}.summary`); enumValue(row.sourceType, `${path}.sourceType`, ['demo', 'local-file', 'imported']);
      enumValue(row.evidenceClass, `${path}.evidenceClass`, artifactEvidenceClasses);
      string(row.fileName, `${path}.fileName`, { max: 255, nullable: true }); string(row.mediaType, `${path}.mediaType`, { max: 120 });
      if (!Number.isInteger(row.byteSize) || row.byteSize < 0 || row.byteSize > MAX_FILE_BYTES) add(`${path}.byteSize`, 'expected integer from 0 through 3 MiB');
      if (row.sha256 !== null && (typeof row.sha256 !== 'string' || !SHA_PATTERN.test(row.sha256))) add(`${path}.sha256`, 'expected null or lowercase SHA-256 hex');
      tags(row.tags, `${path}.tags`); dateTime(row.createdAt, `${path}.createdAt`); id(row.blobId, `${path}.blobId`, true);
      if (Object.hasOwn(row, 'wasmReceipt')) wasmReceiptEnvelope(row.wasmReceipt, `${path}.wasmReceipt`, row);
    });

    data.contracts.forEach((row, index) => {
      const path = `$.contracts[${index}]`;
      const required = ['id', 'projectId', 'title', 'purpose', 'agentTarget', 'scopeIn', 'scopeOut', 'inputs', 'deliverables', 'acceptance', 'checkpoints', 'reviewerTarget', 'stopConditions', 'version', 'contentSha256', 'riskLevel', 'status', 'greenlight', 'evidenceClass', 'createdAt'];
      if (!object(row, path, required)) return;
      id(row.id, `${path}.id`); unique([row], path, recordIds); allIds.add(row.id);
      id(row.projectId, `${path}.projectId`); if (!projectById.has(row.projectId)) add(`${path}.projectId`, 'project is missing from bundle');
      string(row.title, `${path}.title`, { min: 1, max: 160 }); text(row.purpose, `${path}.purpose`); string(row.agentTarget, `${path}.agentTarget`, { min: 1, max: 120 });
      for (const key of ['scopeIn', 'scopeOut', 'inputs', 'deliverables', 'acceptance', 'checkpoints']) stringList(row[key], `${path}.${key}`, 500);
      string(row.reviewerTarget, `${path}.reviewerTarget`, { max: 120 }); stringList(row.stopConditions, `${path}.stopConditions`, 500);
      if (!Number.isInteger(row.version) || row.version < 1) add(`${path}.version`, 'expected a positive contract version');
      if (typeof row.contentSha256 !== 'string' || !SHA_PATTERN.test(row.contentSha256)) add(`${path}.contentSha256`, 'expected lowercase SHA-256 hex');
      const normalizedAgent = String(row.agentTarget).trim().toLowerCase().replace(/\s+/g, '');
      const normalizedReviewer = String(row.reviewerTarget).trim().toLowerCase().replace(/\s+/g, '');
      if (normalizedReviewer && normalizedAgent === normalizedReviewer) add(path, 'reviewer target must differ from agent target after case/whitespace normalization');
      enumValue(row.riskLevel, `${path}.riskLevel`, ['low', 'medium', 'high']); enumValue(row.status, `${path}.status`, contractStatuses); evidence(row.evidenceClass, `${path}.evidenceClass`); dateTime(row.createdAt, `${path}.createdAt`);
      const greenlightPath = `${path}.greenlight`;
      if (object(row.greenlight, greenlightPath, ['required', 'status', 'actor', 'at', 'contractVersion', 'contentSha256', 'note'])) {
        if (typeof row.greenlight.required !== 'boolean') add(`${greenlightPath}.required`, 'expected boolean');
        enumValue(row.greenlight.status, `${greenlightPath}.status`, ['not_given', 'given_local']);
        string(row.greenlight.actor, `${greenlightPath}.actor`, { max: 120, nullable: true }); dateTime(row.greenlight.at, `${greenlightPath}.at`, true);
        if (row.greenlight.contractVersion !== null && (!Number.isInteger(row.greenlight.contractVersion) || row.greenlight.contractVersion < 1)) add(`${greenlightPath}.contractVersion`, 'expected null or positive integer');
        if (row.greenlight.contentSha256 !== null && (typeof row.greenlight.contentSha256 !== 'string' || !SHA_PATTERN.test(row.greenlight.contentSha256))) add(`${greenlightPath}.contentSha256`, 'expected null or lowercase SHA-256 hex');
        if (row.greenlight.status === 'given_local' && (row.greenlight.contractVersion !== row.version || row.greenlight.contentSha256 !== row.contentSha256)) add(greenlightPath, 'greenlight must bind the current contract version and content SHA-256');
        shortText(row.greenlight.note, `${greenlightPath}.note`);
      }
      contractById.set(row.id, row);
    });

    data.checkpoints.forEach((row, index) => {
      const path = `$.checkpoints[${index}]`;
      if (!object(row, path, ['id', 'projectId', 'contractId', 'title', 'status', 'evidence', 'evidenceClass', 'createdAt'])) return;
      id(row.id, `${path}.id`); unique([row], path, recordIds); allIds.add(row.id);
      id(row.projectId, `${path}.projectId`); if (!projectById.has(row.projectId)) add(`${path}.projectId`, 'project is missing from bundle');
      id(row.contractId, `${path}.contractId`, true);
      if (row.contractId) {
        const contract = contractById.get(row.contractId);
        if (!contract) add(`${path}.contractId`, 'contract is missing from bundle');
        else if (contract.projectId !== row.projectId) add(`${path}.contractId`, 'contract belongs to another project');
      }
      string(row.title, `${path}.title`, { min: 1, max: 160 }); enumValue(row.status, `${path}.status`, checkpointStatuses); stringList(row.evidence, `${path}.evidence`, 1000); evidence(row.evidenceClass, `${path}.evidenceClass`); dateTime(row.createdAt, `${path}.createdAt`);
    });

    data.events.forEach((row, index) => {
      const path = `$.events[${index}]`;
      if (!object(row, path, ['id', 'type', 'entityType', 'entityId', 'summary', 'evidenceClass', 'at'])) return;
      id(row.id, `${path}.id`); if (allIds.has(row.id)) add(`${path}.id`, `duplicate ID ${row.id}`); allIds.add(row.id);
      enumValue(row.type, `${path}.type`, eventTypes); enumValue(row.entityType, `${path}.entityType`, entityTypes); id(row.entityId, `${path}.entityId`, true); shortText(row.summary, `${path}.summary`); evidence(row.evidenceClass, `${path}.evidenceClass`); dateTime(row.at, `${path}.at`);
    });

    const attachmentIds = new Set();
    data.attachments.forEach((item, index) => {
      const path = `$.attachments[${index}]`;
      if (!object(item, path, ['blobId', 'fileName', 'mediaType', 'byteSize', 'sha256', 'base64'])) return;
      id(item.blobId, `${path}.blobId`);
      if (attachmentIds.has(item.blobId)) add(`${path}.blobId`, 'duplicate attachment blob ID'); attachmentIds.add(item.blobId);
      string(item.fileName, `${path}.fileName`, { min: 1, max: 255 }); string(item.mediaType, `${path}.mediaType`, { max: 120 });
      if (!Number.isInteger(item.byteSize) || item.byteSize < 0 || item.byteSize > MAX_FILE_BYTES) add(`${path}.byteSize`, 'expected integer from 0 through 3 MiB');
      if (item.sha256 !== null && (typeof item.sha256 !== 'string' || !SHA_PATTERN.test(item.sha256))) add(`${path}.sha256`, 'expected null or lowercase SHA-256 hex');
      string(item.base64, `${path}.base64`, { max: 4194304 });
      if (typeof item.base64 === 'string') {
        if (!BASE64_PATTERN.test(item.base64)) add(`${path}.base64`, 'invalid Base64 encoding');
        const padding = item.base64.endsWith('==') ? 2 : item.base64.endsWith('=') ? 1 : 0;
        const decodedLength = Math.floor(item.base64.length * 3 / 4) - padding;
        if (decodedLength !== item.byteSize) add(`${path}.base64`, 'decoded byte length does not match byteSize');
      }
      const artifact = data.artifacts.find((row) => row && row.blobId === item.blobId);
      if (!artifact) add(path, 'attachment does not belong to an artifact');
      else {
        if (artifact.byteSize !== item.byteSize) add(`${path}.byteSize`, 'does not match its artifact');
        if (artifact.sha256 && item.sha256 && artifact.sha256 !== item.sha256) add(`${path}.sha256`, 'does not match its artifact');
      }
    });
    return errors;
  }

  globalThis.KaelBundleValidation = Object.freeze({ validateBundle });
})();
