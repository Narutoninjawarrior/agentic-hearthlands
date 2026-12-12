import test from 'node:test';
import assert from 'node:assert/strict';
import { Reader, concatBytes, encodeModule, encodeSLEB, encodeU32, emitModule, op, parseModule, vector, WasmFormatError } from '../src/binary.js';
import { buildHearthEmber } from '../carts/hearth-ember.cart.mjs';

const moduleBytes = () => buildHearthEmber();

test('u32 LEB128 is canonical at boundary values', () => {
  for (const value of [0,1,127,128,624485,0xffffffff]) {
    const encoded = encodeU32(value);
    assert.equal(new Reader(encoded).u32(), value);
  }
});

test('signed LEB128 round-trips i32 boundary values', () => {
  for (const value of [-2147483648,-624485,-65,-64,-1,0,63,64,624485,2147483647]) {
    const encoded = encodeSLEB(value);
    assert.equal(new Reader(encoded).sLEB(32), value);
  }
});

test('overlong and too-long LEB128 are rejected', () => {
  assert.throws(() => new Reader(Uint8Array.of(0x80,0x00)).u32(), error => error.code === 'LEB128_OVERLONG');
  assert.throws(() => new Reader(Uint8Array.of(0x80,0x80,0x80,0x80,0x80,0x00)).u32(), error => error.code === 'LEB128_TOO_LONG');
});

test('emit → parse → re-emit preserves every byte and custom sections', () => {
  const bytes = emitModule({
    types:[{params:[],results:[]}], functions:[{typeIndex:0,code:Uint8Array.of(0x0b)}], exports:[{name:'run',kind:'function',index:0}],
    custom:[{name:'note',bytes:Uint8Array.of(1,2,3)},{name:'tail',bytes:Uint8Array.of(9)}]
  });
  const parsed = parseModule(bytes);
  assert.deepEqual([...encodeModule(parsed)], [...bytes]);
  assert.deepEqual(parsed.sections.filter(s=>s.id===0).map(s=>[s.customName,[...s.customData]]), [['note',[1,2,3]],['tail',[9]]]);
});

test('showcase emitter output passes the section walker', () => {
  const bytes = moduleBytes(); const parsed = parseModule(bytes);
  assert.equal(parsed.byId[2].imports.find(i=>i.kind==='memory').limits.min, 1);
  assert.equal(parsed.byId[7].exports.find(e=>e.name==='update').kind, 0);
  assert.deepEqual([...encodeModule(parsed)], [...bytes]);
});

test('section walker recognizes every standard section ID from 0 through 12 in legal order',()=>{
 const empty=()=>Uint8Array.of(0);const sections=[1,2,3,4,5,6,7,8,9,12,10,11].map(id=>({id,payload:id===8?Uint8Array.of(0):empty()}));
 sections.splice(3,0,{id:0,payload:concatBytes(Uint8Array.of(1),new TextEncoder().encode('x'),Uint8Array.of(9))});
 const parsed=parseModule(encodeModule(sections));assert.deepEqual(parsed.sections.map(s=>s.id),[1,2,3,0,4,5,6,7,8,9,12,10,11]);
 assert.deepEqual([...encodeModule(parsed)],[...encodeModule(sections)]);assert.equal(parsed.byId[12].dataCount,0);
});

test('element-section walker preserves active, passive, and declarative legacy and expression forms',()=>{
 const offset=Uint8Array.of(0x41,0,0x0b),zero=Uint8Array.of(0),segments=[
  concatBytes(zero,offset,zero),Uint8Array.of(1,0,0),concatBytes(Uint8Array.of(2,0),offset,Uint8Array.of(0,0)),
  Uint8Array.of(3,0,0),concatBytes(Uint8Array.of(4),offset,zero),Uint8Array.of(5,0x70,0),
  concatBytes(Uint8Array.of(6,0),offset,Uint8Array.of(0x70,0)),Uint8Array.of(7,0x6f,0)
 ];
 const payload=vector(segments);const parsed=parseModule(encodeModule([{id:9,payload}]));
 assert.equal(parsed.byId[9].elements.length,8);assert.deepEqual(parsed.byId[9].elements.map(e=>e.flags),[0,1,2,3,4,5,6,7]);assert.equal(parsed.byId[9].elements[7].elementType,0x6f);
});

test('truncated and arbitrary buffers fail closed without throwing uncaught parser errors', () => {
  const known = moduleBytes();
  const validPrefixLengths = new Set([8,34,85,324]);
  for (let n = 0; n < Math.min(known.length, 80); n++) if (!validPrefixLengths.has(n)) assert.throws(() => parseModule(known.subarray(0,n)));
  let seed = 0x4d595df4;
  for (let i=0;i<300;i++) {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    const size = seed % 96; const bytes = new Uint8Array(size);
    for(let j=0;j<size;j++){ seed=(Math.imul(seed,1664525)+1013904223)>>>0; bytes[j]=seed>>>24; }
    assert.throws(() => parseModule(bytes));
  }
});
