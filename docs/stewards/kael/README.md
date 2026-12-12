# Kael Workbench — local artifact workflow prototype

A dependency-free, static browser prototype for mapping projects, capturing artifacts, drafting agent-neutral build contracts, recording explicit local greenlights, and keeping checkpoint evidence visible. It is intentionally a workbench prototype, not a Hearthlands service.

## Run it

Open `index.html` in a modern browser, or serve this folder locally with a static file server and open its URL. No package install or build step is required. The first run uses the synthetic fixture embedded as `SEED` in `app.js`; `demo-data.json` is a separately downloadable JSON fixture that mirrors it. User-created changes are stored in that browser's IndexedDB. The app does not contact a network endpoint. Run `node verify.mjs` for schema, runtime-import, linkage, boundary, seed-parity, and asset checks.

Use **Import / Export** to exchange the versioned JSON bundle. An export can include locally held attachment bytes as Base64; bundles may therefore be larger than the index. The UI reports that choice. Browser storage is per-browser/profile and is not synced. Clearing that browser's site data removes its local copy; save an export when you need a portable backup.

## What is real in this deliverable

- The HTML, CSS, application JavaScript, shared bundle validator, JSON Schema, example dataset, verifier, and one-shot build brief are checked-in files.
- Local browser interactions create and update records in IndexedDB. A selected file is read by the browser, indexed locally, and assigned a SHA-256 digest when Web Crypto is available.
- Search, project association, artifact intake, editable contract scope, a local-only greenlight state, checkpoint notes, and JSON import/export are implemented in the prototype.
- The `verify.mjs` checks are locally executable and exercise valid JSON round-trips, malformed bundles, cross-project checkpoint links, and save-failure rollback behavior in addition to static boundaries.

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

`schema.json` is JSON Schema Draft 2020-12. `demo-data.json` is a complete synthetic package in format `hearthlands-kael-workbench`, version `1`. It separates projects, artifacts, contracts, checkpoints, events, and optional embedded attachments. Record evidence classes are explicit and intentionally distinguish demo data, user-local inputs, and imported-but-unverified material.
