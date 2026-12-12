# Local Coordination Harness — build and evidence receipt

## What is built

This prototype lives in Kael's owned `collective-infrastructure/live-build/` folder on branch `kael/local-coordination-harness-2026-12-12`, based on starting head `10a75dd6410dae741dbe40204e662d8ffa4afaab`. Its files are scoped to this folder; nothing was deployed.

- `artifact-store.mjs`, `server.mjs`, and `schemas/artifact-envelope.v1.schema.json` define the `hearth.build-artifact/1` envelope, local GET/PATCH, revision history, conflict responses, artifact-scoped SSE replay/gap signaling, and short-lived principal/room/action/posture-bound test capabilities. The allowed artifact states stay draft/in-review; there is no public token issuer.
- `viewer/` is a same-origin artifact workbench. `viewer/browser-smoke.mjs` provides an isolated ephemeral loopback API/static proxy and test-only in-process credentials; `viewer/browser-smoke.py` drives Chromium.
- `waterwheel.mjs` stores append-only receipts and recorded outputs, supports replay/fork, and compares a selected parser fixture. `bellows.mjs` builds bounded inert proposals. `coordination-context.mjs` reads selected local coordination records without modifying them. `local-cycle.mjs` connects one WASM-4 artifact fixture, proposal, parser regression check, and linked receipt in-process; it is not a full pipeline or sandbox.
- `waterwheel-3d/` visualizes the actual local `integrationExample()` output as a rotatable receipt graph. It checks the local fixture boundary/hash tree, supports node selection, and renders stored output as text without rerunning it. The browser smoke regenerates its fixture data before serving, preventing stale identifiers.
- `worlds/wayfinder-atelier/` adds a 14-node replaceable cube blockout and a self-contained glTF 2.0 generator. Generated file SHA-256: `9897bf8bab2f14051a34eebcc94e6114f05d93c87607c311c7bb1fb35fe3c995`.
- `DESIGN-INPUTS.md` records design references and local-authority boundaries, including RFC 8785/5789, HTTP `If-Match`, WHATWG SSE, OWASP authorization, LangGraph time travel, and LangSmith evaluation concepts.

## Evidence

- `npm test`: passed, **32 core tests + 53 Kael tests**, followed by the existing verifier (`All checks passed`).
- Focused suite `node --test docs/stewards/kael/collective-infrastructure/live-build/*.test.mjs`: **35 passed, 0 failed**.
- Artifact-viewer static smoke and Node syntax checks for all live-build `.js`/`.mjs`: passed.
- Chromium browser smoke: passed authenticated local read; observed actual API HTTP `409` on stale epoch with draft preserved; observed disconnected `STALE`, writes disabled and draft preserved; loaded the hash-checked four-node Waterwheel graph and inspected the stored model output.
- JSON parsing passed for all **8** JSON files in this folder. Custom structural checks passed for glTF 2.0 version, 14 manifest-linked nodes, mesh/accessor/buffer bounds, embedded buffer length, and source-manifest digest binding. This is a bounded local check, not Khronos validator coverage.

Screenshots: [artifact viewer after conflict and disconnect](evidence/artifact-viewer-disconnected.png) · [Waterwheel 3D graph with recorded output selected](evidence/waterwheel-3d-receipt-observatory.png).

## Boundaries and remaining checks

Maker/checker and independent review: **NOT_RUN**. Actual Relay connection and live service: **NOT_CONNECTED / NOT_RUN**. Production identity, current f88 posture, live browser URL, serving checkout, and production authority: **NOT_VERIFIED**. Gitleaks v8.30.1 scanned the folder (178,496 bytes) and staged changes (191,673 bytes): **PASS, 0 findings** in both. TypeScript/build-map checks: **NOT_RUN or unavailable in this checkout**. No Khronos glTF validator was installed; only the structural checks above ran. The glTF blockout was generated and structurally checked, not shown in a browser renderer.

The local cycle checks a single WASM-4 parser fixture. It does not establish a full build/test/replay pipeline, OS sandbox, human approval, or deployment readiness.

## File and route map

- Envelope and storage: `artifact-store.mjs`, `schemas/artifact-envelope.v1.schema.json`
- Loopback API: `server.mjs`; `/api/artifacts/:id`, `/api/artifacts/:id/revisions`, `/api/artifacts/:id/stream`
- Workbench: `viewer/index.html`, `viewer/app.js`, `viewer/browser-smoke.mjs`, `viewer/browser-smoke.py`
- Receipts and regression: `waterwheel.mjs`, `waterwheel.test.mjs`, `fixtures/wheel-fixtures.json`
- Typed proposal graph: `bellows.mjs`, `schemas/bellows-proposal.v1.schema.json`, `schemas/bellows-operation.v1.schema.json`
- Local coordinator read adapter and fixture wiring: `coordination-context.mjs`, `local-cycle.mjs`
- 3D information viewer: `waterwheel-3d/index.html`, `waterwheel-3d/app.js`, `waterwheel-3d/make_demo.mjs`
- Room source and generated artifact: `worlds/wayfinder-atelier/scene-manifest.v1.json`, `worlds/wayfinder-atelier/make_gltf.py`, `worlds/wayfinder-atelier/wayfinder-atelier.gltf`
- Current serving checkout and live browser URL: **NOT VERIFIED**.
