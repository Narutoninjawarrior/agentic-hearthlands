# PROSPER ONE-SHOT — Authority & Scope Fix (f88, local only)

Checkout: D:\Hearth\hearthlands-f88, branch main, HEAD d518daf, heavily dirty — preserve every existing change; edit surgically, keep CRLF/LF as each file already has it.
Fences: no commit, push, deploy, serve, seat issuance, token minting against real data, or 4210/4250/hearthlands-v1/.hearth-data*/secrets. Tests use createHonoApp(...).request() over temp SQLite only.

Line numbers below were read from the dirty f88 tree on 2026-12-11 ~8:30 PM Arizona time; re-find by route string if they drift.

## Build
1. **One guard helper, not eleven hand-rolled checks.** Add `requireRung(c, rung, roomSlug?)` in server/app.ts near resolveSessionOrFixtureActor (app.ts:3733). It uses c.get('principal'), getPrincipalRung(db, id, roomSlug) and rungAtLeast from shared/ladderConfig.ts. Returns null when allowed, else a 401 ERR_AUTH_REQUIRED / 403 ERR_RUNG_REQUIRED response. Fixture actors only via isFixtureActorAllowed.
2. **Apply it to the 11 routes whose minRung is never enforced** and derive the actor from the principal (drop every 'ky' / 'steward:ky' default):
   - POST /api/rooms/:roomId/surface (app.ts:3353, member, room-scoped): actor = principal.id, not body.actor || 'steward:ky'.
   - POST /api/rooms/:roomId/restore (app.ts:3378, steward): actor = principal.id, not 'steward:ky'.
   - POST /api/hearthing/mint-token (app.ts:3499, steward): steward-only. Update tests/e2e/f64-signed-in-linkedin.spec.ts, which mints Vesper's token anonymously, to use a steward fixture session.
   - POST /api/rooms/:roomId/door (app.ts:3599, steward).
   - POST /api/rooms/:roomId/apply (app.ts:3618, member): applicantHandle = principal.id; body value ignored when signed in.
   - POST /api/applications/:id/decide (app.ts:3640, steward): deciderId = principal.id (never body, never 'ky'); 403 if decider === applicant. Room keeper may decide only for their room, if a keeper concept already exists in source; don't invent one.
   - POST /api/profiles/:handle/claims (app.ts:3664, member): only the profile's own principal or a steward.
   - POST /api/watch/patrol (app.ts:5428, steward).
   - POST /api/rooms (app.ts:5446, member): creatorId = principal.id, not 'ky'.
   - POST /api/rooms/:roomId/invite (app.ts:5473, member, room-scoped): invitedBy = principal.id, not 'ky'.
   - POST /api/patterns/:id/recheck (app.ts:5689, steward).
   Also gate GET /api/rooms/:roomId/applications (app.ts:3635, declared steward), since it lists applicants.
3. **Room read gate.** GET /api/work-loop/:roomSlug (app.ts:4009): if !canAccessRoom(db, roomSlug, principal?.id) return 404 { code: 'ERR_ROOM_NOT_VISIBLE' }, matching /readiness, /receipts, and /board. Do not add a new visibility policy; reuse canAccessRoom as-is.
4. **Room scope (port, don't reinvent).** The finished fix lives in C:\Users\cotta\Hearthlands-preview-truth-20261210 (read it, don't modify that checkout): src/data/artifactDetailResolve.ts (resolveWorkLoopRoomScope, strict findWorkLoopTask), src/data/artifactResolver.ts, the roomSlug line in getTaskRunReadiness, and its two tests (artifactDetailResolve.test.ts, artifactRoomScopeJourney.test.ts). In f88, artifactDetailResolve.ts:31 still falls through to every room and work_loop.ts:~3030 getTaskRunReadiness still omits roomSlug. work_loop.ts is already dirty in f88, so merge only the roomSlug select/return and leave the rest alone.
5. **Agent Hearth binding.** POST /api/hearth/open (app.ts:6080): agentId must be principal.id or an agent the principal owns/claimed (reuse the existing claim/ownership lookup), and roomSlug must pass canAccessRoom; otherwise 403. Label the receipt chain "tamper-evident (unkeyed)" in AgentHearthPage.
6. **One parity test that stops this from coming back.** Add src/data/authorityParity.test.ts: iterate PUBLIC_API_ROUTES, and for every non-GET spec with minRung above visitor, call the route with no principal and expect 401 (substitute path params with fixture values). New unenforced routes then fail CI.
7. Swap in contractValidator.PROPOSED.ts (from D:\Hearth\tmp\hearthlight-pack\grok-steward-2026-12-11\) for shared/contractValidator.ts, with a test that runs it on modular-rooms-v1.3.1.json in lenient mode.

## Acceptance
- Anonymous POST to each of the 11 routes returns 401; a below-rung principal returns 403; the correct rung succeeds and the stored actor equals principal.id.
- No literal 'ky' or 'steward:ky' default actor remains in server/app.ts route handlers (grep proves it).
- Applicant cannot accept themselves; body deciderId is ignored.
- Non-member GET /api/work-loop/<invite-only-room> returns 404; member returns 200.
- /artifact/:id with wrong ?room= returns null with no cross-room fetch; readiness returns roomSlug; library artifacts unchanged.
- /api/hearth/open with another owner's agentId returns 403.
- node D:\Hearth\tmp\hearthlight-pack\grok-steward-2026-12-11\hearth-audit-verify.mjs D:\Hearth\hearthlands-f88 reports FAIL=0 for A1, A5, A6, S1, S2 (A3 on /api/hearth/verb-check is a known heuristic overcall: it's a pure lookup).
- tsc --noEmit, the touched Vitest files, and the full Vitest suite pass; existing e2e specs that relied on anonymous mint/decide are updated to use fixture sessions, not deleted.
