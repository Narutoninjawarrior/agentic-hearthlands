# Hearth Core → f88 porting map

**Status: proposed handoff only.** The f88 checkout and serving tree were not accessed or modified for this branch. File names below come from the authorized one-shot prompt and charter references; their current presence, contents, routes, and ownership in f88 are **NOT_RUN** here. This is a port map, not an assertion that the listed code exists in the current checkout.

## Gate before any integration

Start in a clean, owner-selected f88 working copy and record its exact root, branch, HEAD, dirty status, serving checkout, browser URL, and route-to-source map. Read the current diff of any candidate path before editing. Do not port this package as a second authority system. First trace the existing authenticated principal and room authorization through actual route registration and handlers; make the smallest route-specific negative tests. If that path cannot be verified or safely changed, keep Hearth Core as an exportable local artifact and stop integration.

## Module-to-target map

| Hearth Core source | Possible f88 landing seam named by the prompts | Porting rule and acceptance evidence |
| --- | --- | --- |
| `packages/hearth-core/src/authority/index.js` | `server/lib/access_posture.ts`, `shared/routes.ts`, actual route handlers registered in `server/app.ts` | Reuse the existing authenticated principal and posture source. Adapt only the fail-closed rules, explicit route door/minimum-rung validation, and room guard. Do not copy its injected token-store abstraction as a second login/token authority. Verify that body, header, and query identities are ignored in each real handler. |
| `packages/hearth-core/src/ledger.js` | `server/lib/relay.ts` and its existing review tests (the prompt names `src/data/relay.test.ts`) | Port invariant tests and epoch/content-digest checks into the existing Relay/review spine and its existing persistent store. The current package ledger is in-memory; do not use it as production persistence or create a competing ledger. Test maker/co-maker/claimer exclusion, receipt binding, stale edits, two distinct reviewers, and immutable finalization against the real handler/store. |
| `packages/hearth-core/src/wasm4-check.js`, `src/binary.js`, `bin/verify-cart.mjs`, `carts/out/*` | Existing One Cart intake/check path; the charter names `cart_receipts`; route registration is expected to be in `server/app.ts` or an existing route module, but exact current paths are **NOT_RUN** | Compare the actual current One Cart implementation first. Reuse deterministic parse-only logic only where its accepted ABI matches the current product. Require server-computed digest, exact artifact/project/room/epoch binding, bounded body before parsing, and CLI/server parity. A parse PASS means structural checks only, not safe, playable, reviewed, or accepted. Do not replace or overwrite unrelated dirty files. |
| `packages/hearth-core/src/framing.js` | A shared framing contract, possibly a new `shared/framing.ts` seam | Treat as a proposed adapter, not an existing f88 file. Keep runtime signal, linked interpretation, and authored art as separate strict variants; add schema and renderer tests before using it in UI or persisted records. |
| `packages/hearth-core/src/events.js` | Existing `hearth_events` / `/api/events/stream` path and actual room-scoped route handlers in `server/app.ts` | Port room-keyed replay and overflow tests into the existing event source. Authentication and room guard must run before subscription and before replay; verify no cross-room IDs, data, or drop counts. The package server's demo token store always returns `null` and is not suitable for adoption. |
| `packages/hearth-core/src/framebuffer.js`, `web/tier2/worker.js`, `web/app.js`, `bin/serve.mjs` | Existing player/preview surface only if a separate, observable browser host is already supported | Treat the current preview as a demo, not a secure sandbox. Do not run arbitrary uploaded code in the main UI. Verify actual browser COOP/COEP/CSP responses, `crossOriginIsolated`, receipt recheck, cancellation, memory/message limits, and graceful fallback in the selected browser. Never describe the Worker as OS isolation. |
| `packages/hearth-core/web/*` and `docs/stewards/kael/*` | Existing project, artifact, contract, and checkpoint UI; the one-shot names `shared/projectPacks.ts` as a project-readiness surface | Keep the local prototype separate until the real store, project/room relation, and authority checks are traced. The workbench bundle is synthetic/local. Do not promote its local greenlight or parse receipt to a server approval or live record. |
| `packages/hearth-core/test/*` | Focused tests beside each real f88 handler/store, including the prompt-named `src/data/relay.test.ts` | Port negative cases as tests of real route behavior, not just helper functions or route metadata. No current f88 test result is claimed by this branch. |

## Integration order

1. Verify current identity, posture, route registration, room access, and dirty-file ownership in the selected checkout.
2. Add handler-level denial tests for anonymous mutations, forged actors/rungs, claimed-handle token mint, self-review, cross-room reads, and resolver hint misses.
3. Reconcile One Cart with the actual existing implementation and persistent receipt source; prove bytes/digest and epoch linkage without replacing working code blindly.
4. Port only the smallest useful workbench loop through existing data and authorized assignment paths: explicit project/room → selected artifact → versioned contract → authenticated greenlight → chosen agent assignment → checkpoint evidence → independent review → portable export.
5. Keep browser/Tier 2, Tier 3, and public/runtime status `NOT_RUN` until exercised in the actual environment. Get independent review before any consequential or public action.

## Evidence boundary

Tests in `agentic-hearthlands` demonstrate behavior of this isolated package only. They do not establish f88 route enforcement, live room scope, a persistent ledger, user approval, browser acceptance, or independent review. No f88 file has been patched by this handoff.