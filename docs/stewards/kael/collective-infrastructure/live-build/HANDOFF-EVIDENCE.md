# Local Coordination Harness — current build and evidence receipt

## What changed

This slice is on branch `kael/local-coordination-harness-2026-12-12`, based on prior head `9ce9966` (`feat: add local artifact coordination workbench`). All implementation and evidence files remain in Kael’s owned `docs/stewards/kael/collective-infrastructure/live-build/` folder. No deployment or live store was used.

The prototype now has an explicit Systems Room adapter over the repository’s real local `HearthLedger`, `RoomEventBus`, artifact store, and Waterwheel `ReceiptStore` interfaces. Its exact-room read snapshot and SSE stream are capability-gated; the write paths require a fresh connected posture and remain disabled when disconnected or stale. `publishLedgerRoomEvent` is an explicit caller bridge, not an automatic or production ledger subscription.

Model-off Womb1 operations connect that room view to Waterwheel and Bellows: compare records candidates without selecting a winner; validate builds and checks inert Bellows proposal data; fork creates an idempotent child receipt scoped to a room parent; halt records zero operations and no active inference. The recipe has an empty tool allowlist, `model: OFF`, `inference: NOT_RUN`, and `approval: NOT_GRANTED`.

Tidal Grove is a 57-node replaceable solarpunk waterworld blockout: stepped pools and falls, whirlpool rings, a Waterwheel, solar canopy, aquaponics and commons. The interactive isometric canvas is a preview; the self-contained glTF is the scene artifact. It has 57 nodes, 29 meshes, cube/sphere/cylinder/torus geometry, and SHA-256 `c41994b962b75f40dd6d3844b8e664f099c81b06c53096d8aa136a48c1ebc288`.

## Routes and files

- `GET /api/systems/rooms/:roomSlug` — `hearth.systems-room-read.v1` exact-room snapshot of packets, receipts, reviews, quorum decisions, ledger events, artifacts, Waterwheel receipts, Womb1 recipe/candidate count and RoomEventBus replay.
- `GET /api/systems/rooms/:roomSlug/stream` — exact-room SSE with `Last-Event-ID` replay, replay-gap resync signal and capability-expiry close.
- `POST /api/systems/rooms/:roomSlug/womb1/{compare|validate|fork|halt}` — local, room-scoped Womb1 operations; all output remains proposal or receipt data.
- Existing artifact workbench routes remain `GET/PATCH /api/artifacts/:artifactId`, `GET /api/artifacts/:artifactId/revisions` and `GET /api/artifacts/:artifactId/stream`.

Key implementation and usage notes: `systems-room-adapter.mjs`, `systems-room-adapter.test.mjs`, `womb1.mjs`, `server.mjs`, `waterwheel.mjs`, `bellows.mjs`, and `README-systems-room.md`. Scene source/viewer/generated file/validator: `worlds/tidal-grove/scene-manifest.v1.json`, `worlds/tidal-grove/index.html`, `worlds/tidal-grove/app.js`, `worlds/tidal-grove/tidal-grove.gltf`, and `worlds/tidal-grove/validate_gltf.py`. The shared generator is `worlds/wayfinder-atelier/make_gltf.py`. Browser harnesses are `viewer/browser-smoke.mjs` and `viewer/browser-smoke.py`.

## Evidence

- `npm test` passed: **32 core tests + 53 Kael tests**, both with zero failures; the core pretest built the 366-byte `hearth-ember.wasm` artifact, and the Kael verifier ended with **All checks passed**.
- Focused live-build suite `node --test docs/stewards/kael/collective-infrastructure/live-build/*.test.mjs`: **41 passed, 0 failed**.
- Static checks passed: JavaScript syntax across the live-build `.js`/`.mjs` files, Python syntax for 3 `.py` files, JSON parsing for 9 `.json` files, and `git diff --check`. A route regression rejects a scene candidate whose embedded room identity differs from the authorized room.
- Tidal Grove structural glTF/source-binding validator passed: 57 generated nodes match the manifest; all nodes are replaceable; embedded buffer/accessors are in bounds; source digest and model-off metadata match. This is a bounded local check; the Khronos validator was not run.
- Isolated Chromium browser smoke passed: artifact read and real HTTP `409` stale-epoch conflict with the draft preserved; Waterwheel 3D graph data loaded with four receipt nodes and the stored output was inspected; Tidal Grove canvas rendered and orbited; compare/validate/fork/halt returned local model-off receipts; exact-room snapshot and authenticated RoomEventBus SSE replay worked; dropping the backend showed `STALE`, disabled writes and preserved the draft.
- The latest headless run showed a blank Waterwheel graph canvas, so the harness no longer overwrites its prior image with a blank screenshot. The stored image `evidence/waterwheel-3d-receipt-observatory.png` is preserved from earlier evidence; the latest screenshots are `evidence/tidal-grove-waterworld.png` and `evidence/artifact-viewer-disconnected.png`.

## Authority and remaining checks

The evidence is local to the in-repo prototype and its ephemeral browser fixtures. Relay: **NOT_CONNECTED**. Production authority/current production posture: **NOT_VERIFIED**. Model: **OFF**; inference: **NOT_RUN**. Approval: **NOT_GRANTED**. Independent maker/checker: **NOT_RUN**. No live Systems Room, production browser URL, deployed world, game runtime, OS sandbox, or end-to-end production build pipeline was verified. The scene is blockout geometry rather than finished art. `gitleaks` is not installed in this environment; no current secret scan was run. No Khronos glTF validation was run.

## Current branch handoff

The requested action is to commit the reviewed changes and push only `kael/local-coordination-harness-2026-12-12`. Do not merge to `main` or deploy. The commit SHA and push result are reported in the execution handoff.
