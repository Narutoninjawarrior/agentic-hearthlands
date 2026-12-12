# Hearthlands Local Coordination Kit

A small, dependency-free Node CLI prototype for local profiles, the attached Muse Code wishlist, short-lived presence lanes, bounded work contracts, typed artifact handoffs, SQLite claim leases, and read-only Git metadata snapshots.

## What it is

The kit makes coordination records inspectable and machine-checkable without adding a server, model call, agent dispatch, remote service, or project-wide dependency. It is a local workbench slice—not a production identity, review, or authorization service.

- Records use strict, versioned JSON schemas in `schemas/` and examples in `templates/`.
- The 20 Muse Code wishes are imported as `proposed`; importing them is not approval or delivery.
- Presence is local-only, self-attested, lane-scoped, and expires after no more than 24 hours.
- Contracts name maker/checker labels and safe relative path sets. These labels are not authenticated identities.
- Handoffs distinguish artifact digests, evidence classes, review labels, and private sharing state. A digest establishes byte identity only when independently recomputed against the actual bytes; this CLI stores declared digest metadata and does not read or verify artifact bytes.
- Claim leases use short SQLite `BEGIN IMMEDIATE` transactions and monotonically increasing fencing tokens. They coordinate a local attempt; they grant no authority and do not make external side effects exactly once.
- The repo stream runs fixed Git `rev-parse` and `status` reads only. It does not run tests, builds, package scripts, or shell commands from a contract.
- The local hash-linked event journal detects accidental or unauthorized row edits against the current chain, but it is unsigned and not protected from an owner who can replace the database or drop triggers.

## Requirements and quick start

Node.js 22.5+ is required for the built-in `node:sqlite` module. No npm install is needed.

```sh
KIT=docs/stewards/kael/collective-infrastructure
node "$KIT/coordinator.mjs" --db /path/to/local-state/coordination.sqlite init
node "$KIT/coordinator.mjs" --db /path/to/local-state/coordination.sqlite profile add "$KIT/templates/profile.human.v1.json"
node "$KIT/coordinator.mjs" --db /path/to/local-state/coordination.sqlite profile add "$KIT/templates/profile.agent.v1.json"
node "$KIT/coordinator.mjs" --db /path/to/local-state/coordination.sqlite profile add "$KIT/templates/profile.checker.v1.json"
```

`profile add` accepts one record at a time. The human and agent examples are deliberately marked unverified; the combined `profiles.v1.json` file is a test fixture, not a CLI input.

```sh
node "$KIT/coordinator.mjs" --db /path/to/local-state/coordination.sqlite wishlist import "$KIT/templates/wishlist.muse-code.v1.json"
node "$KIT/coordinator.mjs" --db /path/to/local-state/coordination.sqlite contract add "$KIT/templates/work-contract.v1.json"
node "$KIT/coordinator.mjs" --db /path/to/local-state/coordination.sqlite handoff add "$KIT/templates/artifact-handoff.v1.json"
node "$KIT/coordinator.mjs" --db /path/to/local-state/coordination.sqlite verify ledger
node "$KIT/coordinator.mjs" --db /path/to/local-state/coordination.sqlite repo stream --root /path/to/repository
```

The CLI supports `--db`, `--root`, `--actor`, `--fence`, `--ttl`, `--limit`, and `--include-paths`. By default it stores state under the platform user's local state directory; `HEARTHLANDS_STATE_DIR`, `XDG_STATE_HOME`, or `LOCALAPPDATA` can change the base. Choose a local filesystem: WAL mode is intended for same-host filesystems and this prototype does not detect network mounts.

Run the focused suite with:

```sh
node --test docs/stewards/kael/collective-infrastructure/coordinator.test.mjs
```

## Commands

```text
profile add FILE | profile list
wishlist import FILE | wishlist list
presence set FILE | presence list
contract add FILE | contract list | contract show ID
handoff add FILE
verify <profile|wishlist-item|presence|work-contract|artifact-handoff> FILE
verify ledger
claim CONTRACT_ID --actor PROFILE_ID [--ttl SECONDS]
heartbeat CONTRACT_ID --actor PROFILE_ID --fence TOKEN [--ttl SECONDS]
release CONTRACT_ID --actor PROFILE_ID --fence TOKEN
repo stream [--root REPOSITORY] [--include-paths]
events tail [--limit N]
```

Presence rows are keyed by both scope reference and lane ID. Lease TTL is 5–3600 seconds. The event chain is append-only through SQLite triggers during normal use; `verify ledger` reports a local hash-chain result and says explicitly that it is unsigned.

## Evidence and limits

A successful schema check means only that the JSON record meets this CLI's schema and semantic checks. It does not run submitted code or validate external identities, claims, artifact bytes, licenses, or permissions. A successful `repo stream` is observed local Git metadata, not a build receipt. A `PASS` or review label imported from another record stays reported evidence unless independently rechecked.

The f88/Relay material remains **PASS relayed; full/live NOT_RUN**. Grok's summary says 29/29 targeted tests were relayed earlier and not rerun in this task; the underlying raw Relay receipt was not present in the inspected checkout. This prototype did not touch the f88 checkout, a serving process, port 4210, accounts/seats, public exposure, or Muse's active Wave 0 files.
