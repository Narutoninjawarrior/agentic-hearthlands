# Hearthlands Artifact Interface — Copilot Prompt (v2)

You are working in the Hearthlands repo (React 19 + TypeScript + Vite client, Hono-style API server). Your mission: turn the artifact interface into the working surface where anyone — visitor, maker, or reviewer — can find an artifact, watch it being built, and verify where it came from, end to end. Read the existing code before writing anything; match its patterns and naming; reuse existing API clients, session utilities, and components rather than adding parallel plumbing. Preserve visitor privacy throughout — nothing may expose principal ids, private-room content, or session detail to a signed-out visitor.

Work in waves, strictly in order. A wave is done only when its focused tests are green, the build passes, and you have committed it as its own slice(s) with explicit file paths. Do not start a wave whose foundation wave is not landed. If a wave turns out to be blocked by something that does not exist yet, document the gap precisely (see Wave 2's rule) and move to the next wave that is not blocked — never idle, never invent a substitute.

## Wave 0 — The foundation (resolver, log pane, provenance card)

1. **The read-only artifact resolver and its typed normalized record.** A typed helper (e.g. `loadArtifactById(id)`) that resolves an id by its shape — work-loop task ids (`wl_*`) via the existing work-loop endpoints, library artifact ids (`art_*`) via the existing library endpoint — and returns one exported typed record (`NormalizedArtifactRecord` or the codebase's equivalent naming): title, room, state label (from the existing shared state labeller — do not invent a second vocabulary), maker, and the version list. An unknown id must surface the existing "Not found" behaviour, never fabricated attribution. Later waves consume this record type; they do not define their own shapes.
2. **The build-log pane over the existing SSE stream.** A hook/component pair subscribing to the existing `/api/events/stream` route (do not add a new stream route in this wave), rendering build-job log lines for a given job/artifact id: append-only, auto-scroll while pinned to the bottom, a clear "stream ended / disconnected" state, no polling faster than the stream's cadence. Client renders a typed build-log event shape; if that event type does not exist server-side yet, that is expected — Wave 2 defines it. In this wave, leave a clearly-marked TODO naming the exact server event to be defined. Do not simulate log lines.
3. **The provenance-aware artifact card.** Extend the existing shared artifact card component (do not fork it) with an optional provenance block, rendered only when the data is present: made by, checked by (machine-check summary), accepted by (a different actor from the maker; if maker and acceptor are ever the same id, render the existing integrity-warning treatment), plus content hashes (truncated for display, full value in a copy affordance). Absent data renders as absent, never as a placeholder claim.

## Wave 1 — Wire it into the real surfaces

- Route the artifact detail page and the room artifact shelves through `loadArtifactById` and the shared card, replacing ad-hoc per-page lookups of the same data. One resolver, one card, everywhere an artifact appears.
- Deep links: an artifact id in the URL resolves through the resolver on load; unknown ids render the honest Not found state (no fabricated maker/room/kind, no console 404 noise for well-formed-but-unknown ids — resolve by id shape first).
- Loading, empty, and error states for every wired surface, derived from the record — a surface with nothing to show says what is missing and whose step it is, in the product's existing voice.
- Tests: resolver-driven rendering for both id shapes on the detail page; Not found state; a shelf rendering mixed states (in-review, accepted, example) with correct labels from the shared labeller.

## Wave 2 — Make the build log real (the one server change, additive only)

- Define the build-log event on the server and emit it onto the existing allowlisted `/api/events/stream`: when the existing build/check pipeline produces log output for a job or version, forward it as typed build-log events `{ artifactId, jobId, line, ts, level }` (adapt field names to the stream's existing event conventions). This is an additive change: a new event type on an existing route, emitted from existing pipeline points.
- Untouchable in this wave: work-loop state transitions, readiness derivation, review/play-gate logic, seat/session/auth logic. If emitting the event seems to require changing any of those, stop — emit from a shallower point or report the blocker.
- Connect the Wave 0 pane to the real event; remove the TODO; add a "watch it build" arrangement on the artifact page: live log pane beside the check results, each machine check flipping to its result as it lands.
- Tests: a server test that a build/check run emits build-log events in order on the stream; the pane component test now runs against the real event shape (mocked source), including reconnect without duplicate lines.

## Wave 3 — The stranger's page (public, verifiable, travels)

- A public artifact page a signed-out visitor can open from a pasted link: the artifact, its provenance block, its receipt summary (what was checked, by whom, what was decided), and — only for artifacts whose record state is Accepted — the existing offline export / verify affordances the codebase already provides. Unaccepted work shows no export and no remix controls; the page must make the state legible, not hopeful.
- A copy-link affordance that produces the canonical share URL for the artifact (reuse any existing share-url helper; do not invent a second scheme).
- The page carries its source line: which record, which version digest, when the state was read. Nothing on the page is a claim the record does not make.
- Tests: signed-out render of an accepted artifact (export present) and of an in-review artifact (export absent, zero export links in the DOM); share URL built by the existing helper.

## Wave 4 — The generation on-ramp (existing write paths only)

- Add a spec intake panel on the artifact/make surface: a structured form (title, kind, engine/target, and a JSON spec field with client-side validation against a schema file you add under the client's data layer) that produces a draft through the client's existing draft/capsule machinery — the same local-first draft path the contribution loop uses. No new endpoints; if the existing draft path cannot accept this shape, document the gap and stop this wave at the validated-form-plus-local-draft stage.
- The draft renders immediately in the Wave 0 card with its provenance block honestly showing "not yet submitted / not checked" states from the shared labeller.
- Submission, when the user chooses it, goes through the existing submission flow unchanged — this wave builds the on-ramp, not a second road.
- Tests: schema validation accepts a well-formed spec and rejects malformed ones with specific messages; a created draft appears as a card with the correct unsubmitted state; no network write occurs until the existing submission action is invoked.

## Wave 5 — Proof and polish

- One isolated-port, two-actor browser test in the repo's existing E2E style: actor A creates a draft from a spec (Wave 4), submits it; the build log streams (Wave 2); actor B (a different actor) sees the provenance block update as checks land. Disposable data dirs, a non-production port, fixture principals only — never the live store.
- Accessibility pass on every new surface: ≥44px touch targets, labelled controls, keyboard reachability for the log pane and cards, the world/mirror surfaces' existing accessible alternatives kept working.
- A short docs page, `docs/artifact-interface.md`: the resolver contract, the normalized record shape, the build-log event contract, and which surfaces consume them — written for the next agent who touches this, naming what is not built yet.
- Full guards: focused tests for every wave, `npm test`, `npm run build`, and the repo's secret-scan (files and history — this repo is public), `ci-lint`, `lint:served`, and size guards. Report actual totals; anything not run is named as not run.

## Hard limits — do not cross these

- No new credentials, tokens, seats, scopes, or auth paths. Existing session/API utilities only.
- No edits to `src/styles/app.css`, `scripts/hearth_serve.mjs`, or `scripts/api_proxy_middleware.mjs`.
- Server changes are permitted only in Wave 2 and only additive (the build-log event). Work-loop, readiness, review-gate, and auth logic are never modified in any wave.
- No new dependencies without naming it in your report and justifying it; prefer none. No generated code execution, no `eval`, no remote code loading.
- Visitor-safety rules always apply: visitors never see principal ids, raw proposal ops, or private-room content.
- Never weaken or delete an existing test to make something pass. One wave at a time; a wave's commits name their wave.

## Acceptance checklist (report against each line, per wave and overall)

- Waves landed in order, each green before the next began; any blocked wave documented with its precise gap, not silently skipped.
- One resolver and one typed record serve every artifact surface; unknown ids render honest Not found everywhere.
- Build-log events are emitted by the real pipeline onto the existing stream (Wave 2), and the pane shows a real build end to end; no simulated lines anywhere.
- Provenance renders from record fields on card and public page; maker = acceptor shows the integrity warning; unaccepted artifacts expose zero export/remix controls.
- The spec on-ramp produces drafts only through the existing draft path; no new endpoints were added in any wave (state this explicitly, with git status / diff stat as evidence).
- Server diff is confined to the Wave 2 event emission; work-loop/readiness/auth files untouched (show the file list).
- Full test + build + guard totals reported, secret scan clean for files and history; anything not run is named.
