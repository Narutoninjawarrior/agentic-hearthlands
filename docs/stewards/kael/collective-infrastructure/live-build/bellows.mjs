/**
 * Bellows: bounded intent -> proposal graphs.
 *
 * This module only validates and constructs inert JSON data. It does not execute
 * actions, access an artifact store, grant approval, emit traces, use a network,
 * or write files. A caller may connect the returned artifact preconditions to a
 * separately owned artifact store using the documented content-hash contract.
 */

export const BELLOW_SCHEMA_VERSION = 'bellows.proposal.v1';
export const MAX_OPERATIONS = 64;
export const MAX_CAPABILITIES = 32;
export const MAX_DEPENDENCIES_PER_OPERATION = 16;
export const MAX_STRING_LENGTH = 256;
export const MAX_FIELDS = 32;
export const MAX_PIPELINE_STEPS = 32;
export const MAX_BUDGET = Object.freeze({ operations: MAX_OPERATIONS, cost: 10000, bytes: 10_000_000 });

export const COMPONENTS = Object.freeze(['form', 'data-pipeline', 'wasm4-metadata', 'scene3d']);
export const ACTIONS = Object.freeze([
  'form.define',
  'pipeline.map',
  'pipeline.filter',
  'wasm4.describe',
  'scene3d.describe-room',
]);
export const CAPABILITIES = Object.freeze([
  'proposal:read-artifacts',
  'proposal:define-form',
  'proposal:transform-data',
  'proposal:describe-wasm4',
  'proposal:describe-scene3d',
]);

const ACTION_RULES = Object.freeze({
  'form.define': { component: 'form', capability: 'proposal:define-form' },
  'pipeline.map': { component: 'data-pipeline', capability: 'proposal:transform-data' },
  'pipeline.filter': { component: 'data-pipeline', capability: 'proposal:transform-data' },
  'wasm4.describe': { component: 'wasm4-metadata', capability: 'proposal:describe-wasm4' },
  'scene3d.describe-room': { component: 'scene3d', capability: 'proposal:describe-scene3d' },
});
const IDENTIFIER = /^[A-Za-z][A-Za-z0-9._:-]{0,95}$/;
const HASH = /^[a-f0-9]{64}$/;
const FORBIDDEN_TEXT = /<\/?[a-z][^>]*>|(?:javascript|data|vbscript):|(?:<script|on[a-z]+\s*=)/i;
const URL_TEXT = /https?:\/\//i;

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => isObject(value) && Object.hasOwn(value, key);
const sorted = value => Array.isArray(value) ? value.map(sorted) : isObject(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])])) : value;
export const deterministicJson = value => JSON.stringify(sorted(value));

function push(errors, path, message) { errors.push(`${path}: ${message}`); }
function string(errors, value, path, { id = false, max = MAX_STRING_LENGTH } = {}) {
  if (typeof value !== 'string' || value.length === 0 || value.length > max) { push(errors, path, `expected a non-empty string of at most ${max} characters`); return false; }
  if (FORBIDDEN_TEXT.test(value)) push(errors, path, 'HTML, scripts, and executable URL schemes are forbidden');
  if (URL_TEXT.test(value)) push(errors, path, 'arbitrary URLs are forbidden');
  if (id && !IDENTIFIER.test(value)) push(errors, path, 'invalid bounded identifier');
  return true;
}
function exactKeys(errors, value, allowed, path) {
  if (!isObject(value)) { push(errors, path, 'expected an object'); return; }
  for (const key of Object.keys(value)) if (!allowed.includes(key)) push(errors, `${path}.${key}`, 'unknown field');
}
function integer(errors, value, path, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) push(errors, path, `expected an integer from ${min} to ${max}`);
}
function array(errors, value, path, max) {
  if (!Array.isArray(value) || value.length > max) { push(errors, path, `expected an array of at most ${max} items`); return false; }
  return true;
}
function hashMap(errors, value, path) {
  if (!isObject(value)) { push(errors, path, 'expected an artifact-id to SHA-256 map'); return; }
  for (const [id, hash] of Object.entries(value)) {
    if (!IDENTIFIER.test(id)) push(errors, `${path}.${id}`, 'invalid artifact identifier');
    if (typeof hash !== 'string' || !HASH.test(hash)) push(errors, `${path}.${id}`, 'expected a lowercase SHA-256 hash');
  }
}

function validateField(field, path, errors) {
  exactKeys(errors, field, ['name', 'label', 'type', 'required', 'options'], path);
  string(errors, field?.name, `${path}.name`, { id: true });
  string(errors, field?.label, `${path}.label`);
  if (!['text', 'number', 'boolean', 'select'].includes(field?.type)) push(errors, `${path}.type`, 'unsupported field type');
  if (typeof field?.required !== 'boolean') push(errors, `${path}.required`, 'expected a boolean');
  if (field?.type === 'select') {
    if (!array(errors, field.options, `${path}.options`, 32) || field.options.length === 0) push(errors, `${path}.options`, 'select fields need 1..32 options');
    else field.options.forEach((option, i) => string(errors, option, `${path}.options[${i}]`));
  } else if (own(field ?? {}, 'options')) push(errors, `${path}.options`, 'options are only valid for select fields');
}

function validateArgs(action, args, path, errors) {
  if (!isObject(args)) { push(errors, path, 'expected an object'); return; }
  if (action === 'form.define') {
    exactKeys(errors, args, ['formId', 'title', 'fields'], path);
    string(errors, args.formId, `${path}.formId`, { id: true });
    string(errors, args.title, `${path}.title`);
    if (array(errors, args.fields, `${path}.fields`, MAX_FIELDS)) {
      const names = new Set();
      args.fields.forEach((field, i) => { validateField(field, `${path}.fields[${i}]`, errors); if (field?.name && names.has(field.name)) push(errors, `${path}.fields[${i}].name`, 'duplicate field name'); names.add(field?.name); });
    }
  } else if (action === 'pipeline.map') {
    exactKeys(errors, args, ['inputArtifact', 'outputArtifact', 'projection'], path);
    string(errors, args.inputArtifact, `${path}.inputArtifact`, { id: true });
    string(errors, args.outputArtifact, `${path}.outputArtifact`, { id: true });
    if (!isObject(args.projection) || Object.keys(args.projection).length === 0 || Object.keys(args.projection).length > 32) push(errors, `${path}.projection`, 'expected 1..32 field-to-field mappings');
    else for (const [from, to] of Object.entries(args.projection)) { string(errors, from, `${path}.projection key`, { id: true }); string(errors, to, `${path}.projection.${from}`, { id: true }); }
  } else if (action === 'pipeline.filter') {
    exactKeys(errors, args, ['inputArtifact', 'outputArtifact', 'field', 'operator', 'value'], path);
    string(errors, args.inputArtifact, `${path}.inputArtifact`, { id: true });
    string(errors, args.outputArtifact, `${path}.outputArtifact`, { id: true });
    string(errors, args.field, `${path}.field`, { id: true });
    if (!['equals', 'notEquals', 'exists'].includes(args.operator)) push(errors, `${path}.operator`, 'unsupported filter operator');
    if (args.operator !== 'exists' && !['string', 'number', 'boolean'].includes(typeof args.value)) push(errors, `${path}.value`, 'expected a scalar filter value');
    if (args.operator === 'exists' && own(args, 'value')) push(errors, `${path}.value`, 'value is not allowed for exists');
  } else if (action === 'wasm4.describe') {
    exactKeys(errors, args, ['title', 'width', 'height', 'palette', 'memoryPages'], path);
    string(errors, args.title, `${path}.title`);
    integer(errors, args.width, `${path}.width`, 1, 160);
    integer(errors, args.height, `${path}.height`, 1, 160);
    if (!Array.isArray(args.palette) || args.palette.length < 1 || args.palette.length > 4) push(errors, `${path}.palette`, 'expected 1..4 colors');
    else args.palette.forEach((color, i) => { if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color)) push(errors, `${path}.palette[${i}]`, 'expected a #RRGGBB color'); });
    integer(errors, args.memoryPages, `${path}.memoryPages`, 1, 4);
  } else if (action === 'scene3d.describe-room') {
    exactKeys(errors, args, ['roomId', 'title', 'dimensions', 'nodes'], path);
    string(errors, args.roomId, `${path}.roomId`, { id: true });
    string(errors, args.title, `${path}.title`);
    exactKeys(errors, args.dimensions, ['width', 'depth', 'height'], `${path}.dimensions`);
    for (const dimension of ['width', 'depth']) integer(errors, args.dimensions?.[dimension], `${path}.dimensions.${dimension}`, 1, 50);
    integer(errors, args.dimensions?.height, `${path}.dimensions.height`, 2, 20);
    if (!Array.isArray(args.nodes) || args.nodes.length < 1 || args.nodes.length > 64) push(errors, `${path}.nodes`, 'expected 1..64 bounded placeholder nodes');
    else {
      const nodeIds = new Set();
      args.nodes.forEach((node, index) => {
        const nodePath = `${path}.nodes[${index}]`;
        exactKeys(errors, node, ['id', 'name', 'assetSlot', 'primitive', 'category', 'position', 'scale', 'rotation', 'color', 'replaceable'], nodePath);
        string(errors, node?.id, `${nodePath}.id`, { id: true });
        if (nodeIds.has(node?.id)) push(errors, `${nodePath}.id`, 'duplicate node id');
        nodeIds.add(node?.id);
        string(errors, node?.name, `${nodePath}.name`);
        string(errors, node?.assetSlot, `${nodePath}.assetSlot`, { id: true });
        if (!['cube', 'sphere', 'cylinder', 'torus'].includes(node?.primitive)) push(errors, `${nodePath}.primitive`, 'primitive must be an allowlisted placeholder');
        if (node?.category !== undefined && !['terrain', 'water', 'energy', 'living', 'community', 'infrastructure'].includes(node.category)) push(errors, `${nodePath}.category`, 'category must be an allowlisted scene label');
        for (const [key, low, high, allowZero] of [['position', -50, 50, true], ['scale', 0.05, 50, false]]) {
          const vector = node?.[key];
          if (!Array.isArray(vector) || vector.length !== 3 || vector.some(value => typeof value !== 'number' || !Number.isFinite(value) || value < low || value > high || (!allowZero && value <= 0))) push(errors, `${nodePath}.${key}`, `expected three finite values in ${low}..${high}`);
        }
        if (node?.rotation !== undefined && (!Array.isArray(node.rotation) || node.rotation.length !== 3 || node.rotation.some(value => typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 360))) push(errors, `${nodePath}.rotation`, 'expected three finite Euler angles in -360..360 degrees');
        if (typeof node?.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(node.color)) push(errors, `${nodePath}.color`, 'expected a #RRGGBB placeholder color');
        if (node?.replaceable !== true) push(errors, `${nodePath}.replaceable`, 'scene nodes must remain explicitly replaceable placeholders');
      });
    }
  }
}

export function validateBellows(value, { grantedCapabilities } = {}) {
  const errors = [];
  exactKeys(errors, value, ['schemaVersion', 'proposalId', 'intent', 'artifactPreconditions', 'capabilities', 'budget', 'operations'], '$');
  if (value?.schemaVersion !== BELLOW_SCHEMA_VERSION) push(errors, '$.schemaVersion', `must equal ${BELLOW_SCHEMA_VERSION}`);
  string(errors, value?.proposalId, '$.proposalId', { id: true });
  exactKeys(errors, value?.intent, ['intentId', 'kind', 'summary'], '$.intent');
  string(errors, value?.intent?.intentId, '$.intent.intentId', { id: true });
  if (!['form', 'data-pipeline', 'wasm4-metadata', 'scene3d-room'].includes(value?.intent?.kind)) push(errors, '$.intent.kind', 'unsupported intent kind');
  string(errors, value?.intent?.summary, '$.intent.summary');
  if (!Array.isArray(value?.artifactPreconditions) || value.artifactPreconditions.length < 1 || value.artifactPreconditions.length > 32) push(errors, '$.artifactPreconditions', 'expected 1..32 preconditions');
  const preconditionIds = new Set();
  if (Array.isArray(value?.artifactPreconditions)) value.artifactPreconditions.forEach((entry, i) => { exactKeys(errors, entry, ['artifactId', 'sha256'], `$.artifactPreconditions[${i}]`); string(errors, entry?.artifactId, `$.artifactPreconditions[${i}].artifactId`, { id: true }); if (preconditionIds.has(entry?.artifactId)) push(errors, `$.artifactPreconditions[${i}].artifactId`, 'duplicate artifact precondition id'); preconditionIds.add(entry?.artifactId); if (typeof entry?.sha256 !== 'string' || !HASH.test(entry.sha256)) push(errors, `$.artifactPreconditions[${i}].sha256`, 'expected a lowercase SHA-256 hash'); });
  if (!array(errors, value?.capabilities, '$.capabilities', MAX_CAPABILITIES)) { /* reported above */ } else value.capabilities.forEach((cap, i) => { if (!CAPABILITIES.includes(cap)) push(errors, `$.capabilities[${i}]`, 'capability is not allowlisted'); });
  exactKeys(errors, value?.budget, ['maxOperations', 'maxCost', 'maxBytes'], '$.budget');
  integer(errors, value?.budget?.maxOperations, '$.budget.maxOperations', 1, MAX_BUDGET.operations);
  integer(errors, value?.budget?.maxCost, '$.budget.maxCost', 0, MAX_BUDGET.cost);
  integer(errors, value?.budget?.maxBytes, '$.budget.maxBytes', 0, MAX_BUDGET.bytes);
  if (!array(errors, value?.operations, '$.operations', MAX_OPERATIONS) || value.operations.length === 0) push(errors, '$.operations', 'expected 1..64 operations');
  const ids = new Set();
  const capabilities = new Set(Array.isArray(grantedCapabilities) ? grantedCapabilities : []);
  let cost = 0; let bytes = 0;
  if (Array.isArray(value?.operations)) value.operations.forEach((op, i) => {
    const p = `$.operations[${i}]`; exactKeys(errors, op, ['id', 'component', 'action', 'dependsOn', 'capabilities', 'artifactHashes', 'args', 'cost', 'bytes'], p);
    string(errors, op?.id, `${p}.id`, { id: true }); if (ids.has(op?.id)) push(errors, `${p}.id`, 'duplicate operation id'); ids.add(op?.id);
    if (!COMPONENTS.includes(op?.component)) push(errors, `${p}.component`, 'component is not allowlisted');
    if (!ACTIONS.includes(op?.action)) push(errors, `${p}.action`, 'action is not allowlisted');
    const rule = ACTION_RULES[op?.action]; if (rule && op?.component !== rule.component) push(errors, `${p}.component`, 'does not match action component');
    if (!array(errors, op?.dependsOn, `${p}.dependsOn`, MAX_DEPENDENCIES_PER_OPERATION)) { /* reported */ } else { const seen = new Set(); op.dependsOn.forEach((dep, j) => { string(errors, dep, `${p}.dependsOn[${j}]`, { id: true }); if (seen.has(dep)) push(errors, `${p}.dependsOn[${j}]`, 'duplicate dependency'); seen.add(dep); }); }
    if (!array(errors, op?.capabilities, `${p}.capabilities`, 8)) { /* reported */ } else op.capabilities.forEach((cap, j) => { if (!CAPABILITIES.includes(cap)) push(errors, `${p}.capabilities[${j}]`, 'capability is not allowlisted'); if (!capabilities.has(cap)) push(errors, `${p}.capabilities[${j}]`, 'capability was not granted'); });
    if (rule && (!Array.isArray(op?.capabilities) || !op.capabilities.includes(rule.capability))) push(errors, `${p}.capabilities`, `must include ${rule.capability}`);
    if (rule && (!Array.isArray(value?.capabilities) || !value.capabilities.includes(rule.capability))) push(errors, `${p}.capabilities`, `must be declared by proposal: ${rule.capability}`);
    hashMap(errors, op?.artifactHashes, `${p}.artifactHashes`);
    validateArgs(op?.action, op?.args, `${p}.args`, errors);
    integer(errors, op?.cost, `${p}.cost`, 0, MAX_BUDGET.cost); integer(errors, op?.bytes, `${p}.bytes`, 0, MAX_BUDGET.bytes); cost += Number(op?.cost) || 0; bytes += Number(op?.bytes) || 0;
  });
  if (Number.isInteger(value?.budget?.maxOperations) && (value?.operations?.length ?? 0) > value.budget.maxOperations) push(errors, '$.budget.maxOperations', 'aggregate operation count exceeded');
  if (cost > (value?.budget?.maxCost ?? -1)) push(errors, '$.budget.maxCost', 'aggregate operation cost exceeded');
  if (bytes > (value?.budget?.maxBytes ?? -1)) push(errors, '$.budget.maxBytes', 'aggregate operation bytes exceeded');
  const preconditions = new Map(Array.isArray(value?.artifactPreconditions) ? value.artifactPreconditions.map(entry => [entry?.artifactId, entry?.sha256]) : []);
  if (Array.isArray(value?.operations)) value.operations.forEach((op, i) => {
    if (!isObject(op) || !isObject(op.artifactHashes)) return;
    for (const [artifact, hash] of Object.entries(op.artifactHashes)) if (preconditions.get(artifact) !== hash) push(errors, `$.operations[${i}].artifactHashes.${artifact}`, 'does not match a proposal artifact precondition');
    for (const artifact of preconditions.keys()) if (!Object.hasOwn(op.artifactHashes, artifact)) push(errors, `$.operations[${i}].artifactHashes`, `must bind proposal artifact precondition ${artifact}`);
  });
  if (ids.size === (value?.operations?.length ?? 0) && Array.isArray(value?.operations)) for (const [i, op] of value.operations.entries()) if (isObject(op) && Array.isArray(op.dependsOn)) for (const dep of op.dependsOn) if (!ids.has(dep)) push(errors, `$.operations[${i}].dependsOn`, `unknown operation ${dep}`);
  const visiting = new Set(); const visited = new Set(); const byId = new Map((value?.operations ?? []).map(op => [op?.id, op]));
  function visit(id) { if (visiting.has(id)) return true; if (visited.has(id)) return false; visiting.add(id); const dependsOn = byId.get(id)?.dependsOn; const cycle = (Array.isArray(dependsOn) ? dependsOn : []).some(visit); visiting.delete(id); visited.add(id); return cycle; }
  for (const id of byId.keys()) if (visit(id)) { push(errors, '$.operations', 'dependency graph contains a cycle'); break; }
  return [...new Set(errors)];
}

export function assertValidBellows(value, options) { const errors = validateBellows(value, options); if (errors.length) throw new TypeError(`invalid Bellows proposal: ${errors.join('; ')}`); return value; }
export function validateComponentGraph(value, options) { return validateBellows(value, options); }

export function buildForm({ proposalId, intentId, title, fields, artifactPreconditions = [], capabilities = ['proposal:define-form'], budget = { maxOperations: 1, maxCost: 1, maxBytes: 4096 }, formId = 'form:main' }) {
  return proposal(proposalId, { intentId, kind: 'form', summary: title }, artifactPreconditions, capabilities, budget, [{ id: 'op:form', component: 'form', action: 'form.define', dependsOn: [], capabilities, artifactHashes: Object.fromEntries(artifactPreconditions.map(x => [x.artifactId, x.sha256])), args: { formId, title, fields }, cost: 1, bytes: 1024 }]);
}
export function buildDeclarativeDataPipeline({ proposalId, intentId, summary, steps, artifactPreconditions = [], capabilities = ['proposal:transform-data'], budget = { maxOperations: steps?.length ?? 1, maxCost: steps?.length ?? 1, maxBytes: 8192 } }) {
  const operations = (steps ?? []).map((step, i) => ({ id: `op:step-${i + 1}`, component: 'data-pipeline', action: step.action, dependsOn: i ? [`op:step-${i}`] : [], capabilities, artifactHashes: Object.fromEntries(artifactPreconditions.map(x => [x.artifactId, x.sha256])), args: step.args, cost: 1, bytes: 1024 }));
  return proposal(proposalId, { intentId, kind: 'data-pipeline', summary }, artifactPreconditions, capabilities, budget, operations);
}
export function buildWasm4Metadata({ proposalId, intentId, title, width = 160, height = 160, palette, memoryPages = 1, artifactPreconditions = [], capabilities = ['proposal:describe-wasm4'], budget = { maxOperations: 1, maxCost: 1, maxBytes: 2048 } }) {
  return proposal(proposalId, { intentId, kind: 'wasm4-metadata', summary: title }, artifactPreconditions, capabilities, budget, [{ id: 'op:wasm4', component: 'wasm4-metadata', action: 'wasm4.describe', dependsOn: [], capabilities, artifactHashes: Object.fromEntries(artifactPreconditions.map(x => [x.artifactId, x.sha256])), args: { title, width, height, palette, memoryPages }, cost: 1, bytes: 512 }]);
}
export function build3DRoomScene({ proposalId, intentId, roomId, title, dimensions, nodes, artifactPreconditions = [], capabilities = ['proposal:describe-scene3d'], budget = { maxOperations: 1, maxCost: 1, maxBytes: 16384 } }) {
  return proposal(proposalId, { intentId, kind: 'scene3d-room', summary: title }, artifactPreconditions, capabilities, budget, [{ id: 'op:scene3d-room', component: 'scene3d', action: 'scene3d.describe-room', dependsOn: [], capabilities, artifactHashes: Object.fromEntries(artifactPreconditions.map(x => [x.artifactId, x.sha256])), args: { roomId, title, dimensions, nodes }, cost: 1, bytes: 8192 }]);
}
function proposal(proposalId, intent, artifactPreconditions, capabilities, budget, operations) { return { schemaVersion: BELLOW_SCHEMA_VERSION, proposalId, intent, artifactPreconditions, capabilities, budget, operations }; }
