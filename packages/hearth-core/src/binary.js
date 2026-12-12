const MAGIC = Uint8Array.of(0x00, 0x61, 0x73, 0x6d);
const VERSION_1 = Uint8Array.of(1, 0, 0, 0);
const SECTION_RANK = new Map([[1,1],[2,2],[3,3],[4,4],[5,5],[6,6],[7,7],[8,8],[9,9],[12,10],[10,11],[11,12]]);
const VALUE_TYPES = new Set([0x7f, 0x7e, 0x7d, 0x7c, 0x7b, 0x70, 0x6f]);
const te = new TextEncoder();
const td = new TextDecoder('utf-8', { fatal: true });

export class WasmFormatError extends Error {
  constructor(code, message, offset = null) { super(message); this.name = 'WasmFormatError'; this.code = code; this.offset = offset; }
}

export class Reader {
  constructor(bytes, start = 0, end = bytes.length) { this.bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); this.pos = start; this.end = end; }
  get remaining() { return this.end - this.pos; }
  byte() { if (this.pos >= this.end) throw new WasmFormatError('TRUNCATED', 'unexpected end of bytes', this.pos); return this.bytes[this.pos++]; }
  take(n) { if (!Number.isSafeInteger(n) || n < 0 || n > this.remaining) throw new WasmFormatError('TRUNCATED', `need ${n} bytes, have ${this.remaining}`, this.pos); const out = this.bytes.subarray(this.pos, this.pos + n); this.pos += n; return out; }
  u32({ canonical = true } = {}) {
    const start = this.pos; let value = 0n, shift = 0n;
    for (let i = 0; i < 5; i++) {
      const b = this.byte(); value |= BigInt(b & 0x7f) << shift;
      if (!(b & 0x80)) {
        if (value > 0xffffffffn) throw new WasmFormatError('LEB128_RANGE', 'unsigned LEB128 exceeds u32', start);
        const n = Number(value);
        if (canonical && encodeU32(n).length !== this.pos - start) throw new WasmFormatError('LEB128_OVERLONG', 'non-canonical unsigned LEB128', start);
        return n;
      }
      shift += 7n;
    }
    throw new WasmFormatError('LEB128_TOO_LONG', 'unsigned LEB128 exceeds five bytes', start);
  }
  sLEB(bits = 32, { canonical = true } = {}) {
    const start = this.pos; const maxBytes = Math.ceil(bits / 7); let value = 0n, shift = 0n, b = 0;
    for (let i = 0; i < maxBytes; i++) {
      b = this.byte(); value |= BigInt(b & 0x7f) << shift; shift += 7n;
      if (!(b & 0x80)) {
        if (b & 0x40) value |= (-1n) << shift;
        const min = -(1n << BigInt(bits - 1)), max = (1n << BigInt(bits - 1)) - 1n;
        if (value < min || value > max) throw new WasmFormatError('LEB128_RANGE', `signed LEB128 exceeds s${bits}`, start);
        if (canonical && encodeSLEB(value).length !== this.pos - start) throw new WasmFormatError('LEB128_OVERLONG', 'non-canonical signed LEB128', start);
        return Number(value);
      }
    }
    throw new WasmFormatError('LEB128_TOO_LONG', `signed LEB128 exceeds ${maxBytes} bytes`, start);
  }
  name() { const n = this.u32(); try { return td.decode(this.take(n)); } catch { throw new WasmFormatError('BAD_UTF8', 'invalid UTF-8 name', this.pos - n); } }
  done(label = 'payload') { if (this.remaining !== 0) throw new WasmFormatError('TRAILING_BYTES', `${this.remaining} trailing byte(s) in ${label}`, this.pos); }
}

export function encodeU32(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) throw new RangeError('u32 out of range');
  let n = BigInt(value); const out = [];
  do { let b = Number(n & 0x7fn); n >>= 7n; if (n) b |= 0x80; out.push(b); } while (n);
  return Uint8Array.from(out);
}
export function encodeSLEB(value) {
  let n = BigInt(value); const out = [];
  while (true) { let b = Number(n & 0x7fn); n >>= 7n; const sign = (b & 0x40) !== 0; const done = (n === 0n && !sign) || (n === -1n && sign); if (!done) b |= 0x80; out.push(b); if (done) return Uint8Array.from(out); }
}
export function concatBytes(...parts) { const length = parts.reduce((n, p) => n + p.length, 0); const out = new Uint8Array(length); let p = 0; for (const part of parts) { out.set(part, p); p += part.length; } return out; }
export function vector(items) { return concatBytes(encodeU32(items.length), ...items); }
export function nameBytes(name) { const bytes = te.encode(name); return concatBytes(encodeU32(bytes.length), bytes); }

function readVector(reader, parseItem) { const count = reader.u32(); if (count > 1_000_000) throw new WasmFormatError('VECTOR_LIMIT', 'vector count exceeds parser limit', reader.pos); const out = []; for (let i = 0; i < count; i++) out.push(parseItem(reader, i)); return out; }
function readLimits(r) { const flags = r.u32(); if (flags & ~0x7) throw new WasmFormatError('BAD_LIMITS', 'unsupported memory/table limits flags', r.pos); const min = r.u32(); const max = flags & 1 ? r.u32() : null; return { flags, min, max, shared: !!(flags & 2), memory64: !!(flags & 4) }; }
function readValType(r) { const t = r.byte(); if (!VALUE_TYPES.has(t)) throw new WasmFormatError('BAD_VALUE_TYPE', `unknown value type 0x${t.toString(16)}`, r.pos - 1); return t; }
function readConstExpr(r) { const start = r.pos; let depth = 0; while (r.remaining) { const op = r.byte(); if (op === 0x0b && depth === 0) return r.bytes.subarray(start, r.pos); if (op === 0x02 || op === 0x03 || op === 0x04) { r.sLEB(33); depth++; } else if (op === 0x0b) depth--; else if (op === 0x41) r.sLEB(32); else if (op === 0x42) r.sLEB(64); else if (op === 0x43) r.take(4); else if (op === 0x44) r.take(8); else if (op === 0x23 || op === 0xd2) r.u32(); else if (op === 0xd0) r.sLEB(33); else throw new WasmFormatError('BAD_CONST_EXPR', `unsupported constant-expression opcode 0x${op.toString(16)}`, r.pos - 1); } throw new WasmFormatError('TRUNCATED', 'unterminated constant expression', start); }

export function decodeInstructions(bytes, { allowUnknown = false } = {}) {
  const r = new Reader(bytes); const instructions = [];
  while (r.remaining) {
    const start = r.pos; const op = r.byte(); let sub = null;
    if (op === 0x02 || op === 0x03 || op === 0x04) r.sLEB(33);
    else if ([0x0c,0x0d,0x10,0x12,0x20,0x21,0x22,0x23,0x24,0x25,0x26,0xd2].includes(op)) r.u32();
    else if (op === 0x0e) { readVector(r, x => x.u32()); r.u32(); }
    else if (op === 0x11 || op === 0x13) { r.u32(); r.u32(); }
    else if (op === 0x1c) readVector(r, readValType);
    else if (op >= 0x28 && op <= 0x3e) { r.u32(); r.u32(); }
    else if (op === 0x3f || op === 0x40) r.u32();
    else if (op === 0x41) r.sLEB(32);
    else if (op === 0x42) r.sLEB(64);
    else if (op === 0x43) r.take(4);
    else if (op === 0x44) r.take(8);
    else if (op === 0xd0) r.sLEB(33);
    else if (op === 0xfc) {
      sub = r.u32();
      if (sub === 8) { r.u32(); r.u32(); }
      else if (sub === 9 || sub === 13) r.u32();
      else if (sub === 10) { r.u32(); r.u32(); }
      else if (sub === 11 || sub === 15 || sub === 16 || sub === 17) r.u32();
      else if (sub === 12 || sub === 14) { r.u32(); r.u32(); }
      else if (sub > 7) throw new WasmFormatError('UNSUPPORTED_OPCODE', `unsupported 0xfc opcode ${sub}`, start);
    } else if (op === 0xfd || op === 0xfe || op > 0xc4) {
      if (!allowUnknown) throw new WasmFormatError('UNSUPPORTED_OPCODE', `unsupported opcode 0x${op.toString(16)}`, start);
      throw new WasmFormatError('UNSUPPORTED_OPCODE', `cannot safely scan opcode 0x${op.toString(16)}`, start);
    }
    instructions.push({ op, sub, start, end: r.pos, bytes: r.bytes.subarray(start, r.pos) });
  }
  return instructions;
}

function parseSection(id, payload) {
  const r = new Reader(payload); const result = { id, payload };
  if (id === 0) { result.customName = r.name(); result.customData = r.take(r.remaining); return result; }
  if (id === 1) result.types = readVector(r, x => { if (x.byte() !== 0x60) throw new WasmFormatError('BAD_TYPE', 'function type must start with 0x60', x.pos - 1); return { params: readVector(x, readValType), results: readVector(x, readValType) }; });
  else if (id === 2) result.imports = readVector(r, x => { const module = x.name(), name = x.name(), kind = x.byte(); if (kind === 0) return { module, name, kind: 'function', typeIndex: x.u32() }; if (kind === 1) { const elementType = readValType(x), limits = readLimits(x); return { module, name, kind: 'table', elementType, limits }; } if (kind === 2) return { module, name, kind: 'memory', limits: readLimits(x) }; if (kind === 3) return { module, name, kind: 'global', valueType: readValType(x), mutable: !!x.byte() }; if (kind === 4) return { module, name, kind: 'tag', attribute: x.byte(), typeIndex: x.u32() }; throw new WasmFormatError('BAD_IMPORT_KIND', `unknown import kind ${kind}`, x.pos - 1); });
  else if (id === 3) result.functionTypes = readVector(r, x => x.u32());
  else if (id === 4) result.tables = readVector(r, x => ({ elementType: readValType(x), limits: readLimits(x) }));
  else if (id === 5) result.memories = readVector(r, readLimits);
  else if (id === 6) result.globals = readVector(r, x => ({ valueType: readValType(x), mutable: !!x.byte(), init: readConstExpr(x) }));
  else if (id === 7) result.exports = readVector(r, x => ({ name: x.name(), kind: x.byte(), index: x.u32() }));
  else if (id === 8) result.start = r.u32();
  else if (id === 9) result.elements = readVector(r, x => {
    const flags=x.u32();if(flags>7)throw new WasmFormatError('UNSUPPORTED_ELEMENT',`element segment flags ${flags} are invalid`,x.pos);
    const expressions=flags>=4,active=[0,2,4,6].includes(flags),explicitTable=flags===2||flags===6;
    const tableIndex=active?(explicitTable?x.u32():0):undefined;const offset=active?readConstExpr(x):undefined;
    let elementType=0x70;
    if(flags>=1&&flags<=3){const kind=x.byte();if(kind!==0)throw new WasmFormatError('BAD_ELEMENT_KIND',`unsupported legacy element kind ${kind}`,x.pos-1);}
    else if(flags>=5) {elementType=readValType(x);if(elementType!==0x70&&elementType!==0x6f)throw new WasmFormatError('BAD_ELEMENT_TYPE','element reference type must be funcref or externref',x.pos-1);}
    const items=readVector(x,y=>expressions?readConstExpr(y):y.u32());
    return {flags,active,tableIndex,offset,elementType,...(expressions?{expressions:items}:{functions:items})};
  });
  else if (id === 10) result.code = readVector(r, x => { const size = x.u32(); const end = x.pos + size; if (end > x.end) throw new WasmFormatError('TRUNCATED', 'function body overruns code section', x.pos); const body = new Reader(x.bytes, x.pos, end); const locals = readVector(body, y => ({ count: y.u32(), type: readValType(y) })); const instructions = body.take(body.remaining); const decoded = decodeInstructions(instructions, { allowUnknown: false }); if (decoded.at(-1)?.op !== 0x0b) throw new WasmFormatError('BAD_FUNCTION_END', 'function body lacks final end opcode', end); x.pos = end; return { locals, instructions, decoded }; });
  else if (id === 11) result.data = readVector(r, x => { const flags = x.u32(); if (flags === 0) return { flags, offset: readConstExpr(x), bytes: x.take(x.u32()) }; if (flags === 1) { x.byte(); return { flags, bytes: x.take(x.u32()) }; } if (flags === 2) { const memoryIndex = x.u32(), offset = readConstExpr(x); return { flags, memoryIndex, offset, bytes: x.take(x.u32()) }; } throw new WasmFormatError('UNSUPPORTED_DATA', `data segment flags ${flags} not supported`, x.pos); });
  else if (id === 12) result.dataCount = r.u32();
  r.done(`section ${id}`); return result;
}

export function parseModule(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 8) throw new WasmFormatError('TRUNCATED_HEADER', 'module header must be eight bytes', 0);
  for (let i = 0; i < 4; i++) if (bytes[i] !== MAGIC[i]) throw new WasmFormatError('BAD_MAGIC', 'invalid WebAssembly magic', i);
  for (let i = 0; i < 4; i++) if (bytes[4 + i] !== VERSION_1[i]) throw new WasmFormatError('BAD_VERSION', 'unsupported WebAssembly version', 4 + i);
  const r = new Reader(bytes, 8); const sections = []; const seen = new Set(); let lastRank = 0;
  while (r.remaining) {
    const id = r.byte(); if (id > 12) throw new WasmFormatError('BAD_SECTION_ID', `section id ${id} is outside 0–12`, r.pos - 1);
    const size = r.u32(); const payload = r.take(size);
    if (id !== 0) { if (seen.has(id)) throw new WasmFormatError('DUPLICATE_SECTION', `duplicate section ${id}`); seen.add(id); const rank = SECTION_RANK.get(id); if (rank < lastRank) throw new WasmFormatError('SECTION_ORDER', `section ${id} is out of order`); lastRank = rank; }
    sections.push(parseSection(id, payload));
  }
  const byId = Object.fromEntries(sections.filter(s => s.id !== 0).map(s => [s.id, s]));
  if ((byId[3]?.functionTypes?.length ?? 0) !== (byId[10]?.code?.length ?? 0)) throw new WasmFormatError('FUNCTION_CODE_MISMATCH', 'function and code section counts differ');
  return { bytes, sections, byId };
}

export function encodeModule(parsedOrSections) {
  const sections = Array.isArray(parsedOrSections) ? parsedOrSections : parsedOrSections.sections;
  return concatBytes(MAGIC, VERSION_1, ...sections.map(section => concatBytes(Uint8Array.of(section.id), encodeU32(section.payload.length), section.payload)));
}

const section = (id, payload) => ({ id, payload });
const typeByte = value => { if (typeof value === 'number' && VALUE_TYPES.has(value)) return Uint8Array.of(value); const map = { i32:0x7f,i64:0x7e,f32:0x7d,f64:0x7c,funcref:0x70,externref:0x6f }; if (!(value in map)) throw new TypeError(`unknown value type ${value}`); return Uint8Array.of(map[value]); };
const limitsBytes = ({ min, max = null }) => concatBytes(encodeU32(max === null ? 0 : 1), encodeU32(min), ...(max === null ? [] : [encodeU32(max)]));
const typePayload = types => vector(types.map(t => concatBytes(Uint8Array.of(0x60), vector((t.params ?? []).map(typeByte)), vector((t.results ?? []).map(typeByte)))));
const importPayload = imports => vector(imports.map(i => i.kind === 'function' ? concatBytes(nameBytes(i.module),nameBytes(i.name),Uint8Array.of(0),encodeU32(i.typeIndex)) : i.kind === 'memory' ? concatBytes(nameBytes(i.module),nameBytes(i.name),Uint8Array.of(2),limitsBytes(i)) : (() => { throw new TypeError(`unsupported emitter import kind ${i.kind}`); })()));
const functionPayload = funcs => vector(funcs.map(f => encodeU32(f.typeIndex)));
const memoryPayload = memories => vector(memories.map(limitsBytes));
const globalPayload = globals => vector(globals.map(g => concatBytes(typeByte(g.type ?? 'i32'),Uint8Array.of(g.mutable ? 1 : 0),op.i32Const(g.init ?? 0),Uint8Array.of(0x0b))));
const exportPayload = exports => vector(exports.map(e => concatBytes(nameBytes(e.name),Uint8Array.of(e.kind === 'function' ? 0 : e.kind === 'table' ? 1 : e.kind === 'memory' ? 2 : e.kind === 'global' ? 3 : (() => { throw new TypeError('bad export kind'); })()),encodeU32(e.index))));
const codePayload = funcs => vector(funcs.map(f => { const locals = f.locals ?? []; const decls = vector(locals.map(l => concatBytes(encodeU32(l.count ?? 1),typeByte(l.type)))); const body = concatBytes(decls, f.code instanceof Uint8Array ? f.code : Uint8Array.from(f.code ?? [])); return concatBytes(encodeU32(body.length),body); }));
const dataPayload = data => vector(data.map(d => concatBytes(Uint8Array.of(d.memoryIndex === undefined ? 0 : 2), ...(d.memoryIndex === undefined ? [] : [encodeU32(d.memoryIndex)]),op.i32Const(d.offset),Uint8Array.of(0x0b),encodeU32(d.bytes.length),d.bytes)));

export function emitModule(spec = {}) {
  const sections = [];
  if (spec.types?.length) sections.push(section(1,typePayload(spec.types)));
  if (spec.imports?.length) sections.push(section(2,importPayload(spec.imports)));
  if (spec.functions?.length) sections.push(section(3,functionPayload(spec.functions)));
  if (spec.memories?.length) sections.push(section(5,memoryPayload(spec.memories)));
  if (spec.globals?.length) sections.push(section(6,globalPayload(spec.globals)));
  if (spec.exports?.length) sections.push(section(7,exportPayload(spec.exports)));
  if (spec.start !== undefined) sections.push(section(8,encodeU32(spec.start)));
  if (spec.functions?.length) sections.push(section(10,codePayload(spec.functions)));
  if (spec.data?.length) sections.push(section(11,dataPayload(spec.data)));
  if (spec.custom) for (const c of spec.custom) sections.push(section(0,concatBytes(nameBytes(c.name),c.bytes ?? new Uint8Array())));
  const parsed = parseModule(concatBytes(MAGIC,VERSION_1,...sections.map(s=>concatBytes(Uint8Array.of(s.id),encodeU32(s.payload.length),s.payload))));
  return encodeModule(parsed);
}

export const op = Object.freeze({
  unreachable: () => Uint8Array.of(0x00), nop: () => Uint8Array.of(0x01), block: (type=0x40) => concatBytes(Uint8Array.of(0x02), typeof type === 'number' ? Uint8Array.of(type) : encodeSLEB(type)), loop: (type=0x40) => concatBytes(Uint8Array.of(0x03), typeof type === 'number' ? Uint8Array.of(type) : encodeSLEB(type)), if: (type=0x40) => concatBytes(Uint8Array.of(0x04), typeof type === 'number' ? Uint8Array.of(type) : encodeSLEB(type)), else: () => Uint8Array.of(0x05), end: () => Uint8Array.of(0x0b), br: i => concatBytes(Uint8Array.of(0x0c),encodeU32(i)), brIf: i => concatBytes(Uint8Array.of(0x0d),encodeU32(i)), ret: () => Uint8Array.of(0x0f), call: i => concatBytes(Uint8Array.of(0x10),encodeU32(i)), drop: () => Uint8Array.of(0x1a), localGet: i => concatBytes(Uint8Array.of(0x20),encodeU32(i)), localSet: i => concatBytes(Uint8Array.of(0x21),encodeU32(i)), localTee: i => concatBytes(Uint8Array.of(0x22),encodeU32(i)), globalGet: i => concatBytes(Uint8Array.of(0x23),encodeU32(i)), globalSet: i => concatBytes(Uint8Array.of(0x24),encodeU32(i)), i32Load: (align=2,offset=0) => concatBytes(Uint8Array.of(0x28),encodeU32(align),encodeU32(offset)), i32Load8U: (align=0,offset=0) => concatBytes(Uint8Array.of(0x2d),encodeU32(align),encodeU32(offset)), i32Store: (align=2,offset=0) => concatBytes(Uint8Array.of(0x36),encodeU32(align),encodeU32(offset)), i32Store16: (align=1,offset=0) => concatBytes(Uint8Array.of(0x3b),encodeU32(align),encodeU32(offset)), memoryGrow: () => concatBytes(Uint8Array.of(0x40),encodeU32(0)), i32Const: n => concatBytes(Uint8Array.of(0x41),encodeSLEB(n)), i32Add: () => Uint8Array.of(0x6a), i32Sub: () => Uint8Array.of(0x6b), i32Mul: () => Uint8Array.of(0x6c), i32Eqz: () => Uint8Array.of(0x45), i32Eq: () => Uint8Array.of(0x46), i32Ne: () => Uint8Array.of(0x47), i32LtS: () => Uint8Array.of(0x48), i32GtS: () => Uint8Array.of(0x4a), i32And: () => Uint8Array.of(0x71), i32Or: () => Uint8Array.of(0x72), i32RemU: () => Uint8Array.of(0x70)
});

export const WASM_MAGIC = MAGIC;
export const WASM_VERSION_1 = VERSION_1;
export const SECTION_RANKING = SECTION_RANK;
export const encodeName = nameBytes;
