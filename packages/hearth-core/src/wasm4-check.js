import { parseModule, WasmFormatError } from './binary.js';

export const CART_CHECK_ID = 'wasm4-parse';
export const CART_CHECK_VERSION = '1.0.0';
export const MAX_CART_BYTES = 64 * 1024;
export const ALLOWED_FUNCTIONS = Object.freeze({
  blit: [[0x7f,0x7f,0x7f,0x7f,0x7f,0x7f],[]], blitSub: [[0x7f,0x7f,0x7f,0x7f,0x7f,0x7f,0x7f,0x7f,0x7f],[]],
  line: [[0x7f,0x7f,0x7f,0x7f],[]], hline: [[0x7f,0x7f,0x7f],[]], vline: [[0x7f,0x7f,0x7f],[]],
  oval: [[0x7f,0x7f,0x7f,0x7f],[]], rect: [[0x7f,0x7f,0x7f,0x7f],[]], text: [[0x7f,0x7f,0x7f],[]],
  textUtf8: [[0x7f,0x7f,0x7f],[]], textUtf16: [[0x7f,0x7f,0x7f],[]],
  tone: [[0x7f,0x7f,0x7f,0x7f],[]], diskr: [[0x7f,0x7f],[0x7f]], diskw: [[0x7f,0x7f],[0x7f]],
  trace: [[0x7f],[]], traceUtf8: [[0x7f],[]], traceUtf16: [[0x7f],[]], tracef: [[0x7f,0x7f],[]]
});
const HEX = /^[0-9a-f]{64}$/;
const te = new TextEncoder();

export function canonicalJson(value) {
  const normalize = input => {
    if (Array.isArray(input)) return input.map(normalize);
    if (input && typeof input === 'object') return Object.fromEntries(Object.keys(input).sort().map(key => [key, normalize(input[key])]));
    return input;
  };
  return JSON.stringify(normalize(value));
}
export async function sha256(input) {
  const data = typeof input === 'string' ? te.encode(input) : input instanceof Uint8Array ? input : new Uint8Array(input);
  if (!globalThis.crypto?.subtle) throw new Error('Web Crypto SHA-256 is unavailable');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2,'0')).join('');
}
function finding(code, detail) { return { code, detail }; }
function sameSignature(actual, expected) { return !!actual && actual.params.length === expected[0].length && actual.results.length === expected[1].length && actual.params.every((v,i)=>v===expected[0][i]) && actual.results.every((v,i)=>v===expected[1][i]); }

export function inspectCart(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const findings = [];
  let parsed = null;
  if (bytes.length > MAX_CART_BYTES) findings.push(finding('CART_TOO_LARGE', `${bytes.length} bytes exceeds ${MAX_CART_BYTES}`));
  try { parsed = parseModule(bytes); }
  catch (error) {
    const code = error instanceof WasmFormatError ? error.code : 'PARSE_ERROR';
    const map = { BAD_MAGIC:'BAD_MAGIC', BAD_VERSION:'BAD_VERSION', TRUNCATED:'TRUNCATED_BINARY', TRUNCATED_HEADER:'TRUNCATED_BINARY', LEB128_OVERLONG:'OVERLONG_LEB128', LEB128_TOO_LONG:'LEB128_TOO_LONG', DUPLICATE_SECTION:'DUPLICATE_SECTION', SECTION_ORDER:'SECTION_ORDER', BAD_SECTION_ID:'BAD_SECTION_ID' };
    findings.push(finding(map[code] ?? 'MALFORMED_MODULE', `${code}: ${error.message}`));
    return { result:'FAIL', findings, parsed:null };
  }
  const types = parsed.byId[1]?.types ?? [];
  const imports = parsed.byId[2]?.imports ?? [];
  const exports = parsed.byId[7]?.exports ?? [];
  const importCount=kind=>imports.filter(item=>item.kind===kind).length;
  const exportLimits={0:importCount('function')+(parsed.byId[3]?.functionTypes?.length??0),1:importCount('table')+(parsed.byId[4]?.tables?.length??0),2:importCount('memory')+(parsed.byId[5]?.memories?.length??0),3:importCount('global')+(parsed.byId[6]?.globals?.length??0)};
  const memories = [];
  let importedMemoryCount = 0;
  for (const imp of imports) {
    if (imp.kind === 'memory') {
      importedMemoryCount++;
      if (imp.module !== 'env' || imp.name !== 'memory') findings.push(finding('FORBIDDEN_IMPORT', `memory import must be env.memory, got ${imp.module}.${imp.name}`));
      const { min, max } = imp.limits;
      if (min !== 1 || max === null || max > 1) findings.push(finding('BAD_MEMORY_LIMIT', `env.memory must have min=1 and max=1 page; got min=${min}, max=${max ?? 'unbounded'}`));
      memories.push(imp);
    } else if (imp.kind === 'function') {
      if (imp.module !== 'env' || !Object.hasOwn(ALLOWED_FUNCTIONS, imp.name)) findings.push(finding('FORBIDDEN_IMPORT', `function import ${imp.module}.${imp.name} is not allowed`));
      else if (!sameSignature(types[imp.typeIndex], ALLOWED_FUNCTIONS[imp.name])) findings.push(finding('WRONG_IMPORT_SIGNATURE', `env.${imp.name} has an unexpected function signature`));
    } else findings.push(finding('FORBIDDEN_IMPORT_KIND', `${imp.kind} import ${imp.module}.${imp.name} is not allowed`));
  }
  if (importedMemoryCount !== 1) findings.push(finding('MEMORY_IMPORT_REQUIRED', `exactly one env.memory import is required; found ${importedMemoryCount}`));
  if ((parsed.byId[5]?.memories?.length ?? 0) > 0) findings.push(finding('DEFINED_MEMORY_FORBIDDEN', 'cart must import env.memory rather than define memory'));
  const seen = new Set();
  for (const exp of exports) {
    if (seen.has(exp.name)) findings.push(finding('DUPLICATE_EXPORT', `export name ${exp.name} occurs more than once`)); seen.add(exp.name);
    if(!Object.hasOwn(exportLimits,exp.kind)||exp.index>=exportLimits[exp.kind])findings.push(finding('INVALID_EXPORT_INDEX',`export ${exp.name} refers to missing kind ${exp.kind} index ${exp.index}`));
  }
  const update = exports.find(exp => exp.name === 'update' && exp.kind === 0);
  if (!update) findings.push(finding('UPDATE_EXPORT_REQUIRED', 'a function export named update is required'));
  const start = exports.find(exp => exp.name === 'start');
  if (start && start.kind !== 0) findings.push(finding('BAD_START_EXPORT', 'optional start export must be a function'));
  for (const body of parsed.byId[10]?.code ?? []) if (body.decoded.some(instruction => instruction.op === 0x40)) findings.push(finding('MEMORY_GROW_FORBIDDEN', 'memory.grow is not allowed for Tier 1 carts'));
  return { result: findings.length ? 'FAIL' : 'PASS', findings, parsed };
}

export async function createReceipt(input, options = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const inspection = inspectCart(bytes);
  const artifactSha256 = await sha256(bytes);
  const findings = inspection.findings;
  const logSha256 = await sha256(findings.map(item => `${item.code} ${item.detail}`).join('\n'));
  const base = {
    artifactSha256,
    sizeBytes: bytes.length,
    checkId: CART_CHECK_ID,
    checkVersion: CART_CHECK_VERSION,
    result: inspection.result,
    findings,
    logSha256,
    toolkitHead: String(options.toolkitHead ?? 'NOT_RECORDED'),
    recorderPrincipal: String(options.recorderPrincipal ?? 'local-cli-unattributed')
  };
  return Object.freeze({ ...base, receiptId: await sha256(canonicalJson(base)) });
}

export function verifyReceipt(receipt, bytes, options = {}) {
  return createReceipt(bytes, options).then(expected => ({ ok: canonicalJson(receipt) === canonicalJson(expected), expected }));
}
