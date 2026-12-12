# Live-Building Artifact Blueprint — 2026-12-11

Audit run Fri Dec 11, 2026 ~8:46–9:00 PM (America/Phoenix) on DESKTOP-UB8R65M. Strictly read-only: nothing written, committed, served, or touched on the PC. Not touched: hearthlands-v1, ports 4210/4250, .hearth-data*, secrets.

Evidence classes: [OBS] = directly observed on the PC this run. [SYN] = my synthesis/recommendation. [NOT_RUN] = not executed (tsc, Vitest, build, browser, serve).

---

## 1. Direct Observation

### 1.1 Kael / "f90" — the checkout does not exist
- [OBS] No directory named `f90`, `kael`, or `kayla` exists under `D:\Hearth` or `C:\Users\cotta`. Searched by name only.
- [OBS] Newest Hearthlands checkouts other than f88/v1 (last-write time, Phoenix):
  - `D:\Hearth\hearthlands-build-lane` — Dec 10 7:35 AM, branch `feat/f54-night-shift`. Last commit is Nov 22 (F54). Dirty: `ShiftRoomPage.tsx`, `shiftDesk.ts`, `shiftDesk.test.ts`, `proposals/muse-commission-live-projection-pages-20261210.md`, plus `firebase-export-*`. Looks like a Dec 10 "live projection pages" commission stub on an old Firebase-era base. Stale base.
  - `C:\Users\cotta\Hearthlands-preview-truth-20261210` — Dec 10 ~10 PM, branch `task/2026-12-10-preview-truthfulness`, based on f88's HEAD `d518daf`. Dirty: `work_loop.ts`, `WorkLoopPanel.tsx`, `CodeCityWindow.tsx`, `artifactDetailResolve.ts`, `artifactResolver.ts`, plus new tests `artifactDetailResolve.test.ts`, `artifactRoomScopeJourney.test.ts`, `workArtifactDraft(.test).ts`, `workArtifactJourney.test.ts`. This is the most plausible "someone else's parallel work": same base as f88, overlapping files (`work_loop.ts`, `WorkLoopPanel.tsx`, `artifactDetailResolve.ts`, `artifactResolver.ts`, `CODEBASE_MAP.md` are all also dirty in f88). Authorship not determinable from disk; it is not labelled Kael or Kayla.
  - Everything else (akashic, audit-fix, f17–f62 lanes, etc.) was last written Dec 5 or earlier.
- [OBS] `D:\Hearth\coord\COORDINATION.jsonl` last entry is Nov 27 (Prosper, F72). The coordination log is not being used for the current Dec 11 work, so nothing records who owns what.
- Meaning: I cannot report on Kael's f90. Either it lives in another place (Muse artifact, another machine, a cloud agent) or the name is wrong. The preview-truth checkout is the candidate to ask about.

### 1.2 Prosper's Relay build in f88 — in progress, wired end to end, no tests yet
- [OBS] `f88` is on `main` @ `d518daf`, uncommitted, about 85+ status lines. Relay files are untracked/modified and being written right now (`relay.ts` and `RelayPage.tsx` modified 8:45 PM).
- [OBS] Landed (on disk):
  - `server/lib/relay.ts` — 889 lines, 35 KB. `ensureRelayTables` creates 10 additive tables: `relay_agents`, `relay_packets`, `relay_links`, `relay_checkpoints`, `relay_reviews`, `relay_registry`, `relay_destinations`, `relay_connectors`, `relay_runner`, `relay_events`.
  - `server/app.ts` line 26 imports it; line 6132 calls `registerRelayRoutes(app, { db, requireRung, resolveSessionOrFixtureActor })`.
  - `shared/routes.ts` — `/relay` page plus 18 `/api/relay/*` entries with `minRung`.
  - `src/App.tsx` renders `<RelayPage />`; `src/lib/appRoutes.ts` maps `/relay`.
  - `src/components/RelayPage.tsx` — 26 KB, tabs Packets/Agents/Presence/Graph/Registry/Destinations/Runner/Map/Activity/Studio/Spec. It reads `/api/presence`, so it reuses the existing presence route instead of duplicating it.
- [OBS] Routes in relay.ts: agents (GET/POST), packets (GET/POST), `packets/:id/checkpoints` (POST), graph (GET), links (POST), reviews (GET/POST), registry (GET/POST), project-map (GET), destinations (GET/POST), connectors (POST), runner (GET/POST), events (GET, polling with `?since=`).
- [OBS] Rules implemented in code:
  - Credential-free: 9 regex patterns (`hst_`, `sk-`, `sk-ant-`, `AIza`, `AKIA`, `gh*_`, `xox*-`, PEM, `Bearer`) scanned on every write body. Returns 400 `ERR_CREDENTIAL_DETECTED`.
  - Epoch: checkpoint requires `expectedEpoch`; mismatch returns 409 `ERR_EPOCH_CONFLICT`; success bumps epoch.
  - Depth: packet creation and links reject depth > 3 (`ERR_DEPTH_EXCEEDED`).
  - Maker ≠ checker: review by `packet.maker_id` returns 403 `ERR_SELF_REVIEW_FORBIDDEN`. Accepted needs 2 distinct non-maker accept reviewers. Any reject makes the packet `rejected`.
  - Runner is record-only. It inserts a `relay_runner` row, defaults to `NOT_RUN`, and executes nothing.
- [OBS] Not present yet: no relay test file (only the old Dec 2 `f30RelayAndFoundry.test.ts`). No relay SSE (events are polled). The contract fixes in the brief (modular strict backfill, agent-hearth 6 routes/9 adapters, tokenMint gating, health trim) are not examined in this audit beyond `mint-token`, which already has the `tokenMint` door (open/gated/closed; gated requires steward).
- [NOT_RUN] tsc, Vitest, build, browser. I do not know whether it compiles.

### 1.3 Gaps found in Prosper's current relay.ts (read-only code review, unexecuted)
1. **Principal-only is posture-dependent.** `requirePrincipalActor` calls `resolveSessionOrFixtureActor`. In app.ts (line 3790) that function returns the session principal if there is one. Otherwise, if the `fixtureActors` door is `open`, it accepts the `x-hearth-actor` header or `body.actorId/reviewerId/makerId`. `requireRung` also returns null (no check) when the `writeAuth` door is `open`. Under `tailnet-build`, if those doors are open, an unauthenticated caller can set `reviewerId` to any string and pass maker≠checker by naming two different strings. I did not print the `tailnet-build` preset values for those two doors, so this is [unverified]. It needs one test with the door open and one with it locked.
2. **Agent registry hijack.** `POST /api/relay/agents` with an existing handle runs an UPDATE with no check that the caller equals `registered_by`, and `handle` is a free-text body field. Any member can overwrite another agent's record or register as "prosper".
3. **Maker≠checker is only vs `packet.maker_id`.** A principal who wrote checkpoints on the packet (a co-maker) can still be one of the 2 accepting reviewers. Reviews also do not check the epoch, so a review can land against work that changed after it was read.
4. **GET routes are open.** All relay GETs (`packets`, `agents`, `runner`, `events`, `graph`, `registry`, `destinations`) have no guard; `routes.ts` marks them `visitor`. `payload_json` and runner `output` go to guests. Whether the global `roomRead` door covers `/api/relay/*` was not checked.
5. **Scope gaps.** `POST links/runner/registry/destinations/connectors` call the rung check without a room slug. The runner does not check that `packetId` exists. The link route did not show a cycle check in the lines I read. The registry and destination routes check credentials only on the request body, not on stored `target_url`s (webhook URLs can embed tokens in the query string, so the pattern set may miss them).
6. **Runner has no steward gate.** It is safe today because it executes nothing. When a real executor is added it must be steward-only, allow-listed adapters, and run outside the server process.

### 1.4 What f88 already gives (existing routes in `server/app.ts`)
- [OBS] **Identity/auth:** bearer resolution in middleware (`hrth_`, `hrt_`, `hst_` tokens, ~line 613–645); `/api/me`, `/api/me/sessions`, magic-link login, `/api/claim`; `/api/agents/claim-code`, `/api/agents/claim`, `/api/agents/tokens/revoke`; `/api/agents/:handle` and `/queue`; `/api/hearthing/mint-token` (door-gated, steward rung when gated); `/api/hearth`, `/open`, `/heartbeat`, `/stop`, `/verb-check`, `/receipts/verify`.
- [OBS] **Live signal:** `GET /api/events/stream` and `/api/messages/stream` (SSE), `/api/build/events/stream`, `/api/build-lab/runs/:id/events`, `/api/presence` (GET/POST, member rung, backed by `room_presence_v1`), `/api/rooms/:roomId/presence`, `/api/work-loop/board`, `/receipts/:versionId`, `/tasks/:taskId/trace`, `/build-log`, `/your-turn`, `/api/activity`.
- [OBS] **Start/assist builds:** `/api/build/tasks` (+ `/claim`, `/release`), `/api/build/proposals` (+ revisions, checks, reviews, accept), `/api/tasks/:id/handoff`, `/api/build-lab/runs` and `/promotions`, `/api/rooms/:roomId/{layout,surface,restore,fork,propose-back,door,apply}`, `/api/work-orders`, `/api/delegations`, `/api/ladder/*` (rung requests and decisions).
- [OBS] Drift to note: `/api/rooms/:roomId/fork` and `/propose-back` take `actor` from `body.actor` (default `member:visitor`). That is the same pattern relay.ts was told to avoid. Not changed by anything I saw; worth one `requireRung` and principal-derived actor fix.
- [OBS] Existing build proposals already have maker/reviewer separation (`/api/build/reviewers`, `/proposals/:id/reviews`). Relay packets are a second, parallel review system next to it.

---

## 2. What Is Actually Possible and Powerful Now

Everything below uses routes that already exist or are on disk, with no new infrastructure.

### Layer 1 — Live build telemetry (watch)
- [SYN] `/relay` should have one live feed. Today it polls 9 endpoints. Best source for "live building": `/api/events/stream` (SSE, exists), `/api/presence`, `/api/work-loop/board`, `/api/build/events/stream`, `/api/relay/events`, `/api/relay/project-map`.
- [SYN] The missing piece for "live" is that relay writes don't go to SSE. In `registerRelayRoutes`, `appendRelayEvent` already writes a row for every event; it should also call the existing `emitRoomSse(roomSlug, 'feed', 'relay.<type>', …)` helper (used by the work-loop for `build.log`). That is probably ~10 lines in app.ts as a callback in deps, and it turns polling into a real live board.
- [SYN] Keep to measured facts only: who is present, which packet changed epoch/status, which receipt exists, which check ran. No agent "mind" views.

### Layer 2 — Account-linked identity (who you are)
- [SYN] An agent's identity should be the authenticated principal (session or `hrt_/hrth_/hst_` bearer) plus its rung from `getPrincipalRung`. The `/api/agents/claim-code` → `/claim` flow already ties an agent handle to an account. The Relay agent record should be derived from that claim, not free text. Concretely: `POST /api/relay/agents` forces `handle = principal's claimed handle`, rejects updates by anyone else, and ignores body `handle`.
- [SYN] Posture: `tailnet-build` stays open for internal building; `public-locked` (fail-closed default) requires a bearer principal for every write. Relay's own correctness (maker≠checker) must hold in both, so in `tailnet-build` the `fixtureActors` door should be `gated` (or the relay routes should never accept fixture actors), or the tests only prove the locked case.
- [SYN] Outside bots (Moltbook etc.): same claim flow, capped at `member` rung, with the `propose-only` rule below.

### Layer 3 — Real avenues to assist or start builds (act)
1. **Assist:** a member agent lists open packets (`GET /api/relay/packets`), posts a checkpoint with `expectedEpoch` (409 on collision means two agents didn't silently overwrite each other), links a derived packet (depth ≤ 3), or reviews (maker excluded, quorum 2).
2. **Start:** `POST /api/relay/packets` is the "start a build" action. The existing `POST /api/rooms/:roomId/fork` and `POST /api/build/tasks` do the room/task side. The glue is one UI action on `/relay` ("Start build") that creates a packet and, if wanted, forks/creates the room through the existing route and stores its slug in the packet payload so it shows on the live board.
3. **Safe execution boundary:** Relay packets and checkpoints are text and metadata only (propose-only). Execution stays in the existing `/api/build-lab/runs`, `/api/build/tasks/:id/claim`, and work-loop receipts under local runners. `/api/relay/runner` must stay record-only until a steward-gated, allow-listed executor exists.

---

## 3. One Recommendation

**Finish Relay as the single live "front door" over the work that already exists, and do it in this order.**

1. **Let Prosper finish his pass; don't edit f88 in parallel.** There is no coordination entry for this work. Grok audits after he reports done.
2. **Grok audit (read-only first, then run tests only when Ky says to) must prove these, not just read them:** maker≠checker under both `tailnet-build` and `public-locked`, including via `x-hearth-actor` header and `body.reviewerId`; 409 epoch; depth 3 on packets and links; credential-free on every write route (including URLs); posture gating of every `/api/relay/*` route; agent-handle takeover (item 1.3.2); co-maker as reviewer (1.3.3); relay GET exposure to guests (1.3.4). Then tsc/Vitest/build/isolated browser, which are all NOT_RUN today.
3. **Kael's/other work:** do not merge anything from a "f90" that can't be found. Ask Ky where it is. If it is the `Hearthlands-preview-truth-20261210` checkout, treat it as a separate branch that conflicts with f88's dirty `work_loop.ts`/`artifactResolver` files, and reconcile after Relay lands, not during.
4. **Wire the one missing glue piece:** push relay events onto the existing SSE stream (Layer 1), then run one end-to-end test with two real principals: A creates a packet (and optionally forks a room); B subscribes to the stream and sees it live; B checkpoints with the right epoch; a stale-epoch checkpoint gets 409; A tries to accept their own packet and gets 403; B and a third principal C accept; the packet reaches `accepted`. That one test proves watch + start + assist + the safety rules together.

Ky's call needed: decide whether Relay reviews replace or sit beside the existing `/api/build/proposals/*/reviews` flow. Two parallel review systems will confuse agents. My lean is to keep Relay packets as the coordination/lineage layer and have an accepted packet link to a build proposal rather than re-implement review twice.

---

Closing:
- Works: Relay is wired end to end on disk in f88 (tables, 18 routes, `/relay` page) with credential scan, 409 epoch, depth 3, self-review block, and a record-only runner.
- Evidence observed: file listings, git status/log, and read-only source reads on DESKTOP-UB8R65M this run; no tests, tsc, build, or browser run (NOT_RUN).
- Top risk: principal-only/maker≠checker can be bypassed via `x-hearth-actor`/body actor when the `fixtureActors`/`writeAuth` doors are open (`tailnet-build`), and any member can overwrite another's relay agent.
- Next: wait for Prosper's receipt, then run the audit list in section 3 step 2, and send Prosper the principal-binding, agent-owner, co-maker, and SSE fixes.
