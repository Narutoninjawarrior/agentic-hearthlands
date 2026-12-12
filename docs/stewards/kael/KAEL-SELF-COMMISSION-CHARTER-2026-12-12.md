# Kael self-commission charter: one local receipt-to-workbench loop

**Recommendation:** Kael should audit the latest `agentic-hearthlands` source, then complete one browser-local vertical slice: connect the existing WASM-4 parse-only receipt to the Workbench Flight-check and its JSON export for the exact `.wasm` bytes stored under one explicitly selected local project. Treat the rest of the twelve-slice Hearth Core plan as a dependency map, not a mandate to finish every proposal. Keep authentication, independent review, live room authorization, execution, and remote publishing outside this slice.

This is a proposed self-commission and research-informed charter for Malaky to hand to Kael. It records the state observed in this task; it is not itself an adopted project contract or proof that a new implementation exists.

## The source direction, reconciled

Kael's original self-commission defines the long-term aim as a usable workbench loop: find a project's current truth, select source files, write a versioned contract, choose an agent and reviewer, explicitly greenlight the exact contract, build, run deterministic checks, capture checkpoints and evidence, review independently, then export a portable receipt and handoff. It emphasizes evidence separation, preserving dirty work, no fake readiness, and substantial working artifacts rather than empty future surfaces.

Two Grok-derived prompt tracks add useful technical direction. The earlier ten-slice outline embedded in Kael's source brief groups the work around Tier-1 evidence, authority/room scope, one canonical ledger, repo intake, a project/charter registry, three provenance lanes, posture checks, room events, and Tier-2/Tier-3 execution. The later explicit Hearth Core marathon expands that into twelve numbered slices: a deterministic WASM toolkit, Tier-1 checker, reproducible cart, portable authority kernel, epoch-bound review ledger, provenance framing, Worker preview, a runner proposal, posture/SSE, workbench integration, showcases, and CI. Its heading says “ten” while its list has twelve. That discrepancy stays visible; neither prompt's wish to make every slice green is a reason to bypass the latest verified boundaries.

The current recommendation keeps their shared principles—one source of truth, strict evidence, exact-content review, explicit authority and room scope, truthful execution boundaries, reproducible tests—but selects only the bridge the current code is ready to support locally.

## What the latest repo actually proves

The audit baseline is `kael/hearth-core-marathon-2026-12-12` at `e8d3c34a328296616c69943bb755eb7bd98ab325`. Related Kael branches were verified at `kael/offline-flightcheck-workboard-2026-12-12` (`08dfb64084daf051112f94c0af337bf759902f4b`) and `kael/artifact-workflow-prototype-2026-12-12` (`0983209bc1e802ab830d3e8b102098911ef070bd`). The current `main` snapshot is `ee59cccd7f48f15eb9d9b2a5ba92870910509af8`; Grok's steward branch snapshot is `3d6333e94827ee5a84862a0bf38a42dd21aca069`. Kael must re-check refs before acting; these hashes are an audit baseline, not a claim that the branches have not moved.

| Source | Directly observed in the Kael marathon tree | Still missing or not proven |
| --- | --- | --- |
| `docs/stewards/kael/app.js` | The Artifacts view has a local `.wasm` drop zone. `runLocalFlightCheck()` loads bytes from the selected local project's blob store, recomputes SHA-256, and compares the result with saved metadata. | The Flight-check path does not call the WASM parser or include the detailed parser receipt in the project's report. The file-hash comparison is not a parse result, author attribution, or runtime proof. |
| `docs/stewards/kael/cartridge-intake.mjs`; `packages/hearth-core/src/wasm4-check.js` | Standalone intake uses the shared checker. `createReceipt()` records artifact digest/size, checker ID/version, findings, toolkit head, unattributed local recorder, and a content-addressed receipt ID. `verifyReceipt()` can recompute the expected receipt against bytes. | That local receipt is not yet wired into the Flight-check project's exported evidence. It is not a server or implementation-ledger receipt. |
| `flight-check-core.js`; `workboard-plan.v1.json`; `app.js` | There are twelve proposed roadmap slices. The workboard permits `RECEIPT_BACKED` only when an injected verifier validates the referenced ledger receipt. The UI checks for `KaelLedger.verifyImplementationReceipt`; no implementation of that method is in this checkout. All twelve statuses remain `NOT_RUN`, with the imported proposal marked `IMPORTED_UNVERIFIED`. | Do not advance status by trusting a UI label, valid cart receipt, static scan, or test count. The absent implementation-receipt verifier is still a real gap. |
| `packages/hearth-core/src/ledger.js` and tests | Packet edits and reviews are bound to content hash/epoch; makers, co-makers, and claimers cannot review; quorum needs two distinct eligible reviewers. | The ledger is in-memory and unkeyed. Actor IDs are arguments supplied by callers. Its hash chain and unit tests do not authenticate people, persist to the browser workbench, or establish live room authorization. |
| `packages/hearth-core/src/authority/index.js` and tests | A portable authority/policy kernel contains fail-closed rules and has unit tests. | It is not connected to a live identity provider, route middleware, database, or serving application. Unit tests do not prove live authorization. |
| `packages/hearth-core/web/tier2/worker.js` and package README | A Worker preview implementation and tests exist. | Browser deployment/header acceptance, cross-origin isolation, adversarial behavior, and operating-system isolation are not established. A Worker, OffscreenCanvas, WebAssembly, or CSP is not an OS sandbox. |

Muse's latest vision/research notes and Relay spec, plus Grok's steward branch, are design inputs rather than proof of deployed routes. Grok's access-posture and Hearthlight-manifest artifacts are explicitly proposed and not adopted. The repo-local `npm run check` passed at the baseline: 32 core tests, 21 Kael workbench tests, static verification, deterministic cart build, receipt verification, and whitespace checks. The built cart was 366 bytes with SHA-256 `76851731bf2caf5156219ecd592ca15ef9f2015a4742980e68f12a886b74d0ba`; the CLI reported `wasm4-parse` `PASS`, `toolkitHead: NOT_RECORDED`, and `recorderPrincipal: local-cli-unattributed`.

These are direct local observations/results for that checkout only. A browser run, remote CI result, live f88 state, account identity, room access, OS-isolated runner, and gameplay remain outside the evidence gathered here.

## The one slice

**`local-wasm-receipt-bridge`: one user-maintained local project, one already-attached `.wasm`, one Flight-check report/export.**

1. Require the person to select an existing local project. Read the `.wasm` bytes through the artifact's existing `blobId`; never choose a demo, infer a room, or fetch remote bytes implicitly.
2. Recompute SHA-256 from those exact bytes and invoke the shared WASM-4 checker. Reuse `createReceipt()` and the existing parser; a small byte-oriented wrapper is acceptable if it avoids duplicate parser code or fake browser `File` objects.
3. Recompute/verify the receipt against the same bytes using `verifyReceipt()` (or an equivalent shared verifier). Check the digest, size, checker ID/version, result, findings, and receipt ID. Keep the canonical checker receipt separate from any workbench wrapper so presentation timestamps do not change the receipt digest.
4. Add the verified parse-only receipt to the local Flight-check report and existing JSON export, associated with the explicit `projectId` and `artifactId`. Keep the unattributed recorder label and `toolkitHead: NOT_RECORDED` unless code establishes the exact revision.
5. Missing bytes/crypto, digest mismatch, malformed or policy-failing cart, invalid/stale receipt, wrong project link, or imported receipt without matching bytes must never display as a verified pass. If export omits bytes, imported receipt cannot be recomputed and stays unverified/`NOT_RUN`.
6. State only what the evidence proves: the binary was parsed and met the configured WASM-4 structural policy at a named checker version. It does not mean the cart is safe, executable, playable, sandboxed, authored by a named person, independently reviewed, or authorized.

The vertical slice is a local evidence bridge, not a review or authority feature. Preserve the maker≠checker, co-maker/claimer exclusion, and exact-current-epoch/content-digest logic in the existing ledger; add regressions if a touched path can affect them. Do not mark `independent-review`, `room-authority`, runtime/execution, agent dispatch, live posture, events, or SSE as passed. Do not change any of the twelve implementation statuses to `RECEIPT_BACKED` unless the actual `verifyImplementationReceipt` path is implemented and tests show it validates the correct implementation receipt. If that lies outside this slice, all twelve remain `NOT_RUN`.

### Must-pass tests

- A valid checked-in cart or safe positive fixture is read from its actual local blob and produces a recomputed receipt whose digest and byte size match those bytes.
- The Workbench displays and exports that receipt only after exact-byte verification, using the same shared checker as standalone intake.
- Malformed/truncated WASM and a pinned policy-failing fixture produce stable failures, not a pass.
- Changed bytes, mismatched saved digest, stale receipt, missing blob, unavailable Web Crypto, or invalid receipt cannot reuse a previous positive result.
- A receipt/blob from another project, a dangling artifact, or no selected project cannot satisfy the selected project's check; there is no room/Commons/project fallback.
- Export does not include bytes unless the user selects the existing opt-in. Import with omitted bytes stays unverified; import with matching bytes recomputes the same receipt.
- Existing maker/co-maker/claimer, quorum, epoch and exact-hash ledger tests remain green. Those are tests of policy code, not authenticated identities.
- The local checker remains network-free; full repo checks pass. Any browser preview is loopback-only and temporary. If not run, browser acceptance stays `NOT_RUN`.

### Explicitly not in this slice

No live f88/One Cart checkout, server endpoint, account/room integration, agent assignment, persistent or authenticated review ledger, public manifest/posture API, Relay/SSE, Tier-2 runtime or browser isolation claim, Tier-3 WASI runner, showcases #2/#3, deployment, public service, Tailscale, cloud, or change to the twelve-slice roadmap's status semantics. Preserve these as a separately dependency-ordered future plan.

## Research that changes design decisions

- The [WebAssembly Core binary-module format](https://webassembly.github.io/spec/core/binary/modules.html) and [Core validation](https://webassembly.github.io/spec/core/valid/modules.html) distinguish binary parsing from semantic validation and instantiation. Pin edition/features and report only the checks performed.
- [WASM-4 memory](https://wasm4.org/docs/reference/memory/) and [functions](https://wasm4.org/docs/reference/functions/) define runtime-specific memory and `start()`/`update()` expectations; these names and policies are not universal WebAssembly Core rules.
- [NIST FIPS 180-4](https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.180-4.pdf) defines cryptographic digests for change detection; a digest is not author identity. [W3C PROV-DM](https://www.w3.org/TR/prov-dm/) treats attribution/responsibility as explicit provenance relations. A local unkeyed hash chain is not an authenticated ledger.
- [NIST SP 800-63-3](https://pages.nist.gov/800-63-3/sp800-63-3.html) separates authentication and authorization. [OWASP authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) and [IDOR prevention](https://cheatsheetseries.owasp.org/cheatsheets/Insecure_Direct_Object_Reference_Prevention_Cheat_Sheet.html) call for deny-by-default, server-side checks on every object/action. Local IDs or UI gates cannot establish live access.
- The [WHATWG Worker model](https://html.spec.whatwg.org/multipage/workers.html), [OffscreenCanvas](https://html.spec.whatwg.org/multipage/canvas.html#the-offscreencanvas-interface), and [CSP 3](https://www.w3.org/TR/CSP3/) provide execution organization/rendering and defense in depth, not OS-level isolation. [MDN `crossOriginIsolated`](https://developer.mozilla.org/en-US/docs/Web/API/Window/crossOriginIsolated) describes a header/policy-dependent browser capability, not general isolation.
- Future WASI work must distinguish host-granted capabilities from a descriptor. See [WASI design principles](https://github.com/WebAssembly/WASI/blob/main/docs/DesignPrinciples.md), [Wasmtime security](https://docs.wasmtime.dev/security.html), [Node worker resource limits](https://nodejs.org/api/worker_threads.html), and [Node WASI's security note](https://nodejs.org/api/wasi.html). Node worker limits do not constrain all process resources, and Node warns against using its WASI implementation as a secure sandbox for untrusted code.
- [NIST SP 800-107 Rev. 1](https://nvlpubs.nist.gov/nistpubs/legacy/sp/nistspecialpublication800-107r1.pdf) explains signed digests and authenticity; [RFC 9162](https://www.rfc-editor.org/rfc/rfc9162.html) describes verifiable append-only log proofs. Neither property exists merely because the current code stores hashes.

## Completion and reporting

Kael completes this commission when the exact user-selected local `.wasm` artifact flows through the shared checker into the selected project's Flight-check/export, the receipt is recomputed against those same bytes, negative cases remain negative/unverified/`NOT_RUN`, existing review/integrity tests pass, and the UI states the boundary. Kael may make reasonable local code and test choices without asking Malaky for routine approvals, but must not take external or hard-to-reverse actions.

Final handoff: exact repo root, branch and `HEAD`; dirty state before/after; changed files; route/source map or “no service routes added”; commands and exit codes; positive and negative test results; source links; a table of acceptance criteria as `PASS`/`FAIL`/`NOT_RUN`; remaining risks; and the four lines **Works / Evidence observed / Top risk / Next**. No claim of live integration or reviewer independence unless actually demonstrated.
