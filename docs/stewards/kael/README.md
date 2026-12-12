# Kael Workbench — local artifact workflow prototype

A dependency-free, static browser prototype for mapping projects, capturing artifacts, drafting agent-neutral build contracts, recording explicit local greenlights, and keeping checkpoint evidence visible. It is intentionally a workbench prototype, not a Hearthlands service.

## Run it

Serve this folder only on `127.0.0.1` and open it in a modern browser; the module-based WASM intake and strict CSP need an HTTP origin. No package install or build step is required. The first run uses the synthetic v2 fixture embedded as `SEED` in `app.js`; `demo-data.json` is a separately downloadable JSON fixture that mirrors it. User-created changes are stored in that browser's IndexedDB. The app does not contact a Hearthlands API or live service. Run `node verify.mjs` for schema, runtime-import, linkage, boundary, seed-parity, and asset checks.

Use **Import / Export** to exchange the versioned JSON bundle. An export can include locally held attachment bytes as Base64; bundles may therefore be larger than the index. The UI reports that choice. Browser storage is per-browser/profile and is not synced. Clearing that browser's site data removes its local copy; save an export when you need a portable backup.

## What is real in this deliverable

- The HTML, CSS, application JavaScript, shared bundle validator, workbench and handoff JSON Schemas, example dataset, verifier, and one-shot build briefs are checked-in files.
- Local browser interactions create and update records in IndexedDB. A selected file is read by the browser, indexed locally, and assigned a SHA-256 digest when Web Crypto is available.
- Search, project association, artifact intake, editable contract scope, a local-only greenlight state, checkpoint notes, and JSON import/export are implemented in the prototype.
- The `verify.mjs` checks are locally executable and exercise the versioned handoff schema, valid JSON round-trips, malformed bundles, cross-project checkpoint links, and save-failure rollback behavior in addition to static boundaries. `handoff-package.test.mjs` covers report validation, missing/mismatched bytes, and shared receipt rechecks.

## What is local-only or illustrative

- Every initial project, artifact, contract, checkpoint, date, and event is synthetic demo content labeled `ILLUSTRATIVE_DEMO`. It is not a live project map, room, artifact, accepted contribution, or test result.
- User-selected files and metadata remain in this browser's IndexedDB until the user exports or removes them. This implementation has no upload endpoint. A JSON export may embed the file bytes only when the user chooses “include local file bytes”.
- A greenlight is a local browser record (`given_local`), not an authenticated approval, authorization token, agent dispatch, or server-side status. This app does not identify the human operating it.
- Imported records are unverified. The package records their original labels and makes clear that importing does not turn them into verified evidence.
- Hashes are integrity hints for a particular local byte sequence, not signatures, provenance proofs, or trust attestations.

## What is not integrated with `hearthlands-f88`

No API, account, room, presence service, agent, identity provider, runner, GitHub workflow, build worker, database, or live browser state is connected. There are no calls to `/api/relay`, `/api/hearth*`, or any other f88 route. This branch does not change the f88 checkout, the serving checkout, port 4210, seats, payments, cloud infrastructure, or deployment. There is no real agent-neutral build execution here; “any chosen agent” is a contract field, not a dispatch mechanism.

## Integration gate from Grok's audit

Grok's [2026-12-11 audit](https://muse.ai/files/1422673584267829/1463509899225161/eyxcp2lyxg01km1514p7dh92/HEARTHLANDS-DEEP-RESEARCH-AUDIT-2026-12-11_0_lzxi.md) reports **directly observed failures at base `d518daf`**: mutating handlers did not enforce declared `minRung`; `/api/hearthing/mint-token` could mint for a caller-chosen claimed handle; several actor/decider fields could be caller-supplied or default to `ky`; and room-keyed work-loop reads/resolution were not reliably room-scoped. The audit could not directly inspect the newer f88 WIP; those newer implementation claims remain **NOT_RUN / unverified** in that audit. Muse's [relay spec](../muse/hearth-relay-spec.md) is a design input, not evidence that those routes or integrations exist.

Do not connect this prototype to server endpoints or add another authority layer until the actual target checkout is inspected and the authority-and-scope slice is closed: authenticate every privileged mutation, derive actors and deciders from the authenticated principal rather than request fields/defaults, explicitly enforce room access at read and write boundaries, and add negative cross-room tests. Then independently review the result and turn one narrow end-to-end work loop with real identities. Keep unresolved items marked NOT_RUN. Do not infer that the f88 branch has the base defects or their fixes without reading and testing its actual source.

## Bundle format

`schema.json` is JSON Schema Draft 2020-12. `demo-data.json` is a complete synthetic package in format `hearthlands-kael-workbench`, version `2`. Contracts carry a version and canonical content hash; any local greenlight is bound to both, and editing the contract invalidates it. Version-1 bundles go through an explicit migration that recomputes contract hashes and invalidates greenlights that were not bound to the migrated content. The bundle separates projects, artifacts, contracts, checkpoints, events, and optional embedded attachments. Record evidence classes distinguish demo data, user-local inputs, and imported-but-unverified material. An optional versioned local WASM-4 receipt envelope may accompany an artifact record; it is metadata, not embedded file bytes. Flight-check reports use the separate closed Draft 2020-12 `flightcheck-handoff.schema.json` and runtime validator in `handoff-package.js`.


## Offline flight-check & workboard

The **Flight-check board** adds a runnable, local-only review surface for a project already in this browser. Choose the project explicitly and run a local record check. It inspects project links, contract fields, artifact provenance, available user-selected file bytes, and checkpoint notes. If local bytes are present, it recomputes their SHA-256 and compares it with the saved digest; a match is only byte-integrity evidence for this browser’s current file.

For the separate WASM-4 receipt, select one non-demo `.wasm` artifact linked to that project. The shared `wasm4-parse` checker reads a single local blob snapshot, binds the receipt to the artifact’s saved size and SHA-256, then verifies the canonical receipt against those same bytes. The result is labeled `PARSE_ONLY_PASS` or `PARSE_ONLY_FAIL`; this does not instantiate or execute the module.

### Portable Flight-check handoff

After selecting the project and linked `.wasm` artifact and running the local check, **Export versioned handoff** creates a closed v1 JSON package containing the project snapshot, all contracts linked to that project, artifact metadata, and the Flight-check result. Artifact bytes are omitted by default; the checkbox is an explicit opt-in and exporting them requires the currently stored bytes to match the artifact's saved size and SHA-256. Full workbench export now stops rather than silently omitting a missing referenced blob.

**Import handoff JSON** validates the package shape and project/artifact associations. With embedded bytes, it recomputes byte size/SHA-256 and asks the shared receipt verifier to recompute the parse-only receipt. Without embedded bytes, it records `IMPORTED_UNVERIFIED` / `NOT_RUN` and offers a separate matching `.wasm` file selection. A digest match or receipt recheck does not authenticate the report, project identity, room access, author, reviewer, or any other claim in the package. Report authenticity, identity/room authorization, runtime execution, agent dispatch, independent review, live posture, and events remain `NOT_RUN`.

The latest incoming package is checkpointed separately in this browser's IndexedDB and restored after reload. A new `hearthlands-local-review-disposition` record is stored in a separate local ledger; importing a package cannot create or escalate that record. Each disposition binds the canonical package JSON SHA-256, artifact ID/size/SHA-256, and one included contract's ID/version/content SHA-256, plus a reviewer name, decision, rationale, and timestamp. `request-changes` and `block` can be recorded against the exact revision; `greenlight_local` additionally requires this browser to recheck matching artifact size and SHA-256. A new package or contract revision has a new package digest and does not inherit the old disposition.

The reviewer-separation checkbox and entered identity are **self-attested**, not authenticated; this browser cannot prove that the reviewer is a different human from the importer or maker. These dispositions are not included in imported packages, do not authenticate report authorship, and do not authorize dispatch, execution, sharing, publication, or any server action. They are not the workboard's independent review/quorum or implementation receipts; all twelve implementation statuses remain `NOT_RUN`.

**Source map:** the board and handoff controls are rendered in `app.js`; project, contract, artifact, and result records come from the existing local manifest/IndexedDB blob store; `cartridge-intake.mjs` exposes the shared receipt-shape validator and exact-byte verifier from `local-wasm-receipt.mjs`; `handoff-package.js` creates, validates, and rechecks the v1 package; `review-disposition.js` hashes canonical package JSON and validates the separate disposition record; `flightcheck-handoff.schema.json` defines the closed package contract; `handoff-package.test.mjs` and `review-disposition.test.mjs` cover the local handoff and reviewer state; `verify.mjs` checks schema alignment, local-only wiring, and missing-blob behavior. There are no service routes or network integrations added.

The check asks for an objective, in/out scope, inputs, deliverables, acceptance checks, checkpoints, a reviewer target distinct under case/whitespace normalization, and stop conditions. Version 2 requires the reviewer, stop-condition, version, and content-hash fields. A slice card can prefill a local draft contract for the selected project. Saving that draft does not approve it, dispatch an agent, or run a build.

The board’s only aggregate outcomes are `PROJECT_NOT_SELECTED`, `LOCAL_INPUTS_NEEDED`, and `LOCAL_RECORDS_REVIEWABLE`. The latter means the saved records are shaped for a person to inspect; it does not mean a task is ready or authorized to execute. Identity/room authorization, execution, agent dispatch, independent review/quorum, live posture, and SSE/replay are always `NOT_RUN`. A cart parse receipt is not an implementation receipt; all twelve roadmap implementation statuses stay `NOT_RUN` unless the existing ledger verifier accepts the specific implementation receipt.

`workboard-plan.v1.json` is the canonical plan data. The Grok prompt heading says “ten slices,” but its detailed list is numbered 1–12; the plan records all twelve as `IMPORTED_UNVERIFIED`, their dependency recommendation as `PROPOSED`, and every slice’s implementation status as `NOT_RUN`. A status can leave `NOT_RUN` only when a configured ledger verifier confirms the referenced receipt; no ledger is connected in this prototype. `workboard-plan.schema.json` defines the structure and `workboard-plan.generated.js` is the checked-in browser asset generated from the JSON. Rebuild it and run the offline tests from this folder:

```sh
node compile-plan.mjs
node --test flight-check.test.mjs
node --test handoff-package.test.mjs
node --test review-disposition.test.mjs
node verify.mjs
```

For a real loopback browser acceptance run, from the repository root run `npm run build:carts && node docs/stewards/kael/handoff-browser-smoke.mjs`. It launches Chromium against an OS-assigned `127.0.0.1` port, serves only the allowlisted local app/parser files, and exercises IndexedDB creation, Flight-check, metadata and embedded-byte handoffs, import/recheck, reload, and missing-blob export failure. Chromium is an optional test prerequisite; the regular `npm run check` does not launch a browser.

The plan’s external references are ordinary links; the prototype does not load them automatically. A person may open one by clicking it. The dependency reasoning and explicit NOT_RUN matrix are in [FLIGHTCHECK-DEPENDENCY-CHARTER.md](FLIGHTCHECK-DEPENDENCY-CHARTER.md). This addition remains inside this folder and does not inspect or integrate the active One Cart or serving checkout.
