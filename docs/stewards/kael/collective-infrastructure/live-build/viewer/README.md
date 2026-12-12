# Kael collective-infrastructure viewer

A small static, read-only-capable workbench for a **future injected local test server**. It is intentionally not a production client and has no external scripts, services, credentials, deployment configuration, port 4210 assumptions, or live-store behavior.

## Usage

Serve this directory from the same origin as the injected local test server, or open `index.html` for the offline shell. With no server, the page stays **STALE — NOT CONNECTED**: reads are unavailable, the “current accepted” state is never displayed, and PATCH is disabled.

A compatible test server should expose:

- `GET /api/artifacts/:id` — selected artifact envelope. The viewer reads `id`, `revision`/`revisionId`, `epoch`, `contentSha256`, `parent`, and optional `receipts` or `checkpoints`.
- `GET /api/artifacts/:id/revisions` — an array (or `{ revisions: [] }`) of pairwise revision records.
- `PATCH /api/artifacts/:id` — JSON body `{ expectedEpoch, expectedContentSha256, payload }`. A `409` is shown distinctly and the draft is preserved.

## Adapter seam

`app.js` contains the `api` object near the top with `getArtifact`, `getRevisions`, and `patchArtifact`. A lead can change those three functions when the local API is known. The default adapter only constructs same-origin paths and uses `credentials: "same-origin"`; it never accepts an arbitrary URL.

The only editable content is a 4,096-character JSON demo payload draft. It is not persisted to localStorage, sent until the user explicitly presses PATCH while connected, or overwritten on any failure. Expected epoch and content hash are taken from the selected read envelope and are always sent with the PATCH.

## Safety properties

- DOM values from responses are rendered with `textContent`/DOM node APIs; no server HTML is injected.
- No raw response HTML is rendered.
- No tokens or credentials are preseeded, offered, placed in URLs, or persisted. If a future injected harness supplies an ephemeral in-memory credential, the adapter seam is the place to handle it without storage.
- No arbitrary network access: only same-origin API paths under `/api/artifacts/...` are used.
- Maker, checker, and actual Relay checks remain explicit `NOT_RUN` placeholders; the viewer does not infer or claim independent verification.

## Lightweight checks

From this directory, run:

```sh
sh tests/smoke.sh
```

The smoke test is static and does not start a server or make network requests. `node browser-smoke.mjs` starts an isolated ephemeral loopback API/static proxy and Chromium to check scoped reads, an actual stale-epoch `409` with draft preservation, disconnected `STALE`/write-disabled state, and the separate Waterwheel 3D fixture viewer. This harness uses only in-process fixtures and temporary test capabilities; it does not connect to Relay or production.
