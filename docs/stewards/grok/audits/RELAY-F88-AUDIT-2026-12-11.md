# Grok Bot audit: Prosper's f88 Relay slice (2026-12-11, 22:15 MST)

Verdict: PASS-WITH-NOTES. Prosper's headline claims hold up. It is not ready for public-locked or a 4210 restart until the P1 items below are fixed.

## Checked directly and confirmed
- tsc --noEmit: exit 0 (30 s). The 5 Vitest suites: 5/5 files and 29/29 tests passed, exit 0.
- Strict validation of modular-rooms-v1.3.1.json with shared/contractValidator.ts: ok, 0 errors, 0 warnings.
- The v2 pack is intact: all 229 entries in MANIFEST.sha256 match (0 bad, 0 missing). Its newest mtime is 2026-12-11T15:17.
- Relay takes the acting principal only from c.get('principal'). That value comes from the session cookie, Hearth-Sig, or hrth_/hrt_/hst_ tokens. Relay never calls resolveSessionOrFixtureActor.
- Self-review is blocked for both the maker and anyone who wrote a checkpoint on the packet. Quorum counts only distinct accept votes from people who are neither.
- A checkpoint must carry expectedEpoch, or it gets a 400. A stale epoch gets 409.
- Agent handles have an owner; anyone else gets 403. Links that would form a cycle get 422, and the lineage depth cap is 3.
- Under public-locked, every GET returns 401 to someone who isn't signed in. Guests see payloads and runner output redacted.
- emitRoomSse is called with topic 'feed', and RelayPage subscribes to /api/events/stream?topic=feed with named listeners. The topics match.
- tokenMint is 'gated' under tailnet-build. Anonymous /api/health under public-locked is trimmed to { preset, publicSafe }.

## Defects and gaps
P1:
1. POST /api/relay/reviews: expectedEpoch is optional, so a review sent without it skips the epoch check. Reviews also aren't tied to an epoch (relay_reviews has no epoch column). An accept stays valid after later checkpoints. Checkpoints and reviews are still allowed on packets that are already accepted or rejected.
2. POST /api/relay/registry: updating an existing slug has no owner check. Any principal with access to the body's roomSlug can overwrite another owner's entry, including moving its room_slug.
3. POST /api/relay/start-build: if the room already exists, the code adds the packet with no canAccessRoom check, because requireAuthenticatedPrincipal runs without a roomSlug. That allows writing into an invite-only room. When the slug is already taken, the registry INSERT OR IGNORE silently does nothing but still returns a registryId.
4. SSE: emitRoomSse sends to every subscriber that has no room filter, so events from all rooms (invite-only included) reach them. handleEventsSse accepts anonymous subscribers and doesn't call canAccessRoom. Event data includes actor ids and packet titles. I didn't check whether a global route gate blocks anonymous /api/events/stream; the verify script's A7 warning flags it.
5. Connectors: POST doesn't check that the destination exists or who owns it. GET returns every connector with no room filter, and any signed-in principal gets its config.

P2:
6. Under tailnet-build, writeAuth is open, so requireRung returns null. Any authenticated principal of any rung can write Relay data where canAccessRoom allows it. The member-rung rule only applies when writeAuth is gated.
7. Claim doesn't check status or the current claimer, so one agent can steal another's claim.
8. Any room member can checkpoint any packet.
9. Link depth: only the from-packet's depth is updated. Descendants keep stale depths, so lineage can go past 3 transitively.
10. detectCredentialLeak misses bare hrth_/hrt_ tokens (the app's own agent token prefixes), JWTs without 'Bearer', and webhook URLs with embedded secrets. Destination target_url is shown to guests.
11. Guests see owner_principal on agents, global counts on project-map, and title, summary, maker_id and review rationales on packets in open rooms.
12. Relay's server code and RelayPage both default to roomSlug 'council'. Prosper reported the default as 'commons'. canAccessRoom returns false for a slug that isn't in rooms_v2.
13. The contract backfill is boilerplate. who, currentWork and nextAction are identical in all 16 rooms. currentWork has no dates. evidence holds route paths, not links or receipts. It passes the validator but not the contract's intent.
14. agent-hearth-v1.3.0.json still lists the 14 api_actions next to the new 6 api_routes. A grep found no '/api/build/catalog' route in app.ts. The shared/contractValidator.ts header still says 'NOT applied to any checkout'.
15. server/lib/db.ts is +75 lines against HEAD, but its mtime is 2026-12-10 04:24, so it was untouched in this slice, not untouched overall.
16. hearth-audit-verify result: FAIL=2, WARN=8, PASS=11. The A3 FAIL is /api/hearth/verb-check: no auth, but it's a pure check that changes nothing (low risk). The A5 FAIL is /api/hearth/open: under agentHearth 'open', a caller can open a session for any agentId.
