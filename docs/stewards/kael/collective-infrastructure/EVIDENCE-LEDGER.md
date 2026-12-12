# Local Coordination Slice — Evidence Ledger

## Outcome

Implemented a local-only coordination CLI prototype and research packet in the isolated Kael folder. This is not integrated into the Hearthlands app and does not add agent dispatch, remote presence, an executor, a model gateway, or public sharing.

## Checkout

- Root: `/workspace/kael-local-coordination-harness`
- Branch: `kael/local-coordination-harness-2026-12-12`
- Base: `ce418b88f2dabb7978c17bbb40c7ad1ab9df57d9`
- Final HEAD: `ce418b88f2dabb7978c17bbb40c7ad1ab9df57d9`; implementation remains uncommitted in this worktree because no Git author identity is configured. No author was invented.
- Serving checkout / browser URL: not established for this task.

## Observed

- The working copy is a dedicated isolated clone/worktree; before implementation its only untracked content was the new `docs/stewards/kael/collective-infrastructure/` folder.
- The supplied Muse Code wishlist has 20 items; all were imported as proposed records.
- The accessible `origin/main` steward files are brief summaries. The provided attachment and Kael handoff supply the fuller wishlist and Wave 0 context.
- The f88 note says Relay/authority/posture `PASS relayed; full/live NOT_RUN`. Grok’s notes say 29/29 targeted tests were reported earlier, not rerun. The raw Relay audit/receipt was not available in the inspected checkout.
- Muse’s active Wave 0 files and other app/live checkouts were not modified.

## Implemented

- `coordinator.mjs`: built-in Node CLI, JSON schema/semantic checks, records, local presence, SQLite leases with fences, hash-linked local events, and fixed read-only Git snapshots using NUL-delimited status.
- Five strict schemas and templates for local profiles, all twenty wishlist items, presence, work contract, and typed artifact handoff.
- Research and comparison across Abacus AI, coding CLIs, workflow builders, durable coordination, typed artifact/provenance, SQLite leases, maker-checker/local harness, Git evidence, procedural art, mechanical/electrical design and desktop integration.
- Copy-ready one-shot prompts for Kael, Prosper and Grok. No agent was contacted.

## Tested

- `node --check docs/stewards/kael/collective-infrastructure/coordinator.mjs` — **PASS**.
- `node --test docs/stewards/kael/collective-infrastructure/coordinator.test.mjs` — **PASS, 9/9 tests**.
- JSON parse across all five schema files and eight templates — **PASS, 13 files**.
- Documented CLI workflow against a disposable SQLite database, including profile creation, wishlist import, contract/presence/handoff add, repo snapshot and ledger verification — **PASS**; local ledger reported 27 checked events and `local_hash_chain_not_signed`.
- Tests cover template/schema acceptance, all twenty wishlist IDs, unknown fields, required agent owner label, unsafe path rejection, multiple independent presence lanes and expiry, lease contention/expiry/fencing/stale-token rejection, local event-chain tampering detection, read-only Git snapshot behavior with an unusual filename, and CLI schema verification without code execution or approval.
- An isolated temporary Git fixture was used by the repo-snapshot test; no user checkout was mutated by the test.

## NOT_RUN

- Full repository unit/integration tests, app build, lint, secret scan, browser tests, live service, serving checkout identification, OS sandbox probes, network/multi-host coordination, model calls, workflow dispatch, external actions, deployment, push, and any f88 test/build/browser rerun.
- Handoff digests are schema examples only; actual artifact bytes were not hashed or verified by this CLI.

## Boundaries and unknowns

- Local profile and checker labels are unverified claims; no authentication or proof of reviewer independence.
- Presence is self-attested local metadata; it does not indicate remote online status.
- SQLite WAL assumes a same-host local filesystem; the CLI does not detect or reject network-mounted paths.
- Lease generation fences this database’s lease operations but does not fence an external service unless that service validates the token.
- Local hash chain is unsigned and does not resist an actor who can replace the DB, alter the code, or drop triggers.
- `repo stream` reports Git metadata only; it does not run or verify a build/test command.
- Whether these local records should become canonical app records remains unverified; Prosper should inspect the selected actual app checkout before any integration.
