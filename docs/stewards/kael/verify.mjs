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
let schema, data, workboardSchema, workboardPlan, flightCheck;
try { schema = JSON.parse(read('schema.json')); pass('schema.json parses as JSON'); } catch (error) { fail(`schema.json parse: ${error.message}`); }
try { data = JSON.parse(read('demo-data.json')); pass('demo-data.json parses as JSON'); } catch (error) { fail(`demo-data.json parse: ${error.message}`); }
try { workboardSchema = JSON.parse(read('workboard-plan.schema.json')); pass('workboard-plan.schema.json parses as JSON'); } catch (error) { fail(`workboard schema parse: ${error.message}`); }
try { workboardPlan = JSON.parse(read('workboard-plan.v1.json')); pass('workboard-plan.v1.json parses as JSON'); } catch (error) { fail(`workboard plan parse: ${error.message}`); }
try { const context = {}; runInNewContext(read('flight-check-core.js'), context); flightCheck = context.KaelFlightCheck; if (flightCheck?.validatePlan) pass('flight-check engine loads without network or runtime dependencies'); else fail('flight-check engine did not expose its offline API'); } catch (error) { fail(`flight-check engine load: ${error.message}`); }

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
  for (const key of ['projects', 'artifacts', 'contracts', 'checkpoints', 'events', 'attachments']) {
    if (schema.required?.includes(key) && schema.properties?.[key]) pass(`schema requires ${key}`);
    else fail(`schema does not require/define ${key}`);
  }
  if (schema.$defs?.contract?.properties?.greenlight && schema.$defs?.contract?.properties?.agentTarget) pass('schema models agent-neutral target and explicit greenlight');
  else fail('schema lacks contract target/greenlight fields');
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
  const generatedContext = {};
  try {
    runInNewContext(read('workboard-plan.generated.js'), generatedContext);
    const canonical = (value) => Array.isArray(value) ? Array.from(value, canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])])) : value;
    if (JSON.stringify(canonical(generatedContext.KaelFlightPlan)) === JSON.stringify(canonical(workboardPlan))) pass('generated browser plan exactly mirrors canonical JSON');
    else fail('generated browser plan differs from canonical JSON');
  } catch (error) { fail(`generated plan load: ${error.message}`); }
}

if (schema && data) {
  const errors = schemaErrors(data, schema);
  if (errors.length) errors.forEach((error) => fail(`fixture schema validation: ${error}`));
  else pass('demo-data.json validates against schema.json');
  if (data.format === 'hearthlands-kael-workbench' && data.version === 1 && data.evidenceClass === 'LOCAL_WORKBENCH_EXPORT') pass('fixture has supported bundle format/version');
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

    const extendedContract = JSON.parse(JSON.stringify(data));
    extendedContract.contracts[0].reviewerTarget = 'independent-reviewer';
    extendedContract.contracts[0].stopConditions = ['missing authorization evidence', 'project scope mismatch'];
    if (!runtimeValidator(extendedContract).length) pass('runtime import accepts optional reviewer and stop-condition fields');
    else runtimeValidator(extendedContract).forEach((error) => fail(`optional contract fields: ${error}`));
  }
}

const html = read('index.html');
const js = read('app.js');
const validatorSource = read('bundle-validation.js');
const flightCoreSource = read('flight-check-core.js');
const generatedPlanSource = read('workboard-plan.generated.js');
const css = read('styles.css');
const readme = read('README.md');
if (html.includes('styles.css') && html.includes('bundle-validation.js') && html.includes('flight-check-core.js') && html.includes('workboard-plan.generated.js') && html.includes('app.js')) pass('HTML references local CSS, plan, validator, engine, and application JavaScript'); else fail('HTML missing a local app asset');
if (/https?:\/\//i.test(`${html}\n${js}\n${validatorSource}\n${flightCoreSource}\n${css}`) || /@import\s/i.test(css)) fail('application assets contain an external URL/import; inspect network boundary'); else pass('application assets contain no external URL, import, or dependency');
if (/fetch\s*\(|XMLHttpRequest|WebSocket\s*\(|EventSource\s*\(/.test(`${js}\n${validatorSource}\n${flightCoreSource}\n${generatedPlanSource}`)) fail('application JavaScript includes a network-capable API; review local-only claim'); else pass('application JavaScript has no fetch/XHR/WebSocket/EventSource calls');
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
