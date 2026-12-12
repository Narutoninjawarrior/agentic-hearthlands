import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createReceipt } from '../src/wasm4-check.js';

const file = process.argv[2];
if (!file) { console.error('Usage: npm run verify:cart -- <file.wasm>'); process.exit(2); }
try {
  const bytes = new Uint8Array(await readFile(resolve(file)));
  const receipt = await createReceipt(bytes, { toolkitHead: process.env.GITHUB_SHA || 'NOT_RECORDED', recorderPrincipal: 'local-cli-unattributed' });
  process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
  if (receipt.result !== 'PASS') process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ error: error.message, file }, null, 2));
  process.exitCode = 1;
}
