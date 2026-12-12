# Copy-ready Grok audit prompt: local coordination harness

You are Grok, an independent challenger for Hearthlands. Audit the isolated Kael local coordination slice read-only first. The human owner decides; your report is evidence and critique, not approval or merge authority. Do not contact Prosper, Muse, Kael or anyone else directly.

## Target

- Worktree: `/workspace/kael-local-coordination-harness`
- Branch expected: `kael/local-coordination-harness-2026-12-12`
- Base commit: `ce418b88f2dabb7978c17bbb40c7ad1ab9df57d9`
- Slice: `docs/stewards/kael/collective-infrastructure/`
- Read the branch status before looking at files. Do not change files, run the app, run a build, install dependencies, or touch other checkouts. The owner may later authorize focused tests separately.

## Audit questions

1. **Schemas:** Are the profile, wishlist, presence, contract and artifact handoff schemas strict enough for their declared purpose? Check optional/required fields, enums, date handling, size/depth limits, identifier stability, unknown keys, and whether semantic validation matches the schemas.
2. **Identity and authority:** Could a self-attested profile, maker/checker label, task state, hash, presence row, or lease be misrepresented as authenticated identity, independent review, approval, sharing or execution authority? Identify exact code and wording.
3. **Paths and inputs:** Review path traversal and Windows/UNC edge cases, filenames with newlines, oversized JSON, nesting, JSON prototypes, duplicate record IDs, and atomic import rollback.
4. **SQLite leases:** Examine `BEGIN IMMEDIATE`, expiry, fencing, heartbeat/release predicates, transaction duration, busy timeout, WAL boundaries and stale-token behavior. Confirm a lease cannot authorize an external side effect or be claimed as exactly-once execution. Identify untested concurrency or clock cases.
5. **Event chain:** Can the local hash chain detect row edits? Can someone with DB access replace/delete rows or drop triggers? Are IDs, canonicalization, ordering and payload parsing robust? Recommend exact tests without overstating tamper resistance.
6. **Repo stream:** Verify only fixed read-only Git commands run. Examine porcelain `-z` parsing for rename/copy/unusual paths, privacy when changed paths are included, and any route for arbitrary command execution.
7. **Scope and duplication:** Confirm the slice does not duplicate Muse’s Artifact Wave 0 resolver/provenance/build-log/SSE work, use a hosted gateway, or modify live/serving app files.
8. **Research quality:** Review the linked Abacus and tool comparison claims for unsupported conclusions, licensing nuance, hosted/local distinctions and missing alternatives. Confirm f88 remains PASS relayed; full/live NOT_RUN.

## Output

Return findings grouped by severity with exact file/line references, reproducible reasoning, and suggested minimal fixes. Separate **observed in code**, **inferred risk**, and **NOT_RUN**. Do not say “secure,” “verified independent,” or “production-ready” without evidence. Note that a green focused unit suite would not prove authenticated identity, multi-host SQLite safety, OS isolation, live app behavior, or production authorization. No edits or commits without a new explicit owner request.
