# Waterwheel local prototype

This directory is an isolated local prototype. The implementation is [waterwheel.mjs](./waterwheel.mjs), its tests are [waterwheel.test.mjs](./waterwheel.test.mjs), and the owned fixture artifact is [fixtures/wheel-fixtures.json](./fixtures/wheel-fixtures.json). The local Systems Room adapter and Tidal Grove world are documented in [README-systems-room.md](./README-systems-room.md); they consume receipts without making them approval or production authority.

## What it provides

`ReceiptStore` uses Node's built-in `node:sqlite`. With no argument it creates an independent in-memory database; a lead artifact module can pass a caller-owned `DatabaseSync` instance (`new ReceiptStore(database)`) to share the same SQLite connection. The store creates only `wheel_receipts`, `wheel_outputs`, and `wheel_regressions` tables.

- `append({ parentId, kind, payload })` creates a deterministic SHA-256 content-hashed receipt with an ordered SQLite sequence and an optional parent link.
- `fork(originalId, { kind, payload })` creates a new child while retaining `originalReceiptId` and a snapshot of the original payload; it never mutates the original.
- `recordModelOutput(receiptId, output)` records supplied output only. `replayModelOutput(receiptId, outputHash)` returns that recorded output; it makes no model call and recomputes the canonical JSON hash before returning it.
- `validate()` checks ordered rows, parent existence/order, content hashes, and receipt IDs.
- All three tables are append-only: SQLite triggers reject updates and deletes for receipts, model outputs, and regression rows.
- `runFixtureRegression(...)` hashes artifact bytes + pipeline + fixture name/hash + toolchain into an idempotency key. It compares checker summaries, returns `CHECKED_NOT_APPROVAL` on equality, and on mismatch returns `REVIEW_REQUIRED`, `halted: true`, a diff/diagnosis review packet, `baselineAutoAdvanced: false`, and `approval: NOT_GRANTED`. Receipt and regression insertion share one transaction (or a savepoint when already nested), so a failed or duplicate insertion cannot leave an orphan receipt. A repeated key returns the saved result and performs no second check.
- `integrationExample()` is a small runnable API example used by the tests.

The Systems Room adapter exposes room-scoped Waterwheel receipt reads and connects model-off Womb1 compare, fork, validate, and halt operations to this receipt store. The adapter is enabled only when explicitly injected into the local prototype server; it does not connect Relay or production services. See [README-systems-room.md](./README-systems-room.md) for the routes and exact authority boundaries.

The checker defaults to the existing `packages/hearth-core/src/wasm4-check.js` parse checker. The manifest points at the checked-in bad-cart fixtures without copying or modifying them. An injected checker is trusted local code supplied by the caller; it is not a sandbox or an authorization boundary. The actual regression compares the artifact's parse summary with the parse summary from the one selected fixture. It does not run a full fixture suite, build, replay, or sandbox. The regression runner performs no shelling out, arbitrary command execution, network access, or model invocation.

`canonicalJson` accepts only strict JSON data: it rejects malformed non-JSON values, non-finite numbers, lone surrogates, and cycles, and sorts object keys lexicographically (including integer-like keys).

## Run exactly

From the repository root:

```sh
node --test docs/stewards/kael/collective-infrastructure/live-build/waterwheel.test.mjs
```

The test file exercises a passing negative fixture, a mismatch that opens a review packet and halts, idempotent replay, explicit fork preservation, caller-supplied SQLite, missing-parent/replay negatives, and tamper detection.

## Lead connection example

```js
import { DatabaseSync } from 'node:sqlite';
import { ReceiptStore, runFixtureRegression } from './waterwheel.mjs';

const db = new DatabaseSync(':memory:'); // or the lead artifact module's existing DatabaseSync
const wheel = new ReceiptStore(db);
const receipt = wheel.append({ kind: 'artifact-observed', payload: { artifactSha256 } });
const recorded = wheel.recordModelOutput(receipt.receiptId, { decision: 'recorded-only' });
const sameOutput = wheel.replayModelOutput(receipt.receiptId, recorded.outputHash);
```

## Explicit non-goals and boundaries

This is not a claim of end-to-end or production support. It does not provide maker-checker identity, authorization, sandboxing, deployment, live-state mutation, contact with agents, or actual live model replay. `CHECKED_NOT_APPROVAL` is deliberately not approval. A failed regression does not advance a baseline automatically; it stores a review packet and halts. No file outside this directory is modified by the Waterwheel prototype.
