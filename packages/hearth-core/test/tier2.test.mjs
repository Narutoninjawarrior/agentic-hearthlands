import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildHearthEmber } from '../carts/hearth-ember.cart.mjs';
import { createReceipt, verifyReceipt } from '../src/wasm4-check.js';
import { drawWasm4Rect, framebufferView, rgbaFrame } from '../src/framebuffer.js';

const GOLDEN_FRAMEBUFFER_SHA256='f9b195a3f185a948cc207e8d2dc751657d2e5a99f5a608acc8c5b36dfcfd1436';

test('Tier 2 cartridge receipt is rechecked against exact bytes before the preview instantiates',async()=>{
 const wasm=buildHearthEmber();const receipt=await createReceipt(wasm,{toolkitHead:'NOT_RECORDED',recorderPrincipal:'cart-build-script-unattributed'});
 const checked=await verifyReceipt(receipt,wasm,{toolkitHead:receipt.toolkitHead,recorderPrincipal:receipt.recorderPrincipal});assert.equal(checked.ok,true);
 const memory=new WebAssembly.Memory({initial:1,maximum:1});const env={memory,rect:(x,y,w,h)=>drawWasm4Rect(new Uint8Array(memory.buffer),x,y,w,h),text:()=>{},tone:()=>{}};
 const {instance}=await WebAssembly.instantiate(wasm,{env});assert.equal(typeof instance.exports.update,'function');
});

test('scripted WASM-4 frames produce the committed deterministic framebuffer digest',async()=>{
 const wasm=buildHearthEmber();const memory=new WebAssembly.Memory({initial:1,maximum:1});const env={memory,rect:(x,y,w,h)=>drawWasm4Rect(new Uint8Array(memory.buffer),x,y,w,h),text:()=>{},tone:()=>{}};
 const {instance}=await WebAssembly.instantiate(wasm,{env});const gamepad=new DataView(memory.buffer);for(const mask of [0,0,1,1,0,32,32,16,0,1,0]){gamepad.setUint8(0x16,mask);instance.exports.update();}
 const frame=framebufferView(new Uint8Array(memory.buffer));const digest=createHash('sha256').update(frame).digest('hex');assert.equal(digest,GOLDEN_FRAMEBUFFER_SHA256);
 assert.equal(rgbaFrame(new Uint8Array(memory.buffer)).length,160*160*4);
});

test('the built artifact receipt is present and matches the generated source',async()=>{
 const bytes=new Uint8Array(await readFile(resolve(new URL('../carts/out/hearth-ember.wasm',import.meta.url).pathname)));
 const receipt=JSON.parse(await readFile(resolve(new URL('../carts/out/hearth-ember.receipt.json',import.meta.url).pathname),'utf8'));
 assert.equal((await verifyReceipt(receipt,bytes,{toolkitHead:receipt.toolkitHead,recorderPrincipal:receipt.recorderPrincipal})).ok,true);
});
