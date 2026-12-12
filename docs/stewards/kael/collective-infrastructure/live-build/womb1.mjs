import { build3DRoomScene, validateBellows } from './bellows.mjs';
import { canonicalJson, sha256, WATERWHEEL_VERSION } from './waterwheel.mjs';

export const WOMB1_SCHEMA_VERSION = 'hearth.womb1.recipe-capsule/1';
const HASH = /^[0-9a-f]{64}$/;
const ID = /^[A-Za-z][A-Za-z0-9._:-]{0,95}$/;
const TEXT = value => typeof value === 'string' && value.length > 0 && value.length <= 240 && !/<|>|https?:\/\//i.test(value);

export function createWomb1RecipeCapsule() {
  const capsule = {
    schemaVersion: WOMB1_SCHEMA_VERSION,
    recipeId: 'womb1:world-builder-recipe',
    revision: 1,
    purpose: 'Prepare and compare bounded world-scene proposals; model execution remains disabled.',
    inputContract: { schemaVersion: 'hearth.scene3d-room.v1', maxNodes: 64, acceptedPrimitives: ['cube', 'sphere', 'cylinder', 'torus'] },
    outputContract: { schemaVersion: 'bellows.proposal.v1', intentKind: 'scene3d-room', disposition: 'proposal-only' },
    toolAllowlist: [],
    evaluation: {
      visibleCases: ['scene-schema-valid', 'room-scope-explicit', 'asset-slots-replaceable', 'water-energy-ecology-present'],
      refusalCases: ['unknown-primitive', 'cross-room-reference', 'unbounded-node-count', 'provider-execution-request'],
      heldOutCases: 'NOT_LOADED',
      scoring: 'Deterministic structural checks only; aesthetic judgment remains human review.',
    },
    model: { status: 'OFF', provider: null, inference: 'NOT_RUN' },
    approval: 'NOT_GRANTED',
  };
  return { ...capsule, capsuleSha256: sha256(canonicalJson(capsule)) };
}

export function verifyWomb1RecipeCapsule(capsule) {
  const errors = [];
  if (!capsule || typeof capsule !== 'object' || Array.isArray(capsule)) return ['capsule must be an object'];
  if (capsule.schemaVersion !== WOMB1_SCHEMA_VERSION) errors.push('unsupported capsule schema');
  if (!ID.test(capsule.recipeId ?? '')) errors.push('recipeId must be a bounded identifier');
  if (!Number.isSafeInteger(capsule.revision) || capsule.revision < 1) errors.push('revision must be a positive integer');
  if (!TEXT(capsule.purpose)) errors.push('purpose must be bounded plain text');
  if (!Array.isArray(capsule.toolAllowlist) || capsule.toolAllowlist.length !== 0) errors.push('Womb1 recipe must remain tool-free');
  if (capsule.model?.status !== 'OFF' || capsule.model?.provider !== null || capsule.model?.inference !== 'NOT_RUN') errors.push('model execution must remain OFF / NOT_RUN');
  if (capsule.approval !== 'NOT_GRANTED') errors.push('recipe cannot imply approval');
  if (!HASH.test(capsule.capsuleSha256 ?? '')) errors.push('capsuleSha256 must be a SHA-256 digest');
  if (HASH.test(capsule.capsuleSha256 ?? '')) {
    const { capsuleSha256, ...body } = capsule;
    if (sha256(canonicalJson(body)) !== capsuleSha256) errors.push('capsule hash mismatch');
  }
  return errors;
}

function validateManifestShape(scene) {
  const errors = [];
  if (!scene || typeof scene !== 'object' || Array.isArray(scene)) return ['scene manifest must be an object'];
  if (scene.schemaVersion !== 'hearth.scene3d-room.v1') errors.push('unsupported scene schema');
  if (!ID.test(scene.roomId ?? '')) errors.push('roomId must be a bounded identifier');
  if (!TEXT(scene.title)) errors.push('title must be bounded plain text');
  if (!scene.dimensions || ['width', 'depth', 'height'].some(key => !Number.isFinite(scene.dimensions[key]) || scene.dimensions[key] <= 0 || scene.dimensions[key] > 50)) errors.push('dimensions must be bounded positive numbers');
  if (!Array.isArray(scene.nodes) || scene.nodes.length < 1 || scene.nodes.length > 64) errors.push('nodes must contain 1..64 bounded entries');
  else {
    const ids = new Set();
    for (const [index, node] of scene.nodes.entries()) {
      if (!node || typeof node !== 'object' || Array.isArray(node)) { errors.push(`nodes[${index}] must be an object`); continue; }
      if (!ID.test(node.id ?? '') || ids.has(node.id)) errors.push(`nodes[${index}].id is invalid or duplicated`);
      ids.add(node.id);
      if (!TEXT(node.name) || !TEXT(node.assetSlot)) errors.push(`nodes[${index}] needs bounded name and replaceable assetSlot`);
      if (!['cube', 'sphere', 'cylinder', 'torus'].includes(node.primitive)) errors.push(`nodes[${index}] uses an unsupported primitive`);
      for (const key of ['position', 'scale']) {
        const v = node[key];
        if (!Array.isArray(v) || v.length !== 3 || v.some(x => !Number.isFinite(x) || Math.abs(x) > 50 || (key === 'scale' && x <= 0))) errors.push(`nodes[${index}].${key} is out of bounds`);
      }
      if (node.rotation !== undefined && (!Array.isArray(node.rotation) || node.rotation.length !== 3 || node.rotation.some(x => !Number.isFinite(x) || Math.abs(x) > 360))) errors.push(`nodes[${index}].rotation must be three bounded degrees`);
      if (node.category !== undefined && !['terrain', 'water', 'energy', 'living', 'community', 'infrastructure'].includes(node.category)) errors.push(`nodes[${index}].category is unsupported`);
      if (!/^#[0-9a-fA-F]{6}$/.test(node.color ?? '')) errors.push(`nodes[${index}].color must be #RRGGBB`);
      if (node.replaceable !== true) errors.push(`nodes[${index}] must remain replaceable`);
    }
  }
  return errors;
}

export function sceneMetrics(scene) {
  const categories = {};
  for (const node of scene.nodes ?? []) categories[node.category ?? 'uncategorized'] = (categories[node.category ?? 'uncategorized'] ?? 0) + 1;
  return { nodeCount: scene.nodes?.length ?? 0, categories, replaceableCount: (scene.nodes ?? []).filter(node => node.replaceable === true).length };
}

export function compareWorldCandidates(left, right) {
  const leftErrors = validateManifestShape(left);
  const rightErrors = validateManifestShape(right);
  if (leftErrors.length || rightErrors.length) return { comparable: false, leftErrors, rightErrors, disposition: 'HALT_REVIEW_REQUIRED' };
  const leftHash = sha256(canonicalJson(left));
  const rightHash = sha256(canonicalJson(right));
  const lm = sceneMetrics(left), rm = sceneMetrics(right);
  const categories = [...new Set([...Object.keys(lm.categories), ...Object.keys(rm.categories)])].sort();
  return {
    comparable: true,
    candidates: [
      { id: left.roomId, title: left.title, sha256: leftHash, metrics: lm },
      { id: right.roomId, title: right.title, sha256: rightHash, metrics: rm },
    ],
    categoryDelta: Object.fromEntries(categories.map(key => [key, (rm.categories[key] ?? 0) - (lm.categories[key] ?? 0)])),
    disposition: 'NO_AUTOMATIC_WINNER_HUMAN_CHOICE_REQUIRED',
  };
}

function appendOnce(wheel, { parentId = null, kind, payload }) {
  const contentHash = sha256(canonicalJson({ parentId, kind, payload }));
  const receiptId = sha256(canonicalJson({ contentHash, waterwheel: WATERWHEEL_VERSION }));
  return wheel.get(receiptId) ?? wheel.append({ parentId, kind, payload });
}

export function createWomb1CandidateOperations({ wheel, candidates, roomSlug }) {
  if (!wheel || typeof wheel.append !== 'function' || typeof wheel.get !== 'function') throw new TypeError('a real Waterwheel ReceiptStore is required');
  if (!ID.test(roomSlug ?? '') || !candidates || typeof candidates !== 'object') throw new TypeError('explicit roomSlug and candidate registry are required');
  const recipe = createWomb1RecipeCapsule();
  const candidate = id => {
    if (!ID.test(id ?? '') || !candidates[id]) throw Object.assign(new Error('scene candidate not found'), { code: 'NOT_FOUND' });
    if (candidates[id].roomId !== roomSlug) throw Object.assign(new Error('scene candidate roomId must match the authorized room'), { code: 'ROOM_SCOPE_REQUIRED', status: 403 });
    return candidates[id];
  };
  return {
    recipe,
    compare(leftId, rightId) {
      const comparison = compareWorldCandidates(candidate(leftId), candidate(rightId));
      if (!comparison.comparable) return comparison;
      comparison.candidates[0] = { ...comparison.candidates[0], id: leftId };
      comparison.candidates[1] = { ...comparison.candidates[1], id: rightId };
      const receipt = appendOnce(wheel, { kind: 'womb1-world-comparison', payload: { roomSlug, leftId, rightId, comparison, status: 'COMPARED_DATA_ONLY', execution: 'NOT_RUN', approval: 'NOT_GRANTED' } });
      return { ...comparison, receiptId: receipt.receiptId, evidenceClass: 'LOCAL_DATA_ONLY', execution: 'NOT_RUN', approval: 'NOT_GRANTED' };
    },
    validate(candidateId) {
      const scene = candidate(candidateId);
      const errors = validateManifestShape(scene);
      if (errors.length) return { valid: false, status: 'HALTED', errors, evidenceClass: 'LOCAL_DATA_ONLY', approval: 'NOT_GRANTED' };
      const sceneHash = sha256(canonicalJson(scene));
      const proposal = build3DRoomScene({
        proposalId: `proposal:${scene.roomId}`, intentId: `intent:${scene.roomId}`, roomId: scene.roomId, title: scene.title,
        dimensions: scene.dimensions, nodes: scene.nodes,
        artifactPreconditions: [{ artifactId: `scene:${scene.roomId}`, sha256: sceneHash }],
      });
      const proposalErrors = validateBellows(proposal, { grantedCapabilities: proposal.capabilities });
      if (proposalErrors.length) return { valid: false, status: 'HALTED', errors: proposalErrors, proposal, evidenceClass: 'LOCAL_DATA_ONLY', approval: 'NOT_GRANTED' };
      const payload = { roomSlug, candidateId, sceneHash, recipeSha256: recipe.capsuleSha256, proposal, status: 'VALIDATED_DATA_ONLY', execution: 'NOT_RUN', approval: 'NOT_GRANTED', makerChecker: 'NOT_RUN' };
      const receipt = appendOnce(wheel, { kind: 'womb1-scene-validation', payload });
      return { valid: true, status: 'VALIDATED_DATA_ONLY', errors: [], sceneHash, proposal, receiptId: receipt.receiptId, evidenceClass: 'LOCAL_STRUCTURAL_CHECK', execution: 'NOT_RUN', approval: 'NOT_GRANTED', makerChecker: 'NOT_RUN' };
    },
    fork(candidateId, parentReceiptId) {
      const scene = candidate(candidateId);
      const parent = wheel.get(parentReceiptId);
      if (!parent || parent.payload?.roomSlug !== roomSlug) throw Object.assign(new Error('fork parent must be an existing receipt in this room'), { code: 'PARENT_SCOPE_REQUIRED' });
      const sceneHash = sha256(canonicalJson(scene));
      const receipt = wheel.fork(parentReceiptId, { kind: 'womb1-scene-fork', payload: { roomSlug, candidateId, sceneHash, recipeSha256: recipe.capsuleSha256, execution: 'NOT_RUN', approval: 'NOT_GRANTED' } });
      return { status: 'FORKED_LOCAL_RECEIPT_ONLY', receiptId: receipt.receiptId, parentReceiptId, sceneHash, approval: 'NOT_GRANTED' };
    },
    halt(candidateId, parentReceiptId, reason = 'Human requested halt') {
      candidate(candidateId);
      if (!TEXT(reason)) throw new TypeError('halt reason must be bounded plain text');
      const parent = parentReceiptId ? wheel.get(parentReceiptId) : null;
      if (parentReceiptId && (!parent || parent.payload?.roomSlug !== roomSlug)) throw Object.assign(new Error('halt parent must be an existing receipt in this room'), { code: 'PARENT_SCOPE_REQUIRED' });
      const receipt = appendOnce(wheel, { parentId: parent?.receiptId ?? null, kind: 'womb1-candidate-halted', payload: { roomSlug, candidateId, reason, state: 'HALTED', activeInference: false, operationsExecuted: 0, approval: 'NOT_GRANTED' } });
      return { status: 'HALTED', receiptId: receipt.receiptId, activeInference: false, operationsExecuted: 0, approval: 'NOT_GRANTED' };
    },
  };
}

export { validateManifestShape as validateWorldManifest };
