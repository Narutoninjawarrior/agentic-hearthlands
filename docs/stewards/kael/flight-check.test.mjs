import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import core from './flight-check-core.js';
import plan from './workboard-plan.generated.js';

const root = dirname(fileURLToPath(import.meta.url));
const clone = (value) => JSON.parse(JSON.stringify(value));
const localProject = () => ({ id: 'p:rooms', title: 'Local Room Builder', summary: 'Owner-maintained local project record.', stage: 'active', tags: ['local'], evidenceClass: 'USER_LOCAL', createdAt: '2026-12-12T00:00:00.000Z' });
const localContract = (overrides = {}) => ({
  id: 'c:worker', projectId: 'p:rooms', title: 'Review bounded worker contract', purpose: 'Create a reviewable local contract.', agentTarget: 'Any chosen agent; no dispatch',
  version: 1, contentSha256: 'a'.repeat(64),
  scopeIn: ['Implement static contract checks'], scopeOut: ['No live endpoints or execution'], inputs: ['Current offline plan'], deliverables: ['Code and test evidence'],
  acceptance: ['Unit tests pass'], checkpoints: ['Record command and outcome'], reviewerTarget: 'Independent reviewer to be selected by owner',
  stopConditions: ['Stop if room or identity scope is unknown'], riskLevel: 'medium', status: 'draft',
  greenlight: { required: true, status: 'not_given', actor: null, at: null, note: 'Not approved.' }, evidenceClass: 'USER_LOCAL', createdAt: '2026-12-12T00:01:00.000Z', ...overrides
});
const localArtifact = (overrides = {}) => ({
  id: 'a:plan', title: 'Offline plan', kind: 'document', projectId: 'p:rooms', summary: 'Selected local file.', sourceType: 'local-file',
  evidenceClass: 'USER_LOCAL_FILE', fileName: 'plan.json', mediaType: 'application/json', byteSize: 9,
  sha256: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', tags: [], createdAt: '2026-12-12T00:02:00.000Z', blobId: 'blob:plan', ...overrides
});
const localCheckpoint = (overrides = {}) => ({
  id: 'k:test', projectId: 'p:rooms', contractId: 'c:worker', title: 'Local verification note', status: 'recorded_local',
  evidence: ['Ran node --test; exit code 0 (local note only).'], evidenceClass: 'USER_LOCAL', createdAt: '2026-12-12T00:03:00.000Z', ...overrides
});
const completeBundle = () => ({ format: 'hearthlands-kael-workbench', version: 2, exportedAt: '2026-12-12T00:00:00.000Z', evidenceClass: 'LOCAL_WORKBENCH_EXPORT',
  projects: [localProject()], artifacts: [localArtifact()], contracts: [localContract()], checkpoints: [localCheckpoint()], events: [], attachments: [] });

test('plan is a 12-slice imported proposal and every implementation remains NOT_RUN', () => {
  assert.equal(plan.slices.length, 12);
  assert.deepEqual(core.validatePlan(plan), []);
  assert.ok(plan.slices.every((slice) => slice.proposalStatus === 'PROPOSED' && slice.implementationStatus === 'NOT_RUN' && slice.evidenceClass === 'IMPORTED_UNVERIFIED'));
  assert.equal(plan.source.evidenceClass, 'IMPORTED_UNVERIFIED');
  assert.equal(plan.source.implementationStatus, 'NOT_RUN');
});

test('recommended order is dependency-safe and ends with the regression/CI slice', () => {
  const positions = new Map(plan.recommendedOrder.map((id, index) => [id, index]));
  for (const slice of plan.slices) for (const dependency of slice.dependsOn) assert.ok(positions.get(dependency) < positions.get(slice.id), `${slice.id} must follow ${dependency}`);
  assert.equal(plan.recommendedOrder[0], 'slice-01-wasm-toolkit');
  assert.equal(plan.recommendedOrder.at(-1), 'slice-12-regression-ci');
  assert.equal(plan.preconditions[0].status, 'NOT_RUN');
});

test('plan validator rejects duplicate IDs, missing dependency references, cycles, and out-of-order prerequisites', () => {
  const duplicate = clone(plan); duplicate.slices[1].id = duplicate.slices[0].id;
  assert.ok(core.validatePlan(duplicate).some((error) => error.includes('duplicate slice id')));
  const missing = clone(plan); missing.slices[0].dependsOn = ['slice-does-not-exist'];
  assert.ok(core.validatePlan(missing).some((error) => error.includes('unknown dependency')));
  const cycle = clone(plan); cycle.slices.find((slice) => slice.id === 'slice-01-wasm-toolkit').dependsOn = ['slice-06-framing']; cycle.slices.find((slice) => slice.id === 'slice-06-framing').dependsOn = ['slice-01-wasm-toolkit'];
  assert.ok(core.validatePlan(cycle).some((error) => error.includes('dependency cycle')));
  const order = clone(plan); order.recommendedOrder = [...order.recommendedOrder].reverse();
  assert.ok(core.validatePlan(order).some((error) => error.includes('must appear earlier')));
});

test('a slice can leave NOT_RUN only with a ledger receipt that the verifier accepts', () => {
  const changed = clone(plan); changed.slices[0].implementationStatus = 'RECEIPT_BACKED'; changed.slices[0].implementationReceiptId = 'receipt:slice-01';
  assert.ok(core.validatePlan(changed).some((error) => error.includes('requires a verified ledger receipt')));
  assert.ok(core.validatePlan(changed, { verifyLedgerReceipt: () => false }).some((error) => error.includes('requires a verified ledger receipt')));
  assert.deepEqual(core.validatePlan(changed, { verifyLedgerReceipt: (id, slice) => id === 'receipt:slice-01' && slice.id === 'slice-01-wasm-toolkit' }), []);
  assert.equal(core.resolveImplementationStatus(changed.slices[0], () => false), 'NOT_RUN');
  assert.equal(core.resolveImplementationStatus(changed.slices[0], () => true), 'RECEIPT_BACKED');
  const missing = clone(plan); missing.slices[0].implementationStatus = 'RECEIPT_BACKED';
  assert.ok(core.validatePlan(missing).some((error) => error.includes('requires a ledger receipt ID')));
});

test('no project selection cannot produce an implicit project or live readiness result', () => {
  const result = core.projectFlightCheck(completeBundle(), '', {});
  assert.equal(result.outcome, 'PROJECT_NOT_SELECTED');
  assert.equal(result.liveStatus, 'NOT_RUN');
  assert.equal(result.executionStatus, 'NOT_RUN');
  assert.ok(result.checks.filter((check) => check.id !== 'project-anchor').every((check) => check.state === 'NOT_RUN'));
});

test('synthetic project and checkpoint evidence remain illustrative and runtime status remains NOT_RUN', () => {
  const bundle = completeBundle();
  bundle.projects[0].evidenceClass = 'ILLUSTRATIVE_DEMO';
  bundle.contracts[0].evidenceClass = 'ILLUSTRATIVE_DEMO';
  bundle.artifacts[0] = { ...bundle.artifacts[0], sourceType: 'demo', evidenceClass: 'ILLUSTRATIVE_DEMO', blobId: null };
  bundle.checkpoints[0].evidenceClass = 'ILLUSTRATIVE_DEMO';
  const result = core.projectFlightCheck(bundle, 'p:rooms', { 'a:plan': { state: 'PASS_LOCAL', evidenceClass: 'OBSERVED_LOCAL', detail: 'Must not override a demo source.' } });
  assert.equal(result.checks.find((check) => check.id === 'project-anchor').state, 'ILLUSTRATIVE');
  assert.equal(result.checks.find((check) => check.id === 'artifact-evidence').state, 'ILLUSTRATIVE');
  assert.equal(result.checks.find((check) => check.id === 'checkpoint-evidence').state, 'ILLUSTRATIVE');
  assert.equal(result.executionStatus, 'NOT_RUN');
});

test('contract flight-check calls out missing reviewer and stop conditions', () => {
  const bundle = completeBundle();
  delete bundle.contracts[0].reviewerTarget;
  delete bundle.contracts[0].stopConditions;
  const result = core.projectFlightCheck(bundle, 'p:rooms', { 'a:plan': { state: 'PASS_LOCAL', evidenceClass: 'OBSERVED_LOCAL', detail: 'Digest matches.' } });
  const contractCheck = result.checks.find((check) => check.id === 'contract-shape');
  assert.equal(contractCheck.state, 'GAP');
  assert.match(contractCheck.detail, /independent reviewer target/);
  assert.match(contractCheck.detail, /stop conditions/);
  assert.equal(result.outcome, 'LOCAL_INPUTS_NEEDED');
});

test('complete local record packet is reviewable locally but never considered executable or authorized', () => {
  const bundle = completeBundle();
  const result = core.projectFlightCheck(bundle, 'p:rooms', { 'a:plan': { state: 'PASS_LOCAL', evidenceClass: 'OBSERVED_LOCAL', detail: 'SHA-256 matches bytes currently held in this browser.' } });
  assert.equal(result.outcome, 'LOCAL_RECORDS_REVIEWABLE');
  assert.equal(result.checks.find((check) => check.id === 'contract-shape').state, 'PASS_LOCAL');
  assert.equal(result.checks.find((check) => check.id === 'artifact-evidence').state, 'PASS_LOCAL');
  assert.equal(result.checks.find((check) => check.id === 'checkpoint-evidence').state, 'SELF_RECORDED');
  assert.equal(result.checks.find((check) => check.id === 'room-authority').state, 'NOT_RUN');
  assert.equal(result.checks.find((check) => check.id === 'runtime-execution').state, 'NOT_RUN');
  assert.equal(result.checks.find((check) => check.id === 'agent-dispatch').state, 'NOT_RUN');
  assert.equal(result.checks.find((check) => check.id === 'independent-review').state, 'NOT_RUN');
  assert.equal(result.liveStatus, 'NOT_RUN');
  assert.equal(result.executionStatus, 'NOT_RUN');
  assert.match(result.summary, /not an execution, authorization, or live-readiness verdict/);
});

test('a digest mismatch blocks the local artifact check without making a live security claim', () => {
  const result = core.projectFlightCheck(completeBundle(), 'p:rooms', { 'a:plan': { state: 'BLOCKED', evidenceClass: 'OBSERVED_LOCAL', detail: 'SHA-256 mismatch for locally stored bytes.' } });
  assert.equal(result.checks.find((check) => check.id === 'artifact-evidence').state, 'BLOCKED');
  assert.equal(result.outcome, 'LOCAL_INPUTS_NEEDED');
  assert.equal(result.executionStatus, 'NOT_RUN');
});

test('imported project and file claims cannot be promoted by a local digest-check map', () => {
  const bundle = completeBundle();
  bundle.projects[0].evidenceClass = 'IMPORTED_UNVERIFIED';
  bundle.artifacts[0].evidenceClass = 'IMPORTED_UNVERIFIED';
  bundle.artifacts[0].sourceType = 'imported';
  const result = core.projectFlightCheck(bundle, 'p:rooms', { 'a:plan': { state: 'PASS_LOCAL', evidenceClass: 'OBSERVED_LOCAL', detail: 'Injected local check must be ignored.' } });
  assert.equal(result.checks.find((check) => check.id === 'project-anchor').state, 'UNVERIFIED');
  assert.equal(result.checks.find((check) => check.id === 'artifact-evidence').state, 'UNVERIFIED');
});

test('cross-project checkpoint linkage is a gap instead of an implicit room/project fallback', () => {
  const bundle = completeBundle();
  bundle.projects.push({ ...localProject(), id: 'p:other', title: 'Other project' });
  bundle.checkpoints[0].projectId = 'p:other';
  const result = core.projectFlightCheck(bundle, 'p:rooms', { 'a:plan': { state: 'PASS_LOCAL', evidenceClass: 'OBSERVED_LOCAL', detail: 'Digest matches.' } });
  assert.equal(result.checks.find((check) => check.id === 'record-linkage').state, 'GAP');
  assert.equal(result.checks.find((check) => check.id === 'checkpoint-evidence').state, 'GAP');
});

test('planned or explicitly NOT_RUN checkpoints do not count as completed evidence', () => {
  const bundle = completeBundle();
  bundle.checkpoints[0].status = 'planned';
  bundle.checkpoints[0].evidence = ['NOT_RUN — not executed'];
  const result = core.projectFlightCheck(bundle, 'p:rooms', { 'a:plan': { state: 'PASS_LOCAL', evidenceClass: 'OBSERVED_LOCAL', detail: 'Digest matches.' } });
  assert.equal(result.checks.find((check) => check.id === 'checkpoint-evidence').state, 'NOT_RUN');
});

test('a local greenlight is displayed as a local record and does not change live authority state', () => {
  const bundle = completeBundle();
  bundle.contracts[0].greenlight = { required: true, status: 'given_local', actor: 'Local browser user', at: '2026-12-12T00:10:00.000Z', contractVersion: 1, contentSha256: bundle.contracts[0].contentSha256, note: 'Local confirmation only.' };
  const result = core.projectFlightCheck(bundle, 'p:rooms', { 'a:plan': { state: 'PASS_LOCAL', evidenceClass: 'OBSERVED_LOCAL', detail: 'Digest matches.' } });
  assert.equal(result.checks.find((check) => check.id === 'local-human-gate').state, 'PASS_LOCAL');
  assert.match(result.checks.find((check) => check.id === 'local-human-gate').detail, /not authenticated approval/);
  assert.equal(result.checks.find((check) => check.id === 'room-authority').state, 'NOT_RUN');
});

test('generated browser plan matches the canonical JSON and schema describes a closed offline format', () => {
  const sourcePlan = JSON.parse(readFileSync(resolve(root, 'workboard-plan.v1.json'), 'utf8'));
  assert.deepEqual(plan, sourcePlan);
  const schema = JSON.parse(readFileSync(resolve(root, 'workboard-plan.schema.json'), 'utf8'));
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(schema.properties.format.const, core.PLAN_FORMAT);
  assert.equal(schema.properties.slices.minItems, 12);
  assert.equal(schema.properties.slices.maxItems, 12);
  assert.equal(schema.$defs.source.properties.implementationStatus.const, 'NOT_RUN');
  assert.equal(schema.additionalProperties, false);
});

test('all live or external checks are pinned to NOT_RUN in the engine contract', () => {
  assert.ok(core.ALWAYS_NOT_RUN.length >= 6);
  assert.ok(core.ALWAYS_NOT_RUN.every((check) => check.id && check.detail.startsWith('NOT_RUN')));
  const result = core.projectFlightCheck(completeBundle(), 'p:rooms', { 'a:plan': { state: 'PASS_LOCAL', evidenceClass: 'OBSERVED_LOCAL', detail: 'Digest matches.' } });
  assert.ok(result.checks.filter((check) => ['room-authority', 'runtime-execution', 'agent-dispatch', 'independent-review', 'live-posture', 'live-events'].includes(check.id)).every((check) => check.state === 'NOT_RUN'));
});
