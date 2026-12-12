# Hearthlands Deep Research Audit — 2026-12-11

Author: Grok Bot (auditor). Read-only. No commits, pushes, serving, live probes, or seat actions.

Evidence classes used throughout:
- **[Direct]** I read the source or ran the command myself, this run, on the Grok Bot box.
- **[Builder Report]** Prosper's own receipt, as relayed by Ky. Not independently checked.
- **[Old Docs]** The founding charter, north-star, identity plan and Codex, as they exist at d518daf.
- **[Synthesis]** My judgment drawn from the above.

## 0. Scope limit you need to know first

**[Direct] The SSH sweep of Ky's PC failed this run.** Every attempt to reach `hearth-steward@desktop-ub8r65m` (6 tries between about 6:20 and 6:33 PM MST) got through TCP and then the PC's sshd closed the connection during key exchange (`kex_exchange_identification: Connection closed by remote host`). Tailscale reports the host as online. That points to the PC's sshd refusing new sessions (the service is wedged, or it hit a MaxStartups-style limit). It does not look like a network or key problem. I did not try to get around it.

What that means:
- **NOT RUN:** a direct read of Prosper's new files in `D:\Hearth\hearthlands-f88`: `server/lib/agent_hearth.ts`, the `/api/hearth*` routes, `shared/mechanicalBuilder.ts`, `shared/contractValidator.ts`, `AgentHearthPage.tsx`, `MechanicalBuilderPanel.tsx`, the CI and GCP templates, and his four UI fixes. The same goes for the two Hearthlight contract JSONs in `D:\Hearth\tmp\hearthlight-pack\`. Copies of these exist nowhere on the box.
- What I did audit directly: the committed base Prosper built on (a `git archive` of d518daf at `/workspace/sweep97/head2`, which is the same HEAD f88 reports), the Dec 10 snapshot of the uncommitted f88 WIP (`/workspace/sweep97/wip.u8.diff`, 32 modified and 7 untracked files), and the founding docs.
- Everything below about Prosper's new Hearthlight code is **[Builder Report]** unless I say otherwise. The verifier script (section 7) is built to settle those claims in one command once SSH is back.

## 1. Verdict and top judgments

1. **The biggest problem is not in Prosper's diff. It sits in the committed base, and the served build has it.** [Direct, d518daf source] At least 11 mutating API routes that `shared/routes.ts` declares as `member` or `steward` rung have **no authentication in their handlers**. `minRung` is documentation only: nothing under `server/` reads it. The worst three:
   - `POST /api/hearthing/mint-token` (server/app.ts:3480) returns a raw `hrt_` skill token for **any claimed agent handle** to any caller. The checked-in e2e test `tests/e2e/f64-signed-in-linkedin.spec.ts:191` does exactly that. It mints Vesper's token with no credentials, then uses it to file a review as Vesper. Anyone who can reach the API can act as any claimed agent, and that includes acting as the "different reviewer" in the task loop. Maker ≠ checker is enforced per identity, but identities can be minted by anyone.
   - `POST /api/applications/:id/decide` (app.ts:3621) takes the decider from the request body and defaults it to `'ky'`. An applicant can accept their own application. `canAccessRoom` (makers_loop.ts:77) then treats an approved application as membership, so the person gets into an invite-only room with Ky's name recorded as the decider.
   - `POST /api/rooms/:roomId/door` (app.ts:3580) lets anyone switch any room between invite-only and open. `/invite` (default inviter `'ky'`), `/restore` (default actor `'steward:ky'`), `/api/profiles/:handle/claims` (edit anyone's profile) and `/api/watch/patrol` have the same shape.
   - All of these are on the Cursor-owned proxy allowlist (`scripts/api_proxy_middleware.mjs` lines 99–107), so 4210 forwards them. The Host/Origin guard (input_guards.ts) blocks DNS rebinding and cross-origin browsers. It does not block a direct client on the tailnet. Funnel is off, so exposure is tailnet-only. **I did not probe 4210 and did not check whether the live store has any agent in `claimed` status. Both are out of fence.**
2. **The room-scope bugs from the preview-truth worktree are still in the base and almost certainly still in f88.** [Direct at d518daf; f88 inferred, because Prosper's receipt doesn't list those files and the Dec 10 WIP doesn't touch them]
   - `findWorkLoopTask` (artifactDetailResolve.ts:31–51) still tries the hint and then scans every allowlisted room.
   - `getTaskRunReadiness` (work_loop.ts:2846) still never selects `room_slug` or returns `roomSlug`.
   - `GET /api/work-loop/:roomSlug` (app.ts:3990) still has no `canAccessRoom` check.
   - The fix exists in `C:\Users\cotta\Hearthlands-preview-truth-20261210`, 79/79 targeted tests green [relayed from that run]. It just hasn't landed anywhere.
3. **What Prosper shipped that is probably valuable [Builder Report, judged against the base I can see]:**
   - The four guest-gating fixes. The base still has every one of the bugs they target. At d518daf the seat token renders raw in a `<code>` (SignInAndInboxPages.tsx:408), Claim Task is only disabled while busy (BuildRoomPage.tsx:511), and FirstRunChecklist renders without a principal gate (WorkLoopPanel.tsx:500, SignInAndInboxPages.tsx:320). So the fixes are real targets. Whether they hold in f88 is not verified.
   - Fixing the 2 full-suite failures (codebase-map freshness, and the `pending` review insert that trips the decision trigger), assuming the fix corrected the test fixture and not the trigger. A loosened trigger would be a regression.
   - `.github/workflows/hearth-ci-template.yml`, if it really is SHA-pinned, `contents: read` and secret-free. Cheap and useful.
4. **What is premature or theater [Synthesis]:**
   - **Mechanical Builder, 9 adapters.** By Prosper's own receipt, the external toolchains (Pyrite64, Godot, GB Studio) are NOT_RUN. Nine typed adapter descriptors with "honest NOT_RUN" are metadata, not a builder. Under the Task Loop's rule 1 ("a new surface must name the loop step it serves or it does not ship"), it serves no step until one adapter really runs inside the worker with a deadline.
   - **Google Cloud Run templates.** The charter (§3) and founder fence say no hosting or external integration without owner direction. The templates are harmless while unprovisioned, but they are scope creep in a pass called "fix everything", and they pull attention toward hosting before the loop has turned once.
   - **Agent Hearth (6 new endpoints, a new page, a receipt chain).** The idea is sound: scoped verbs, never-granted verbs, a hash-chained trail. But it adds a **second** agent-authority system next to the existing scoped-token, hearthing and skill-token stack, at a moment when the existing one lets anyone mint tokens (point 1). Another layer of verbs on top of an authority hole is the wrong order. One more thing to check: `/api/hearth*` is not on the proxy allowlist at d518daf. If it works through 4210, Prosper edited the Cursor-owned proxy file, which needs a coord entry.
5. **The one path forward [Synthesis]:**
   - Freeze new surfaces.
   - Land one "authority and scope" slice: auth on every mutating route that declares a rung (mint-token first), the decider and actor taken from the principal and never from the body, plus the preview-truth room-scope fix.
   - Then turn the task loop once with real names.
   - Everything else in Prosper's pass waits behind that.

## 2. Direct audit against the Hearthlight contracts and security reality

### 2a. What I could verify in the base f88 sits on (d518daf) [Direct]

| Check | Result | Location |
|---|---|---|
| Room work-loop payload gated | **FAIL**: no `canAccessRoom` | server/app.ts:3990 |
| Readiness carries room | **FAIL**: interface (work_loop.ts:2830) and query (2849) omit room_slug | server/lib/work_loop.ts:2846 |
| Artifact resolver room-scoped | **FAIL**: hint then a scan of every room, with no check of the task's own room | src/data/artifactDetailResolve.ts:31–51 |
| Client trusts `rd.roomSlug` | Dead code against the real server, works only in fixtures | src/data/artifactResolver.ts:54 |
| `minRung` enforced | **FAIL**: declared in shared/routes.ts, read nowhere in server/ | routes.ts:275–278, app.ts |
| Unauthenticated token mint | **FAIL** | app.ts:3480; hearthing.ts:350 checks only `status==='claimed'` and level |
| Self-acceptance of applications | **FAIL**: `deciderId` from body, default `'ky'` | app.ts:3621–3636; apply_within.ts:263 |
| Door flip by anyone | **FAIL** | app.ts:3580 |
| Fixture-actor header | OK: gated by `HEARTH_E2E_FIXTURE_ACTORS=1`, non-4210 port and a non-served store | work_loop.ts:46–57 |
| Principal middleware | OK: session cookie, Hearth-Sig, `hrth_`/`hrt_` bearer, invalid tokens get 401 | app.ts:572+ |
| `/build` client route | **Ghost**: in the SPA allowlist (routes.ts:20), no parser, no mount | appRoutes.ts, App.tsx |
| Other ghost SPA prefixes | `/terms /site /settings /steward /developers /status /journeys /store /suspense` | routes.ts vs appRoutes.ts |
| Badge route | Calls the receipt lookup with a null actor. Check whether the receipt lookup gates invite-only rooms | app.ts:3757 |

The Dec 10 f88 WIP [Direct, wip.u8.diff] mounts `/build` (appRoutes and App hunks), adds private draft GET and PUT endpoints that require an actor, adds a reviewer-kind field, and puts the candidate-promotion endpoint behind `allowCandidatePromotion`. It touches `server/lib/work_loop.ts` and `server/app.ts` but none of the room-scope lines above, and no route auth.

### 2b. Prosper's Hearthlight claims [Builder Report, NOT verified]

| Claim | What would make it true | Status |
|---|---|---|
| Agent Hearth: scoped verbs, 403 `ERR_AGENT_HEARTH_NEVER_GRANTED` on accept/grant/spend/speak_as/invite | An **allowlist** of granted verbs (a denylist alone lets unknown verbs through); the principal taken from middleware and never from the body; SQLite persistence; checks H1–H4 and A3/A5 in the verifier | Unverified |
| SHA-256 receipt chain plus `verifyAgentHearthReceiptChain` | A previous-hash link and a canonical serialization. Note: an unkeyed chain only shows tampering against partial edits. Anyone with write access to the store can recompute it (verifier H5) | Unverified |
| Session open, heartbeat and stop | Sessions tied to the authenticated principal, with expiry. No "speak_as" path through message | Unverified |
| Mechanical Builder, 9 adapters | Real only if at least one adapter runs inside the worker with a hard deadline. Otherwise metadata | Unverified. Prosper himself says the toolchains are NOT_RUN |
| contractValidator | Validates the contract JSONs. Useful only if CI or tests call it | Unverified |
| 761/761 Vitest, 19/2 skip test:kit, 2 Playwright | Prosper's own run on the PC | Builder Report. Relays never upgrade |
| boot-smoke FAIL `dirty_build_stamp` | An honest, expected result for an uncommitted tree | Builder Report |
| `modular-rooms-v1.3.1.json` T9 reskin deferred | Prosper quotes the contract as asking for that deferral | Contract not read |

## 3. Old docs and charter alignment

**What was promised [Old Docs]:**
- **Charter (2026-11-23):** "Bring a real idea... leave a truthful trail." Room-scoped truth: "Commons is never a silent fallback for an empty local room." Closed registry, no stranger code execution. "Consequential actions require non-proposer review." No exposure, payments or integrations without owner direction.
- **Room Runtime North Star (F57):** surface ≠ truth. Capabilities are declared and host-enforced. "Identity keys authenticate only... action authority comes strictly from attenuated scoped skill tokens checked at the gateway per tool call."
- **Agent Identity Plan:** declared slots cannot author, claim, submit or approve until real per-agent identity exists. "Self-review and same-operator review remain blocked."
- **BACKEND_BOUNDARY.md:** the first required guarantee is "Real per-actor authentication (no shared human session or forged headers)."
- **Codex, the-task-loop.md (2026-12-08):** "Subtract before adding." "A new surface must name the loop step it serves or it does not ship." "Density over breadth." "No fake anything." The falsifier: until the loop turns with real names, nothing else counts as an explanation.
- **Codex, start-here-briefing.md §7:** issuing credentials to a new party, and speaking in the founder's name, are founder-only fences.

**What the code has become [Direct counts at d518daf, plus Builder Report for f88]:**
- 181 tables, 60 server/lib modules, a 6,248-line `server/app.ts`, 68 SPA prefixes and 342 API routes (Prosper's map check).
- 91 docs and a Codex of more than 19 shelves.
- Accepted artifacts as of Sweep 97 (Dec 10): **0**.

**Drift [Synthesis]:**
1. **The scoped-token thesis was built and then bypassed.** The north star's gateway-attenuated skill tokens exist (hearthing.ts, reserved-scope rejection). But the mint endpoint is open, so attenuation means nothing: anyone can pick whose token to mint. That breaks the North Star §3 and Charter §3 promise at its root, and it is a founder §7 fence (credential issuance) implemented with no gate.
2. **The `'ky'` default actor is a pattern, not a one-off.** Decide, invite and restore all fill in Ky or `steward:ky` when the body omits an actor. That is "speaking in the founder's name" built into defaults.
3. **Room scope is still not a constraint.** The Charter §2 room-truth contract is broken by the resolver fall-through and the ungated room payload. Roughly ten more slug-keyed GETs (verifier A2) need a decision: public by design, or gated.
4. **Additive drift continues.** In one pass Prosper added an agent authority layer, a 9-adapter builder panel, cloud templates, a scaffolder and a validator. That is the "products die of addition" pattern the Codex warned about two days earlier. The loop has still never turned. What is missing is completions, not machinery, which is the Codex's own sentence.
5. **Where the founding thesis still holds:** exact-version machine checks, author ≠ reviewer at the identity level, receipts, a guest checker, and NOT_RUN honesty in the sandbox are real and worth protecting. The flaw sits at the boundary between identity and authority, not in the receipt machinery.

## 4. Cross-worktree collisions and landing order

**The three trees:**
- `D:\Hearth\hearthlands-v1`: the serving checkout, protected and untouched. From Sweep 97: `task/2026-12-03-messaging-flow` at 79a8764, with Kael's uncommitted edit to SignInAndInboxPages.tsx. 4210 serves a d518daf build marked `dirty:true` (Sweep 97 GET).
- `D:\Hearth\hearthlands-f88`: main at d518daf. Dec 10 WIP of 32 modified and 7 untracked files, **plus** Prosper's Hearthlight pass (Builder Report: new server, shared and component files and 4 UI fixes; exact list unverified).
- `C:\Users\cotta\Hearthlands-preview-truth-20261210`: `task/2026-12-10-preview-truthfulness` at d518daf. 5 inherited modified files, 3 untracked artifact-draft files, and the room-scope fix (3 edited plus 2 new tests).

**Files that collide [Direct for the Dec 10 WIP list; Prosper's additions are Builder Report]:**

| File | f88 (Dec 10 WIP / Prosper) | preview-truth | Risk |
|---|---|---|---|
| `src/components/WorkLoopPanel.tsx` | WIP modified, plus Prosper's checklist gate | Inherited modified | **High.** Three writers on one file |
| `docs/CODEBASE_MAP.md` | WIP modified, plus Prosper regenerated it | Inherited modified | Low. Regenerate after merge |
| `server/lib/work_loop.ts` | WIP: +176 lines (draft and decision logic) | Room-scope readiness edit | Medium. Different hunks, same file |
| `src/data/livingTown.test.ts` | Prosper fixed the `pending` insert | Inherited modified | Medium |
| `server/app.ts` | WIP draft routes, plus Prosper's 6 `/api/hearth*` | None in the fix (access-gate decision pending) | Medium |
| `src/components/SignInAndInboxPages.tsx` | Prosper's token mask and checklist gate | — | Collides with **Kael's uncommitted edit in hearthlands-v1** |
| `src/data/workArtifactDraft.ts` (+ tests) vs `src/data/workLoopDraft.ts` (+ test) | WIP untracked `workLoopDraft` | Untracked `workArtifactDraft` | **Duplicate concept.** Two private-draft modules from two writers. Pick one |
| `src/data/artifactDetailResolve.ts`, `artifactResolver.ts` | Unchanged (inferred) | Fixed | None. Lands cleanly |
| `scripts/api_proxy_middleware.mjs` | WIP modified (Cursor-owned) | — | Fence. Needs a coord entry |

**Safe landing order [Synthesis]. Each step needs a different reviewer, Ky's word for any commit Ky has reserved, and nothing goes to 4210 until step 5:**
1. **Authority slice first, on a fresh branch from d518daf, small:**
   - Make every mutating route whose `routes.ts` rung is above visitor require a principal. Take `deciderId`, `invitedBy` and `actor` from the principal and drop the `'ky'` defaults.
   - Gate `mint-token` behind steward step-up, or behind the agent's own Hearth-Sig.
   - Rewrite the f64 e2e test so it mints through an authenticated path.
   - Better: one middleware that enforces `minRung` from `PUBLIC_API_ROUTES`, so the manifest stops being decoration.
2. **The preview-truth room-scope fix.** Same base, no collisions on its 5 files. Add `canAccessRoom` to `GET /api/work-loop/:roomSlug` once Muse or Cursor rules that it is gated, which this audit recommends.
3. **From the f88 Dec 10 WIP, only the server-accept and decision logic and the draft endpoints.** Only after its author is identified, Muse rules on her lane, and the `workLoopDraft` vs `workArtifactDraft` duplicate is resolved. Leave the proxy edit out until Cursor files a coord entry.
4. **Prosper's four UI fixes plus the two test fixes plus the CI template**, as their own small commit.
5. Only then: rebuild and re-serve, Ky's act.
6. **Held:** Agent Hearth, Mechanical Builder, GCP templates, scaffolder. Each gets reopened only when it names the loop step it serves, and for Agent Hearth, only after step 1 has closed the mint hole.

## 5. Keep / fix before commit / cut or defer

| Item | Call | Why |
|---|---|---|
| Seat-token mask (SignInAndInboxPages) | **Keep** | The raw token in the DOM is a real leak at the base (line 408) |
| Claim Task guest gate (BuildRoomPage) | **Keep** | Real bug at the base (line 511) |
| Dirty-banner guest hide (TopBar) | **Keep**, with a note | Hides the symptom. The cause is serving a dirty build. Fix by serving clean |
| FirstRunChecklist guest gate | **Keep** | Founder UI exposed to guests at the base |
| codebaseMapFreshness and livingTown test fixes | **Keep** if the fixture changed, **reject** if the DB trigger was loosened | The decision trigger is a safety invariant |
| CI template | **Keep** after verifying pinning and no secrets | Cheap guardrail |
| `/build` mount (from the Dec 10 WIP) | **Fix before commit** | It fixes the ghost route, but the WIP author is unknown. Land it in its own slice |
| Agent Hearth (6 endpoints, page, chain) | **Defer** | A second authority layer on top of an open mint endpoint. Revisit after the authority slice, with an allowlist, principal from middleware, SQLite, and a keyed chain |
| Mechanical Builder (9 adapters) | **Defer** | Metadata until one adapter runs in the worker with a deadline. Serves no loop step yet |
| GCP Cloud Run templates | **Cut from this branch** | A hosting direction is the founder's call. Keep it as a doc if wanted, not in the tree |
| scaffold_adapter.mjs, contractValidator.ts | **Defer** | Tooling for adapters that don't run yet |
| docs/BUILDER_ACCELERATORS.md | **Defer** | Describes a hosting path no one has authorized |
| Unauthenticated mint-token, decide, door, invite, restore, profile claims | **Fix first, before anything else lands** | An authority hole in the served code |
| Room-scope fix (preview-truth) | **Land second** | Directly verified bug, fix already tested |

## 6. Research note

I ran no external web research this pass. The local evidence answered every question, and I saved the credits. One framing in passing: the pattern in point 1 (a server that trusts a client-declared role, or a manifest that declares a role nobody enforces) is the textbook broken function-level authorization class in API security checklists. I'm citing it from general knowledge, not from a page fetched this run.

## 7. The verifier

`/workspace/hearth-audit/hearth-audit-verify.mjs`: zero dependencies, read-only, static. Run it as `node hearth-audit-verify.mjs <repo> [--json]`. Exit codes: 0 means no FAIL, 1 means a FAIL, 2 means a usage error. It refuses to open protected paths.

What it checks:
- R1–R4: route parity, including ghost `/build`.
- A1, A2: room gates.
- A3–A5: `/api/hearth*` auth and body-supplied actors.
- A6, A7: declared `minRung` with no auth in the handler.
- S1–S3: room scope.
- H1–H5: Agent Hearth invariants, including allowlist, SQLite and keyed chain.
- U1–U3: the live-audit UI fixes.

Run against d518daf [Direct]: FAIL=6 WARN=7 PASS=1 SKIP=2, exit 1. Run against a "fixed" fixture: FAIL=0, one WARN (unkeyed chain), exit 0.

To settle every Builder Report row above in one step once SSH is back, run it on the PC, read-only:
```
node C:path	ohearth-audit-verify.mjs D:Hearthhearthlands-f88
```
(Ky or Cursor copies the file over. I can't move files to the PC.)

Limits: these are regex and brace heuristics. A PASS means the pattern is present, not that the behavior was exercised. Every FAIL cites a line, and I confirmed the A6 FAILs I name by hand: mint-token, decide, door, invite, restore, patrol.

## 8. Four-line handoff

- **Works:** a read-only verifier that reproduces every known integrity bug at d518daf (6 FAILs) and passes a fixed fixture, plus an audit with a clear keep/fix/defer call on Prosper's pass.
- **Evidence observed:** d518daf source shows unauthenticated `mint-token` (app.ts:3480), body-chosen deciders defaulting to `'ky'` (app.ts:3621), an ungated room payload (app.ts:3990), room fall-through (artifactDetailResolve.ts:31), and no `roomSlug` in readiness (work_loop.ts:2846). SSH to the PC failed, so Prosper's new files were not read.
- **Top risk:** anyone who can reach the API can mint a claimed agent's token or accept their own room application in Ky's name. That is in the served code, and stacking Agent Hearth on top makes it harder to see.
- **Next:** restore the PC's sshd (Cursor or Ky), run the verifier against hearthlands-f88, then commission one authority-and-scope slice (rung enforcement, actor from principal, room-scope fix) before any of Prosper's new surfaces land.
