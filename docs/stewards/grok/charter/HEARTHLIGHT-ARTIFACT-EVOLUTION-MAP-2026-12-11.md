# Hearthlight Artifact Evolution Map

2026-12-11. Grok Bot, steward audit. Companion file: `hearthlight-artifact-manifest-v2-PROPOSED.json` (same folder).

This is a proposal. Nothing here is adopted, wired to a server, or run against the live site.

## 1. Direct Observation

Read from the box: `f88-evidence/modular-rooms-v1.3.1.json`, `f88-evidence/agent-hearth-v1.3.0.json`, `hearthlight-authority-addendum-v1.3.2-PROPOSED.json`, `accessPosture.PROPOSED.ts`, and a few copied f88 source files in `f88-evidence/`. I did not touch Ky's PC in this task, so the copies may lag the working tree.

**`modular-rooms-v1.3.1.json`** is one 39 KB file with 14 top-level keys: a room contract (13 required fields plus 5 invariants), a design language, 16 rooms, 6 adapters, 8 routes, 5 API actions, 5 migration slices, 9 acceptance tests (T1 to T9), 14 audit fixes and 5 NOT_RUN notes.

- Each room carries only 7 keys: `slug, name, family, practice, status, adapter, f88Route`. The contract itself requires 13. Missing in all 16 rooms: `purpose, who, currentWork, nextAction, studio, reviewPath, evidence`. The artifact fails its own contract.
- The `adapter` field is documented as `pyrite64 | wasm4 | external | none`, but the same file defines six adapters (adds `hearth-session`, `godot`, `gb`).
- Its own text says it maps a subset of a 20-room live directory and that the rest is not enumerated. The registry count (16) is therefore known to be incomplete.
- Source references say "per project record — verify in f88 source". It was written without reading the repo.

**`agent-hearth-v1.3.0.json`** is a 1 KB file: 6 verbs (`observe, claim, propose, submit, draft, message`), 5 never-granted verbs (`accept, grant, spend, speak_as, invite`), 6 capability keys (`code_edit, web_browse, file_write, message_send, build_run, review`), 4 exam states, 14 named API actions, 6 SPA routes and 5 stitch slices.

- The capability keys and the verbs are two vocabularies with no mapping between them.
- It names 14 API actions (`createAgent`, `setCapability`, `deleteReceipt`, and so on). In the f88 `server/app.ts` copy I found 6 `/api/hearth*` routes at lines 6075 to 6124 (`/api/hearth`, `open`, `heartbeat`, `stop`, `verb-check`, `receipts/verify`). That is a grep of static source, not a running server. It does show nothing checks the 14 against the 6.
- The 120-minute and 5-minute session clamp is in `server/lib/agent_hearth.ts` (`Math.min(120, Math.max(5, ...))`) but not in the contract file.

**Authority.** Neither file says who may act. The addendum (rules A1 to A6, S1 to S3, H1 to H4, tests T10 to T15) fills that gap, but as a third separate file with no declared link back to the other two.

**Why it drifts.** There are three static snapshots written at different times (Dec 10 and Dec 11), each describing a different slice of one codebase. No file declares which server version it fits, no file carries a hash, and no check compares any claim in them to the running site. The only mechanical link is the human step "check it against f88". The accessPosture module, the contract validator and `hearth-audit-verify.mjs` each exist as separate proposals, and none of them is referenced by the contracts.

Also observed in f88: `shared/mechanicalBuilder.ts` lists 9 adapters (`pyrite64, godot, gb-studio, wasm4, web, code, sprite, 3d, research`). The contract lists 6, with a different id for GB Studio (`gb` against `gb-studio`). That is a second catalog already diverging from the first.

## 2. Research Findings

Three searches, kept small. Each pattern below comes from a spec or docs page I found and read the summary of; I did not read the full specs.

**Pattern A: negotiate capabilities and version first, then refuse.** The Model Context Protocol lifecycle starts with an `initialize` exchange. The client sends its protocol version and capabilities, the server answers with its own, and both sides may only use capabilities they negotiated; on version mismatch the client should disconnect. Source: https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle (versioning rules: https://modelcontextprotocol.io/docs/2025-11-25/learn/versioning). Fit for Hearthlands: an artifact should state the server schema range it fits and the site should answer with its own, then the build refuses to proceed on mismatch.

**Pattern B: a small stable envelope, with details under a typed spec.** Backstage catalog descriptors (`catalog-info.yaml`) use a fixed envelope of `apiVersion`, `kind`, `metadata`, `spec`, where `metadata.name` is required and the kind decides what `spec` must contain. The same shape is used by files and by the API. Source: https://backstage.io/docs/features/software-catalog/descriptor-format/. Fit: each room is one entity with a fixed required core and a free `extension` area, so tools can read every room without knowing its type.

**Pattern C: modular schemas identified by `$id`, not file paths.** JSON Schema 2020-12 guidance is to put reusable entities in their own schema files with an absolute `$id`, reference them with `$ref`, keep `$defs` for local helpers, and bundle external references at build time instead of resolving them at runtime. Sources: https://json-schema.org/understanding-json-schema/structuring and the explainer https://www.learnjsonschema.com/2020-12/core/defs/ (secondary, not the spec text). Fit: one file per room and per module, a registry that points at them by URN, and a build step that produces one bundled, hashed manifest.

**Not researched.** I did not look up consumer-driven contract tools (for example Pact) or OPA policy bundles. The "drift hooks" layer below is my own design, built from the check scripts already in this folder, not a cited standard.

## 3. Synthesis and Recommendations

### The five layers

The v2 manifest composes five modules under one core. All five are inlined in the template so it validates as one file. Real packs split them.

**Layer 1: Core Manifest.** An index of modules with a sha256 per module file, a `compat.serverSchema` range (`>=1.3.0 <2.0.0`) and `failureMode: refuse`. It names what it replaces (v1.3.1 and v1.3.0). I filled `sourcesObserved` with the real sha256 of the five existing files on the box, so the lineage is checkable. Module hashes are `null` until a pack builder writes them. Modules are referenced by URN (`urn:hearthlands:module:rooms`) plus a `path`, following Pattern C.

**Layer 2: Room Packages.** One `rooms/<slug>.room.json` per room, plus a registry listing them. Required core is the contract's own 13 fields. Anything extra goes under `extension`. In the template, `commons`, `pyrite64-studio` and `living-town` carry all 13 fields (checked by script: 0 missing each). The other 13 rooms are listed as `stub` with their missing fields named, so strict validation fails honestly until each is filled. Adding a room is one file plus one registry line. Retiring one means changing its status and keeping the slug reserved. The fields v1.3.1 never supplied are written from facts in v1.3.1 and phrased as plans or "per project record"; they need a human check before adoption.

**Layer 3: Modular Access Posture.** Five doors (`roomRead, writeAuth, fixtureActors, tokenMint, agentHearth`), three presets copied from `accessPosture.PROPOSED.ts`, and per-room overrides declared in the room module. Preset values:

| Door | tailnet-build | review-demo | public-locked |
|---|---|---|---|
| roomRead | open | open | gated |
| writeAuth | open | gated | gated |
| fixtureActors | open | closed | closed |
| tokenMint | open | gated | gated |
| agentHearth | open | gated | gated |

Selected in the template: `tailnet-build`, with Ky's reason recorded ("stays open while it is only Ky and agents on Tailscale; changed before upload"). Unknown presets fail closed to `public-locked`. Under public exposure a room override may not loosen `writeAuth`, `fixtureActors` or `tokenMint`. Example overrides: `pyrite64-studio` keeps `agentHearth: gated` even in tailnet-build; `commons` declares itself `roomRead: open`, which addendum A6 requires ("intentionally public rooms say so by slug").

**Layer 4: Agent Capability and Verb Contracts.** The same verbs and never-granted list as v1.3.0, plus what v1.3.0 lacks: session ownership (H1), room access (H2), the 5 to 120 minute clamp, an explicit `receiptChain.keyed: false` claim, and a required mapping between capability keys and verbs. That mapping is marked UNDEFINED in the template because I could not derive it from either file. Nobody should grant a capability key until the table exists.

**Layer 5: Live Drift and Verification Hooks.** Ten checks (V1 to V10), each tagged `exists-today` or `proposed`, and a `requiredFor` block per posture saying what must pass before the artifact may drive that posture.

- Exists today: `hearth-audit-verify.mjs` (V1), `GET /api/health` readiness (V3), and the Funnel-off confirmation (V9, which is manual because a manifest cannot prove it).
- Proposed: contract validator over every room (V2), posture echoed in `/api/health` and compared to the manifest (V4), a manifest hash and compat check against the server (V5), a count-consistency test (V6, from T1), the table-driven auth test (V7, T10), the addendum tests (V8), and an adapter-status diff (V10).
- `tailnet-build` must pass V3 and V9. V1 failures are tolerated only if each is a listed consequence of an open door and V4 shows the posture the server really has. This keeps speed while still telling the truth.
- `public-locked` must pass V1 to V8 and V10. It is also blocked by any room stub, any door looser than `public-locked`, or an unconfirmed V9.
- A check that cannot run counts as failing for `public-locked` and as a recorded warning for `tailnet-build`.

### Adapters

The template uses the status enum `implemented | planned | disabled_not_run` and records per-operation status, since "Pyrite64" is half real: edit and check are implemented, generate is planned, build, compat test and play are disabled_not_run. A status may only read `implemented` if a check exercises it. The five extra ids from `mechanicalBuilder.ts` are listed as `planned` with a note to read their true status from that file at build time. That is a placeholder, not an observation of their state.

### Evolution Ladder

**Stage 1: today, local pack on Tailscale.** Static files in this folder. Do now: fill the 7 missing fields for the 3 sample rooms with the people who own them, then the other 13. Run `hearth-audit-verify.mjs` and the validator by hand before each hand-off. Selected posture: `tailnet-build`. *Don't build yet:* a manifest server, a schema registry, hashing infrastructure, or any posture enforcement beyond what the addendum already proposes.

**Stage 2: live site-read manifest.** The site serves `GET /api/hearthlight/manifest` built from its own registry (the registry that `countsRule` already demands), plus a `posture` block in `/api/health`. The pack manifest and the server manifest are compared (V4, V5). The point of this stage is that the server is the source of truth for counts and rooms, and the pack becomes a reviewed claim that gets diffed against it. *Don't build yet:* write-back from the site to the pack, or auto-generating room text.

**Stage 3: multi-agent room packages.** Rooms are owned modules. An agent may `propose` a new or changed room module and `draft` it, and a different reviewer accepts it (maker is never checker; `accept` stays in the never-granted list). Capability-to-verb mapping exists. Pack builder fills hashes. Per-room posture overrides are real. *Don't build yet:* agents editing the manifest core, posture, or verification module. Those are steward-only.

**Stage 4: public-locked release bundle.** One bundled, hashed manifest with `posture.selected = public-locked`, zero stubs, V1 to V8 and V10 green on the exact commit being uploaded, and receipt chain keyed (H4) or still labelled unkeyed. *Don't build yet:* a public registry for third-party room packages, or any claim that adapters in `disabled_not_run` are available.

### Recommendations, in order

1. Fill the 7 missing fields for all 16 rooms (or mark them optional). Without it, nothing downstream can validate. This is the single cheapest step and removes the self-contradiction.
2. Adopt the v2 manifest as the one entry point and treat v1.3.1, v1.3.0 and the addendum as inputs it names and hashes, not as peers. Keep v1.3.x files unchanged.
3. Merge the two adapter catalogs (the contract's 6 and `mechanicalBuilder.ts`'s 9) into one id list before more adapters are added.
4. Put the capability-to-verb table in front of Agent Hearth before it grants anything beyond `observe`.
5. When Prosper wires `accessPosture`, make `/api/health` report the posture. That one line turns V4 from proposed into real and makes every "open door" visible to every agent.
6. Defer a manifest server (Stage 2) until the registry is the actual count source on every surface.

### What this does not prove

- The template is valid JSON and the three sample rooms carry all 13 fields, both checked by script. It has not been checked against a JSON Schema, and no JSON Schema for it exists yet.
- Preset values were copied from `accessPosture.PROPOSED.ts`; I did not re-run that module in this task.
- The f88 evidence files are copies from earlier today; the working tree may have moved.
- Room-module wording for fields v1.3.1 never supplied needs owner review.

## Four-Line Handoff

- **Works:** a 5-layer v2 manifest template (valid JSON, 3 rooms with all 13 fields, 13 honest stubs) and a 4-stage ladder that grows the artifact with the site without a manifest server up front.
- **Evidence observed:** v1.3.1 rooms carry 7 of 13 required fields (all 16 rooms fail the contract's own list); v1.3.0 names 14 API actions against 6 `/api/hearth*` routes in the f88 source copy; the three contracts share no hash, version range or live check.
- **Top risk:** the manifest's checks V4, V5 and V6 to V8 are proposals, so until they exist the manifest is a better-organised claim, not a verified one, and could drift the same way v1.3.x did.
- **Next:** have the room owners (Muse, Prosper) fill the 7 missing fields for the 13 stub rooms, then add the `posture` block to `/api/health` so V4 becomes a real check.
