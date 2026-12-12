import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { concatBytes, emitModule, op } from '../src/binary.js';

const out = resolve(new URL('../fixtures/bad-carts/', import.meta.url).pathname);
await mkdir(out,{recursive:true});
const base = (overrides={}) => emitModule({
  types:[{params:[],results:[]}],
  imports:[{module:'env',name:'memory',kind:'memory',min:1,max:1}],
  functions:[{typeIndex:0,code:Uint8Array.of(0x0b)}],
  exports:[{name:'update',kind:'function',index:0}],
  ...overrides
});
const fixtures = new Map();
const badMagic=base(); badMagic[0]=0x7f; fixtures.set('bad-magic.wasm',badMagic);
const badVersion=base(); badVersion[4]=2; fixtures.set('bad-version.wasm',badVersion);
fixtures.set('oversize.wasm',emitModule({types:[{params:[],results:[]}],imports:[{module:'env',name:'memory',kind:'memory',min:1,max:1}],functions:[{typeIndex:0,code:Uint8Array.of(0x0b)}],exports:[{name:'update',kind:'function',index:0}],custom:[{name:'padding',bytes:new Uint8Array(66_000)}]}));
fixtures.set('forbidden-import.wasm',base({imports:[{module:'evil',name:'run',kind:'function',typeIndex:0},{module:'env',name:'memory',kind:'memory',min:1,max:1}],exports:[{name:'update',kind:'function',index:1}]}));
fixtures.set('wrong-signature.wasm',emitModule({types:[{params:[],results:[]},{params:['i32'],results:[]}],imports:[{module:'env',name:'rect',kind:'function',typeIndex:1},{module:'env',name:'memory',kind:'memory',min:1,max:1}],functions:[{typeIndex:0,code:Uint8Array.of(0x0b)}],exports:[{name:'update',kind:'function',index:1}]}));
fixtures.set('missing-update.wasm',base({exports:[{name:'start',kind:'function',index:0}]}));
fixtures.set('two-page-memory.wasm',base({imports:[{module:'env',name:'memory',kind:'memory',min:2,max:2}]}));
const truncated=base(); fixtures.set('truncated-section.wasm',truncated.subarray(0,truncated.length-1));
const overlong=base(); const overlongLeb=new Uint8Array(overlong.length+1); overlongLeb.set(overlong.subarray(0,9)); overlongLeb[9]=overlong[9]|0x80; overlongLeb[10]=0; overlongLeb.set(overlong.subarray(10),11); fixtures.set('overlong-leb.wasm',overlongLeb);
fixtures.set('duplicate-export.wasm',base({exports:[{name:'update',kind:'function',index:0},{name:'update',kind:'function',index:0}]}));
fixtures.set('invalid-export-index.wasm',base({exports:[{name:'update',kind:'function',index:1}]}));
fixtures.set('memory-grow.wasm',base({functions:[{typeIndex:0,code:concatBytes(op.i32Const(1),op.memoryGrow(),op.drop(),op.end())}]}));
for(const [name,bytes] of fixtures) await writeFile(resolve(out,name),bytes);
console.log(`Wrote ${fixtures.size} deterministic negative fixtures to ${out}`);
