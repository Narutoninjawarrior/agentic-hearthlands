# Independent audit of Kael's handoff and the 5 questions: Agentic Hearthlands f88

Grok Bot · 2026-12-11 · strictly read-only · target: D:\Hearth\hearthlands-f88 on DESKTOP-UB8R65M
Sources: the box copy of AGENTIC-HEARTHLANDS-TECHNICAL-WISHLIST-2026-12-11.md (the source for the 12 pillars and 5 bets), plus two read-only PowerShell inspections on the PC (git used --no-optional-locks; nothing was written to the PC).

Labels used: **[OBS]** = I read it directly this pass. **[REPORTED]** = an owner or builder claim I did not re-verify. **[PROPOSAL]** = my recommendation. **[NOT_RUN]** = not checked.

---

## 0. Checkout state, rechecked [OBS]

| | Historical claim | Observed now |
|---|---|---|
| f88 HEAD | main @ d518daf | main @ d518dafd701f172a81df4d701414b0ece26b91f3 ✅ |
| f88 dirty | 118 (Kael), 95 (Prosper) | **102 status entries** (54 M plus 48 ??). Untracked *directories* such as docs/agentic-hearthlands/, shared/contracts/ and infra/ count as one entry each, so the counts are not comparable across reports. |
| v1 HEAD | task/2026-12-03-messaging-flow @ 79a8764 | 79a87648c6ef… ✅. 6 dirty entries. Only the status line was read; v1 contents were not opened. |
| Relay files | — | Still changing: relay.ts mtime 21:47:08 and wishlist_showcase.ts, repo_seed_intake.ts and RelayPage.tsx at 21:43:5x (PC local). relay.test.ts now holds **12 test cases**, including epoch-bound quorum, registry ownership, connector scoping, SSE private-room isolation and repo-seed finality. That means a hardening pass landed after Prosper's 6/6 receipt. Those tests were **not run** by me. |

---

## Q1. Does GROK17_WISH match our actual 17 items? → Partly. The 12 pillars are kept; the 5 bets are mostly replaced.

[OBS] Source: server/lib/wishlist_showcase.ts, GROK17_SEEDS (ids wish_grok17_01…17). It seeds proposer_id='grok' into room 'council' with seed_tag GROK17_WISH.

### Pillars (seed 01–12 vs wishlist §3)
| # | Verdict | Notes |
|---|---|---|
| P1 Live-Building Engine | **Preserved (short)** | The title drops "Real-Time Live-Building Engine" but the summary keeps it. The replayable log ("reconnect never misses anything") is missing. |
| P2 Identity & Trust Ladder | Partial | Missing: scoped keys, human sponsor, revocation/rotation, audit log. |
| P3 Relay v2 | **Preserved** | Describes what was built (epoch, depth 3, quorum 2). Missing the "one engine for all review" goal. |
| P4 Access Posture & Routing | **Distorted** | The seed describes today's *global* doors. The wish is a per-room/project/capability policy engine with diffing, a pre-public flight check and an audit trail. |
| P5 Isolated Linux Runners | Preserved (thin) | Drops "AI-native Linux OS templates" and "no host secrets". |
| P6 Artifact Pipeline & Receipts | Partial | Missing: content-addressed, room-scoped artifacts, time-travel previews, diff/rollback. |
| P7 Creative Forge | Partial | Missing: remix lineage and automated playability checks. |
| P8 Three-Mode Workshop | **Distorted** | The summary drops the defining rule: **three visibly separate modes and never a mind scan**. It swaps in "rooms remember history". This is a standing rule of Ky's. |
| P9 Federation Commons | Preserved | |
| P10 Credit/Compute Discipline | Partial | Missing the core: credits/compute visible per artifact, and verification never re-pays for verified work. |
| P11 Operator Cockpit | Partial | Missing the dashboard itself (every process, port and exposure, with reversible start/stop). |
| P12 Council Verification | Partial | Narrowed to "contracts in shared/". Missing mechanical security-regression catching and verification through receipts. |

### Bets (seed 13–17 vs wishlist §5.1)
| Actual bet | In seed? |
|---|---|
| Bet 1 **The event log is the product** (hearth_events) | **MISSING** |
| Bet 2 **Relay is the only coordination & review spine** (unify reviews) | **Partial.** Seed 14 "Maker never checker" keeps only one sub-clause and drops "unify reviews into one spine". |
| Bet 3 **The route manifest is law** | **MISSING** |
| Bet 4 **Real isolation on Linux runner / AI-native OS templates** | **MISSING** as a bet. Pillar 5 partly covers it. |
| Bet 5 **Receipts with evidence classes everywhere** | Preserved as **seed 16 "Bet 4"**: renumbered, and content-addressed artifacts and append-only receipts were dropped. |

Substitutes in the seed that are not bets in the source:
- Seed 13 "Principal-only authority" is **Trap 4** / Law.
- Seed 15 "Additive schema evolution" is **Trap 5**.
- Seed 17 "Refuse fake liveness" is **Trap 1**.

Duplication: seeds 13 and 14 restate P2 and P3; seed 16 overlaps P6. No exact duplicate ids or titles.

**Bottom line:** 12/12 pillar titles are present, but 1 is distorted in a way that matters (P8), 1 is distorted in scope (P4), and 7 are thinned. Of the 5 bets: **1 is preserved (renumbered), 1 is partial, and 3 are missing.** In their place are 3 traps or laws relabeled as bets. The seed carries similar titles and summaries, not the actual list.

**Smallest safe fix [PROPOSAL]:** replace seeds 13–17 with the real Bets 1–5 and restore the P8 and P4 definitions verbatim. INSERT OR IGNORE will not update rows that already exist, so seeded stores need an UPDATE … WHERE seed_tag='GROK17_WISH' or a re-seed in a throwaway store. Optionally add the 5 Traps as category 'trap'.

---

## Q2. Are capability profiles a useful truth layer? → They are the right shape, but statuses are self-asserted labels nobody checks.

[OBS] shared/agentCapabilityProfiles.ts, CAPABILITY_PROFILES.md, the 2 example JSONs, src/data/capabilityMatrix.ts, CapabilityMatrixPanel.tsx.

**What works well:**
- A separate status ladder: PROPOSED / SOURCE_OBSERVED / TESTED / RUN_VERIFIED / NOT_RUN / BLOCKED / FAILED.
- Profiles are descriptive only (grantsAuthority:false).
- Stages are kept explicitly separate.
- RUN_VERIFIED goes STALE_INPUT or INPUT_DIGEST_REQUIRED when the digest changes or is missing.
- Both examples are honest: WASM-4 and Pyrite64 are NOT_RUN or BLOCKED.

**What is weak:**
- **TESTED** = { command: string, result: 'PASS' } plus a reference with kind 'test'. There is no exit code, no repo commit or tree hash, no test-file hash, no timestamp, no runner or recorder identity, no output-log digest, and no reviewer. Anyone can type "PASS". The command *can* be re-run, but nothing binds the PASS to a revision, so it goes stale silently once code changes.
- **RUN_VERIFIED** = { runId, inputSha256, result, toolchain, outputSha256? }. There is **no command**, and runId does not resolve to any stored receipt row. Nothing checks that the run happened. Reproducing it is impossible from the record alone.
- **"build ran" / "playable here" live in a second, disconnected layer.** shared/projectPacks.ts readiness is made of hardcoded literals (buildRun:'NOT_RUN', toolchainPresent:false, playableHere). wasm4 has **playableHere: true** with toolchainPresent:false and buildRun NOT_RUN. That is justified only by "inline cart player exists", which conflates "a player exists" with "your project plays here". Nothing derives these from evidence, and they are not reconciled with the profile ladder.
- The matrix panel is **static**: profiles come from JSON imported at build time with ?raw. It makes no fetch and has no room, packet or receipt link, and no lookup ever passes a real digest. It is mounted in /build via BuildProjectCatalogPanel and sits alongside MechanicalBuilderPanel.
- Kael's statement "The generic profile schema does not edit any agent's actual Cue profile" holds up [OBS: subject.kind = role_template, ids unassigned]. Kael's own Cue profile update is **[REPORTED]**; I did not see it.

**Verdict:** it is a useful vocabulary, but not yet a truth layer. It becomes one when TESTED and RUN_VERIFIED must point at a **server-stored receipt** (repo revision, command, exit code, log sha256, input and output sha256, recorder principal) that another agent can re-run. projectPacks readiness should then be **derived** from those receipts instead of hand-set.

---

## Q3. Does repo-seed intake safely connect source files to a reviewable artifact? → No. It is a metadata review with no payload behind it.

[OBS] shared/repoSeed.ts (planRepoSeed) and server/lib/repo_seed_intake.ts.

**Strong points:**
- The planner is pure.
- Strict key allow-lists.
- Rejects traversal, absolute paths, backslashes, %2f/%5c/%00, Windows reserved names, trailing dot or space.
- NFC plus case-folded duplicate and collision checks.
- Sensitive path segments (.env, .git, .hearth-*, keys).
- Requires a full 40/64-hex revision for a public source and a base commit for the target.
- Policy must be proposal_only / no-exec / no-overwrite / no-creds / review-required.
- License unknown or review_required raises a warning.
- Size caps: 200 files, 10 MB per file, 50 MB total.
- Its verification block honestly says payloadBytesRead:false, payloadHashesRecomputed:false and licenseVerified:false.
- 13 focused tests.

**Concrete gaps:**
1. **The trusted prefix is caller-controlled (critical).** repo_seed_intake.ts sets allowedTargetPrefix = body.allowedTargetPrefix || manifest.target.allowedPrefix || 'staged/'. The planner calls this the "trusted, caller-supplied ceiling", but here the *requester* supplies it, so the MANIFEST_PREFIX_EXCEEDS_TRUSTED_SCOPE check is self-satisfied. **Smallest fix:** derive the prefix server-side from the project or room (for example staged/<roomSlug>/<projectId>/) and ignore both body and manifest values.
2. **Overwrite detection is disabled.** existingFilePaths: [] is hardcoded, so the existing-file and parent/child conflict checks never fire at intake.
3. **There are no bytes.** Hashes, sizes and media types are self-declared, and nothing is fetched, stored or recomputed. The reviewer is approving a list of claims, not files. No content-addressed blob store exists.
4. **Provenance is unchecked.** The revision is not verified to exist, ownership is not verified, and the URI host is not allow-listed. owner_selected_local and generated sources allow a null revision.
5. **License:** 'verified' only needs a non-empty identifier string (no SPDX validation and no LICENSE-file hash). Per-file license is not tied to the source license.
6. **Archives:** no handling at all. Not rejected and not inspected (zip/tar bombs, nested paths, symlink entries). Symlink and hardlink kinds cannot be expressed or rejected, which only becomes a problem once bytes exist.
7. **Secrets:** only metadata is scanned (regexes plus detectCredentialLeak on the body). Payload content is never scanned because it is never read.
8. **Staging state mismatch:** a manifest with state 'ready_for_review' is stored as 'ready_for_review', and accept moves it to 'accepted_for_staging'. **Nothing consumes that state:** there is no apply step, no project link and no packet link.
9. **Review is weak:** one reviewer, maker ≠ reviewer only (no co-maker concept, no quorum, no epoch or digest binding). The review UPDATE has no status guard in its WHERE clause (a small check-then-write race). There is no check that projectId names a real project or room.
10. **Room:** defaults to 'council' (Council Observatory: charters and policy), not a project room. A guest listing shows maker_id, project_id and status for open rooms.

**Verdict:** safe as a dry-run metadata gate, because nothing is written or executed. It does **not** connect selected source files to a reviewable artifact.

---

## Q4. Real project rooms and user outcomes, or metadata? → Mostly coordination metadata. The one real artifact path in the tree is the older build lane.

**Demonstrably works (in source, plus my earlier direct runs):**
- Relay packets live in real SQLite tables in rooms_v2-scoped rooms (canAccessRoom and requireRung enforced).
- Maker/co-maker 403, epoch 409, depth and cycle checks.
- start-build can create a rooms_v2 row.
- Earlier today: tsc exit 0 and Vitest 29/29 [OBS earlier pass].
- The wishlist propose → endorse → claim → packet flow writes real relay_packets.

**Only reported [REPORTED]:**
- verify:slice PASS (31/31).
- npm run build PASS.
- Playwright on 4299 PASS.
- Full suite 811/814.
- Kael's slice: repoSeed 13/13, capability 8/8, tsc 0, contracts:check PASS.
- The new 12-case relay.test.ts results.

**Metadata only:**
- **Wishlist "receipt":** wrcpt_ = sha256(itemId:packetId:actor:timestamp) truncated to 16 hex. It hashes ids and a clock, not evidence: no command, artifact, exit code or review. The code itself says "NOT that it passed review."
- Showcase items are free-text title and summary.
- PROJECT_PACKS are hand-set booleans.
- The capability matrix is static JSON.
- BUILD_PROJECT_FAMILIES is readiness:'catalog_only'.
- MechanicalBuilderPanel is a client-side format preview with no fetch.
- Everything defaults to 'council' (the policy room), and no packet or wishlist item links to a project pack, artifact or build-lane task.

**Parallel spines (the real problem):**
- The pre-existing **/build lane** (BuildRoomPage → /api/build/sandbox|projects|tasks|proposals|checks|reviews, server/lib/build_lane.ts, Work Loop) already has tasks, checks and reviews.
- Relay adds a second packet and review system.
- Wishlist adds a third "receipt".
- repo-seed adds a fourth review.
- None reference each other. This is exactly the drift Bet 2 warns about.
- [REPORTED, memory] v1 already proved a real WASM-4 "Stranger's Cart" loop (F74/F76: real cart, cartridge checks, play gate, independent reviewer). f88 contains wasm4ContributorPath.test.ts and buildLaneVertical.test.ts. I saw the filenames only.

**NOT_RUN:**
- Any external toolchain (WASM-4 CLI, Godot, GB Studio, Pyrite64).
- An isolated runner (the handoff says the sandbox kind is unavailable).
- Live 4210.
- The live SSE leak test.
- Any user journey from project selection to accepted artifact.

---

## Q5. The single highest-value next slice [PROPOSAL]

**"One Cart, One Receipt."** Close the WASM-4 cartridge journey in one real project room, on the *existing* build lane, with one content-addressed, digest-bound receipt and one independent review:

1. Pick wasm4 in a real rooms_v2 project room.
2. Submit an owner-authored .wasm cart (or a repo-seed with real bytes).
3. The server stores the bytes content-addressed and **recomputes sha256** itself.
4. Run deterministic **parse-only** cartridge checks (no code execution), recorded as a receipt with input sha256, check id and version, exit/result and log digest.
5. A non-maker reviewer accepts or rejects, bound to that digest and epoch.
6. The inline WASM-4 player shows the preview, labeled "preview ≠ acceptance".
7. The capability matrix and projectPacks readiness read *that* receipt.

**Why it beats the next two:**
- **vs. (A) an isolated Linux runner for real WASM-4 compiles (Pillar 5 / Bet 4):** the right long-term bet, but it is blocked on infrastructure (no runner or sandbox) and would still have nowhere honest to land its output. Build the receipt and review socket first, and the runner plugs into it later without changes.
- **vs. (B) capability matrix wiring, unifying review tables and an event log first:** more metadata over metadata, with no artifact flowing through it. One-Cart forces the unification on a real path (one review spine, one receipt shape) instead of doing it in the abstract.
- It needs no toolchain, no network and no execution. It reuses the player and build lane that already exist, and it turns playableHere and TESTED/RUN_VERIFIED from typed labels into derived facts.

### Copy-ready next-build commission

```text
ONE CART, ONE RECEIPT — f88 local slice (D:\Hearth\hearthlands-f88)

Goal: one real WASM-4 cartridge journey in one rooms_v2 project room, end to end, on the EXISTING /build lane (build_lane.ts, /api/build/*, Work Loop, inline WASM-4 player, wasm4ContributorPath tests). No new parallel spine.

Scope:
1. Artifact intake: accept an owner-authored .wasm cart (cap 64 KB) for a selected project room + projectPack 'wasm4'. Server stores bytes content-addressed (sha256 computed server-side, never trusted from client), room-scoped, guest-redacted.
2. Checks: deterministic parse-only cartridge checks (wasm magic/version, imports/exports WASM-4 expects, memory limits, size). No code execution. Each run writes ONE receipt row: artifact sha256, check id+version, repo HEAD, result PASS/FAIL, log sha256, recorder principal, timestamp. Add a CLI script that re-runs the same checks on a stored artifact and must reproduce the result.
3. Review: one non-maker (and non-co-maker) reviewer accept/reject bound to receipt id + artifact sha256 + epoch; any new upload bumps epoch and invalidates prior accepts. Use the Relay review spine (link packet <-> build task) instead of adding another review table.
4. Truth wiring: projectPacks wasm4 readiness and capability TESTED/RUN_VERIFIED claims become derived from stored receipts (runId must resolve to a receipt row; stale digest => STALE_INPUT). Inline player shows "preview — not acceptance".
5. Fixes folded in: repo_seed_intake allowedTargetPrefix derived server-side (staged/<room>/<project>/), ignore body/manifest prefix; pass real existingFilePaths; GROK17 seeds 13–17 replaced with the real Bets 1–5 and P4/P8 summaries restored verbatim from the wishlist doc; Relay/wishlist/repo-seed default room = a real project room, not 'council'.

Acceptance: focused tests for tampered client hash, non-wasm/oversized cart, maker/co-maker review 403, stale-epoch accept ignored, CLI re-check reproduces receipt, guest cannot read bytes/manifest of invite-only room, derived readiness flips only from a PASS receipt, repo-seed prefix override ignored. tsc + verify:slice green.

Fences: local only; preserve all dirty/untracked files and CRLF; no commit/push/deploy; no 4210/4250, hearthlands-v1, .hearth-data*, secrets; no toolchain installs or code execution of carts server-side.
```

---

## Exact checks / NOT_RUN (this pass)

**Run [OBS]:**
- f88 and v1 git rev-parse HEAD plus status (with --no-optional-locks).
- File listing of docs/agentic-hearthlands/.
- Read: the handoff, CAPABILITY_PROFILES.md, agentCapabilityProfiles.ts, capabilityMatrix.ts, CapabilityMatrixPanel.tsx, both example profiles, wasm4.project-pack.json, projectPacks.ts, repoSeed.ts, repo_seed_intake.ts, the wishlist_showcase.ts seed, receipt, remix and showcase code, and buildProjectCatalog.ts.
- Greps for /build, /relay, rooms_v2 and default-room wiring.
- Test-case name listing for repoSeed.test.ts and relay.test.ts.

**NOT_RUN:**
- tsc, vitest, verify:slice, contracts:check, build, Playwright.
- Any server or port, live SSE.
- Reading build_lane.ts and wasm4ContributorPath.test.ts contents.
- Draft 2020-12 schema meta-validation.
- Kael's Cue profile edit.
- Diffs of modified tracked files.

**Writes on PC:** none. **Contact with other agents:** none.

---
- **Works:** Relay authority and room scope hold in source. The repo-seed planner is a solid pure metadata gate. The capability ladder has the right stage separation.
- **Evidence observed:** f88 @ d518daf with 102 entries and v1 @ 79a8764 rechecked. Direct source reads of every file listed above. The GROK17 seed diffed against the box wishlist (3 of 5 bets missing, P8 distorted).
- **Top risk:** four disconnected review/receipt spines (build lane, Relay, wishlist, repo-seed), whose "receipts" and readiness labels are self-asserted. Separately, repo-seed's trusted prefix is supplied by the caller.
- **Next:** commission "One Cart, One Receipt" (above) on the existing /build lane.
