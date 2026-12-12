import { createReceipt } from '../../../packages/hearth-core/src/wasm4-check.js';
import { inspectSelectedWasmArtifact, importLocalWasmReceiptClaim, validateLocalWasmReceiptEnvelope, verifyLocalWasmReceiptEnvelope } from './local-wasm-receipt.mjs';

const api = Object.freeze({
  async inspect(file) {
    if (!file || !/\.wasm$/i.test(String(file.name ?? ''))) return null;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const receipt = await createReceipt(bytes, { toolkitHead: 'NOT_RECORDED', recorderPrincipal: 'local-workbench-browser-unattributed' });
    return Object.freeze({ evidenceClass: 'LOCAL_RECEIPT', mode: 'PARSE_ONLY', receipt });
  }
});

globalThis.KaelCartridgeIntake = api;
globalThis.KaelWasmReceiptBridge = Object.freeze({ inspectSelectedWasmArtifact, importLocalWasmReceiptClaim, validateLocalWasmReceiptEnvelope, verifyLocalWasmReceiptEnvelope });
