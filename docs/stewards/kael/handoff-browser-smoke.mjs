import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, rm, readFile as readFileAsync } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, resolve } from 'node:path';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(appRoot, '../../..');
const cartPath = resolve(repoRoot, 'packages/hearth-core/carts/out/hearth-ember.wasm');
const chromiumBinary = process.env.CHROMIUM_BIN || '/usr/bin/chromium';
if (!existsSync(chromiumBinary)) throw new Error(`Chromium executable not found: ${chromiumBinary}`);
if (!existsSync(cartPath)) throw new Error('Build the local sample cart first with npm run build:carts.');
const wasmBase64 = Buffer.from(await readFileAsync(cartPath)).toString('base64');
const appFiles = new Map(['index.html', 'styles.css', 'bundle-validation.js', 'contract-integrity.js', 'flight-check-core.js', 'workboard-plan.generated.js', 'handoff-package.js', 'review-disposition.js', 'cartridge-intake.mjs', 'local-wasm-receipt.mjs', 'app.js', 'demo-data.json'].map((name) => [name, resolve(appRoot, name)]));
appFiles.set('packages/hearth-core/src/wasm4-check.js', resolve(repoRoot, 'packages/hearth-core/src/wasm4-check.js'));
appFiles.set('packages/hearth-core/src/binary.js', resolve(repoRoot, 'packages/hearth-core/src/binary.js'));
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8' };
let server;
let chrome;
let ws;
let profileDir;
let stderr = '';

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function waitFor(test, message, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < end) {
    try { if (await test()) return; } catch (error) { lastError = error; }
    await sleep(100);
  }
  throw new Error(`${message}${lastError ? ` (${lastError.message})` : ''}`);
}

async function openCdp(url) {
  ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CDP WebSocket connection timed out')), 10000);
    ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
    ws.addEventListener('error', (event) => { clearTimeout(timer); reject(new Error(`CDP WebSocket error: ${event.message || 'unknown'}`)); }, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  const runtimeExceptions = [];
  ws.addEventListener('message', (event) => {
    let message;
    try { message = JSON.parse(String(event.data)); } catch { return; }
    if (message.method === 'Runtime.exceptionThrown') runtimeExceptions.push(message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text || 'runtime exception');
    if (!message.id) return;
    const slot = pending.get(message.id);
    if (!slot) return;
    pending.delete(message.id);
    if (message.error) slot.reject(new Error(message.error.message));
    else slot.resolve(message.result ?? {});
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text || 'Browser evaluation failed');
    return response.result?.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  return { send, evaluate, runtimeExceptions };
}

async function main() {
  server = createServer(async (request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname).replace(/^\/+/, '') || 'index.html';
    const target = appFiles.get(pathname);
    if (!target) { response.writeHead(404); response.end('not found'); return; }
    try {
      const content = await readFileAsync(target);
      response.writeHead(200, { 'content-type': mime[extname(target)] || 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      response.end(content);
    } catch { response.writeHead(404); response.end('not found'); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  profileDir = await mkdtemp(join(tmpdir(), 'kael-handoff-smoke-'));
  const pageUrl = `http://127.0.0.1:${serverPort}/index.html`;
  chrome = spawn(chromiumBinary, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-extensions', '--disable-sync', '--disable-component-update', '--disable-domain-reliability',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--remote-allow-origins=*', '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`, pageUrl
  ], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
  chrome.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString()).slice(-5000); });
  const portFile = join(profileDir, 'DevToolsActivePort');
  await waitFor(() => existsSync(portFile), 'Chromium did not expose its local DevTools endpoint.', 15000);
  const [debugPort] = (await readFileAsync(portFile, 'utf8')).trim().split('\n');
  let targets;
  await waitFor(async () => {
    try { targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json(); return Array.isArray(targets) && targets.some((target) => target.type === 'page'); } catch { return false; }
  }, `Chromium page target not found.${stderr ? ` Chromium: ${stderr}` : ''}`, 15000);
  const page = targets.find((target) => target.type === 'page');
  const cdp = await openCdp(page.webSocketDebuggerUrl);
  await waitFor(async () => await cdp.evaluate("document.readyState === 'complete' && !!document.querySelector('#view-root .overview-grid')"), 'Workbench did not become ready.', 20000);
  await cdp.evaluate("(() => { window.__smokePendingBlob = null; window.__lastDownloadBlob = null; window.__lastDownloadName = null; window.__clickTrace = []; window.__toastHistory = []; URL.createObjectURL = (blob) => { window.__smokePendingBlob = blob; return 'blob:handoff-smoke-capture'; }; const nativeClick = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function() { if (this.download) { window.__lastDownloadBlob = window.__smokePendingBlob; window.__lastDownloadName = this.download; return; } return nativeClick.call(this); }; document.addEventListener('click', (event) => { if (event.target.closest('#export-flightcheck')) window.__clickTrace.push(event.target.outerHTML); }, true); new MutationObserver(() => window.__toastHistory.push(document.querySelector('#toast-region')?.innerText || '')).observe(document.querySelector('#toast-region'), { childList: true, subtree: true, characterData: true }); })()");

  const click = async (selector) => {
    const found = await cdp.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false; e.click(); return true; })()`);
    assert.equal(found, true, `Expected clickable element ${selector}`);
  };
  const setValue = async (selector, value) => {
    const result = await cdp.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) throw new Error('Missing field ${selector}'); e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    assert.equal(result, true);
  };
  const setFile = async (selector, name, type, contentsExpression) => {
    const expression = `(() => { const input = document.querySelector(${JSON.stringify(selector)}); if (!input) throw new Error('Missing file input ${selector}'); const file = new File([${contentsExpression}], ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} }); const transfer = new DataTransfer(); transfer.items.add(file); input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`;
    assert.equal(await cdp.evaluate(expression), true);
  };
  const waitText = async (selector, text) => waitFor(async () => String(await cdp.evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent || ''`)).includes(text), `Timed out waiting for ${selector} to contain ${text}.`);

  await click('button[data-nav="projects"]');
  await click('button[data-action="new-project"]');
  await setValue('#project-title', 'Handoff Smoke Project');
  await setValue('#project-summary', 'Loopback-only browser acceptance fixture.');
  await setValue('#project-stage', 'active');
  await setValue('#project-tags', 'smoke, local');
  await click('#project-form button[type="submit"]');
  await waitText('#view-root', 'Handoff Smoke Project');
  const projectId = await cdp.evaluate(`Array.from(document.querySelectorAll('[data-open-project]')).find((node) => node.textContent.includes('Handoff Smoke Project'))?.dataset.openProject || null`);
  assert.ok(projectId, 'Created project is visible in the project map.');

  await click('#new-contract-button');
  await setValue('#contract-title', 'Smoke handoff contract');
  await setValue('#projectId', projectId);
  await setValue('#agent-target', 'Chosen local builder');
  await setValue('#reviewer-target', 'Different local reviewer');
  await setValue('#contract-purpose', 'Exercise project context through portable local evidence.');
  await setValue('#scope-in', 'Project-bound local artifact and report');
  await setValue('#scope-out', 'Live service, runtime, dispatch, and authorization');
  await setValue('#inputs', 'Local sample cart');
  await setValue('#deliverables', 'Versioned handoff package');
  await setValue('#acceptance', 'Matching bytes recheck locally');
  await setValue('#checkpoints', 'Run local browser flow');
  await setValue('#stop-conditions', 'Stop on missing or mismatched bytes');
  await click('#contract-form button[type="submit"]');
  await waitText('#view-root', 'Smoke handoff contract');

  await click('button[data-nav="artifacts"]');
  await setFile('#artifact-file-input', 'hearth-ember.wasm', 'application/wasm', `Uint8Array.from(atob(${JSON.stringify(wasmBase64)}), (char) => char.charCodeAt(0))`);
  await waitFor(async () => await cdp.evaluate('!!document.querySelector("#intake-form")'), 'Artifact intake form did not open.');
  await setValue('#artifact-project', projectId);
  await setValue('#artifact-summary', 'Checked-in sample cart used only for loopback smoke.');
  await setValue('#artifact-kind', 'code');
  await click('#intake-form button[type="submit"]');
  await waitText('#view-root', 'hearth-ember');
  const artifactId = await cdp.evaluate(`document.querySelector('[data-download-artifact]')?.dataset.downloadArtifact || null`);
  assert.ok(artifactId, 'Local artifact is visible and linked.');

  await click('button[data-nav="flightcheck"]');
  await setValue('#flightcheck-project', projectId);
  await waitFor(async () => await cdp.evaluate('!!document.querySelector("#flightcheck-artifact option")'), 'Explicit artifact selector did not render.');
  await setValue('#flightcheck-artifact', artifactId);
  const flightSelection = await cdp.evaluate('({ project: document.querySelector("#flightcheck-project")?.value, artifact: document.querySelector("#flightcheck-artifact")?.value, disabled: document.querySelector("#run-flightcheck")?.disabled })');
  assert.deepEqual(flightSelection, { project: projectId, artifact: artifactId, disabled: false }, 'Flight-check controls must retain the explicit project and artifact selections.');
  await click('#run-flightcheck');
  try { await waitFor(async () => await cdp.evaluate('!!document.querySelector(".local-receipt-panel")'), 'Flight-check receipt panel did not render.'); }
  catch (error) { const pageState = await cdp.evaluate('({ project: document.querySelector("#flightcheck-project")?.value, artifact: document.querySelector("#flightcheck-artifact")?.value, disabled: document.querySelector("#run-flightcheck")?.disabled, receipt: !!document.querySelector(".local-receipt-panel"), result: !!document.querySelector(".flight-results"), toast: document.querySelector("#toast-region")?.innerText, top: document.querySelector("#view-root")?.innerText.slice(0, 700) })'); throw new Error(`${error.message} State: ${JSON.stringify(pageState)} Exceptions: ${JSON.stringify(cdp.runtimeExceptions)}`); }
  const receiptText = await cdp.evaluate('document.querySelector(".local-receipt-panel")?.textContent || ""');
  assert.match(receiptText, /PARSE_ONLY_PASS/, 'The built sample cart should pass the shared parse-only checker.');
  await click('.handoff-panel #export-flightcheck');
  try { await waitFor(async () => await cdp.evaluate('!!window.__lastDownloadBlob'), 'Metadata-only handoff was not created.'); }
  catch (error) { const exportState = await cdp.evaluate('({ toast: document.querySelector("#toast-region")?.innerText, toastHistory: window.__toastHistory, clickTrace: window.__clickTrace, exportButtons: [...document.querySelectorAll("#export-flightcheck")].map((node) => ({ disabled: node.disabled, text: node.innerText })), packageType: typeof globalThis.KaelHandoffPackage })'); throw new Error(`${error.message} State: ${JSON.stringify(exportState)} Exceptions: ${JSON.stringify(cdp.runtimeExceptions)}`); }
  const metadataJson = await cdp.evaluate('window.__lastDownloadBlob.text()');
  const metadataPackage = JSON.parse(metadataJson);
  assert.equal(metadataPackage.format, 'hearthlands-kael-flightcheck-handoff');
  assert.equal(metadataPackage.artifactBytes, null, 'Bytes must be omitted by default.');
  assert.equal(metadataPackage.contracts.length, 1, 'The linked build contract is carried into the package.');
  assert.equal(metadataPackage.boundary.reportAuthenticity, 'NOT_RUN');

  await setFile('#handoff-import-input', 'metadata-handoff.json', 'application/json', JSON.stringify(metadataJson));
  await waitText('.handoff-status', 'IMPORTED_UNVERIFIED');
  await waitText('.handoff-status', 'NOT_RUN');
  await click('#choose-handoff-bytes');
  await setFile('#handoff-bytes-input', 'hearth-ember.wasm', 'application/wasm', `Uint8Array.from(atob(${JSON.stringify(wasmBase64)}), (char) => char.charCodeAt(0))`);
  await waitText('.handoff-status', 'MATCH');
  await waitText('.handoff-status', 'PARSE_ONLY_PASS');
  await waitText('.handoff-status', 'rest of the imported report remains unverified');

  await cdp.evaluate("(() => { const checkbox = document.querySelector('#include-handoff-bytes'); checkbox.checked = true; checkbox.dispatchEvent(new Event('change', { bubbles: true })); })()");
  assert.equal(await cdp.evaluate('document.querySelector("#include-handoff-bytes")?.checked'), true, 'Embedded-byte inclusion is explicitly opted in.');
  await cdp.evaluate('window.__lastDownloadBlob = null; window.__lastDownloadName = null');
  await click('.handoff-panel #export-flightcheck');
  await waitFor(async () => await cdp.evaluate('window.__lastDownloadBlob && window.__lastDownloadName?.includes("handoff")'), 'Embedded-byte handoff was not created.');
  const embeddedJson = await cdp.evaluate('window.__lastDownloadBlob.text()');
  const embeddedPackage = JSON.parse(embeddedJson);
  assert.equal(embeddedPackage.artifactBytes.encoding, 'base64');
  assert.equal(embeddedPackage.artifactBytes.data, wasmBase64);
  await setFile('#handoff-import-input', 'embedded-handoff.json', 'application/json', JSON.stringify(embeddedJson));
  await waitText('.handoff-status', 'embedded-handoff.json');
  await waitText('.handoff-status', 'MATCH');
  await waitText('.handoff-status', 'PARSE_ONLY_PASS');

  await click('[data-export-review-index="0"]');
  await waitFor(async () => await cdp.evaluate('!!window.__lastDownloadBlob'), 'Offline council packet was not created.');
  assert.match(await cdp.evaluate('window.__lastDownloadBlob.text()'), /Independent Council Review Packet/);
  const councilPacket = await cdp.evaluate('window.__lastDownloadBlob.text()');
  assert.match(councilPacket, new RegExp(`Package SHA-256: ${embeddedPackage.artifact.sha256 ? '[0-9a-f]{64}' : 'NOT_PROVIDED'}`));
  assert.match(councilPacket, /Do not invoke tools, dispatch agents, publish, or make external changes/);
  assert.match(await cdp.evaluate('window.__lastDownloadName'), /hearthlands-council-review-.*\.md$/);

  await click('[data-review-handoff-index="0"]');
  await setValue('#reviewer-identity', 'Smoke Reviewer');
  await setValue('#review-rationale', 'Exact revision checked; retain this as a local review record only.');
  await cdp.evaluate("(() => { const checkbox = document.querySelector('#reviewer-separation'); checkbox.checked = true; checkbox.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await click('#review-disposition-form button[type="submit"]');
  await waitText('.review-disposition-panel', 'request-changes');
  await waitText('.review-disposition-panel', 'Smoke Reviewer');
  const savedLedger = await cdp.evaluate(`(async () => { const request = indexedDB.open('kael-hearthlands-workbench', 1); const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const row = await new Promise((resolve, reject) => { const tx = db.transaction('state', 'readonly'); const get = tx.objectStore('state').get('local-review-dispositions-v1'); get.onsuccess = () => resolve(get.result); get.onerror = () => reject(get.error); }); db.close(); return row; })()`);
  assert.equal(savedLedger?.format, 'hearthlands-local-review-ledger');
  assert.equal(savedLedger?.records?.length, 1, 'The disposition is saved in its own local ledger.');
  await cdp.send('Page.reload', { ignoreCache: true });
  await waitFor(async () => await cdp.evaluate("document.readyState === 'complete' && !!document.querySelector('#view-root .overview-grid')"), 'Workbench did not reload after saving the reviewer disposition.', 20000);
  await click('button[data-nav="flightcheck"]');
  await waitFor(async () => await cdp.evaluate("document.readyState === 'complete' && document.querySelector('.review-disposition-panel')?.textContent.includes('Smoke Reviewer')"), 'Reviewer disposition did not survive a browser reload.', 20000);
  assert.deepEqual(await cdp.evaluate('({ status: document.querySelector(".handoff-status")?.textContent.includes("embedded-handoff.json"), decision: document.querySelector(".review-record strong")?.textContent, reviewer: document.querySelector(".review-record span")?.textContent.includes("Smoke Reviewer"), importerCanRepeat: !!document.querySelector("[data-review-handoff-index=\\\"0\\\"]") })'), { status: true, decision: 'request-changes', reviewer: true, importerCanRepeat: false }, 'The exact imported package and disposition restore, and the already-disposed revision cannot be silently re-decided.');

  const missingBlobId = `blob:smoke-missing-${Date.now()}`;
  const missingBlobResult = await cdp.evaluate(`(async () => {
    const request = indexedDB.open('kael-hearthlands-workbench', 1);
    const database = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const manifest = await new Promise((resolve, reject) => { const tx = database.transaction('state', 'readonly'); const get = tx.objectStore('state').get('manifest-v1'); get.onsuccess = () => resolve(get.result); get.onerror = () => reject(get.error); });
    const artifact = manifest.artifacts.find((row) => row.id === ${JSON.stringify(artifactId)});
    if (!artifact?.blobId) throw new Error('Smoke artifact has no indexed blob reference.');
    const previousBlobId = artifact.blobId;
    artifact.blobId = ${JSON.stringify(missingBlobId)};
    await new Promise((resolve, reject) => { const tx = database.transaction('state', 'readwrite'); tx.objectStore('state').put(manifest, 'manifest-v1'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
    const missingBlob = await new Promise((resolve, reject) => { const tx = database.transaction('blobs', 'readonly'); const get = tx.objectStore('blobs').get(artifact.blobId); get.onsuccess = () => resolve(get.result); get.onerror = () => reject(get.error); });
    database.close();
    return { artifactId: artifact.id, previousBlobId, blobId: artifact.blobId, danglingReference: !missingBlob };
  })()`);
  assert.ok(missingBlobResult.previousBlobId, 'Smoke artifact had a stored blob before fault injection.');
  assert.equal(missingBlobResult.blobId, missingBlobId);
  assert.equal(missingBlobResult.danglingReference, true, 'The persisted manifest now points at a blob that does not exist.');
  await cdp.send('Page.reload', { ignoreCache: true });
  await waitFor(async () => await cdp.evaluate("document.readyState === 'complete' && !!document.querySelector('#view-root .overview-grid')"), 'Workbench did not reload with the dangling local blob reference.', 20000);
  await cdp.evaluate("(() => { window.__smokePendingBlob = null; window.__lastDownloadBlob = null; window.__lastDownloadName = null; window.__clickTrace = []; window.__toastHistory = []; URL.createObjectURL = (blob) => { window.__smokePendingBlob = blob; return 'blob:handoff-smoke-capture'; }; const nativeClick = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function() { if (this.download) { window.__lastDownloadBlob = window.__smokePendingBlob; window.__lastDownloadName = this.download; return; } return nativeClick.call(this); }; document.addEventListener('click', (event) => { if (event.target.closest('#export-flightcheck')) window.__clickTrace.push(event.target.outerHTML); }, true); new MutationObserver(() => window.__toastHistory.push(document.querySelector('#toast-region')?.innerText || '')).observe(document.querySelector('#toast-region'), { childList: true, subtree: true, characterData: true }); })()");
  await click('#import-button');
  await cdp.evaluate('window.__lastDownloadBlob = null; window.__lastDownloadName = null');
  await click('#export-with-files');
  try { await waitFor(async () => await cdp.evaluate('window.__toastHistory.some((text) => text.includes("Full export stopped: local bytes referenced"))'), 'Missing-blob export failure was not announced.'); }
  catch (error) { const exportFailure = await cdp.evaluate('({ history: window.__toastHistory, downloadName: window.__lastDownloadName, dialogOpen: document.querySelector("#app-dialog")?.open, exportButton: !!document.querySelector("#export-with-files") })'); throw new Error(`${error.message} State: ${JSON.stringify(exportFailure)}`); }
  assert.equal(await cdp.evaluate('window.__lastDownloadBlob === null'), true, 'No partial full-export download is created after missing bytes.');

  console.log('PASS loopback Chromium journey: project→contract→artifact→Flight-check→metadata handoff→matching-byte recheck→embedded handoff import');
  console.log('PASS full workbench export stops when a referenced IndexedDB blob is missing');
  console.log(`Direct test cart: ${cartPath}`);
}

try {
  await main();
} catch (error) {
  console.error(`FAIL loopback browser smoke: ${error.stack || error}`);
  if (stderr) console.error(`Chromium stderr (tail):\n${stderr}`);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  if (chrome && chrome.exitCode === null) {
    try { process.kill(-chrome.pid, 'SIGTERM'); } catch { chrome.kill('SIGTERM'); }
    await Promise.race([new Promise((resolve) => chrome.once('exit', resolve)), sleep(3000)]);
    try { process.kill(-chrome.pid, 'SIGKILL'); } catch {}
  }
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
  if (profileDir) await rm(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
