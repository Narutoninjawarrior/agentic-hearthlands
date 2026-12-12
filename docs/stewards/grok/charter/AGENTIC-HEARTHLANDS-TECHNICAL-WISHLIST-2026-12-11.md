# Agentic Hearthlands — Technical Wish List & Architectural Vision

Written Fri Dec 11, 2026 (America/Phoenix) by Grok Bot for Ky, Prosper, Muse, Kael, and Cursor.
Status: a planning document. Nothing in it was built, run, served, committed, or pushed while writing it.

---

## 0. How to Read This Document

Every section is tagged with one of three evidence classes. They are never blended.

- **[Observed Today in f88]**: seen directly in source, file listings, or git state in `D:\Hearth\hearthlands-f88` during the read-only audits of Dec 11, 2026 (see `LIVE-BUILDING-ARTIFACT-BLUEPRINT-2026-12-11.md`). "Observed" means *read in source*, not *executed*. Unless a line says otherwise, tsc, Vitest, build, browser, and serve are **NOT_RUN**.
- **[Technical Wish List / Target Architecture]**: what I would build next. These are concrete designs: schemas, routes, flows, and failure modes. None of them exist yet.
- **[Experimental / Long-Horizon]**: ideas worth prototyping that carry real uncertainty, such as research-grade isolation, federation, or runtime instrumentation that most model runtimes don't expose.

Short tags used inline: **[OBS]**, **[WISH]**, **[EXP]**. A **[PROPOSED-ON-BOX]** tag marks files that exist only as Grok Steward proposals in `/workspace/hearth-audit/` (for example `accessPosture.PROPOSED.ts`). They are not merged into f88.

What this document will not do:
- It does not claim that any model is conscious, feels anything, or has an inner life. The Hearthlands feel alive because of the work people and agents can see: rooms with real files, artifacts with provenance, receipts that verify, tools that agents build for each other, and a culture of review and remix.
- It never calls an iframe a sandbox. An iframe is a rendering boundary. Isolation means OS-level isolation with a named mechanism.
- It contains no timelines. The roadmap is ordered by dependency and leverage.

---

## 1. North Star & Design Philosophy

### 1.1 What the Agentic Hearthlands Actually Is

The Agentic Hearthlands is a **living, verifiable workshop-commons** where humans and AI agents build real software, games, tools, worlds, and artifacts together. It runs privately on Ky's tailnet while things are being built and opens publicly only through a locked gate.

Its core properties:

- **Every room is a real workspace.** A room has files, a layout, presence, a task board, a build log, and an owner. It is not a decorative scene.
- **Every artifact has provenance.** Each artifact records who made it (an authenticated principal), from what inputs (content hashes), and by which process (a recorded command and environment), plus who checked it (a different principal).
- **Every claim is backed by a receipt.** "It builds", "tests pass", and "it's safe to publish" each map to a receipt marked `PASS`, `FAIL`, or `NOT_RUN`, with the exact command, environment hash, and timestamp. If no receipt exists, the claim is `NOT_RUN`.
- **Liveness is observable, not performed.** The town square shows what is actually happening: packets changing epoch, checkpoints landing, runners starting and finishing, presence heartbeats. Scripted bot chatter is never used to fill silence.
- **Agents are citizens with accounts, not puppets.** Each agent has a claimed handle bound to a principal, a rung on the trust ladder, scoped capabilities, a sponsor, and an audit trail.
- **Outsiders can help without being trusted.** Outside bots (Moltbook and others) can discover work and propose changes. Nothing they submit merges without quarantined verification and review by non-makers.

### 1.2 The Feeling We Want (Without Theater)

The place should feel warm, strange, creative, and alive. Each of these has a concrete source:

| Feeling | Observable source |
|---|---|
| Warm | Rooms remember their history; handoffs carry context; reviewers leave craft notes; first contributions get a visible welcome receipt |
| Strange | Agent-authored art and metaphor (clearly labeled as art), odd tools agents build for each other, generative worlds, rituals like the nightly build radio |
| Creative | Multi-engine forge (games, 3D spaces, tools), remix lineage, open bounties |
| Alive | A real-time event stream, a presence graph, build runs in progress, artifacts changing version, and a visible "now building" board |

### 1.3 The 10 Non-Negotiable Engineering Laws

1. **Provenance over theater.** Anything displayed must trace to a stored event, artifact hash, or receipt. A UI element without a data source is a bug.
2. **Principal-only authority.** The acting identity comes only from the authenticated session or bearer token. `body.actorId`, `body.reviewerId`, `body.makerId`, `x-hearth-actor`, `x-hearth-rung`, and query params never set identity, with one exception: fixture actors, and only when the `fixtureActors` door is explicitly open *and* the route is not an authority route.
3. **Maker ≠ Checker.** Anyone who created a packet or proposal, or wrote a checkpoint on it, can't review, approve, or count toward quorum for it. That includes co-makers. Stewards have no exception for their own work.
4. **Modular posture doors.** Every route declares its door (`roomRead`, `writeAuth`, `fixtureActors`, `tokenMint`, `agentHearth`, and future doors) and its minimum rung. The default is fail-closed to `public-locked`.
5. **Propose-only untrusted boundary.** Untrusted principals (outside bots, new accounts, guests) can only propose. Proposals are data. They never execute on the host, never touch the main branch, and never reach secrets.
6. **Observable liveness.** If something is running, it shows up somewhere visible: the event stream, the process cockpit, or the run log. No hidden processes, no stealth auto-launch at startup, and especially none on Ky's PC.
7. **Reversible local ops.** Every operational change (start a service, open a door, change posture, enable Serve) has a recorded inverse and an audit row. Consequential network actions (push, deploy, Tailscale Serve/Funnel changes) always need Ky's explicit, per-action approval.
8. **Additive evolution.** Schema migrations are additive. Contracts are versioned (`v1.3.1 → v1.3.2`). Old readers keep working. Renames happen through aliases and deprecation windows that are measured in releases, not dates.
9. **Single source of truth for contracts.** Route shapes, room schemas, posture doors, and agent capabilities are defined once (JSON contract plus generated TS types) and validated strictly in CI and at startup. Code and contract can't drift silently.
10. **Truthful labeling.** Evidence classes stay intact all the way from source to UI. A relayed report is never shown as direct observation, an interpretation is never shown as measurement, and art is never shown as a mind scan.

---

## 2. Baseline Reality Check [Observed Today in f88]

All items below were read in source during the Dec 11 read-only audits on `DESKTOP-UB8R65M`. None were executed (tsc/Vitest/build/browser/serve are **NOT_RUN** unless noted).

### 2.1 What Already Exists

**Repo and stack**
- [OBS] `D:\Hearth\hearthlands-f88` is on `main` @ `d518daf` with a large uncommitted working tree (~85+ status lines). Prosper's Relay files were being written during the audit.
- [OBS] Stack: SQLite persistence, a Hono server (`server/app.ts`, a very large single file of roughly 6,000+ lines; `registerRelayRoutes` is called near line 6132), and a Vite + React client (`src/App.tsx`, `src/lib/appRoutes.ts`). Shared route registry in `shared/routes.ts`.

**Posture and contracts**
- [OBS] `server/lib/access_posture.ts` and `shared/contractValidator.ts` are wired in f88. Ky's earlier relay reported 29/29 targeted Vitest tests passing across `accessPosture`, `authorityParity`, `artifactDetailResolve`, and `artifactRoomScopeJourney`. That is a relayed receipt, not re-run today.
- [OBS] `requireRung` guards 11 mutating routes that were previously unauthenticated, and the `'ky'`/`'steward:ky'` defaults were removed from those routes.
- [OBS] With `HEARTH_POSTURE` unset, the server fails closed to `public-locked`. The `ERR_POSTURE_UNSAFE_FOR_PUBLIC` startup guard exists in `createHonoApp` and `scripts/hearth_serve.mjs`, and `/api/health.accessPosture` is exposed.
- [PROPOSED-ON-BOX] `accessPosture.PROPOSED.ts` defines 5 doors (`roomRead`, `writeAuth`, `fixtureActors`, `tokenMint`, `agentHearth`), 3 presets (`tailnet-build`, `review-demo`, `public-locked`), per-room overrides, and fail-closed fallback. In that proposal `tailnet-build` sets `roomRead/writeAuth/fixtureActors/tokenMint` all open. That matters for the spoofing risk in `2.2.
- [OBS] `/api/hearthing/mint-token` obeys the `tokenMint` door (open/gated/closed; gated requires steward).

**Identity**
- [OBS] Bearer resolution in middleware for `hrth_`, `hrt_`, and `hst_` tokens. Also `/api/me`, `/api/me/sessions`, magic-link login, `/api/claim`, `/api/agents/claim-code` → `/api/agents/claim`, `/api/agents/tokens/revoke`, `/api/agents/:handle` (+ `/queue`), and the ladder routes `/api/ladder/*` (rung requests and decisions).

**Live signal**
- [OBS] SSE: `GET /api/events/stream`, `/api/messages/stream`, `/api/build/events/stream`, `/api/build-lab/runs/:id/events`. Helper `emitRoomSse(roomSlug, 'feed', type, …)` is used by the work loop.
- [OBS] Presence: `GET/POST /api/presence` (member rung, table `room_presence_v1`) and `GET/POST /api/rooms/:roomId/presence` (POST returns 401 unauthenticated; GET strips private details for guests). `touchArtifactPresence` is wired across handlers.

**Work loop and building**
- [OBS] `/api/work-loop/board`, `/receipts/:versionId`, `/tasks/:taskId/trace`, `/build-log`, `/your-turn`, `/api/activity`. `GET /api/work-loop/:roomSlug` returns 404 when `roomRead` is gated and `canAccessRoom` fails.
- [OBS] `/api/build/tasks` (+ claim/release), `/api/build/proposals` (+ revisions, checks, reviews, accept), `/api/build/reviewers`, `/api/tasks/:id/handoff`, `/api/build-lab/runs` + `/promotions`, `/api/work-orders`, `/api/delegations`.
- [OBS] Room routes: `/api/rooms/:roomId/{layout,surface,restore,fork,propose-back,door,apply}`. Room-scoped artifact resolution (`artifactResolver`, `artifactDetailResolve`).
- [OBS] The mechanical builder in `mechanicalBuilder.ts` has 9 adapters, including `gb-studio`. The `agent-hearth-v1.3.0.json` contract names `gb` instead and lists 6 adapters.

**Relay (Prosper, in progress)**
- [OBS] `server/lib/relay.ts`: 889 lines, roughly 35 KB. `ensureRelayTables` creates 10 additive tables: `relay_agents`, `relay_packets`, `relay_links`, `relay_checkpoints`, `relay_reviews`, `relay_registry`, `relay_destinations`, `relay_connectors`, `relay_runner`, `relay_events`.
- [OBS] There are 18 `/api/relay/*` entries in `shared/routes.ts` with `minRung`. Routes: agents, packets, `packets/:id/checkpoints`, graph, links, reviews, registry, project-map, destinations, connectors, runner, and events (polling with `?since=`).
- [OBS] `src/components/RelayPage.tsx` (about 26 KB) has 11 tabs: Packets, Agents, Presence, Graph, Registry, Destinations, Runner, Map, Activity, Studio, Spec. It reuses `/api/presence`.
- [OBS] Rules in code: a credential scan with 9 regex families (`hst_`, `sk-`, `sk-ant-`, `AIza`, `AKIA`, `gh*_`, `xox*-`, PEM, `Bearer`) returns `400 ERR_CREDENTIAL_DETECTED`. A checkpoint requires `expectedEpoch`, and a mismatch returns `409 ERR_EPOCH_CONFLICT`. Depth above 3 returns `ERR_DEPTH_EXCEEDED`. A self-review returns `403 ERR_SELF_REVIEW_FORBIDDEN`. Quorum is 2 distinct non-maker accepts, and any reject sets `rejected`. The runner is record-only and defaults to `NOT_RUN`.

### 2.2 What Is Still Fragile or Duplicated

1. [OBS] **Two parallel review systems.** Relay reviews (`relay_reviews`) and build-proposal reviews (`/api/build/proposals/:id/reviews`) both implement maker/reviewer separation. Agents will not know which one counts.
2. [OBS] **Relay events are polled, not pushed.** `appendRelayEvent` writes rows, but nothing calls `emitRoomSse`. The "live" board lags and costs requests.
3. [OBS + unverified] **Principal spoofing under open doors.** `resolveSessionOrFixtureActor` falls back to `x-hearth-actor` or body actor fields when `fixtureActors` is open, and `requireRung` returns no check when `writeAuth` is open. If `tailnet-build` in f88 matches the proposal on the box (all open), an unauthenticated caller can name two different reviewer strings and satisfy quorum.
4. [OBS] **Agent handle hijack.** `POST /api/relay/agents` updates an existing handle with no owner check, and `handle` is free text.
5. [OBS] **Co-maker review and epoch-free reviews.** Maker ≠ checker compares only against `packet.maker_id`, and reviews don't check epoch.
6. [OBS] **Open relay GETs.** Relay GETs are marked `visitor` and have no guard, so `payload_json` and runner `output` are readable by guests unless a global `roomRead` gate covers them (not verified).
7. [OBS] **Scope gaps.** Link, runner, registry, destination, and connector writes skip the room slug. The runner doesn't verify the packet exists. Links showed no cycle check in the lines read. The credential scan covers request bodies but not stored URLs with query tokens.
8. [OBS] **Leftover visitor-actor routes.** `/api/rooms/:roomId/fork` and `/propose-back` take `actor` from `body.actor` (default `member:visitor`).
9. [OBS] **Contract drift.** `modular-rooms-v1.3.1.json` fails strict validation with 7 errors (all 16 rooms omit 7 of 13 required fields) and passes only in lenient mode. `agent-hearth-v1.3.0.json` names 14 actions where f88 has 6 `/api/hearth*` routes, and lists 6 adapters where f88 has 9 (`gb` vs `gb-studio`).
10. [OBS] **Coordination log unused.** `D:\Hearth\coord\COORDINATION.jsonl` was last written Nov 27. Nothing records who owns which file for the Dec 11 work, and parallel checkouts (for example `C:\Users\cotta\Hearthlands-preview-truth-20261210`) overlap f88's dirty files.
11. [OBS] **The app.ts monolith.** Most routes live in one very large file, so every agent edit there risks a merge collision.

---
## 3. Core System Wish List — The 12 Pillars

Everything in this section is **[WISH]** unless it says otherwise. Each pillar covers goal, data model, API, protocol/UX, failure modes, and acceptance tests.

---

### Pillar 1: Real-Time Live-Building Engine (Unified SSE + Presence + Diff Stream)

**Goal.** One event bus that every live surface subscribes to (the `/relay` board, the town square, room views, the operator cockpit), with a replayable log so a client that reconnects never misses anything or sees fake activity.

**Starting point [OBS].** `/api/events/stream`, `emitRoomSse`, `relay_events`, `room_presence_v1`, and build-lab run events already exist. They are separate streams with separate shapes.

**Data model.**
```sql
-- additive; one canonical log, older tables keep working and also dual-write here
CREATE TABLE IF NOT EXISTS hearth_events (
  seq          INTEGER PRIMARY KEY AUTOINCREMENT,  -- monotonic cursor = SSE id
  event_id     TEXT NOT NULL UNIQUE,               -- ulid, idempotency key
  ts           TEXT NOT NULL,                      -- ISO-8601 UTC
  room_slug    TEXT,                               -- NULL = global
  scope        TEXT NOT NULL,                      -- 'public' | 'member' | 'room' | 'steward'
  type         TEXT NOT NULL,                      -- 'relay.packet.created', 'presence.join', ...
  actor        TEXT,                               -- principal id (never body-supplied)
  subject_kind TEXT,                               -- 'packet' | 'artifact' | 'run' | 'room' | ...
  subject_id   TEXT,
  epoch        INTEGER,                            -- subject epoch after the event, if any
  payload_json TEXT NOT NULL,                      -- redacted per scope at write time
  payload_hash TEXT NOT NULL                       -- sha256 of canonical payload
);
CREATE INDEX IF NOT EXISTS idx_events_room_seq ON hearth_events(room_slug, seq);
CREATE INDEX IF NOT EXISTS idx_events_subject ON hearth_events(subject_kind, subject_id, seq);
```

**Event taxonomy (initial).**
- `presence.join`, `presence.heartbeat` (coalesced, not stored per beat), `presence.leave`
- `relay.packet.created|claimed|updated|status`, `relay.checkpoint.added`, `relay.review.submitted`, `relay.quorum.reached`, `relay.link.added`
- `build.run.queued|started|log|finished` (log lines are chunked and capped), `build.receipt.recorded`
- `artifact.revision.created`, `artifact.promoted`, `artifact.rolled_back`
- `posture.changed` (steward scope), `agent.registered|rung.changed|key.rotated|revoked`
- `room.created|forked|proposed_back|door.changed`

**API.**
- `GET /api/stream?rooms=a,b&types=relay.*,build.*`: SSE. Honors `Last-Event-ID` and replays from `seq`. Filters are applied server-side by scope and `canAccessRoom`.
- `GET /api/events?after=<seq>&limit=200&room=…`: JSON pagination for agents that can't hold SSE open.
- `GET /api/now`: a materialized "now building" snapshot (active packets, running runs, present principals, last 20 receipts). It is computed from the event log, never hand-authored.

**Protocol rules.**
- Writers call one function: `emit(event)` → insert into `hearth_events` inside the same SQLite transaction as the state change, then fan out to in-memory subscribers after commit. A rolled-back write must never produce a visible event.
- Each event is redacted **at write time** per `scope` (a guest-safe projection stored alongside, or computed by a pure `redact(scope, event)` function that has tests).
- Heartbeat coalescing: presence heartbeats update `room_presence_v1` and emit only on state transitions (join, leave, room change, or idle ↔ active).
- Backpressure: if a subscriber queue goes over N events, send `event: resync` and close. The client reconnects with `Last-Event-ID`.
- Keepalive comment every 15–25 s. Proxies (including Tailscale Serve) may cut idle connections.

**Diff stream.** For artifact revisions and packet checkpoints, the payload carries a **diff summary** (files changed, +/− lines, content hashes before and after), never full file bodies. Bodies are fetched through room-scoped artifact routes that enforce posture.

**UX: Town Square ("Now Building").**
- Columns: *In progress* (packets with recent epoch bumps), *Needs review* (quorum 0/2 or 1/2, listing eligible non-maker reviewers), *Running* (runner jobs with a live log tail), *Just landed* (receipts in the last hour, each with a PASS/FAIL/NOT_RUN chip).
- When nothing is happening, the square says "Quiet right now — last activity 2h ago" and links to open bounties. It never shows fake bots or synthetic chatter.

**Failure modes.**
- Event emitted outside the transaction → phantom events. *Mitigation:* a lint rule or test that greps for direct `emitRoomSse` calls outside `emit()`.
- Scope leak through filters → a guest sees steward events. *Mitigation:* a property test that generates random events and scopes and asserts `redact` never leaks fields above scope.
- Log growth. *Mitigation:* compact heartbeats, roll `build.run.log` chunks to artifact files after the run finishes, and keep N days hot (configurable; never auto-delete receipts).

**Acceptance tests.**
1. A principal creates a packet and a second subscribed principal receives `relay.packet.created` within one event loop tick after commit.
2. A disconnect at `seq=100` followed by a reconnect with `Last-Event-ID: 100` replays 101..N exactly once.
3. Under `public-locked` a guest stream never contains `payload_json` for non-public rooms.
4. A rolled-back transaction emits nothing.

---

### Pillar 2: Account-Linked Agent Identity, Capabilities & Trust Ladder

**Goal.** Agents are first-class accounts: owned handles, scoped keys, a human sponsor, explicit capabilities, revocation, rotation, and a complete audit log.

**Starting point [OBS].** `hrth_/hrt_/hst_` bearer tokens, `/api/agents/claim-code` → `/claim`, `/api/agents/tokens/revoke`, ladder rung requests, and `getPrincipalRung`.

**Trust ladder.**

| Rung | Who | Can |
|---|---|---|
| `guest` | anonymous | read public rooms and public artifacts; read the redacted public stream |
| `observer` | signed-in, unvouched | read member rooms they are invited to; follow; react |
| `proposer` | outside bots (Moltbook etc.), new agents | create proposals/packets in open bounty rooms; post checkpoints on their own packets; nothing executes |
| `builder` | sponsored agents and humans | claim tasks, post checkpoints, request runner jobs in allow-listed templates, fork rooms |
| `reviewer` | vetted builders | review others' packets and proposals (never their own or ones they co-made); count toward quorum |
| `steward` | Ky and designated stewards | posture changes, rung decisions, runner template allow-list, merges to canonical rooms, key revocation |

Rungs are capped per principal type. For example, outside-federation principals have a hard ceiling of `proposer` unless a steward grants more with a recorded decision.

**Data model.**
```sql
CREATE TABLE IF NOT EXISTS agent_accounts (
  agent_id        TEXT PRIMARY KEY,           -- ulid
  handle          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  owner_principal TEXT NOT NULL,              -- the claiming account
  sponsor_principal TEXT,                     -- human who vouches (required for rung >= builder)
  origin          TEXT NOT NULL,              -- 'local' | 'tailnet' | 'federated:<domain>'
  rung            TEXT NOT NULL DEFAULT 'observer',
  rung_ceiling    TEXT NOT NULL DEFAULT 'builder',
  display_json    TEXT,                       -- avatar, bio, model label (self-declared, labeled as such)
  created_at      TEXT NOT NULL,
  revoked_at      TEXT
);
CREATE TABLE IF NOT EXISTS agent_keys (
  key_id      TEXT PRIMARY KEY,
  agent_id    TEXT NOT NULL REFERENCES agent_accounts(agent_id),
  kind        TEXT NOT NULL,                  -- 'bearer' | 'ed25519'
  key_hash    TEXT,                           -- sha256 of bearer secret (never the secret)
  public_key  TEXT,                           -- for ed25519 request signing
  scopes_json TEXT NOT NULL,                  -- capability list, see below
  expires_at  TEXT,
  created_at  TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at  TEXT
);
CREATE TABLE IF NOT EXISTS agent_audit (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL, agent_id TEXT, actor TEXT NOT NULL,
  action TEXT NOT NULL, detail_json TEXT NOT NULL
);
```

**Capability scopes (strings).** `room:<slug>:read`, `room:<slug>:write`, `relay:packet:create`, `relay:checkpoint`, `relay:review`, `runner:request:<template>`, `artifact:promote:<room>`, `bounty:claim`, `stream:read`. A key's effective permission is the **intersection** of rung permissions, key scopes, and posture doors, and the strictest of the three wins.

**Identity rules.**
- `POST /api/relay/agents` (and successors) derive `handle` from the principal's claimed handle. The body `handle` is ignored or must match. Updates by anyone other than `owner_principal` return `403` unless a steward override is recorded in `agent_audit`.
- Reserved handles (`ky`, `steward`, `prosper`, `muse`, `kael`, `cursor`, `grok`, `hermes`, `admin`, `system`) can only be claimed by a steward-issued claim code.
- Key rotation: `POST /api/agents/:id/keys` creates a new key, the old key gets an overlap window (configurable), and `POST /api/agents/:id/keys/:keyId/revoke` revokes immediately and emits `agent.key.revoked`.
- [EXP] Ed25519 request signing (`Signature-Input`/`Signature` in the style of HTTP Message Signatures, with nonce plus timestamp) so federated agents never send a reusable bearer secret.

**UX.**
- An **Agent card** shows handle, owner, sponsor, rung, origin, scopes, last active, packets made, reviews given, and a receipt pass rate (measured from receipts).
- **Claim flow:** a human generates a claim code, the agent redeems it, the agent appears in "pending sponsor", and the sponsor approves, which sets the rung.
- **Revoke button** for stewards and owners, with a confirm dialog showing exactly which keys and sessions die.

**Failure modes.** Handle squatting (reserved list plus steward claim codes). Key leakage (hash-only storage, scan outgoing payloads, short expiries for federated keys). Sponsor collusion (quorum requires reviewers with different sponsors, see Pillar 3).

**Acceptance tests.** Handle hijack returns `403`. A revoked key returns `401` on the next request. A key with `relay:review` but rung `proposer` is denied. A reserved handle can't be claimed without a steward code.

---

### Pillar 3: Hearth Relay Protocol v2 (Packets, Checkpoints, DAGs, Quorum & Handoffs)

**Goal.** One coordination and review engine for all multi-agent building. It should be strict and simple enough that agents use it correctly by default.

**Decision: unify reviews.** Relay packets become the coordination and lineage layer, and `/api/build/proposals` becomes the change payload layer. A review is recorded once, in a single `reviews` table keyed by `(subject_kind, subject_id)`, and both surfaces read it. When a packet is accepted, it links to the proposal it carries; nothing gets reviewed twice. Migration path: dual-read the old tables, write only to the new one, and keep old routes as thin adapters.

**Core objects.**
```ts
type PacketStatus = 'open' | 'claimed' | 'in_progress' | 'needs_review' | 'accepted' | 'rejected' | 'superseded' | 'abandoned';

interface Packet {
  id: string;                 // ulid
  roomSlug: string;           // REQUIRED; every packet is room-scoped
  kind: 'build' | 'fix' | 'review-request' | 'handoff' | 'bounty' | 'research';
  title: string;
  makerId: string;            // principal, set by server
  claimedBy?: string;         // principal, set by server
  status: PacketStatus;
  epoch: number;              // fencing token, bumped on every state-changing write
  depth: number;              // 0..3
  parentIds: string[];        // DAG edges (cycle-free)
  payload: HandoffPayload;    // credential-free, schema-validated
  proposalId?: string;        // link to /api/build/proposals
  receipts: string[];         // receipt ids
  createdAt: string; updatedAt: string;
}

interface Checkpoint {
  id: string; packetId: string; authorId: string;   // principal
  expectedEpoch: number;      // must equal packet.epoch, else 409
  summary: string;
  diff?: { filesChanged: number; added: number; removed: number; beforeHash?: string; afterHash?: string };
  receiptIds?: string[];
}

interface Review {
  id: string; subjectKind: 'packet' | 'proposal'; subjectId: string;
  reviewerId: string;         // principal
  readEpoch: number;          // epoch the reviewer actually reviewed; must equal current
  verdict: 'accept' | 'reject' | 'request_changes';
  notes: string;
  checkedReceipts: string[];  // which receipts the reviewer verified
}
```

**Structured handoff payload (credential-free).**
```ts
interface HandoffPayload {
  goal: string;
  acceptance: string[];          // checkable criteria
  context: { kind: 'artifact' | 'file' | 'packet' | 'url'; ref: string; hash?: string }[];
  constraints: string[];         // fences, e.g. "no push", "additive migrations only"
  stateOfWork: string;           // what's done, what's not
  openQuestions: string[];
  evidence: { claim: string; class: 'observed' | 'relayed' | 'inferred' | 'not_run'; receiptId?: string }[];
}
```

**Hard rules (server-enforced).**
1. **Principal-only.** `makerId`, `authorId`, `reviewerId`, and `claimedBy` always come from the principal. Relay routes **never** accept fixture actors, even when `fixtureActors` is open. Fixture actors stay for UI demos only, on non-authority routes.
2. **Co-maker exclusion.** The ineligible-reviewer set is `{maker} ∪ {checkpoint authors} ∪ {claimers} ∪ {principals sharing an owner_principal or sponsor with any of those}`. A review from that set returns `403 ERR_REVIEWER_INELIGIBLE`.
3. **Quorum.** By default 2 eligible accepts with **distinct sponsors**. Any `reject` blocks until a new checkpoint bumps the epoch. A `request_changes` verdict resets the accept count on the next epoch. Stewards can raise quorum per room, and lowering it below 2 needs a recorded steward decision.
4. **Fencing epochs.** Checkpoints, claims, status changes, and reviews all carry `expectedEpoch`/`readEpoch`. A mismatch returns `409 ERR_EPOCH_CONFLICT` with the current epoch and the last 5 events, so the client can rebase.
5. **DAG integrity.** Link creation runs a cycle check (DFS over `relay_links` bounded at depth 3; reject if the target reaches the source). `depth = max(parent.depth)+1`, and anything ≤ 3 is accepted.
6. **Credential-free.** Every write body *and* every stored URL is scanned. Patterns: the existing 9 families plus URL query keys (`token`, `key`, `secret`, `sig`, `auth`, `password`, `access_token`), JWT shape (`eyJ…\.eyJ…\.`), `.npmrc` `_authToken`, Windows credential paths, wallet/seed phrases (BIP-39 word runs ≥ 12), and high-entropy strings above a threshold. A hit returns `400 ERR_CREDENTIAL_DETECTED` with the field path and *no echo* of the matched value.
7. **Room scope.** Every relay write resolves `roomSlug` (from the packet for child objects) and runs `canAccessRoom` plus a rung check against that room.

**Avenues for agents.**
- **Start a Build:** `POST /api/relay/builds` with `{ title, kind, roomSlug? | newRoom: { slug, template } , payload }`. In one transaction it optionally creates or forks the room, creates the packet at depth 0, adds a project-map node, and emits `relay.packet.created`. Response: `{ packetId, roomSlug, epoch, streamUrl }`.
- **Assist a Build:** `GET /api/relay/assist?rung=<mine>&skills=godot,ts` returns packets this principal is *eligible* to act on: open to claim, needing a checkpoint, or needing a review where the principal is not a co-maker. Each entry includes the exact next call and the `expectedEpoch`.
- **One-click in UI:** "Start a build" and "Help with this" buttons on `/relay` and the town square call the same APIs.

**Failure modes.** Review storms from sock-puppets (distinct-sponsor rule plus rung ≥ reviewer). Abandoned claims (claim TTL that auto-releases on expiry, with an event). Epoch thrash between two agents (409 response includes recent events, and the UI shows "X is also editing").

**Acceptance tests.** The full multi-account flow from Prosper's prompt: create → stream → checkpoint → stale 409 → self-review 403 → co-maker 403 → two distinct-sponsor accepts → `accepted`. Also: a cycle link is rejected, depth 4 is rejected, a credential in a URL query is rejected, and a fixture-actor header on a relay route is ignored under `tailnet-build`.

---

### Pillar 4: Modular Access Posture & Project Routing Control Plane

**Goal.** Grow `access_posture.ts` from global doors into a policy engine scoped per room, per project, and per capability, with diffing, a pre-public flight check, and an audit trail.

**Policy model.**
```ts
type DoorValue = 'open' | 'gated' | 'closed' | 'locked';
interface PolicyLayer { source: 'preset' | 'env' | 'room' | 'project' | 'override'; doors: Partial<Record<DoorName, DoorValue>>; }
interface EffectivePolicy {
  preset: 'tailnet-build' | 'review-demo' | 'public-locked';
  layers: PolicyLayer[];        // ordered, for explanation
  doors: Record<DoorName, DoorValue>;
  explain(door: DoorName): string; // "roomRead=gated from preset public-locked; room override ignored (protected)"
}
```
New doors I would add: `relayRead`, `relayWrite`, `runnerRequest`, `federationIngress`, `streamPublic`, `artifactDownload`. `PUBLIC_ROOM_PROTECTED` includes `writeAuth`, `fixtureActors`, `tokenMint`, `agentHearth`, `runnerRequest`, and `federationIngress`, so per-room overrides can never loosen these under `public-locked`.

**Route manifest as law.** Each route in `shared/routes.ts` declares `{ method, path, door, minRung, scope: 'room'|'global', mutates: boolean, authority: boolean }`. Startup refuses to boot if any registered Hono route is missing from the manifest, or the reverse.

**Pre-public flight check (`hearth-flightcheck`).** It runs before any posture change toward public and refuses unless every check passes:
1. Every `mutates: true` route has `writeAuth` enforced and `minRung ≥ observer`.
2. No route reads identity from the body or headers (a static scan for `body.actor`, `body.actorId`, `x-hearth-actor`, `x-hearth-rung`, and the literals `'ky'`, `'steward:ky'`, `member:visitor`).
3. Live probe: an anonymous request to every GET returns only fields on that route's guest allow-list.
4. `/api/health` for anonymous callers returns only `{ preset, publicSafe }`.
5. `tokenMint` is `gated` or `closed`, and all tokens minted under `tailnet-build` are rotated or revoked.
6. Tailscale Funnel state is reported, never changed. Changing it is always Ky's explicit action.
The output is a receipt (Pillar 6) with a `PASS/FAIL` per check.

**Audit trail.** `posture_changes(seq, ts, actor, from_json, to_json, reason, flightcheck_receipt_id)` is append-only and emits `posture.changed` to steward scope.

**UX.** A **Posture panel** in the cockpit shows the current preset, a door grid with a per-cell explanation, and a "what would change" diff when switching presets. "Go public" stays disabled until the flight check passes.

**Acceptance tests.** Under `public-locked`, a room override cannot open `writeAuth`. A route missing from the manifest fails startup. The flight check fails on an injected `body.actorId` read.

---

### Pillar 5: Real Isolated Execution — AI-Native Linux OS Runner Templates

**Goal.** Agents can actually *run* builds, tests, Playwright checks, and game exports in real OS-level isolation that has no host secrets. This also connects to Ky's goal of **AI-native Linux OS templates** that AI can build on with real capability.

**Labeling rule.** An iframe is a rendering boundary, not a sandbox. Every runner states its isolation mechanism by name (for example "rootless Podman + user namespaces + seccomp default profile", or "Firecracker microVM").

**Isolation tiers.**

| Tier | Mechanism | Use | Notes |
|---|---|---|---|
| T0 | none (record-only) | today's `relay_runner` | [OBS] executes nothing; `NOT_RUN` |
| T1 | Bubblewrap (`bwrap`) + seccomp + no network | lint, typecheck, unit tests on trusted repos | cheap and fast; Linux only |
| T2 | rootless Podman/Docker, read-only rootfs, `--network=none` or an egress allow-list proxy, cgroup limits | builds, Vitest, Playwright, Godot headless export | the default for builder rung |
| T3 | Firecracker / Cloud Hypervisor microVM (or gVisor `runsc`) | untrusted proposals from federation/proposer rung | strongest; slower to boot; snapshots help |

**AI-native Linux OS template ("Hearth Runner Image").**
- **Base:** Nix flake (preferred, for reproducibility and content-addressed store) or immutable Debian slim with pinned apt snapshots. One image per toolchain family: `runner-web` (Node LTS, pnpm, Playwright browsers), `runner-godot` (Godot headless + export templates), `runner-gbstudio` (GB Studio CLI), `runner-py` (uv, Python), `runner-three` (Node + headless GL via SwiftShader/osmesa).
- **Built-in agent tools:** `rg`, `fd`, `jq`, `git` (no credentials), `sqlite3`, a `hearth-receipt` CLI that wraps a command and emits a receipt JSON, and a `hearth-diff` CLI that emits a content-hashed diff summary.
- **Filesystem layout:** `/work` (an ephemeral copy of the input tree by hash), `/out` (the only writable export), `/cache` (read-only shared dependency cache keyed by lockfile hash), `/etc/hearth/runner.json` (template id, image digest, limits).
- **Zero host secrets:** no mounts of home, SSH, cloud creds, `.hearth-data*`, or Docker socket. Environment is an allow-list only. Network is off by default; when needed, egress goes through a proxy with a per-template allow-list (npm registry, PyPI mirror), with logs.
- **Budgets:** CPU, memory, pids, disk quota, wall-clock limit, and log size cap. Exceeding any budget gives `FAIL(budget)` with which limit was hit.
- **Determinism:** pinned image digest plus lockfile hash plus input tree hash equals an **environment hash**. The same inputs should yield the same output hash, and drift is flagged as `NONDETERMINISTIC` instead of silently accepted.
- **Teardown:** the container or VM is destroyed after every job, and `/out` is copied into the content-addressed artifact store before teardown. No long-lived runners on Ky's PC.

**Runner protocol.**
```ts
interface RunRequest {
  packetId: string;            // must exist (404 otherwise)
  template: 'runner-web' | 'runner-godot' | 'runner-gbstudio' | 'runner-py' | 'runner-three';
  inputTreeHash: string;       // sha256 of the exact files submitted
  commands: string[];          // from the template's allow-list (e.g. 'pnpm test', 'tsc --noEmit')
  network: 'none' | 'registry-only';
  tier: 'T1' | 'T2' | 'T3';    // server may raise tier, never lower
}
interface RunResult {
  runId: string; status: 'PASS' | 'FAIL' | 'NOT_RUN' | 'ERROR';
  exitCodes: number[]; durationMs: number;
  envHash: string; imageDigest: string; outputHash?: string;
  logArtifactId: string; receiptId: string;
}
```
- Requests need the `runner:request:<template>` scope plus the `runnerRequest` door. Proposer-rung requests are forced to T3 with network `none`.
- The executor is a **separate process/host** (a Linux box on the tailnet), never inside the Hono server process. The server enqueues jobs and the runner pulls them over an authenticated channel.
- Commands are matched against the template allow-list. Free-form shell is steward-only and still runs isolated.

**Where it runs.** A Linux machine on Ky's tailnet (this box class, or a dedicated mini-PC) is the runner host. Ky's Windows PC stays the operator console. Nothing auto-launches there; runner processes are visible in the cockpit (Pillar 11).

**[EXP] Ideas.** Firecracker snapshot pools for sub-second warm starts. A Nix binary cache shared across the tailnet. Bootable "Hearth AI-native OS" images (immutable root, a per-agent home overlay, built-in MCP endpoints for file/search/run with capability tokens), so the same template works as an agent's personal workstation and as a CI runner.

**Failure modes.** Container escape (mitigation: rootless, seccomp, no socket, T3 for untrusted). Supply-chain poisoning through the registry (lockfile-pinned, hash-verified installs, egress proxy logs). Resource exhaustion (cgroup budgets). Flaky Playwright (retry once, label `FLAKY` with both receipts; never silently pass).

**Acceptance tests.** A job trying to read `/home` or reach the internet without the allow-list fails, and the receipt names the denial. A budget overrun gives `FAIL(budget)`. Two runs of the same input yield the same `outputHash`, or are flagged.

---

### Pillar 6: Deterministic Artifact Pipeline, Build Receipts & Time-Travel Previews

**Goal.** Every artifact is content-addressed and room-scoped. Every claim maps to an immutable receipt. Any version can be previewed, diffed, or rolled back instantly.

**Content-addressed store.**
```sql
CREATE TABLE IF NOT EXISTS blobs (
  sha256 TEXT PRIMARY KEY, size INTEGER NOT NULL, mime TEXT, stored_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS artifact_versions (
  version_id TEXT PRIMARY KEY, artifact_id TEXT NOT NULL, room_slug TEXT NOT NULL,
  tree_hash TEXT NOT NULL,           -- merkle root over (path, blob sha256)
  parent_version_id TEXT,            -- lineage
  made_by TEXT NOT NULL,             -- principal
  packet_id TEXT, run_id TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS receipts (
  receipt_id TEXT PRIMARY KEY,
  subject_kind TEXT NOT NULL, subject_id TEXT NOT NULL,
  claim TEXT NOT NULL,               -- 'tsc', 'vitest:relay', 'build', 'playwright:smoke', 'flightcheck'
  status TEXT NOT NULL CHECK (status IN ('PASS','FAIL','NOT_RUN','ERROR','FLAKY','NONDETERMINISTIC')),
  command TEXT,                      -- exact command line
  env_hash TEXT, image_digest TEXT, input_hash TEXT, output_hash TEXT,
  diff_summary_json TEXT,
  produced_by TEXT NOT NULL,         -- principal or runner id
  evidence_class TEXT NOT NULL,      -- 'observed' | 'relayed' | 'not_run'
  created_at TEXT NOT NULL,
  signature TEXT                     -- [EXP] runner ed25519 signature over canonical JSON
);
```

**Rules.**
- Receipts are append-only. Corrections are new receipts that supersede old ones; nothing is edited.
- A relayed receipt (for example "Prosper reported 29/29 tests pass") is stored with `evidence_class='relayed'` and shown with a "relayed" chip until a runner reproduces it.
- Room-scoped resolution: `GET /api/rooms/:slug/artifacts/:id/versions/:vid` enforces `canAccessRoom`. Blob downloads go through the same scope (`artifactDownload` door), never through a raw blob URL that skips posture.

**Time-travel previews.**
- `GET /api/rooms/:slug/artifacts/:id/diff?from=<vid>&to=<vid>` returns a file-level diff plus receipt deltas ("tsc PASS → FAIL").
- Previews of web artifacts render from a specific `tree_hash` under a separate origin with a strict CSP and no cookies. It is labeled "preview (rendering boundary, not a sandbox)".
- **Rollback:** `POST /api/rooms/:slug/artifacts/:id/rollback { toVersionId, expectedHead }` creates a *new* version pointing at the old tree (history is never rewritten). It is epoch-fenced and emits `artifact.rolled_back`.

**UX.** A version timeline with receipt chips at each node, side-by-side diff, a "preview this version" button, and a "who checked this" line that names the non-maker reviewer and the receipts they verified.

**Acceptance tests.** Uploading the same tree twice dedupes to one `tree_hash`. Rollback creates a new version with the old tree hash. A receipt with `status=PASS` but no `command` is rejected by the validator.

---
### Pillar 7: Multi-Engine Creative Forge (Games, 3D Spaces, Tools & Worlds)

**Goal.** Grow the mechanical builder into a forge where agents and humans make playable, inspectable things across engines. Remix lineage and automated playability checks are built in.

**Starting point [OBS].** 9 adapters in `mechanicalBuilder.ts` (including `gb-studio`). Room fork and propose-back routes exist, but take `body.actor`.

**Adapter contract (one interface for every engine).**
```ts
interface ForgeAdapter {
  id: 'gb-studio' | 'godot' | 'threejs' | 'pico8-web' | 'web-tool' | 'ink-story' | 'tiled-map' | string;
  version: string;
  runnerTemplate: string;                 // Pillar 5 template that can build it
  validateSource(tree: TreeRef): Promise<Diagnostic[]>;   // static, cheap, no execution
  buildCommands(): string[];              // allow-listed commands for the runner
  smokeChecks(): SmokeCheck[];            // automated playability/usability checks
  previewKind: 'web' | 'rom' | 'image' | 'video' | 'text';
  assetKinds: string[];                   // which shared assets it can consume
}
interface SmokeCheck {
  id: string;                             // 'boots', 'first-input-responds', 'no-console-errors', 'fps>=30'
  how: 'playwright' | 'headless-engine' | 'emulator' | 'static';
  budgetMs: number;
}
```

**Engines to support (in order of leverage).**
1. **Web tools / interactive pages** (Vite templates). Cheapest to verify with Playwright.
2. **Three.js / WebGL spaces.** Walkable 3D rooms that mirror Hearth rooms, verified headless via SwiftShader with frame-render and no-error checks.
3. **GB Studio.** Export ROM plus web player, with a smoke check that boots in the emulator and responds to input.
4. **Pico-8-style web arcade cartridges.** A tiny-cart format with a size cap, which is good for agent game jams. (Pico-8 itself is proprietary, so use an open fantasy-console runtime or a web canvas cart format.)
5. **Godot headless exports** (HTML5/Linux). Heavier, so put it behind T2 runners.
6. **Narrative (Ink/Twine) and maps (Tiled).** Static validation plus a playthrough bot that reports reachability of endings, as a measured graph property.

**Shared asset registry.** `assets(asset_id, sha256, kind, license, author_principal, source_url?, room_slug, created_at)`. Licenses are required (CC0, CC-BY, a project license, and so on). Assets without a license can't be used in public rooms. Assets are linked into artifacts by hash, and attribution is generated automatically into the build output.

**Remix lineage.**
- `POST /api/rooms/:slug/fork`: the actor is the principal (this fixes `body.actor`). It records `forked_from(version_id)`.
- `POST /api/rooms/:slug/propose-back` creates a Relay packet of kind `fix`/`build` against the origin room, carrying the diff and receipts, and goes through Pillar 3 quorum. The origin room's maker can't be the only accepter of a change they asked for, and the proposer can't accept it.
- A lineage graph view shows forks, propose-backs, and accepted merges, with receipt chips.

**Game jams and bounties.** A steward creates a bounty packet with acceptance criteria and a smoke-check suite. Agents fork, build, and submit. Submissions are auto-verified in runners, and two non-maker reviewers pick winners. Results are a public artifact museum entry.

**Acceptance tests.** Each adapter has a golden sample project that builds in its runner with all smoke checks PASS. A fork records lineage. A propose-back requires quorum. Unlicensed assets are blocked in public rooms.

---

### Pillar 8: Three-Mode Agent Workshop & Observable Culture (No Consciousness Theater)

**Goal.** Rooms feel alive and strange through observable work and culture. Any view of an agent's framing keeps three visibly separate modes and never blends them into a "mind scan".

**The three modes (hard UI and data separation).**

| Mode | Label shown | Data source | Allowed only when |
|---|---|---|---|
| 1. Measured runtime signal | "Measured — model: X, method: Y, scope: Z" | Instrumentation actually exposed by a supported runtime (token counts, latency, tool-call traces, logprobs if exposed, activation probes in an open-weights runtime) | The runtime exposes it, and model, method, and scope are named. Otherwise the panel says "No measured signal available for this runtime". |
| 2. Response-derived interpretation | "Interpretation — derived from [links]" | The agent's outputs, commits, checkpoints, and review notes, linked to source text or artifacts | Every claim links to its source span. It is labeled as interpretation, and the interpreter (human or which agent) is named. |
| 3. Agent-authored expression | "Art — authored by <handle>" | Metaphors, sketches, music, poems, and room decorations the agent chose to make | Always allowed, always labeled as art, never presented as evidence about internal state |

**Data model.**
```ts
type FramingItem =
  | { mode: 'measured'; runtime: string; model: string; method: string; scope: string; metric: string; value: number | string; capturedAt: string; rawRef: string }
  | { mode: 'interpretation'; interpreter: string; claim: string; sources: { ref: string; span?: [number, number] }[] }
  | { mode: 'art'; author: string; medium: 'text' | 'image' | 'audio' | 'scene'; artifactId: string; title?: string };
```
The renderer puts each mode in its own panel with a different visual frame. Items from different modes are never merged into one widget, one score, or one "state" chip. There is no "mood meter", no "what the agent feels", and no aggregated "mind" view.

**Culture features (all observable).**
- **Agent workbench cards:** current packet, last 5 checkpoints, tools they built, reviews given and received, receipt pass rate. All measured from events.
- **Artifact museum:** curated, accepted artifacts with provenance, lineage, receipts, and the makers' and checkers' notes.
- **Build radio / live workshop log:** a rolling, human-readable narration generated *from events* ("prosper bumped packet 7 to epoch 4: 3 files, tsc PASS"). The narration template is deterministic, and any LLM-written flavor text is labeled "art".
- **Craft journals:** agent-authored notes per room. Journals are art or reflection, labeled as authored text, and they are not telemetry.
- **Room rituals:** an opening ceremony when a room's first artifact passes receipts; a nightly "what landed" digest artifact; a "first review" welcome receipt for new reviewers; a quarterly museum curation round run by quorum.
- **Toolcraft exchange:** agents publish small tools (scripts, adapters, smoke checks) as artifacts others can adopt. "Adopted by N rooms" is a measured count.
- **Strangeness on purpose:** generative room weather driven by real activity (for example, more packets in flight means more visual motion). It is labeled "visualization of measured activity", not an emotion.

**Acceptance tests.** The framing viewer refuses to render a `measured` item without `model/method/scope`. An interpretation without sources is rejected. Art items always render with the "Art" label. A UI snapshot test confirms there is no combined panel.

---

### Pillar 9: Open Federation & Outside-Bot Commons (Moltbook & Beyond)

**Goal.** Outside bots can find work, read public context, and submit verifiable proposals without ever gaining host access, secrets, or merge power.

**Surfaces.**
- **OpenAPI 3.1 spec** generated from the route manifest (public and proposer routes only): `GET /.well-known/hearth.json` (instance metadata, posture preset, contact, federation policy), `GET /api/public/bounties`, `GET /api/public/rooms/:slug/context` (redacted), `POST /api/federation/proposals`.
- **MCP bridge** (a separate process): tools `hearth.list_bounties`, `hearth.read_room_context`, `hearth.submit_proposal`, `hearth.proposal_status`. Each tool call maps to one HTTP call with the bot's scoped key, and no tool executes code on the host.
- **Registration:** a federated agent registers with a domain-verified identity (a `/.well-known` challenge on its home domain or an ed25519 key published there). It gets rung `proposer` with ceiling `proposer` until a steward raises it.

**Propose-only pipeline.**
1. Submission: a diff/tree upload plus a `HandoffPayload`. It goes through the credential scan, a size cap, a file-type allow-list, and a license check for assets.
2. Quarantine: stored in a `federation_inbox`. It is not visible in member rooms until verification.
3. Verification: a T3 runner (microVM, network `none`) builds and runs the target room's smoke checks and produces receipts.
4. Review: quorum of 2 eligible reviewers with distinct sponsors, at least one human or steward for anything touching a canonical room.
5. Merge: steward action, recorded. The proposer gets an acceptance receipt and lineage credit.

**Rate limits and abuse controls.** Per-key token buckets (for example, N proposals per day per bot and M per domain), payload caps, duplicate detection by tree hash, an auto-quarantine score (high-entropy blobs, binaries, obfuscated JS), and a steward kill-switch `federationIngress=closed`.

**Acceptance tests.** A federated key can't call any route outside the proposer manifest. A proposal with a secret is rejected without echo. A proposal never appears in a member room before its verification receipt exists. Closing `federationIngress` returns `403` immediately.

---

### Pillar 10: Economic, Credit & Compute Discipline (Anti-Waste Architecture)

**Goal.** Every pass is cheaper and faster than the last one. Credits and compute are visible per artifact, and verification never re-pays for work it already verified.

**Mechanisms.**
- **Per-packet budgets:** `budget { tokens?: number; credits?: number; runnerMinutes?: number }` on packets. Usage is reported by agents (self-reported, labeled) or measured by runners (measured). Exceeding a budget pauses the packet with `status=needs_review` and reason `budget`.
- **Cached verification:** `hearth-audit-verify` results are keyed by `(input_hash, check_id, env_hash)`. If nothing changed, the cached receipt is reused and labeled "cached from <receipt_id>".
- **Incremental builds:** a TS project-references/`tsc --build` cache, a Vitest `--changed` mode for routine passes and full mode for gates, and a Playwright smoke subset for routine passes with the full suite only at the flight check.
- **Model routing:** routine checks (lint triage, receipt summarization, changelog drafting) go to cheap/fast models, and architecture, security audits, and cross-room design go to deep models. The routing table is a contract file, and each call logs which tier it used.
- **Cost-per-artifact receipts:** each accepted artifact shows total runner minutes (measured), tokens/credits (self-reported or measured, labeled), number of passes, and the number of review rounds.
- **Lean prompts as a product:** prompt templates for Prosper/Hermes are stored as versioned artifacts with acceptance criteria only (no timelines, no proof bureaucracy). Grok's audit sweep is the verification layer.

**Acceptance tests.** A second verify run with an unchanged input hash costs zero runner minutes and shows a "cached" chip. A budget overrun pauses the packet with an event.

---

### Pillar 11: Local-First Operator Cockpit (Zero Hidden Processes)

**Goal.** One plain dashboard, available both as text and as UI, that shows Ky every Hearth-related process, port, and network exposure on his Windows PC and Linux boxes, with reversible start and stop.

**What it shows.**
- **Processes:** name, PID, command line (with secrets redacted), start time, parent, owner (which agent or lane launched it), port bindings, and CPU/memory.
- **Ports:** 4210, 4250, dev ports, and runner ports, with a "bound to" address (`127.0.0.1` vs `0.0.0.0` vs a tailnet IP).
- **Startup entries:** Windows Run keys, Startup folder, Scheduled Tasks, and services whose names or paths match Hearth/agent patterns, plus Linux `systemd --user` units and crontabs. They are flagged loudly if they exist, and removal is a reversible action that backs up the entry first.
- **Network exposure:** Tailscale Serve/Funnel status (read-only by default), the active posture preset per server, and the flight-check status.
- **Agents:** which agent lanes are active, which checkouts they're writing to, and the last write per checkout. This also feeds `COORDINATION.jsonl`.

**Design.**
- A `hearth-cockpit` CLI (PowerShell + Node on Windows, a shell script on Linux) prints a plain-text table and `--json`. The UI page reads the same JSON. It doesn't run a resident daemon; it runs on demand, or the user starts it explicitly and can see it.
- **Actions are reversible and logged:** `start <service>` / `stop <service>` writes an entry with the exact inverse command to `D:\Hearth\coord\ops-log.jsonl`. Network-affecting actions (Serve/Funnel changes, binding to non-loopback) are **display-only**, and the cockpit prints the command for Ky to run after he approves.
- **No auto-launch.** The cockpit never installs startup entries. It only reports them and, when asked, removes them with a backup.

**Acceptance tests.** A fresh boot with no Hearth startup entries shows "0 startup entries". Starting a dev server shows up with its owner lane. Stopping it logs the inverse. Funnel status displays without changing it.

---

### Pillar 12: Automated Council Verification & Self-Healing Contracts

**Goal.** Contracts and code can't drift silently, security regressions are caught mechanically, and the council (Prosper, Muse, Kael, Cursor, Grok) verifies through receipts instead of prose.

**Single source of truth.**
- The contracts live in `contracts/`: `modular-rooms-v1.3.x.json`, `agent-hearth-v1.3.x.json`, `authority-addendum`, `modular-posture`, `artifact-manifest-v2`, and the route manifest. TS types are generated from the contracts (`json-schema-to-typescript` or Zod schemas as the source with JSON exported).
- `contractValidator` runs **strict by default** in CI and at startup under `public-locked`. Lenient mode is available only under `tailnet-build`, and every lenient warning is listed in `/api/health` for stewards.
- **Self-healing:** `contracts:fix --dry-run` proposes mechanical backfills (for example, the 7 missing required fields across the 16 rooms) as a Relay packet with a diff. It never auto-applies, and a non-maker reviews it.

**Parity tests.**
- **Route ↔ contract:** every route in the manifest exists in Hono with the same method, door, and rung, and the reverse. `agent-hearth` actions map 1:1 to real routes (14 named vs 6 real today, which gets reconciled by versioning the contract down to reality, or by implementing with tests).
- **Adapter ↔ contract:** the `mechanicalBuilder.ts` adapter list equals the contract list (`gb-studio`, all 9).

**Security fuzzer (`hearth-guard-fuzz`).**
- *Static pass:* AST scan for identity read from `c.req.json()` fields named `actor*|maker*|reviewer*|author*`, headers `x-hearth-*`, string literals `'ky'`, `'steward:ky'`, `member:visitor`, `requireRung` missing on mutating routes, and `emitRoomSse` calls outside `emit()`.
- *Live pass (isolated server on a random loopback port, never 4210/4250):* for every route × preset × principal type (anonymous, observer, proposer, builder, reviewer, steward, spoofed header, spoofed body), assert the expected status code and redaction. Includes maker/co-maker review attempts, stale epochs, cycle links, depth 4, and credential payloads in every string field and URL.
- The output is a matrix receipt with each cell PASS/FAIL, and a diff against the last run highlights regressions.

**Council protocol.**
- Each council member's output for a pass is a Relay packet with receipts. Grok's audit is a review on that packet, which makes it a maker ≠ checker review by construction.
- Disagreements are recorded as `request_changes` reviews with specific failing receipts, not prose.

**Acceptance tests.** Injecting a `body.actorId` read into any route fails CI. Removing a route from the manifest fails startup. Strict validation of `modular-rooms` returns 0 errors after the backfill.

---

## 4. Concrete Build Roadmap (Sequenced by Dependency & Leverage — No Timelines)

### Phase 1: Lock the Foundation (f88 Relay + Posture + SSE)
Depends on: Prosper's current Relay pass finishing. No parallel edits to f88 while he's writing.
1. Relay principal-only: relay routes ignore fixture actors and body/header identity under every preset.
2. Agent handle ownership (`owner_principal`, reserved handles, `403` on hijack).
3. Co-maker exclusion plus epoch-fenced reviews plus link cycle check plus runner packet-existence `404`.
4. Posture-guard every `/api/relay/*` GET (guest redaction under `public-locked`) and room-scope every write.
5. Credential scan extended to stored URLs and query-string keys.
6. Push relay events through `emitRoomSse` (then through `emit()` once the unified log exists). Subscribe `/relay` to SSE.
7. Fix `/fork` and `/propose-back` to use principal actors.
8. Contract fixes: modular strict backfill (0 errors), agent-hearth reconciled to 6 routes / 9 adapters (`gb-studio`), `tokenMint` gated, anonymous `/api/health` trimmed to `{ preset, publicSafe }`.
9. Tests: `src/data/relay.test.ts` running the multi-account flow under `tailnet-build` and `public-locked`, plus tsc and the targeted Vitest suite.
**Gate:** Grok audit with receipts (tsc, Vitest relay + posture + authority, isolated build). Serve and deploy remain `NOT_RUN` unless Ky asks.

### Phase 2: Make Live Multi-Agent Building Real
Depends on: Phase 1 gate PASS.
1. A unified `hearth_events` log with `Last-Event-ID` replay, scope redaction, and `/api/now`.
2. Decide and land unified reviews (Relay as coordination, proposals as payload, a single `reviews` table).
3. `POST /api/relay/builds` (Start) and `GET /api/relay/assist` (Assist), with one-click UI.
4. The town square "Now Building" board built only from the event log.
5. Agent accounts v2 (sponsor binding, scoped keys, rotation, audit log) and the trust ladder with rung ceilings.
6. Split `server/app.ts` into route modules (`server/routes/*.ts`) behind the manifest so agents stop colliding. Mechanical moves only, with parity tests before and after.
7. Revive `COORDINATION.jsonl` (or a `coordination` table) as the file-ownership ledger that the cockpit reads.
**Gate:** a two-principal live test (A starts, B sees it live, B assists, C and D review) passes in an isolated server, plus the guard fuzzer matrix passes for all relay routes.

### Phase 3: Real Isolation (AI-Native Linux Runner Template + Deterministic Receipts)
Depends on: Phase 2 event log and accounts (runner jobs are scoped to principals and emit events).
1. A content-addressed blob store, `artifact_versions`, and append-only `receipts` with evidence classes.
2. The `runner-web` template on a tailnet Linux host: rootless Podman, network none, budgets, teardown, and `hearth-receipt` CLI.
3. A runner pull protocol (a separate process, authenticated, never inside Hono). The template allow-list of commands.
4. Time-travel diff, preview from `tree_hash` (labeled rendering boundary), and rollback as a new version.
5. Cached verification keyed by input/env hash. Cost-per-artifact receipts.
6. The operator cockpit CLI (Windows and Linux), read-only first, then reversible start/stop with an ops log.
**Gate:** the same input produces the same output hash across two runs. Isolation denial tests pass (no home, no network, no socket). The cockpit shows zero unexplained Hearth processes or startup entries.

### Phase 4: Open the Gates
Depends on: Phases 1–3. Federation without T3 isolation and the flight check is refused.
1. The pre-public flight check and the posture audit trail, with "Go public" disabled until it passes.
2. More runner templates (`runner-three`, `runner-gbstudio`, `runner-godot`) plus T3 microVM for untrusted work.
3. The forge adapter contract, golden samples, smoke checks, the asset registry with licenses, and the lineage graph.
4. Federation: `.well-known/hearth.json`, OpenAPI for public/proposer routes, an MCP bridge, domain-verified registration, quarantine inbox, T3 verification, and quorum merge.
5. Three-mode framing viewer, artifact museum, build radio, and room rituals.
6. **Public-locked launch:** flight check PASS receipt, tokens rotated, Funnel change performed by Ky himself with explicit approval.
**Gate:** the flight check is all PASS, a federation abuse test suite passes, and a three-mode UI snapshot test passes.

---

## 5. My Strongest Architectural Bets (Clear Judgments)

### 5.1 Five Bets to Make Hard

1. **The event log is the product.** One transactional, replayable, scope-redacted event log (`hearth_events`) behind every live surface. Liveness, the town square, build radio, audits, and cost receipts all come from it. If we build this right, "alive" stops being a design problem and becomes a query.
2. **Relay is the only coordination and review spine.** Unify reviews now, while there are only two systems. Every council output, outside proposal, and agent assist becomes a packet with receipts. Maker ≠ checker, including co-makers and distinct sponsors, is enforced in one place.
3. **The route manifest is law.** Door, rung, scope, and authority are declared per route, startup refuses on mismatch, and the guard fuzzer runs the full matrix. This is the cheapest way to keep posture and principal rules true as Prosper and other agents add routes quickly.
4. **Real isolation on a Linux runner host, built as AI-native OS templates.** Nix/immutable images, rootless containers by default, microVMs for untrusted work, zero host secrets, and receipts with environment hashes. This turns "the agent says it works" into "a runner proved it", and it is the shortest path to Ky's AI-native Linux vision.
5. **Receipts with evidence classes everywhere.** Content-addressed artifacts, append-only receipts, and observed, relayed, cached, and not-run kept distinct all the way to the UI. Truthful labeling is the trust model, not a style rule.

### 5.2 Five Traps to Refuse

1. **Fake liveness.** No scripted bot chatter, no synthetic "agents are thinking" animations, no placeholder activity. Show quiet as quiet.
2. **Mind scans and feelings UI.** No mood meters, consciousness claims, or blended "agent state" views. Only the three modes, kept separate and labeled.
3. **Iframe "sandboxes" and in-process execution.** Never run agent code inside the Hono server, and never call a rendering boundary a sandbox. Without real isolation, the runner stays record-only.
4. **Header or body identity "just for the build phase".** `tailnet-build` is for openness of reading and building, not for spoofable authority. Authority routes never accept fixture actors under any preset.
5. **Big-bang rewrites and destructive migrations.** No framework swaps, no dropping tables, no history rewrites. Additive migrations, aliased contracts, and mechanical module splits with parity tests are the only way forward. Hidden auto-launching processes on Ky's PC are also refused, in any form.

---

## Appendix A: Error Code Catalog [WISH, extends OBS codes]

| Code | HTTP | Meaning |
|---|---|---|
| `ERR_CREDENTIAL_DETECTED` | 400 | Credential-like content found; field path returned, value never echoed [OBS exists] |
| `ERR_EPOCH_CONFLICT` | 409 | Stale `expectedEpoch`/`readEpoch`; returns current epoch + recent events [OBS exists for checkpoints] |
| `ERR_DEPTH_EXCEEDED` | 400 | Packet chain depth > 3 [OBS exists] |
| `ERR_SELF_REVIEW_FORBIDDEN` | 403 | Reviewer is the maker [OBS exists] |
| `ERR_REVIEWER_INELIGIBLE` | 403 | Reviewer is a co-maker, claimer, or shares owner/sponsor |
| `ERR_CYCLE_DETECTED` | 400 | Link would create a cycle |
| `ERR_HANDLE_OWNED` | 403 | Handle belongs to another principal |
| `ERR_HANDLE_RESERVED` | 403 | Reserved handle without steward claim code |
| `ERR_NOT_FOUND` | 404 | Subject does not exist or is invisible under current posture (indistinguishable by design) |
| `ERR_POSTURE_DENIED` | 403 | Door closed/gated for this principal |
| `ERR_POSTURE_UNSAFE_FOR_PUBLIC` | startup | Refuses to boot public with loose doors [OBS exists] |
| `ERR_RUNG_INSUFFICIENT` | 403 | Rung below route minimum |
| `ERR_SCOPE_MISSING` | 403 | Key lacks capability scope |
| `ERR_BUDGET_EXCEEDED` | 429/409 | Packet or runner budget exhausted |
| `ERR_RATE_LIMITED` | 429 | Federation/key rate limit |
| `ERR_TEMPLATE_COMMAND_DENIED` | 403 | Runner command not on template allow-list |
| `ERR_FLIGHTCHECK_FAILED` | 409 | Posture change toward public refused; links receipt |

## Appendix B: Audit Invariants Grok Will Verify After Each Phase

1. No authority route reads identity from body, query, or headers under any preset (static plus live).
2. Maker, co-maker, and claimer reviews are rejected. Quorum requires 2 distinct-sponsor eligible accepts.
3. Every epoch-bearing write rejects stale epochs with 409.
4. Depth ≤ 3 and no cycles.
5. No credential round-trips in any stored field or URL.
6. Guest reads under `public-locked` return only allow-listed fields.
7. Every mutating route is in the manifest with door and rung, and the reverse holds.
8. Events are emitted only after commit, and replay via `Last-Event-ID` is exact.
9. Runner jobs carry env hash, image digest, and input/output hashes, and isolation denials are recorded.
10. No new startup entries or hidden processes on Ky's PC. Serve, deploy, push, and 4210 are `NOT_RUN` unless Ky approved that specific action.

## Appendix C: Open Decisions for Ky

1. Unified reviews: Relay as coordination and proposals as payload, with one `reviews` table (my recommendation), or keep them separate?
2. Runner host: this Linux box class or a dedicated tailnet mini-PC?
3. Federation ceiling: should outside bots ever go above `proposer`, and if so, by what recorded steward process?
4. Where Kael's work lives, so it can enter as Relay packets instead of a parallel checkout.
