#!/usr/bin/env node
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const root = dirname(fileURLToPath(import.meta.url));
const failures = [];
const pass = (message) => console.log(`PASS ${message}`);
const fail = (message) => failures.push(message);
const read = (name) => readFileSync(resolve(root, name), 'utf8');
let schema, data, workboardSchema, workboardPlan, handoffSchema, flightCheck, handoffPackage, reviewDisposition;
try { schema = JSON.parse(read('schema.json')); pass('schema.json parses as JSON'); } catch (error) { fail(`schema.json parse: ${error.message}`); }
try { data = JSON.parse(read('demo-data.json')); pass('demo-data.json parses as JSON'); } catch (error) { fail(`demo-data.json parse: ${error.message}`); }
try { workboardSchema = JSON.parse(read('workboard-plan.schema.json')); pass('workboard-plan.schema.json parses as JSON'); } catch (error) { fail(`workboard schema parse: ${error.message}`); }
try { workboardPlan = JSON.parse(read('workboard-plan.v1.json')); pass('workboard-plan.v1.json parses as JSON'); } catch (error) { fail(`workboard plan parse: ${error.message}`); }
try { handoffSchema = JSON.parse(read('flightcheck-handoff.schema.json')); pass('flightcheck-handoff.schema.json parses as JSON'); } catch (error) { fail(`handoff schema parse: ${error.message}`); }
try { const context = {}; runInNewContext(read('flight-check-core.js'), context); flightCheck = context.KaelFlightCheck; if (flightCheck?.validatePlan) pass('flight-check engine loads without network or runtime dependencies'); else fail('flight-check engine did not expose its offline API'); } catch (error) { fail(`flight-check engine load: ${error.message}`); }
try { const context = {}; runInNewContext(read('handoff-package.js'), context); handoffPackage = context.KaelHandoffPackage; if (handoffPackage?.createHandoff) pass('handoff package validator loads without network or runtime dependencies'); else fail('handoff package did not expose its local API'); } catch (error) { fail(`handoff package load: ${error.message}`); }
try { const context = {}; runInNewContext(read('review-disposition.js'), context); reviewDisposition = context.KaelReviewDisposition; if (reviewDisposition?.createDisposition && reviewDisposition?.validateDisposition) pass('review disposition engine loads without network or identity dependencies'); else fail('review disposition engine did not expose its local API'); } catch (error) { fail(`review disposition engine load: ${error.message}`); }

function resolveRef(ref, schemaRoot = schema) {
  if (!ref.startsWith('#/')) throw new Error(`Unsupported schema ref ${ref}`);
  return ref.slice(2).split('/').reduce((value, key) => value?.[key.replaceAll('~1', '/').replaceAll('~0', '~')], schemaRoot);
}
function schemaErrors(value, rule, path = '$', schemaRoot = schema) {
  if (rule.$ref) return schemaErrors(value, resolveRef(rule.$ref, schemaRoot), path, schemaRoot);
  const errors = [];
  if (rule.oneOf) {
    const matches = rule.oneOf.filter((candidate) => schemaErrors(value, candidate, path, schemaRoot).length === 0).length;
    if (matches !== 1) return [`${path}: expected exactly one oneOf branch, matched ${matches}`];
    return errors;
  }
  if (Object.hasOwn(rule, 'const') && value !== rule.const) errors.push(`${path}: expected ${JSON.stringify(rule.const)}`);
  if (rule.enum && !rule.enum.includes(value)) errors.push(`${path}: value is not in enum`);
  if (rule.type) {
    const valid = rule.type === 'object' ? value !== null && typeof value === 'object' && !Array.isArray(value)
      : rule.type === 'array' ? Array.isArray(value)
        : rule.type === 'integer' ? Number.isInteger(value)
          : rule.type === 'null' ? value === null
            : rule.type === 'number' ? typeof value === 'number' && Number.isFinite(value)
              : typeof value === rule.type;
    if (!valid) return [...errors, `${path}: expected ${rule.type}`];
  }
  if (typeof value === 'string') {
    if (rule.minLength !== undefined && value.length < rule.minLength) errors.push(`${path}: shorter than minLength`);
    if (rule.maxLength !== undefined && value.length > rule.maxLength) errors.push(`${path}: longer than maxLength`);
    if (rule.pattern && !(new RegExp(rule.pattern).test(value))) errors.push(`${path}: does not match pattern`);
    if (rule.format === 'date-time' && (!/^\d{4}-\d\d-\d\dT.+(?:Z|[+-]\d\d:\d\d)$/.test(value) || Number.isNaN(Date.parse(value)))) errors.push(`${path}: invalid date-time`);
  }
  if (Number.isInteger(value)) {
    if (rule.minimum !== undefined && value < rule.minimum) errors.push(`${path}: less than minimum`);
    if (rule.maximum !== undefined && value > rule.maximum) errors.push(`${path}: greater than maximum`);
  }
  if (Array.isArray(value)) {
    if (rule.minItems !== undefined && value.length < rule.minItems) errors.push(`${path}: fewer than minItems`);
    if (rule.maxItems !== undefined && value.length > rule.maxItems) errors.push(`${path}: more than maxItems`);
    if (rule.uniqueItems && new Set(value.map((item) => JSON.stringify(item))).size !== value.length) errors.push(`${path}: duplicate items`);
    if (rule.items) value.forEach((item, index) => errors.push(...schemaErrors(item, rule.items, `${path}[${index}]`, schemaRoot)));
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const key of rule.required ?? []) if (!Object.hasOwn(value, key)) errors.push(`${path}: missing required ${key}`);
    if (rule.additionalProperties === false) for (const key of Object.keys(value)) if (!Object.hasOwn(rule.properties ?? {}, key)) errors.push(`${path}: unexpected property ${key}`);
    for (const [key, childRule] of Object.entries(rule.properties ?? {})) if (Object.hasOwn(value, key)) errors.push(...schemaErrors(value[key], childRule, `${path}.${key}`, schemaRoot));
  }
  return errors;
}

let runtimeValidator;
try {
  const validatorContext = {};
  runInNewContext(read('bundle-validation.js'), validatorContext);
  runtimeValidator = validatorContext.KaelBundleValidation?.validateBundle;
  if (typeof runtimeValidator === 'function') pass('shared runtime bundle validator loads without dependencies');
  else fail('shared runtime validator did not expose validateBundle');
} catch (error) { fail(`runtime validator load: ${error.message}`); }

if (schema) {
  if (schema.$schema === 'https://json-schema.org/draft/2020-12/schema' && schema.type === 'object') pass('schema declares Draft 2020-12 object format');
  else fail('schema draft/type declaration is missing or unexpected');
  if (schema.$defs?.localWasmReceiptEnvelope?.additionalProperties === false && schema.$defs?.artifact?.properties?.wasmReceipt?.$ref === '#/$defs/localWasmReceiptEnvelope') pass('bundle schema allows only the closed optional WASM receipt envelope');
  else fail('bundle schema is missing a closed optional local WASM receipt envelope');
  for (const key of ['projects', 'artifacts', 'contracts', 'checkpoints', 'events', 'attachments']) {
    if (schema.required?.includes(key) && schema.properties?.[key]) pass(`schema requires ${key}`);
    else fail(`schema does not require/define ${key}`);
  }
  if (schema.$defs?.contract?.properties?.greenlight && schema.$defs?.contract?.properties?.agentTarget) pass('schema models agent-neutral target and explicit greenlight');
  else fail('schema lacks contract target/greenlight fields');
  const contractRequired = schema.$defs?.contract?.required ?? [];
  const contractV2Fields = ['reviewerTarget', 'stopConditions', 'version', 'contentSha256'];
  const greenlightRequired = schema.$defs?.greenlight?.required ?? [];
  const greenlightBindingFields = ['contractVersion', 'contentSha256'];
  if (contractV2Fields.every((field) => contractRequired.includes(field)) && greenlightBindingFields.every((field) => greenlightRequired.includes(field))) pass('v2 schema requires reviewer, stop conditions, contract version/hash, and greenlight binding fields');
  else fail('v2 schema does not require all reviewer/stop/version/hash/greenlight binding fields');
}

if (workboardSchema && workboardPlan) {
  if (workboardSchema.$schema === 'https://json-schema.org/draft/2020-12/schema' && workboardSchema.additionalProperties === false) pass('workboard schema is a closed Draft 2020-12 contract');
  else fail('workboard schema draft or closed-object boundary is missing');
  const planSchemaErrors = schemaErrors(workboardPlan, workboardSchema, '$', workboardSchema);
  if (planSchemaErrors.length) planSchemaErrors.forEach((error) => fail(`workboard schema validation: ${error}`));
  else pass('canonical workboard plan validates against its JSON Schema');
  const planErrors = flightCheck?.validatePlan(workboardPlan) ?? ['flight-check engine unavailable'];
  if (planErrors.length) planErrors.forEach((error) => fail(`workboard semantic validation: ${error}`));
  else pass('workboard dependency graph is acyclic and ordered, with all implementation statuses NOT_RUN');
  if (workboardPlan.slices.length === 12 && workboardPlan.slices.every((slice) => slice.implementationStatus === 'NOT_RUN') && workboardPlan.source.implementationStatus === 'NOT_RUN') pass('all twelve roadmap implementation statuses and the source remain NOT_RUN');
  else fail('a roadmap implementation status changed from NOT_RUN');
  const generatedContext = {};
  try {
    runInNewContext(read('workboard-plan.generated.js'), generatedContext);
    const canonical = (value) => Array.isArray(value) ? Array.from(value, canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])])) : value;
    if (JSON.stringify(canonical(generatedContext.KaelFlightPlan)) === JSON.stringify(canonical(workboardPlan))) pass('generated browser plan exactly mirrors canonical JSON');
    else fail('generated browser plan differs from canonical JSON');
  } catch (error) { fail(`generated plan load: ${error.message}`); }
}

if (handoffSchema) {
  if (handoffSchema.$schema === 'https://json-schema.org/draft/2020-12/schema' && handoffSchema.additionalProperties === false) pass('handoff schema is a closed Draft 2020-12 contract');
  else fail('handoff schema draft or closed-object boundary is missing');
  const required = ['format', 'version', 'createdAt', 'evidenceClass', 'project', 'contracts', 'artifact', 'artifactBytes', 'flightCheck', 'boundary'];
  if (required.every((key) => handoffSchema.required?.includes(key))) pass('handoff schema requires project, contracts, artifact, check, optional-byte slot, and boundary records');
  else fail('handoff schema omits a required package component');
}

if (handoffSchema && handoffPackage?.createHandoff) {
  try {
    const project = { id: 'verify:project', title: 'Verifier project', summary: 'Local test only.', stage: 'idea', tags: [], evidenceClass: 'USER_LOCAL' };
    const artifact = { id: 'verify:artifact', projectId: project.id, title: 'Verifier cartridge', fileName: 'verify.wasm', mediaType: 'application/wasm', byteSize: 0, sha256: null, sourceType: 'local-file', evidenceClass: 'USER_LOCAL_FILE' };
    const result = { projectId: project.id, projectTitle: project.title, mode: 'OFFLINE_LOCAL_RECORD_EVALUATION', outcome: 'LOCAL_INPUTS_NEEDED', checks: [], liveStatus: 'NOT_RUN', executionStatus: 'NOT_RUN', summary: 'Verifier-only local result.', wasmReceiptCheck: { projectId: project.id, artifactId: artifact.id, mode: 'PARSE_ONLY', state: 'NOT_RUN', evidenceClass: 'NOT_RUN', byteIntegrity: 'NOT_RUN', detail: 'No bytes checked.', priorEnvelopeDisposition: null, envelope: null } };
    const sample = handoffPackage.createHandoff({ createdAt: '2026-12-12T09:00:00.000Z', project, contracts: [], artifact, result });
    const issues = schemaErrors(sample, handoffSchema, '$', handoffSchema);
    if (issues.length) issues.forEach((error) => fail(`handoff schema sample: ${error}`)); else pass('versioned handoff sample validates against its JSON Schema');
    const altered = JSON.parse(JSON.stringify(sample)); altered.boundary.reportAuthenticity = 'VERIFIED';
    if (schemaErrors(altered, handoffSchema, '$', handoffSchema).length) pass('handoff schema rejects promotion of report authenticity from NOT_RUN');
    else fail('handoff schema accepts a false report-authenticity claim');
  } catch (error) { fail(`handoff sample validation: ${error.message}`); }
}

if (schema && data) {
  const errors = schemaErrors(data, schema);
  if (errors.length) errors.forEach((error) => fail(`fixture schema validation: ${error}`));
  else pass('demo-data.json validates against schema.json');
  if (data.format === 'hearthlands-kael-workbench' && data.version === 2 && data.evidenceClass === 'LOCAL_WORKBENCH_EXPORT') pass('fixture has supported v2 bundle format/version');
  else fail('fixture bundle header is invalid');
  const ids = new Map();
  for (const collection of ['projects', 'artifacts', 'contracts', 'checkpoints', 'events']) {
    for (const row of data[collection] ?? []) {
      if (row.id && ids.has(row.id)) fail(`duplicate ID ${row.id} in ${collection}/${ids.get(row.id)}`);
      if (row.id) ids.set(row.id, collection);
      if (row.evidenceClass !== 'ILLUSTRATIVE_DEMO') fail(`${collection} demo record is not labeled ILLUSTRATIVE_DEMO`);
    }
  }
  for (const row of data.artifacts ?? []) if (row.projectId && !data.projects.some((project) => project.id === row.projectId)) fail(`artifact ${row.id} points to missing project`);
  for (const row of data.contracts ?? []) if (!data.projects.some((project) => project.id === row.projectId)) fail(`contract ${row.id} points to missing project`);
  for (const row of data.checkpoints ?? []) {
    if (!data.projects.some((project) => project.id === row.projectId)) fail(`checkpoint ${row.id} points to missing project`);
    const contract = row.contractId && data.contracts.find((item) => item.id === row.contractId);
    if (row.contractId && !contract) fail(`checkpoint ${row.id} points to missing contract`);
    if (contract && contract.projectId !== row.projectId) fail(`checkpoint ${row.id} links across projects`);
  }
  if ((data.projects?.length ?? 0) && (data.artifacts?.length ?? 0) && (data.contracts?.length ?? 0) && (data.checkpoints?.length ?? 0)) pass('fixture includes linked projects, artifacts, contracts, and checkpoints');
  if ([...(data.projects ?? []), ...(data.artifacts ?? []), ...(data.contracts ?? []), ...(data.checkpoints ?? [])].every((row) => row.evidenceClass === 'ILLUSTRATIVE_DEMO')) pass('all seeded records are explicitly synthetic demo');
  if (runtimeValidator) {
    const runtimeErrors = runtimeValidator(data);
    if (!runtimeErrors.length) pass('demo fixture passes the exact runtime import validator');
    else runtimeErrors.forEach((error) => fail(`runtime fixture validation: ${error}`));
    const roundTrip = JSON.parse(JSON.stringify(data));
    if (!runtimeValidator(roundTrip).length) pass('index-only fixture survives a JSON export/import round-trip');
    else fail('index-only fixture failed JSON round-trip validation');

    const filePackage = JSON.parse(JSON.stringify(data));
    filePackage.artifacts.push({ id: 'test-artifact-attachment', title: 'Synthetic one-byte attachment', kind: 'other', projectId: 'demo-project-rooms', summary: 'Verifier-only synthetic attachment.', sourceType: 'local-file', evidenceClass: 'USER_LOCAL_FILE', fileName: 'x.bin', mediaType: 'application/octet-stream', byteSize: 1, sha256: null, tags: [], createdAt: '2026-12-12T00:00:00.000Z', blobId: 'blob:test-attachment' });
    filePackage.attachments.push({ blobId: 'blob:test-attachment', fileName: 'x.bin', mediaType: 'application/octet-stream', byteSize: 1, sha256: null, base64: 'eA==' });
    const fileRoundTrip = JSON.parse(JSON.stringify(filePackage));
    if (!runtimeValidator(fileRoundTrip).length) pass('one-byte attachment package survives JSON round-trip validation');
    else runtimeValidator(fileRoundTrip).forEach((error) => fail(`attachment round-trip: ${error}`));

    const missingRequired = JSON.parse(JSON.stringify(data)); delete missingRequired.contracts[0].scopeOut;
    if (runtimeValidator(missingRequired).some((error) => error.includes('missing required scopeOut'))) pass('runtime import rejects missing schema-required contract fields');
    else fail('runtime import did not reject missing scopeOut');

    const crossProject = JSON.parse(JSON.stringify(data)); crossProject.checkpoints[0].projectId = 'demo-community-atlas';
    if (runtimeValidator(crossProject).some((error) => error.includes('contract belongs to another project'))) pass('runtime import rejects a checkpoint linked across project boundaries');
    else fail('runtime import did not reject a cross-project checkpoint');

    const invalidAttachment = JSON.parse(JSON.stringify(filePackage)); invalidAttachment.attachments[0].base64 = '@@==';
    if (runtimeValidator(invalidAttachment).some((error) => error.includes('invalid Base64 encoding'))) pass('runtime import rejects malformed attachment bytes');
    else fail('runtime import did not reject malformed Base64 bytes');

    const extraProperty = JSON.parse(JSON.stringify(data)); extraProperty.projects[0].unexpected = true;
    if (runtimeValidator(extraProperty).some((error) => error.includes('unexpected property'))) pass('runtime import rejects undeclared record properties');
    else fail('runtime import did not reject undeclared record properties');

    const selfReview = JSON.parse(JSON.stringify(data));
    selfReview.contracts[0].reviewerTarget = ' ANY CHOSEN   AGENT (EXAMPLE ONLY) ';
    if (runtimeValidator(selfReview).some((error) => error.includes('reviewer target must differ'))) pass('runtime import rejects case/whitespace-normalized maker self-review');
    else fail('runtime import did not reject normalized self-review');

    const staleGreenlight = JSON.parse(JSON.stringify(data));
    staleGreenlight.contracts[0].greenlight = { required: true, status: 'given_local', actor: 'Local browser user', at: '2026-12-12T00:00:00.000Z', contractVersion: 2, contentSha256: 'b'.repeat(64), note: 'Verification-only stale binding.' };
    if (runtimeValidator(staleGreenlight).some((error) => error.includes('greenlight must bind the current contract version and content SHA-256'))) pass('runtime import rejects a greenlight bound to stale contract content');
    else fail('runtime import did not reject stale greenlight binding');
  }
}

const html = read('index.html');
const js = read('app.js');
const intakeSource = read('cartridge-intake.mjs');
const wasmReceiptSource = read('local-wasm-receipt.mjs');
const handoffSource = read('handoff-package.js');
const reviewSource = read('review-disposition.js');
const contractIntegritySource = read('contract-integrity.js');
const validatorSource = read('bundle-validation.js');
const flightCoreSource = read('flight-check-core.js');
const generatedPlanSource = read('workboard-plan.generated.js');
const css = read('styles.css');
const readme = read('README.md');
if (html.includes('styles.css') && html.includes('bundle-validation.js') && html.includes('contract-integrity.js') && html.includes('flight-check-core.js') && html.includes('workboard-plan.generated.js') && html.includes('handoff-package.js') && html.includes('review-disposition.js') && html.includes('<script type="module" src="cartridge-intake.mjs"></script>') && html.indexOf('cartridge-intake.mjs') < html.indexOf('app.js') && html.indexOf('review-disposition.js') < html.indexOf('app.js')) pass('HTML references local handoff, reviewer, and receipt assets before app initialization'); else fail('HTML missing or misorders a local handoff/reviewer/receipt asset');
const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/i)?.[1];
if (csp === "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'none'") pass('strict local-only CSP matches the requested source policy'); else fail('strict CSP is missing or has an unexpected policy');
if (/style\s*=|\.style\./i.test(`${html}\n${js}`)) fail('application creates or contains inline styles blocked by the strict CSP'); else pass('application has no inline style attributes or style-property writes');
if (/https?:\/\//i.test(`${html}\n${js}\n${intakeSource}\n${wasmReceiptSource}\n${handoffSource}\n${reviewSource}\n${validatorSource}\n${flightCoreSource}\n${css}`) || /@import\s/i.test(css)) fail('application assets contain an external URL/import; inspect network boundary'); else pass('application assets contain no external URL/import/dependency');
if (/fetch\s*\(|XMLHttpRequest|WebSocket\s*\(|EventSource\s*\(/.test(`${js}\n${intakeSource}\n${wasmReceiptSource}\n${handoffSource}\n${reviewSource}\n${contractIntegritySource}\n${validatorSource}\n${flightCoreSource}\n${generatedPlanSource}`)) fail('application JavaScript includes a network-capable API; review local-only claim'); else pass('application JavaScript has no fetch/XHR/WebSocket/EventSource calls');
if (/WebAssembly\.(?:instantiate|compile|compileStreaming|instantiateStreaming)|new\s+WebAssembly\./.test(`${js}\n${intakeSource}\n${wasmReceiptSource}\n${handoffSource}`)) fail('receipt path contains a runtime/instantiation call outside parse-only scope'); else pass('receipt path contains no WASM/WASI instantiation or runtime execution');
if (js.includes('wasm-intake-dropzone') && js.includes('KaelCartridgeIntake.inspect') && js.includes('LOCAL RECEIPT') && js.includes('PARSE ONLY')) pass('dedicated .wasm drop zone calls the shared checker and labels receipts local/parse-only'); else fail('browser WASM intake path is missing or does not preserve its boundary label');
if (js.includes('renderFlightCheckArtifactPicker') && js.includes('selectedArtifactId: flightCheckArtifactId') && js.includes('KaelWasmReceiptBridge.inspectSelectedWasmArtifact') && js.includes('exportFlightCheck')) pass('Flight-check binds an explicitly selected artifact receipt and exposes JSON export'); else fail('selected-artifact receipt is not wired through Flight-check and export');
if (intakeSource.includes('validateLocalWasmReceiptEnvelope') && intakeSource.includes('verifyLocalWasmReceiptEnvelope')) pass('browser receipt bridge exposes both shared shape validation and exact-byte verification'); else fail('browser receipt bridge does not expose every shared receipt boundary required by handoff validation');
if (js.includes('KaelHandoffPackage.createHandoff') && js.includes('KaelHandoffPackage.validateHandoff') && js.includes('verifyLocalWasmReceiptEnvelope') && js.includes('Choose matching .wasm bytes')) pass('Flight-check exports/imports versioned handoffs and rechecks matching bytes with the shared receipt verifier'); else fail('versioned handoff import/export/recheck UI wiring is incomplete');
const importerFunction = js.match(/async function importFlightHandoffFile\(file\) \{[\s\S]*?\n  \}/)?.[0] ?? '';
if (js.includes('KaelReviewDisposition.packageDigest') && js.includes('saveIncomingHandoffCheckpoint') && js.includes('restoreIncomingHandoff') && js.includes('createDisposition') && js.includes('REVIEW_LEDGER_KEY') && importerFunction && !/createDisposition|reviewerDispositions|REVIEW_LEDGER_KEY/.test(importerFunction)) pass('incoming handoff checkpoint restores locally; importer path cannot create reviewer dispositions'); else fail('reviewer ledger is not isolated from package import or does not persist exact-revision records');
if (js.includes('Full export stopped: local bytes referenced') && /if \(!blob\)[\s\S]*?Full export stopped/.test(js)) pass('full workbench export fails closed when a referenced local blob is missing'); else fail('full workbench export can silently omit missing referenced blobs');
if (js.includes('core.validatePlan(plan, { verifyLedgerReceipt: receiptVerifier })') && js.includes('core.resolveImplementationStatus(slice, receiptVerifier)') && js.includes('receiptBackedCount')) pass('workboard validates and counts status only through an optional receipt verifier'); else fail('workboard status UI bypasses or omits receipt verification');
if (!/api\/(relay|hearth)/i.test(js) && /No f88|does not contact a network endpoint|No API/i.test(readme)) pass('README boundary claim matches app source'); else fail('f88/network integration boundary needs review');
if (!/indexedDB/i.test(js)) fail('browser persistence does not mention IndexedDB'); else pass('browser-local IndexedDB persistence path is present');
if (/transaction\.oncomplete\s*=\s*\(\)\s*=>\s*resolve\(result\)/.test(js) && /request\.onsuccess\s*=\s*\(\)\s*=>\s*\{ result = request\.result; \}/.test(js)) pass('IndexedDB operation waits for transaction completion before resolving');
else fail('IndexedDB persistence can report request success before transaction commit');
if (/if \(!await persistMutation\(before/.test(js) && /manifest = previousManifest/.test(js) && /rollbackBlobIds/.test(js)) pass('mutations roll back in-memory state and staged blobs after a failed save');
else fail('save failure rollback path is missing or incomplete');
if (!/role="button"[^>]*id="artifact-dropzone"/.test(js)) pass('drop target does not claim an inaccessible button role');
else fail('drop target has button semantics without a keyboard action');

try {
  const seedMatch = js.match(/const SEED = (\{[\s\S]*?\n  \});/);
  if (!seedMatch) throw new Error('could not locate inline SEED');
  const seed = runInNewContext(`(${seedMatch[1]})`, {});
  const canonical = (value) => Array.isArray(value) ? Array.from(value, canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])])) : value;
  if (JSON.stringify(canonical(seed)) === JSON.stringify(canonical(data))) pass('inline demo seed exactly mirrors demo-data.json');
  else fail('inline demo seed differs from demo-data.json');
} catch (error) { fail(`inline seed parity: ${error.message}`); }

if (runtimeValidator) {
  const rollbackMatch = js.match(/async function persistMutation\(previousManifest, rollbackBlobIds = \[\]\) \{[\s\S]*?\n  \}/);
  if (!rollbackMatch) fail('could not isolate save rollback helper for testing');
  else {
    const deleted = []; let closeCount = 0; let renderCount = 0;
    const harness = { previous: { saved: true }, manifest: { pending: true }, deleted, async saveManifest() { return false; }, async deleteBlob(id) { deleted.push(id); }, closeDialog() { closeCount++; }, render() { renderCount++; } };
    try {
      const result = await runInNewContext(`(async () => { ${rollbackMatch[0]}; return await persistMutation(previous, ['blob:rollback']); })()`, harness);
      if (result === false && harness.manifest === harness.previous && deleted.includes('blob:rollback') && closeCount === 1 && renderCount === 1) pass('failed-save test restores prior manifest, removes staged blob, and refreshes UI');
      else fail('failed-save rollback simulation did not restore state and clean up');
    } catch (error) { fail(`failed-save rollback simulation: ${error.message}`); }
  }
}

for (const match of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
  const target = match[1];
  if (/^(#|mailto:|https?:|data:)/i.test(target)) continue;
  try { readFileSync(resolve(root, target), 'utf8'); } catch { fail(`missing local asset reference: ${target}`); }
}

if (failures.length) {
  for (const issue of failures) console.error(`FAIL ${issue}`);
  console.error(`\n${failures.length} check(s) failed.`);
  process.exitCode = 1;
} else {
  const files = readdirSync(root).sort().map((file) => basename(file)).join(', ');
  console.log(`\nAll checks passed. Local files: ${files}`);
}
