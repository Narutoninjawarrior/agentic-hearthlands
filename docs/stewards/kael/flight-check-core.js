(function attachFlightCheck(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KaelFlightCheck = Object.freeze(api);
})(typeof globalThis === 'object' ? globalThis : this, function createFlightCheck() {
  'use strict';

  const PLAN_FORMAT = 'hearthlands-kael-flightcheck-plan';
  const EVIDENCE = Object.freeze(['OBSERVED_LOCAL', 'OBSERVED_SOURCE', 'PROPOSED', 'IMPORTED_UNVERIFIED', 'ILLUSTRATIVE_DEMO', 'DIRECT_TEST', 'NOT_RUN']);
  const CHECK_STATES = Object.freeze(['PASS_LOCAL', 'SELF_RECORDED', 'GAP', 'BLOCKED', 'UNVERIFIED', 'ILLUSTRATIVE', 'NOT_RUN']);
  const ALWAYS_NOT_RUN = Object.freeze([
    { id: 'room-authority', title: 'Live identity and room authorization', detail: 'NOT_RUN — no account, room, identity, or server boundary was queried.' },
    { id: 'runtime-execution', title: 'Build, WASM, Worker, or WASI execution', detail: 'NOT_RUN — this checker parses local records only and executes no project code.' },
    { id: 'agent-dispatch', title: 'Chosen-agent assignment or dispatch', detail: 'NOT_RUN — no agent was contacted or assigned.' },
    { id: 'independent-review', title: 'Independent reviewer and quorum', detail: 'NOT_RUN — local notes and local greenlight fields are not independent review.' },
    { id: 'live-posture', title: 'Live access posture and runtime probes', detail: 'NOT_RUN — no live posture endpoint or runtime probe was called.' },
    { id: 'live-events', title: 'Room-scoped SSE and replay', detail: 'NOT_RUN — no event stream, room feed, or replay cursor was opened.' }
  ]);

  const text = (value) => typeof value === 'string' ? value.trim() : '';
  const list = (value) => Array.isArray(value) ? value.filter((item) => text(item)) : [];
  const find = (rows, id) => (Array.isArray(rows) ? rows : []).find((row) => row && row.id === id) || null;
  const has = (rows, id) => (Array.isArray(rows) ? rows : []).some((row) => row && row.id === id);
  const recordEvidence = (record) => {
    const value = record?.evidenceClass;
    if (value === 'ILLUSTRATIVE_DEMO') return 'ILLUSTRATIVE_DEMO';
    if (value === 'IMPORTED_UNVERIFIED') return 'IMPORTED_UNVERIFIED';
    if (value === 'USER_LOCAL' || value === 'USER_LOCAL_FILE') return 'OBSERVED_LOCAL';
    return 'IMPORTED_UNVERIFIED';
  };
  const evidenceToState = (value) => value === 'ILLUSTRATIVE_DEMO' ? 'ILLUSTRATIVE' : value === 'IMPORTED_UNVERIFIED' ? 'UNVERIFIED' : 'PASS_LOCAL';
  const makeCheck = (id, title, state, evidenceClass, detail, sourceIds = []) => ({ id, title, state, evidenceClass, detail, sourceIds });

  function validatePlan(plan, { verifyLedgerReceipt } = {}) {
    const errors = [];
    const add = (message) => errors.push(message);
    if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return ['plan must be an object'];
    if (plan.format !== PLAN_FORMAT) add(`format must be ${PLAN_FORMAT}`);
    if (plan.version !== 1) add('version must be 1');
    if (!plan.source || plan.source.evidenceClass !== 'IMPORTED_UNVERIFIED' || plan.source.implementationStatus !== 'NOT_RUN') add('prompt source must remain imported/unverified and NOT_RUN');
    if (!Array.isArray(plan.slices) || plan.slices.length !== 12) add('exactly twelve proposed slices are required');
    if (!Array.isArray(plan.recommendedOrder) || plan.recommendedOrder.length !== 12) add('recommendedOrder must list each of the twelve slices');
    const slices = Array.isArray(plan.slices) ? plan.slices : [];
    const ids = new Set();
    for (const item of slices) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) { add('every slice must be an object'); continue; }
      if (typeof item.id !== 'string' || !item.id) { add('slice id must be a non-empty string'); continue; }
      if (ids.has(item.id)) add(`duplicate slice id ${item.id}`);
      ids.add(item.id);
      if (!Number.isInteger(item.number) || item.number < 1 || item.number > 12) add(`${item.id}: number must be 1–12`);
      if (item.proposalStatus !== 'PROPOSED') add(`${item.id}: proposalStatus must remain PROPOSED`);
      if (!['NOT_RUN', 'RECEIPT_BACKED'].includes(item.implementationStatus)) add(`${item.id}: unsupported implementationStatus`);
      if (item.implementationStatus === 'RECEIPT_BACKED') {
        if (typeof item.implementationReceiptId !== 'string' || !item.implementationReceiptId) add(`${item.id}: RECEIPT_BACKED requires a ledger receipt ID`);
        else if (typeof verifyLedgerReceipt !== 'function' || verifyLedgerReceipt(item.implementationReceiptId, item) !== true) add(`${item.id}: RECEIPT_BACKED requires a verified ledger receipt`);
      }
      if (item.evidenceClass !== 'IMPORTED_UNVERIFIED') add(`${item.id}: source evidence must remain IMPORTED_UNVERIFIED`);
      if (!Array.isArray(item.dependsOn)) add(`${item.id}: dependsOn must be an array`);
      if (!Array.isArray(item.acceptance) || !item.acceptance.length) add(`${item.id}: acceptance criteria are required`);
    }
    for (const item of slices) {
      if (!item || typeof item.id !== 'string') continue;
      for (const dependency of Array.isArray(item.dependsOn) ? item.dependsOn : []) {
        if (!ids.has(dependency)) add(`${item.id}: unknown dependency ${dependency}`);
        if (dependency === item.id) add(`${item.id}: cannot depend on itself`);
      }
    }
    const order = Array.isArray(plan.recommendedOrder) ? plan.recommendedOrder : [];
    const positions = new Map();
    order.forEach((id, index) => {
      if (positions.has(id)) add(`recommendedOrder contains duplicate ${id}`);
      positions.set(id, index);
      if (!ids.has(id)) add(`recommendedOrder references unknown ${id}`);
    });
    if (positions.size !== ids.size) add('recommendedOrder must contain every slice exactly once');
    for (const item of slices) {
      if (!item || typeof item.id !== 'string') continue;
      for (const dependency of Array.isArray(item.dependsOn) ? item.dependsOn : []) {
        if (positions.has(dependency) && positions.has(item.id) && positions.get(dependency) >= positions.get(item.id)) add(`${item.id}: dependency ${dependency} must appear earlier in recommendedOrder`);
      }
    }
    const visiting = new Set();
    const visited = new Set();
    const byId = new Map(slices.filter((item) => item && typeof item.id === 'string').map((item) => [item.id, item]));
    function visit(id) {
      if (visiting.has(id)) { add(`dependency cycle reaches ${id}`); return; }
      if (visited.has(id)) return;
      visiting.add(id);
      for (const dependency of byId.get(id)?.dependsOn ?? []) if (byId.has(dependency)) visit(dependency);
      visiting.delete(id);
      visited.add(id);
    }
    for (const id of byId.keys()) visit(id);
    const preconditions = Array.isArray(plan.preconditions) ? plan.preconditions : [];
    if (!preconditions.length) add('at least one explicit precondition is required');
    for (const condition of preconditions) {
      if (condition?.status !== 'NOT_RUN' || condition?.evidenceClass !== 'NOT_RUN') add(`${condition?.id || 'precondition'}: unverified gate must remain NOT_RUN`);
      for (const requiredId of condition?.requiredBefore ?? []) if (!ids.has(requiredId)) add(`${condition.id}: requiredBefore references unknown ${requiredId}`);
    }
    const sources = Array.isArray(plan.sources) ? plan.sources : [];
    const sourceIds = new Set(sources.map((source) => source?.id).filter(Boolean));
    for (const source of sources) if (!EVIDENCE.includes(source?.evidenceClass)) add(`${source?.id || 'source'}: unsupported evidence class`);
    for (const item of slices) for (const sourceId of item?.sourceRefs ?? []) if (!sourceIds.has(sourceId)) add(`${item.id}: unknown source reference ${sourceId}`);
    const vocabulary = new Set((Array.isArray(plan.evidenceVocabulary) ? plan.evidenceVocabulary : []).map((item) => item?.value));
    for (const value of EVIDENCE) if (!vocabulary.has(value)) add(`evidenceVocabulary is missing ${value}`);
    return [...new Set(errors)];
  }

  function resolveImplementationStatus(slice, verifyLedgerReceipt) {
    if (slice?.implementationStatus !== 'RECEIPT_BACKED' || typeof slice.implementationReceiptId !== 'string' || !slice.implementationReceiptId) return 'NOT_RUN';
    return typeof verifyLedgerReceipt === 'function' && verifyLedgerReceipt(slice.implementationReceiptId, slice) === true ? 'RECEIPT_BACKED' : 'NOT_RUN';
  }

  function projectFlightCheck(bundle, projectId, localArtifactChecks = {}, { selectedArtifactId = null, wasmReceiptCheck = null } = {}) {
    const projects = Array.isArray(bundle?.projects) ? bundle.projects : [];
    const artifacts = Array.isArray(bundle?.artifacts) ? bundle.artifacts : [];
    const contracts = Array.isArray(bundle?.contracts) ? bundle.contracts : [];
    const checkpoints = Array.isArray(bundle?.checkpoints) ? bundle.checkpoints : [];
    const project = find(projects, projectId);
    const checks = [];
    const notRunWasmReceipt = { projectId: projectId || null, artifactId: selectedArtifactId, mode: 'PARSE_ONLY', state: 'NOT_RUN', evidenceClass: 'NOT_RUN', byteIntegrity: 'NOT_RUN', detail: 'No explicitly selected project-linked .wasm artifact was checked.' };

    if (!project) {
      checks.push(makeCheck('project-anchor', 'Selected project record', 'GAP', 'NOT_RUN', 'Choose an existing local project record; no project is inferred from a room name, path, or fallback.', []));
      checks.push(...ALWAYS_NOT_RUN.map((item) => makeCheck(item.id, item.title, 'NOT_RUN', 'NOT_RUN', item.detail)));
      return Object.freeze({ projectId: projectId || null, projectTitle: null, mode: 'OFFLINE_LOCAL_RECORD_EVALUATION', outcome: 'PROJECT_NOT_SELECTED', checks, wasmReceiptCheck: notRunWasmReceipt, liveStatus: 'NOT_RUN', executionStatus: 'NOT_RUN', summary: 'Select a local project to inspect its saved record shape. This is not an execution or authorization decision.' });
    }

    const selectedArtifact = find(artifacts, selectedArtifactId);
    let boundWasmReceiptCheck = notRunWasmReceipt;
    if (selectedArtifactId && (!selectedArtifact || selectedArtifact.projectId !== projectId || project.evidenceClass === 'ILLUSTRATIVE_DEMO'
      || selectedArtifact.evidenceClass === 'ILLUSTRATIVE_DEMO' || !['local-file', 'imported'].includes(selectedArtifact.sourceType) || !/\.wasm$/i.test(String(selectedArtifact.fileName ?? '')))) {
      boundWasmReceiptCheck = { ...notRunWasmReceipt, state: 'GAP', evidenceClass: 'OBSERVED_LOCAL', detail: 'Selected record is missing, illustrative, not a .wasm local/imported file, or belongs to a different project; no receipt claim was used.' };
    } else if (selectedArtifactId && wasmReceiptCheck) {
      boundWasmReceiptCheck = wasmReceiptCheck.projectId === projectId && wasmReceiptCheck.artifactId === selectedArtifactId
        ? wasmReceiptCheck
        : { ...notRunWasmReceipt, state: 'GAP', evidenceClass: 'OBSERVED_LOCAL', detail: 'Receipt result association does not match the explicitly selected project and artifact; no claim was used.' };
    }

    const projectClass = recordEvidence(project);
    checks.push(makeCheck('project-anchor', 'Selected project record', evidenceToState(projectClass), projectClass,
      projectClass === 'ILLUSTRATIVE_DEMO' ? 'This project is synthetic example data; it is not a live Hearthlands project or room.' : projectClass === 'IMPORTED_UNVERIFIED' ? 'This project record was imported and remains unverified.' : 'Project title and ID were read from this browser-local workbench record.', [project.id]));

    const projectArtifacts = artifacts.filter((row) => row?.projectId === projectId);
    const projectContracts = contracts.filter((row) => row?.projectId === projectId);
    const projectCheckpoints = checkpoints.filter((row) => row?.projectId === projectId);
    const projectIdSet = new Set(projects.map((row) => row?.id).filter(Boolean));
    const contractById = new Map(contracts.filter((row) => row?.id).map((row) => [row.id, row]));
    const brokenArtifactLinks = artifacts.filter((row) => row?.projectId && (!projectIdSet.has(row.projectId) || !row.id));
    const brokenContractLinks = contracts.filter((row) => row?.projectId && !projectIdSet.has(row.projectId));
    const brokenCheckpointLinks = checkpoints.filter((row) => row?.projectId && (!projectIdSet.has(row.projectId) || (row.contractId && contractById.get(row.contractId)?.projectId !== row.projectId)));
    const linkProblems = brokenArtifactLinks.length + brokenContractLinks.length + brokenCheckpointLinks.length;
    const hasLocalRecords = projectArtifacts.length + projectContracts.length + projectCheckpoints.length > 0;
    checks.push(makeCheck('record-linkage', 'Project, artifact, contract, and checkpoint links', linkProblems ? 'GAP' : hasLocalRecords ? 'PASS_LOCAL' : 'GAP', linkProblems ? 'OBSERVED_LOCAL' : projectClass,
      linkProblems ? `${linkProblems} dangling or cross-project link(s) were found in the current local bundle.` : hasLocalRecords ? `${projectArtifacts.length} artifact(s), ${projectContracts.length} contract(s), and ${projectCheckpoints.length} checkpoint(s) are indexed for this project. Linkage is local metadata only.` : 'No local artifacts, contracts, or checkpoints are linked yet; add a bounded task and its evidence trail.', [project.id, ...projectContracts.map((row) => row.id), ...projectArtifacts.map((row) => row.id), ...projectCheckpoints.map((row) => row.id)]));

    const requiredFields = [
      ['contract version', (row) => Number.isInteger(row?.version) && row.version > 0],
      ['contract content SHA-256', (row) => typeof row?.contentSha256 === 'string' && /^[a-f0-9]{64}$/.test(row.contentSha256)],
      ['objective', (row) => text(row?.purpose)],
      ['agent target', (row) => text(row?.agentTarget)],
      ['in-scope boundary', (row) => list(row?.scopeIn).length],
      ['out-of-scope boundary', (row) => list(row?.scopeOut).length],
      ['inputs', (row) => list(row?.inputs).length],
      ['deliverables', (row) => list(row?.deliverables).length],
      ['acceptance criteria', (row) => list(row?.acceptance).length],
      ['planned checkpoints', (row) => list(row?.checkpoints).length],
      ['independent reviewer target', (row) => text(row?.reviewerTarget) && text(row?.agentTarget).toLowerCase().replace(/\s+/g, '') !== text(row?.reviewerTarget).toLowerCase().replace(/\s+/g, '')],
      ['stop conditions', (row) => list(row?.stopConditions).length]
    ];
    if (!projectContracts.length) {
      checks.push(makeCheck('contract-shape', 'Build-contract completeness', 'GAP', projectClass, 'No project-linked build contract exists. Draft a scoped contract before treating work as ready for human review.', [project.id]));
    } else {
      const missing = [];
      for (const contract of projectContracts) for (const [label, test] of requiredFields) if (!test(contract)) missing.push(`${contract.title || contract.id}: ${label}`);
      const classes = projectContracts.map(recordEvidence);
      const classForGroup = classes.includes('IMPORTED_UNVERIFIED') ? 'IMPORTED_UNVERIFIED' : classes.includes('ILLUSTRATIVE_DEMO') ? 'ILLUSTRATIVE_DEMO' : 'OBSERVED_LOCAL';
      const contractState = missing.length ? 'GAP' : evidenceToState(classForGroup);
      checks.push(makeCheck('contract-shape', 'Build-contract completeness', contractState, classForGroup,
        missing.length ? `Missing required planning fields: ${missing.join('; ')}.` : `${projectContracts.length} contract(s) contain an objective, scope boundaries, inputs, outputs, acceptance checks, checkpoints, reviewer target, and stop conditions. This is structural completeness, not approval or dispatch.`, projectContracts.map((row) => row.id)));
    }

    if (!projectArtifacts.length) {
      checks.push(makeCheck('artifact-evidence', 'Artifact bytes and provenance', 'GAP', projectClass, 'No project-linked artifact is indexed. An artifact card or digest alone would not prove authorship or execution.', [project.id]));
    } else {
      const artifactFindings = [];
      for (const artifact of projectArtifacts) {
        const sourceClass = recordEvidence(artifact);
        if (sourceClass === 'ILLUSTRATIVE_DEMO') artifactFindings.push({ state: 'ILLUSTRATIVE', evidenceClass: sourceClass, detail: `${artifact.title}: synthetic example only.` });
        else if (sourceClass === 'IMPORTED_UNVERIFIED') artifactFindings.push({ state: 'UNVERIFIED', evidenceClass: sourceClass, detail: `${artifact.title}: imported origin remains unverified.` });
        else if (artifact.sourceType !== 'local-file' || !artifact.blobId) artifactFindings.push({ state: 'NOT_RUN', evidenceClass: 'NOT_RUN', detail: `${artifact.title}: no selected local file bytes are attached.` });
        else artifactFindings.push(localArtifactChecks[artifact.id] || { state: 'NOT_RUN', evidenceClass: 'NOT_RUN', detail: `${artifact.title}: local bytes have not been checked during this run.` });
      }
      const state = artifactFindings.some((item) => item.state === 'BLOCKED') ? 'BLOCKED'
        : artifactFindings.some((item) => item.state === 'GAP') ? 'GAP'
          : artifactFindings.every((item) => item.state === 'PASS_LOCAL') ? 'PASS_LOCAL'
            : artifactFindings.some((item) => item.state === 'ILLUSTRATIVE') ? 'ILLUSTRATIVE'
              : artifactFindings.some((item) => item.state === 'UNVERIFIED') ? 'UNVERIFIED' : 'NOT_RUN';
      const evidenceClass = state === 'PASS_LOCAL' ? 'OBSERVED_LOCAL' : state === 'ILLUSTRATIVE' ? 'ILLUSTRATIVE_DEMO' : state === 'UNVERIFIED' ? 'IMPORTED_UNVERIFIED' : state === 'NOT_RUN' ? 'NOT_RUN' : 'OBSERVED_LOCAL';
      checks.push(makeCheck('artifact-evidence', 'Artifact bytes and provenance', state, evidenceClass, artifactFindings.map((item) => item.detail).join(' '), projectArtifacts.map((row) => row.id)));
    }

    if (!projectCheckpoints.length) {
      checks.push(makeCheck('checkpoint-evidence', 'Checkpoint and evidence trail', 'GAP', projectClass, 'No checkpoints are linked to this project; define observable checkpoints and mark unperformed checks NOT_RUN.', [project.id]));
    } else {
      const checkpointFindings = projectCheckpoints.map((item) => {
        const cls = recordEvidence(item);
        const linked = !item.contractId || contractById.get(item.contractId)?.projectId === projectId;
        if (!linked) return { state: 'GAP', evidenceClass: 'OBSERVED_LOCAL', detail: `${item.title}: contract link is missing or crosses project scope.` };
        if (cls === 'ILLUSTRATIVE_DEMO') return { state: 'ILLUSTRATIVE', evidenceClass: cls, detail: `${item.title}: synthetic checkpoint; it cannot satisfy acceptance.` };
        if (cls === 'IMPORTED_UNVERIFIED') return { state: 'UNVERIFIED', evidenceClass: cls, detail: `${item.title}: imported evidence note remains unverified.` };
        const notes = list(item.evidence).map(text).filter(Boolean);
        const saysNotRun = notes.some((note) => /^NOT_RUN\b|\bnot run\b/i.test(note));
        if (item.status !== 'recorded_local' || !notes.length || saysNotRun) return { state: 'NOT_RUN', evidenceClass: 'NOT_RUN', detail: `${item.title}: planned or explicitly NOT_RUN; no completed observation is claimed.` };
        return { state: 'SELF_RECORDED', evidenceClass: 'OBSERVED_LOCAL', detail: `${item.title}: self-recorded local note; it is not an independently reproduced test.` };
      });
      const state = checkpointFindings.some((item) => item.state === 'GAP') ? 'GAP'
        : checkpointFindings.every((item) => ['SELF_RECORDED', 'PASS_LOCAL'].includes(item.state)) && checkpointFindings.some((item) => item.state === 'SELF_RECORDED') ? 'SELF_RECORDED'
          : checkpointFindings.every((item) => item.state === 'PASS_LOCAL') ? 'PASS_LOCAL'
          : checkpointFindings.some((item) => item.state === 'ILLUSTRATIVE') ? 'ILLUSTRATIVE'
            : checkpointFindings.some((item) => item.state === 'UNVERIFIED') ? 'UNVERIFIED' : 'NOT_RUN';
      const evidenceClass = state === 'PASS_LOCAL' || state === 'SELF_RECORDED' ? 'OBSERVED_LOCAL' : state === 'ILLUSTRATIVE' ? 'ILLUSTRATIVE_DEMO' : state === 'UNVERIFIED' ? 'IMPORTED_UNVERIFIED' : 'NOT_RUN';
      checks.push(makeCheck('checkpoint-evidence', 'Checkpoint and evidence trail', state, evidenceClass, checkpointFindings.map((item) => item.detail).join(' '), projectCheckpoints.map((row) => row.id)));
    }

    const isCurrentGreenlight = (contract) => contract.greenlight?.status === 'given_local' && contract.greenlight.contractVersion === contract.version && contract.greenlight.contentSha256 === contract.contentSha256;
    const localGreenlights = projectContracts.filter(isCurrentGreenlight).length;
    const staleGreenlights = projectContracts.filter((contract) => contract.greenlight?.status === 'given_local' && !isCurrentGreenlight(contract)).length;
    checks.push(makeCheck('local-human-gate', 'Local human gate record', staleGreenlights ? 'BLOCKED' : localGreenlights ? 'PASS_LOCAL' : 'NOT_RUN', staleGreenlights || localGreenlights ? 'OBSERVED_LOCAL' : 'NOT_RUN', staleGreenlights ? `${staleGreenlights} local greenlight(s) do not match the current contract version and content hash; they are invalid.` : localGreenlights ? `${localGreenlights} contract(s) have a local greenlight bound to the current version and content hash. It is not authenticated approval and does not authorize an external action.` : 'No current local greenlight was recorded. This checker does not request, infer, or require one to inspect the packet.', projectContracts.map((row) => row.id)));
    checks.push(...ALWAYS_NOT_RUN.map((item) => makeCheck(item.id, item.title, 'NOT_RUN', 'NOT_RUN', item.detail, [])));

    const hasGap = checks.some((item) => item.state === 'GAP' || item.state === 'BLOCKED');
    const outcome = hasGap ? 'LOCAL_INPUTS_NEEDED' : 'LOCAL_RECORDS_REVIEWABLE';
    return Object.freeze({
      projectId: project.id,
      projectTitle: text(project.title) || project.id,
      mode: 'OFFLINE_LOCAL_RECORD_EVALUATION',
      outcome,
      checks,
      liveStatus: 'NOT_RUN',
      executionStatus: 'NOT_RUN',
      summary: hasGap ? 'Local record gaps need attention. Live room access, server readiness, agent execution, and independent review remain NOT_RUN.' : 'Local records have enough shape for a human to inspect. This is not an execution, authorization, or live-readiness verdict.',
      wasmReceiptCheck: boundWasmReceiptCheck
    });
  }

  return Object.freeze({ PLAN_FORMAT, EVIDENCE, CHECK_STATES, ALWAYS_NOT_RUN, validatePlan, resolveImplementationStatus, projectFlightCheck, recordEvidence });
});
