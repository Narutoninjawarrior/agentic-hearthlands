import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { buildHearthEmber } from '../carts/hearth-ember.cart.mjs';
import { createReceipt } from '../src/wasm4-check.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const out = resolve(root, 'carts/out');
await mkdir(out, { recursive: true });
const wasm = buildHearthEmber();
await writeFile(resolve(out, 'hearth-ember.wasm'), wasm);
const receipt = await createReceipt(wasm, { toolkitHead: process.env.GITHUB_SHA || 'NOT_RECORDED', recorderPrincipal: 'cart-build-script-unattributed' });
await writeFile(resolve(out, 'hearth-ember.receipt.json'), `${JSON.stringify(receipt, null, 2)}\n`);
console.log(JSON.stringify({ artifact: 'carts/out/hearth-ember.wasm', bytes: wasm.length, sha256: receipt.artifactSha256, receiptId: receipt.receiptId, result: receipt.result }, null, 2));
if (receipt.result !== 'PASS') process.exitCode = 1;
