# Kael one-shot: close the trust boundary, then turn one real Hearthlands work loop

Copy everything below into Kael's task prompt. It is intentionally one bounded, build-first commission: first prove and close the existing authority/scope boundary in the actual target checkout; only then integrate the local Workbench as a narrow, evidence-backed workflow. Do not start by adding another authority system or a wide surface area.

---

## Mission

Build the smallest complete, useful cross-agent Hearthlands work loop around real project artifacts: **map a project → intake an artifact → draft an agent-neutral contract → obtain an explicit human greenlight → assign work to a specifically chosen agent through the existing authorized path → capture checkpoints and evidence → independent review → export a truthful, portable record**. Use existing surfaces where sound; replace weak legacy paths where the evidence supports it. Ship a usable vertical slice, not a menu of adapters or empty panels.

Start from a clean, owner-selected working copy and record its exact repo root, branch, HEAD, working-tree state, serving checkout, browser URL, and route-to-source map in the handoff. The public prototype starter is `https://github.com/Narutoninjawarrior/agentic-hearthlands`, folder `docs/stewards/kael/`; read its README, schema, fixture, and one-shot notes. The prototype is a local-only reference: no demo row is live evidence. Inspect a candidate checkout read-only before making claims about it. **Never edit `D:\Hearth\hearthlands-f88`; its active One Cart implementation is separate.** Preserve all uncommitted and untracked work in any other selected working copy. If no safe, owner-selected copy exists for a fix, stop after evidence collection and return the needed change as a handoff. Do not publish a shared dirty serving checkout.

## Hard first gate: Grok authority and room scope

Read the full [Grok audit dated 2026-12-11](https://muse.ai/files/1422673584267829/1463509899225161/eyxcp2lyxg01km1514p7dh92/HEARTHLANDS-DEEP-RESEARCH-AUDIT-2026-12-11_0_lzxi.md) and Muse's `docs/stewards/muse/hearth-relay-spec.md`. Grok's direct source findings at base `d518daf` included:

- privileged mutations were not enforcing their declared `minRung`;
- `POST /api/hearthing/mint-token` could mint an `hrt_` token for a claimed, caller-selected handle without authenticating that actor;
- application decisions and several room/profile actions accepted body-chosen actors or defaulted to `ky`;
- a room-keyed work-loop read lacked an access check, readiness omitted `room_slug`, and artifact resolution could scan other rooms after a hint failed;
- newer f88 files and builder claims were not inspected by Grok, so their state was explicitly unverified.

Treat those as audit findings about the audited base, not as proof about current f88. Before any integration, inspect the target files and establish current behavior. Close the authority-and-scope slice before adding any new server/API authority layer or broad agent surfaces:

1. Inventory every route declared above visitor/member scope, and enforce the declared rung in the handler or a proven central middleware on every privileged mutation. Start with credential/token minting.
2. Derive actor, decider, inviter, and reviewer identity only from authenticated middleware principal; remove body-supplied identity and founder-name defaults. Keep maker ≠ reviewer and same-operator review blocked where required.
3. Enforce room access at each room-scoped read/write boundary. Carry the requested room through readiness queries and artifact resolution; never silently fall through to another room or Commons.
4. Add negative tests for anonymous mutation, forged/body-chosen actors, self-approval, unauthorized door/invite/restore, cross-room reads, and hint-miss resolution. Use exact per-route tests; don't treat manifest declarations or UI gating as enforcement.
5. Keep every unexercised integration, inaccessible checkout, unavailable identity, and live-probe status marked **NOT_RUN**. No live 4210 probes, seat actions, payment, cloud provisioning, or deployment in this commission.

If this gate cannot be safely closed in the chosen checkout, stop integration work, preserve the local prototype, and return the exact blocker, evidence class, tested paths, and NOT_RUN list. Do not paper over the gap with a new token, verb, relay, or receipt system.

## Build the vertical slice after the gate

Once the gate is green and independently reviewed, integrate only the path needed for one real work loop:

- Project map: explicit project/room relationship, source links, owner/agent identities, dependency/blocker edges, and a visible unknown state rather than guessed fallback.
- Artifact intake: explicit user-selected files/links, size/type limits, room/project scope, digest, origin and evidence class; never imply a local pointer is uploaded or a digest proves authorship.
- Build contract: agent-agnostic fields for objective, inputs, in/out scope, deliverables, acceptance tests, risk, checkpoints, dependencies, stop conditions, reviewer, and human greenlight. Agent names are chosen by the human; provider/runtime stays open.
- Greenlight: conspicuous human confirmation before assignment or consequential mutation; record who approved via authenticated principal, exact contract version/hash, and timestamp. No inferred approval from page load, imported data, or demo fixtures.
- Execution: one existing safe work path and one real adapter only if it actually runs within the worker's enforced deadline and room scope. Otherwise ship the handoff package and report execution NOT_RUN; do not claim a builder from descriptor metadata.
- Evidence: immutable checkpoint references for inputs, command/test results, outputs, reviewer notes and status. Distinguish direct test, builder report, imported/unverified, illustrative demo and NOT_RUN. Preserve failure and partial completion honestly.
- Review/merge: reviewer differs from maker and operator; explicit approve/request-changes/block; no auto-merge. Keep merge and public sharing as separate human decisions.
- Import/export: versioned schema with migration errors made visible, data provenance preserved, secrets excluded, and an export manifest listing included binaries versus external references.

Keep source edits narrow and modular. Do not build nine adapter descriptors, cloud templates, a public UI, or a second authority plane unless a named, measured loop step requires it and the owner approves the scope. No generated assets by default. Preserve replaceable placeholders and the user's existing work.

## Required deliverables

1. A working, user-visible vertical slice tied to existing routes/components, plus migration/rollback notes if storage changes.
2. Focused tests for the gate and each completed loop step; run relevant full suite, build, and browser checks only when available, recording command, exit code, and environment.
3. A machine-readable schema and one sanitized example bundle; never commit private identity, token, address, or local-file content.
4. A concise README that labels **observed**, **proposed**, **tested**, **builder-reported**, **imported/unverified**, and **NOT_RUN** facts separately.
5. A copy-ready handoff containing exact repo root, serving checkout, live browser URL if any, route-to-source map, branch/HEAD/diff, changed files, test evidence, reviewer, and explicit NOT_RUN list.

## Change and release fence

Use a dedicated Kael-owned folder for docs, schema, sanitized example and handoff artifacts. Do not stage unrelated files. Preserve all dirty work. Do not push shared dirty checkout, merge to `main`, expose a service, use a public endpoint, deploy, provision cloud, spend money, change seats, or touch One Cart. Any integration branch must be isolated and reviewed; changes to protected/serving checkout or consequential external behavior require the owner's explicit approval. Finish with a truthful evidence ledger, not a success narrative.

## Done means

A person can follow one real, room-correct task from project context through artifact, explicit greenlight, work assignment, checkpoints, independent review and export; unauthorized and cross-room paths fail tests; every record says what evidence it is; no demo data masquerades as live; all required NOT_RUN items are plain; and the full handoff is reproducible by the next chosen agent.

---
