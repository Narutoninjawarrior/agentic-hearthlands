# Hearth Core

A zero-dependency Node ≥22 ESM package for a local-first Hearthlands build-workbench prototype. This package contains tested portable components, a parse-only WASM-4 cart checker, and a loopback-only demo host. It is not connected to the live Hearthlands application or f88.

## What is implemented and tested

- **Binary toolkit and Tier 1 checker:** bounded LEB128 parsing/emission, module section walking, custom-section preservation, a small emitter, deterministic WASM-4 structural checks, ordered findings, and content-addressed receipts. The checker parses bytes; it does not instantiate a cart. The checker’s policy and sample memory map are grounded in the [WebAssembly Core Specification](https://webassembly.github.io/spec/core/) and the [WASM-4 memory](https://wasm4.org/docs/reference/memory/) and [functions](https://wasm4.org/docs/reference/functions/) references.
- **Hearth Ember sample:** source-emitted `.wasm`, a committed parse-only receipt, reproducible build checks, and a scripted Node framebuffer golden. These establish byte identity and a bounded Node execution result, not acceptance by the official WASM-4 runtime or browser playability.
- **Authority kernel:** injected bearer-token lookup, fail-closed posture defaults, explicit room guards, no cross-room fallback, and route-manifest validation. This is a portable library; it is not wired to a live identity provider or f88 routes.
- **Review ledger:** packet, receipt, review, quorum, and finalization invariants with epoch/digest checks and a hash-chained event log; tests cover edits, stale reviews, maker/co-maker/claimer exclusion, and randomized interleavings. The current store is **in memory only** and its hash chain does not authenticate the writer.
- **Three-mode framing and room event bus:** strict lane validation and deterministic render output; room-keyed replay, subscriptions, and bounded buffers have unit tests.
- **Workbench v2:** explicit v1 migration, content-bound contract hashes and greenlights, edit-time greenlight invalidation, normalized maker/reviewer comparison, local parse-only `.wasm` intake, and strict local-only CSP. The browser prototype saves records locally; a local greenlight is not authenticated approval, and a local receipt is not ledger acceptance.

## Actual execution and isolation boundaries

| Surface | Actual boundary | Evidence and limit |
| --- | --- | --- |
| Tier 1 checker | Parse-only byte inspection in Node or browser Web Crypto | Unit tests and pinned bad-cart fixtures; does not execute WASM. |
| Hearth Ember golden | Direct `WebAssembly` execution in the Node test process | Deterministic Node framebuffer digest is tested. This is not OS isolation and does not prove supported-browser or official-player acceptance. |
| Tier 2 preview | Dedicated browser Worker, transferred `OffscreenCanvas`, host/sandbox on distinct `127.0.0.1` origins, COOP/COEP/CSP headers, one-page memory, receipt digest recheck, input cap, and host watchdog/termination | Worker source and Node tests exist. **A real browser run, cross-origin-isolation observation, and cross-browser acceptance remain NOT_RUN.** A Worker improves responsiveness; it is not an OS security sandbox. The preview is not acceptance. The host implements only a subset of WASM-4 calls. |
| Tier 3 | No WASI runner is implemented | **NOT_RUN.** No Wasmtime, fuel-enforced runtime, process/container isolation, or OS sandbox is provided. A Node Worker is not a substitute. |
| Demo server and SSE | Node `http` server binds both listeners to `127.0.0.1`; event bus and ledger are in-memory | Route logic and unit behavior are local prototype code. No public endpoint, durable store, live identity provider, or f88 service is connected. The demo token store returns no principals, so its protected SSE route does not establish usable authentication. |
| Workbench | Browser-local storage and local modules under `docs/stewards/kael/` | Node tests and static verifier pass as described below. No live records, dispatch, or service integration. |

WebAssembly module isolation depends on the embedding and granted host APIs, as described in the [WebAssembly security overview](https://webassembly.org/docs/security/). Worker and `OffscreenCanvas` architecture is a responsiveness boundary, not an OS isolation claim.

## Slice status

The checked-in workboard keeps **all 12 slices `NOT_RUN`** because no app-connected ledger receipt verifier is available. Local tests below prove only the specific behavior they execute; they do not satisfy the workboard’s receipt-backed status gate.

1. **Deterministic WASM toolkit — partial implementation, local tests pass; workboard `NOT_RUN`.**
2. **Tier 1 checker — local implementation and tests pass; workboard `NOT_RUN`.**
3. **Showcase cart #1 — source, output, receipt, reproducibility and Node golden exist; official/browser playability not tested; workboard `NOT_RUN`.**
4. **Authority and room-scope kernel — library and negative tests exist; live integration absent; workboard `NOT_RUN`.**
5. **Unified receipt/review/quorum ledger — in-memory implementation and property tests exist; durable/live ledger integration absent; workboard `NOT_RUN`.**
6. **Three-mode framing — validator, renderer and tests exist; workboard `NOT_RUN`.**
7. **Tier 2 Worker — preview host and unit tests exist; browser/Tier 2 acceptance is `NOT_RUN`; workboard `NOT_RUN`.**
8. **Tier 3 runner — `NOT_RUN`; no runner.**
9. **Posture/SSE — local probe/server and room-bus code exist; live identity, durable event source, browser probe, and integrated authorized SSE are `NOT_RUN`; workboard `NOT_RUN`.**
10. **Workbench upgrade — v2 changes, intake, tests, and static verification exist; ledger-backed slice status and live integration are `NOT_RUN`; workboard `NOT_RUN`.**
11. **Showcases #2 and #3 — `NOT_RUN`; no separate Tier 2 artifact or Tier 3 tool with qualifying receipts.**
12. **Regression suite/CI — local test and reproducibility commands exist; this workflow is not claimed to have run on GitHub until an Actions result is observed; workboard `NOT_RUN`.**

## Reproduce locally

From the repository root:

```sh
npm test
node docs/stewards/kael/verify.mjs
npm run build:carts
npm run verify:cart -- packages/hearth-core/carts/out/hearth-ember.wasm
```

The WASM-4 unit tests require each of the 12 files in `fixtures/bad-carts/` to fail with its pinned finding. Run the demo host only when needed with `npm run serve`; it binds to `127.0.0.1` and defaults to ports 4173 and 4174. Stop it when finished.

## Sources and scope

The package’s narrow technical references and claims are recorded in [`docs/engineering-references.md`](docs/engineering-references.md). F88 adaptation is mapped, but not performed, in [`../../PORTING-TO-F88.md`](../../PORTING-TO-F88.md).