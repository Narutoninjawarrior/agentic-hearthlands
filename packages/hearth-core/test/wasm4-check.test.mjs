import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';
import { buildHearthEmber } from '../carts/hearth-ember.cart.mjs';
import { canonicalJson, createReceipt, inspectCart } from '../src/wasm4-check.js';

const badDir = resolve(new URL('../fixtures/bad-carts/', import.meta.url).pathname);
const pinned = new Map([
  ['bad-magic.wasm','BAD_MAGIC'],['bad-version.wasm','BAD_VERSION'],['oversize.wasm','CART_TOO_LARGE'],
  ['forbidden-import.wasm','FORBIDDEN_IMPORT'],['wrong-signature.wasm','WRONG_IMPORT_SIGNATURE'],
  ['missing-update.wasm','UPDATE_EXPORT_REQUIRED'],['two-page-memory.wasm','BAD_MEMORY_LIMIT'],
  ['truncated-section.wasm','TRUNCATED_BINARY'],['overlong-leb.wasm','OVERLONG_LEB128'],['duplicate-export.wasm','DUPLICATE_EXPORT'],
  ['invalid-export-index.wasm','INVALID_EXPORT_INDEX'],['memory-grow.wasm','MEMORY_GROW_FORBIDDEN']
]);

test('hearth-ember is a parse-only PASS with strict env.memory policy', () => {
  const result = inspectCart(buildHearthEmber());
  assert.equal(result.result,'PASS');
  assert.deepEqual(result.findings,[]);
  assert.ok(result.parsed.byId[2].imports.some(i=>i.module==='env'&&i.name==='memory'&&i.limits.min===1&&i.limits.max===1));
});

test('each negative fixture fails with its pinned stable finding', async () => {
  const files = (await readdir(badDir)).filter(name=>name.endsWith('.wasm')).sort();
  assert.equal(files.length,12);
  for (const file of files) {
    const result = inspectCart(new Uint8Array(await readFile(resolve(badDir,file))));
    assert.equal(result.result,'FAIL',`${file} should fail`);
    assert.ok(result.findings.some(item=>item.code===pinned.get(file)),`${file}: expected ${pinned.get(file)}, got ${JSON.stringify(result.findings)}`);
  }
});

test('receipt id, canonical JSON, and ordered findings are reproducible', async () => {
  const bytes = buildHearthEmber();
  const a = await createReceipt(bytes,{toolkitHead:'abc123',recorderPrincipal:'test-recorder'});
  const b = await createReceipt(bytes,{toolkitHead:'abc123',recorderPrincipal:'test-recorder'});
  assert.equal(canonicalJson(a),canonicalJson(b));
  assert.equal(a.result,'PASS');
  assert.match(a.artifactSha256,/^[0-9a-f]{64}$/);
  assert.match(a.logSha256,/^[0-9a-f]{64}$/);
  assert.match(a.receiptId,/^[0-9a-f]{64}$/);
});

test('Node and an isolated browser-like Web Crypto global produce byte-identical receipts', async () => {
  const bytes = buildHearthEmber();
  const a = await createReceipt(bytes,{toolkitHead:'same-head',recorderPrincipal:'same-recorder'});
  const context={TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,BigInt,Number,Math,JSON,Object,Map,Set,Error,RangeError,TypeError,String,RegExp,crypto:webcrypto};context.globalThis=context;
  const binarySource=(await readFile(new URL('../src/binary.js',import.meta.url),'utf8')).replace(/\bexport\s+/g,'');
  vm.runInNewContext(`${binarySource}\nglobalThis.__binary={parseModule,WasmFormatError};`,context);
  const checkSource=(await readFile(new URL('../src/wasm4-check.js',import.meta.url),'utf8')).replace("import { parseModule, WasmFormatError } from './binary.js';",'const {parseModule,WasmFormatError}=globalThis.__binary;').replace(/\bexport\s+/g,'');
  vm.runInNewContext(`(function(){${checkSource}\nglobalThis.__checker={createReceipt};})()`,context);
  const b=await context.__checker.createReceipt(bytes,{toolkitHead:'same-head',recorderPrincipal:'same-recorder'});
  assert.equal(canonicalJson(a),canonicalJson(b));
  assert.equal(await webcrypto.subtle.digest('SHA-256',bytes).then(v=>Buffer.from(v).toString('hex')),a.artifactSha256);
});
