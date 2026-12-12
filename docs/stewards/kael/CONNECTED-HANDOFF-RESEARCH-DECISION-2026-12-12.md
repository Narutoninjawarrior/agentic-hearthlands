# Connected handoff: research and build decision

## Decision

Build a versioned, local-only Flight-check handoff package with a strict importer and exact-byte receipt recheck. This is the next slice because the current branch already connects local project records, contracts, artifacts, and a parse-only receipt, but its Flight-check export is metadata-only and has no report-level import/revalidation path. The full workbench export can also silently skip an artifact whose referenced local blob is missing.

The chosen journey is: select a project and a linked non-demo `.wasm` artifact → run the existing local Flight-check → export a closed handoff with artifact bytes excluded by default and an explicit opt-in to embed them → import the handoff locally → either keep the receipt `IMPORTED_UNVERIFIED` / `NOT_RUN` without matching bytes or recompute the shared receipt against matching bytes. The complete project and contract snapshots travel with the local check. The report stays unsigned and is never treated as an authenticated approval, independent review, execution result, or live service record.

## Evidence from the exact base

Baseline: `kael/local-wasm-receipt-bridge-2026-12-12` at `4ba1de9b7b5d0511e26c1b2c461cbc70e8f2464d` (the remote branch head was read as the same commit before work began).

- `docs/stewards/kael/app.js:525-560` already runs the exact-byte receipt bridge for an explicitly selected project/artifact and persists the local envelope.
- `docs/stewards/kael/app.js:562-566` exports a Flight-check result as metadata only; there is no import path for the report itself.
- `docs/stewards/kael/app.js:783-803` embeds selected local files only when explicitly requested, but skips a missing referenced blob rather than failing the export.
- `docs/stewards/kael/local-wasm-receipt.mjs:59-147` snapshots one blob, binds its byte size and SHA-256, and verifies the parse-only receipt against those same bytes.
- `docs/stewards/kael/flight-check-core.js:115-245` keeps project selection explicit and always leaves live identity/room authorization, execution, agent dispatch, independent review, live posture, and events `NOT_RUN`.
- `docs/stewards/kael/workboard-plan.v1.json` retains all twelve proposed implementation statuses as `NOT_RUN`; the local parse receipt is not an implementation receipt.
- The current workbench tests and static verifier cover pure logic and source boundaries, but no browser UI/IndexedDB/download/import acceptance had been observed at the base.

The prior self-commission selected the local receipt-to-Flight-check bridge, now present in the base. Its longer user goal still describes the useful journey—project context, versioned contract, artifact, checks, evidence, and portable handoff—while separating local proof from live authorization, independent review, runtime, and service integration. Grok's [2026-12-11 audit](https://muse.ai/files/1422673584267829/1463509899225161/eyxcp2lyxg01km1514p7dh92/HEARTHLANDS-DEEP-RESEARCH-AUDIT-2026-12-11_0_lzxi.md) directly inspected base `d518daf`; it did not inspect the newer f88 WIP, so its reported route/identity/room-scope failures are not evidence about current f88 behavior. Muse's repo-local [vision note](../muse/master-doc-unlock.md) and [Relay spec](../muse/hearth-relay-spec.md) point toward contracts, provenance, review, checkpoints, and a repo pipeline, but are design inputs: the vision note labels Relay/authority/posture as relayed and full/live status as `NOT_RUN`, and the spec's routes/guards are not present in this local prototype. This supports closing a useful portable handoff now without implying that a Relay integration or live authority exists.

## Why this slice, not the adjacent options

1. **Selected — portable handoff and revalidation.** It closes the currently one-way export boundary, makes included versus external bytes explicit, and lets a recipient distinguish an imported claim from a receipt rechecked against matching bytes. It does not require a server, account, runtime, room authorization, or new trust service.
2. **Adjacent — browser acceptance only.** Loopback acceptance was necessary to verify IndexedDB, reload, downloads, and import behavior. By itself, however, it would leave report-level import/revalidation and missing-blob export behavior unresolved.
3. **Adjacent — parser-profile hardening.** The audit found that the parser rejects overlong LEB encodings and section IDs above 12, while the current WebAssembly Core binary-conventions/modules pages describe permitted alternative encodings and a Tag section. This is a real compatibility/profile question, but changing parser policy is a separate technical contract; do not mix it into the handoff build or imply parse-only means full Core validation.
4. **Deferred — authenticated ledger/room adapter or runtime/sandbox.** These expand trust and execution scope. The portable ledger code accepts caller-provided identity fields and is in-memory; the current branch has no live identity, room, or route integration. A browser Worker is not OS isolation. These remain separately scoped and `NOT_RUN`.

## Technical references informing boundaries

- [FIPS PUB 180-4, Secure Hash Standard](https://nvlpubs.nist.gov/nistpubs/fips/nist.fips.180-4.pdf) defines digest functions for detecting data changes; a matching hash alone is not authorship or signer identity.
- [NIST SP 800-107 Rev. 1](https://nvlpubs.nist.gov/nistpubs/legacy/sp/nistspecialpublication800-107r1.pdf) discusses signatures and message authentication as distinct from a bare digest. This handoff is not signed and will not claim provenance.
- [W3C PROV-DM: The PROV Data Model](https://www.w3.org/TR/prov-dm/) models attribution/responsibility explicitly. The local package will preserve unattributed/imported labels instead of inventing a reviewer or author.
- [WebAssembly Core Specification — Binary Conventions](https://webassembly.github.io/spec/core/binary/conventions.html) and [Binary Modules](https://webassembly.github.io/spec/core/binary/modules.html) inform the separate parser-profile concern: parser policy must be versioned and not presented as general validation.
- [WASI.dev — Security](https://wasi.dev/security) describes host/runtime capability boundaries; no such runtime is added here.
- [MDN — `crossOriginIsolated`](https://developer.mozilla.org/en-US/docs/Web/API/WorkerGlobalScope/crossOriginIsolated) documents header/policy-dependent browser capability; this static workbench does not make a cross-origin-isolation or sandbox claim.

## Implementation and evidence status

**Implemented:** a closed v1 handoff schema/runtime validator, metadata-only default with explicit byte embedding, strict import and matching-byte receipt recheck, and fail-closed full workbench export when a referenced blob is missing. Focused handoff tests pass 7/7; the static verifier and `git diff --check` pass. The loopback Chromium smoke passed the complete project → contract → `.wasm` artifact → Flight-check → metadata handoff/import → matching-byte recheck → embedded-byte handoff/import journey, then verified a dangling IndexedDB blob reference blocks full export without a download. That browser run found a real integration gap—the browser bridge did not expose the shared receipt-shape validator required by package export—so the bridge now exposes it and the static verifier asserts the wiring.

The advertised `npm run check` passed: 32 core tests, 43 Kael tests, static verifier, cart rebuild and receipt verification, and `git diff --check`. The regenerated cart was 366 bytes with SHA-256 `76851731bf2caf5156219ecd592ca15ef9f2015a4742980e68f12a886b74d0ba`; its parse-only receipt passed. Changed-file review is complete; only branch-local commit and push remain. No live service, 4210/4250, cloud, Tailscale, f88, identity, room authorization, runtime execution, gameplay, or deployment is in scope. All twelve workboard implementation statuses remain `NOT_RUN`.
