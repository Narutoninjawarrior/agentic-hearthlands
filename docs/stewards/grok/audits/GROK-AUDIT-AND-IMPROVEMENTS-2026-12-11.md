# Grok Bot steward audit and improvements: Hearthlight pack × hearthlands-f88
Date: 2026-12-11, about 8:30 PM Arizona time (UTC-7). Author: Grok Bot. Addendum to HEARTHLANDS-DEEP-RESEARCH-AUDIT-2026-12-11.md (same folder).
Scope: read-only. Nothing in D:\Hearth\hearthlands-f88, hearthlands-v1, the preview-truth checkout, or the original pack files was modified. No commits, serving, ports, seats, or tokens. The only new files are in this folder.

## Evidence classes
- **Direct observation:** read by Grok Bot tonight through machine-targeted PowerShell on DESKTOP-UB8R65M (git status, verifier run, and file copies pulled to the box and read).
- **Builder report:** Prosper's receipt claims that Grok Bot did not re-run tonight (test counts, build, Playwright, secret-scan).
- **Pack claim:** statements in Muse's pack README/contracts about Muse's Spaces.

## 1. Where Muse's artifact lives (direct observation)
- `D:\Hearth\tmp\hearthlight-pack\`: `pack-v2.zip` (18.4 MB), `modular-rooms-v1.3.1.json` (39,238 B), `agent-hearth-v1.3.0.json` (1,051 B), and `v2\hearthlight-stitch-pack-2026-12-11-v2\` (README, PROMPT, MANIFEST.sha256, `spaces\{modular-rooms, agent-hearth-interface, mechanical-builder}`, `muse-prototype-pack-2026-12-10-v2.zip`, `living-town-transfer-pack-2026-12-09.zip`).
- An older v1 review copy is at `C:\Users\cotta\hearthlightlight-pack-review\` (v1 is superseded per the v2 README).
- Grok's files were dropped in a new sibling folder, `D:\Hearth\tmp\hearthlight-pack\grok-steward-2026-12-11\`, not inside `v2\`, so Muse's MANIFEST.sha256 tree stays exactly as shipped.

## 2. f88 state (direct observation)
- `main` at `d518dafd701f172a81df4d701414b0ece26b91f3`; 46 modified tracked files plus 29 untracked paths (Prosper's new files are among them: `server/lib/agent_hearth.ts`, `shared/mechanicalBuilder.ts`, `shared/contractValidator.ts`, `src/components/AgentHearthPage.tsx`, `MechanicalBuilderPanel.tsx`, `.github/workflows/hearth-ci-template.yml`, `infra/`, `scripts/scaffold_adapter.mjs`, and others). `git diff --stat`: 43 files, +2235/−262.
- Git warns that LF will be replaced by CRLF on about 20 files the next time it touches them. This is a line-ending hazard for whoever commits, not a bug in itself.

## 3. Verifier output (direct observation; static heuristics, confirmed below by reading the lines)
`node D:\Hearth\tmp\hearthlight-pack\grok-steward-2026-12-11\hearth-audit-verify.mjs D:\Hearth\hearthlands-f88`
```
hearth-audit-verify  repo=D:\Hearth\hearthlands-f88
[FAIL] A1 GET /api/work-loop/:roomSlug has no canAccessRoom check — invite-only room tasks, versions and reviews readable by slug
        server/app.ts:4009
[FAIL] A3 Mutating /api/hearth* handlers with no visible principal/auth check
        POST /api/hearth/verb-check@6117
[FAIL] A5 /api/hearth* trusts a caller-supplied actor id outside the fixture gate
        /api/hearth/open@6080
[FAIL] A6 Mutating routes declared above visitor rung in shared/routes.ts with no auth in the handler (minRung is documentation only — nothing enforces it)
        POST /api/rooms/:roomId/surface [member]@3353, POST /api/rooms/:roomId/restore [steward]@3378, POST /api/hearthing/mint-token [steward]@3499, POST /api/rooms [member]@5446, POST /api/rooms/:roomId/invite [member]@5473, POST /api/rooms/:roomId/door [steward]@3599, POST /api/rooms/:roomId/apply [member]@3618, POST /api/applications/:id/decide [steward]@3640, POST /api/profiles/:handle/claims [member]@3664, POST /api/watch/patrol [steward]@5428, POST /api/patterns/:id/recheck [steward]@5689
[FAIL] S1 findWorkLoopTask tries the room hint, then falls through to every allowlisted room — a wrong/stale ?room= resolves another room's task
        src/data/artifactDetailResolve.ts:31
[FAIL] S2 getTaskRunReadiness does not return roomSlug — client canonical room scoping (rd.roomSlug) is dead against the real server
        server/lib/work_loop.ts:3030 (selects room_slug=false, returns roomSlug=false, interface has roomSlug=false)
[WARN] A2 10 other GET routes keyed by a room slug show no room gate in the handler (review; some rooms may be intentionally public)
        /api/projects/:slug@989, /api/build/projects/:slug@1388, /api/build/projects/:slug/usage@1409, /api/rooms/:roomId/dm-policy@1821, /api/worlds/:slug@2301, /api/worlds/:slug/preview/:revisionId@2375, /api/rooms/:roomId/state@3263, /api/rooms/:roomId/applications@3635, /api/rooms/:slug/intent-cap@5776, /api/rooms/:slug/keeper@6049
[WARN] A4 GET /api/hearth* handlers readable without auth (confirm intended)
        /api/hearth/receipts/verify@6124
[WARN] A7 GET routes declared above visitor rung with no auth in the handler
        /api/messages/stream [member]@2095, /api/events/stream [member]@2096, /api/suspense [member]@2909, /api/build-lab/runs/:id/events [member]@2999, /api/build/projects/:slug/usage [member]@1409, /api/build/events/stream [member]@1666, /api/rooms/:roomId/applications [steward]@3635
[WARN] H2 No verb allowlist found — unknown verbs may pass if only a denylist exists
[WARN] H5 Receipt chain is unkeyed hashing: anyone who can write the store can recompute the chain (tamper-evident only against partial edits)
[WARN] R1 SPA prefixes allowed by the server but never parsed by the client (ghost routes)
        /terms, /site, /settings, /steward, /developers, /status, /journeys, /store, /suspense — server returns 200 shell, client renders fallback/not_found
[WARN] R2 Duplicate SPA prefixes in shared/routes.ts
        /activity
[WARN] S3 artifactResolver.ts relies on readiness roomSlug that the server never sends (fixture-only behavior)
        src/data/artifactResolver.ts
[PASS] H1 All never-granted verbs listed with ERR_AGENT_HEARTH_NEVER_GRANTED
[PASS] H3 Receipt chain uses SHA-256 with a previous-hash link
[PASS] H4 Agent Hearth persists to SQLite
        sqlite=true inMemory=false
[PASS] R3 Every parsed page kind is referenced in src/App.tsx
        42 page kinds
[PASS] R4 /build is allowlisted, parsed and mounted
[PASS] U1 Seat token is not rendered raw
[PASS] U2 Dirty-build banner gated on a signed-in principal
[PASS] U3 Claim Task button gated on viewer principal
SUMMARY FAIL=6 WARN=8 PASS=8 SKIP=0
VERIFY_EXIT=1
```
Read-back of each FAIL:
- **A1 confirmed.** `app.ts:4009` returns `getWorkLoopRoomPayload(db, roomSlug)` with no `canAccessRoom` check.
- **A6 confirmed for all 11 routes.** Examples read directly: `mint-token` (3499) has no principal check and returns `rawToken`; `decide` (3640) uses `deciderId: String(body.deciderId || 'ky')`; `surface`/`restore` default the actor to `'steward:ky'`; `POST /api/rooms` and `invite` default to `'ky'`; `door`, `patrol`, and `profiles/:handle/claims` have no auth.
- **A5 confirmed but narrower than it sounds.** `/api/hearth/open` (6080) requires sign-in and stores `owner_id = principal.id`, but `agentId` and `roomSlug` come from the body with no ownership or `canAccessRoom` check. A signed-in user can open a session, and later write a receipt, attributed to any agentId in any room slug.
- **A3 is a heuristic overcall.** `/api/hearth/verb-check` is a pure lookup with no DB write that grants nothing. It is only a problem if someone mistakes it for the gate. Today nothing else calls `assertAgentHearthVerbAllowed` (it is imported once and used once, at app.ts:6119), so no route executes verbs yet.
- **S1/S2 confirmed.** The f88 tree still has the cross-room fall-through and the readiness without `roomSlug`. The fix already exists in the preview-truth checkout and hasn't been ported.

## 4. Prosper's f88 work (direct observation vs builder report)
Directly confirmed in the diff:
- **UI fixes (4/4 present):** `TopBar` banner is gated on `Boolean(principal?.id) && identityMismatch`; `BuildRoomPage` uses `disabled={!viewerPrincipalId || actionBusy}` with the label "Sign in to claim"; `SignInAndInboxPages` shows a masked `••••${issuedTokenOnce.slice(-4)}` (testid `issued-seat-token-masked`) plus copy; `FirstRunChecklist` is behind `Boolean(principal?.id)` (in both SignIn and WorkLoopPanel). Caveat: the Claim gate is client-side only, so the server claim route's own auth decides the real security.
- **Agent Hearth server:** session heartbeat/stop are owner-scoped (`WHERE id = ? AND owner_id = ?`), the never-granted list is enforced as 403, and unknown verbs return 400 (a real allowlist, so the verifier's H2 WARN is a heuristic miss). Durations are clamped to 5–120 min, the SHA-256 chain links `prev_hash`, and `GET /api/hearth` exposes only counts to guests. Overall a careful seam, apart from A5 above and the unkeyed chain.
- **contractValidator.ts** checks only format, version, non-empty rooms, and roomContract present. It never checks `requiredFields`, so it can't catch the contract gap in §5.
- **mechanicalBuilder.ts** has 9 adapters with honest statuses (`DISABLED_NOT_RUN` for Pyrite64/Godot, `LOCAL_CHECK_ONLY` for GB Studio/web/code, `INLINE_PLAY_READY` for WASM-4). It is a typed registry, not execution.
- **/build is now parsed and mounted in f88** (verifier R4 PASS), unlike the committed d518daf base.

Builder report, not re-run tonight: 761/761 Vitest, test:kit 19/0/2, `npm run build`, both Playwright specs, secret-scan 0 hits, ci-lint pass, boot-smoke failing on dirty_build_stamp.

## 5. Muse's contracts (direct observation)
- **No authority clause in either contract.** `modular-rooms-v1.3.1.json` and `agent-hearth-v1.3.0.json` together contain 0 mentions of minRung, canAccessRoom, principal, mint-token, deciderId, or authority. The contracts govern looks, counts, rooms, and verbs, but not who may act. That is how Agent Hearth and Mechanical Builder could be built "to contract" on top of 11 unenforced routes.
- **The rooms list doesn't satisfy its own contract.** `roomContract.requiredFields` lists 13 fields, but all 16 rooms carry only 7 keys (`slug, name, family, practice, status, adapter, f88Route`) and omit `purpose, who, currentWork, nextAction, studio, reviewPath, evidence`. Slugs are unique (no duplicate Biosphere in the contract itself). Statuses: 5 on-the-site, 5 catalogued, 3 live-here, 2 designed, 1 external.
- The contract's own `notRun` honestly says the full 20-room reconciliation and repo re-verification were NOT_RUN. Good. Its 14 `auditFixes` and T1–T9 cover UI and counts but no auth.
- Pack claim, not inspected: the Spaces' own audits (screenshots and report.json) and the Space source. I read the file listing only.

## 6. What I built (in this folder; nothing applied to any checkout)
1. **`hearthlight-authority-addendum-v1.3.2-PROPOSED.json`** adds the missing contract layer: rules A1–A6 (minRung enforced, actor from principal, no default identities, steward-only minting, maker≠checker on door decisions, room read gate), S1–S3 (strict room scope, readiness carries roomSlug, hint conflict returns not found), H1–H4 (session agent binding, session room access, verb-check is advisory, honest labelling of the unkeyed chain), a rooms self-consistency finding, and acceptance tests T10–T15. Muse can fold it into v1.3.2 or reject it clause by clause.
2. **`contractValidator.PROPOSED.ts`** is a drop-in for `shared/contractValidator.ts`. It enforces `requiredFields` per room, slug dedupe, the status enum, the full never-granted set, and no verb/never-granted overlap, and it warns when there's no authority section. I tested it on the box against the real contracts with Node 24 strip-types: strict mode reports the 7 missing fields across 16/16 rooms, lenient mode passes with warnings, it catches an injected duplicate slug, and it catches `accept` injected into verbs.
3. **`AUTHORITY-AND-SCOPE-ONE-SHOT-2026-12-11.md`** is a ready-to-paste Prosper prompt grounded in tonight's f88 line numbers: one `requireRung` helper, the 11 routes plus the applications GET, the room read gate, porting the preview-truth scope fix, Agent Hearth binding, and a table-driven parity test so no future route can ship with minRung unenforced.

## 7. Judgment
Prosper's UI fixes and the Agent Hearth seam are real and mostly careful. The project's foundation problem isn't missing features. Authority is declared in `shared/routes.ts` but enforced nowhere, and neither the contracts nor the validators mention it. Land the authority-and-scope slice before anything else is served. It's small: one helper, 12 call sites, one gate, one port, one parity test. After that, Agent Hearth and Mechanical Builder have a real floor to stand on.
