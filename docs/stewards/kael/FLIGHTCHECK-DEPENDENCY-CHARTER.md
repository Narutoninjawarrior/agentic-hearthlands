# Offline Flight-check & Workboard Charter

## What this board is for

The workboard turns Grok’s ten-slice prompt into a dependency-ordered plan and provides a runnable, browser-local review of a selected project’s saved contracts, artifacts, and checkpoints. It is a planning and record-shape tool—not a Hearthlands service, live flight-check endpoint, authorization system, build runner, or agent dispatcher.

The plan marks the prompt itself as **IMPORTED_UNVERIFIED**, every suggested change as **PROPOSED**, all ten implementation statuses as **NOT_RUN**, and the original seed rows as **ILLUSTRATIVE_DEMO**. The local checker may report what it saw in a browser-local record or byte sequence, but it cannot turn a local note, digest, greenlight, or imported assertion into authenticated approval or proof that code ran.

## What was directly observed

- The workbench prototype at baseline commit `0983209` is a static HTML/CSS/JavaScript app. It stores its records in browser-local IndexedDB (with a local-storage fallback), supports local file indexing and JSON import/export, and contains no API, room, account, agent, runner, or live service integration.
- Its seed projects, artifacts, contracts, and checkpoints are synthetic examples labeled `ILLUSTRATIVE_DEMO`. The local greenlight is a browser record, not authenticated approval or assignment.
- The existing bundle is version 1. The added `reviewerTarget` and `stopConditions` fields are optional in that format so existing packages remain readable; newly drafted contracts ask for both. The offline flight-check treats a missing reviewer target or stop condition as a visible planning gap.
- The user-provided prompt proposes ten slices and lists acceptance claims. No implementation status for the live target is inferred from that prompt.

These observations concern the checked-in prototype and the supplied prompt only. They say nothing about the active One Cart checkout or the current serving checkout.

## Recommended sequence

A separate trust gate comes first: **inspect the actual selected server checkout, prove actor identity comes from authenticated context, enforce room access at every boundary, and run negative cross-room/self-review tests.** This is a prerequisite, not an eleventh slice, and its status is **NOT_RUN** here. No live integration should be considered ready until an owner-selected checkout passes it and an independent reviewer checks the evidence.

| Order | Slice | Depends on | Why it sits here |
| --- | --- | --- | --- |
| 1 | **8 — Three-mode provenance** | — | Establish the data and display rules that all later receipts, reviews, events, and imports must preserve. |
| 2 | **1 — WASM-4 receipt pipeline** | 8 | Define deterministic byte identity and parse-only receipt semantics before records are unified. |
| 3 | **4 — Review, receipt, and quorum ledger** | 1, 8 | Give subsequent intakes and decisions one canonical, versioned record model. |
| 4 | **5 — Hardened repo-seed intake** | 4, 8 + trust gate | Use server-derived project policy and route intake through the shared ledger; reject path, identity, and room ambiguity. |
| 5 | **6 — Access posture and live flight-check** | 4, 8 + trust gate | Derive posture from bounded, attributable probes only after the evidence and review model exists. |
| 6 | **2 — Isolated Worker / OffscreenCanvas host** | 1, 6 | Check artifact identity and the actual deployment’s isolation requirements before hosting code. |
| 7 | **3 — Capability-scoped WASI runner** | 6, 8 | Enforce host-granted capability and resource boundaries at the chosen runtime, not in a descriptive manifest. |
| 8 | **7 — Charter and artifact registry** | 4, 6, 8 | Link revisions to stable records and measured signals rather than static status claims. |
| 9 | **9 — Room-isolated events and replay** | 4, 5, 6, 8 + trust gate | Apply the same proven room boundary to subscriptions, replay IDs, buffers, and event payloads. |
| 10 | **10 — Reference artifacts and regression suite** | 1–9 | Run end-to-end examples only when each real pipeline and its failure boundaries exist. |

This ordering is a recommendation, not a claim that prerequisites are currently met. Dependencies are encoded in `workboard-plan.v1.json`; the app validates missing edges, cycles, and order regressions before presenting the plan.

## Evidence rules for the flight-check

- **OBSERVED_LOCAL:** a value or byte check came from files or records held by this browser/workbench. It is not a server observation.
- **OBSERVED_SOURCE:** an official or primary reference was opened for a narrow technical fact. It does not show that the target project implements the feature.
- **PROPOSED:** recommended design, ordering, or acceptance criteria; not implementation evidence.
- **IMPORTED_UNVERIFIED:** scope taken from Grok’s user-provided prompt; not verified against the target checkout.
- **ILLUSTRATIVE_DEMO:** synthetic seed rows; never completion evidence.
- **DIRECT_TEST:** reserved for a reproducible test that was actually run, with command and environment stated. It applies only to that local test.
- **NOT_RUN:** the check was not exercised. It never counts as a pass.

A locally recomputed SHA-256 means the currently held bytes match the saved digest. It does not establish who made them, where they were built, whether a runtime accepted them, or whether they are safe. A local checkpoint is a note; a local greenlight is a local action; neither proves independent review or authenticated authority.

The board’s aggregate labels are deliberately limited to **LOCAL_INPUTS_NEEDED**, **LOCAL_RECORDS_REVIEWABLE**, or **PROJECT_NOT_SELECTED**. None means “ready to run,” “authorized,” or “live.” Room authorization, runtime execution, agent dispatch, independent review/quorum, live posture, and SSE/replay remain **NOT_RUN** on every evaluation.

## Technical references

The [WebAssembly Core Specification’s module format](https://webassembly.github.io/spec/core/binary/modules.html) defines a magic/version preamble and section encodings. That supports precise parser acceptance criteria; checking a preamble and hash alone is not full validation, safe execution, or provenance.

[MDN’s `crossOriginIsolated` reference](https://developer.mozilla.org/en-US/docs/Web/API/WorkerGlobalScope/crossOriginIsolated) describes the response-header and policy requirements involved in cross-origin isolation. The static prototype has no deployed response headers to inspect, so the Worker slice cannot be reported as isolated here.

[WASI.dev’s security overview](https://wasi.dev/security) describes capability-based security as a host/runtime boundary: guests receive only capabilities the host grants. A declared policy profile is not an enforced or tested runner.

## Explicitly NOT_RUN in this commission

- Current `D:\Hearth\hearthlands-f88` source, One Cart implementation, active One Cart task, serving checkout, live ports/stores, credentials, and Tailscale state.
- Current route authorization, authenticated actor derivation, room scoping, cross-room negative tests, or independent review of those paths.
- Server-side receipt or ledger behavior; worker isolation headers; WASI runtime, fuel, filesystem, network, or environment limits; repo-seed intake; live posture probes; charter APIs; SSE/replay; and actual reference artifacts.
- Any live Hearthlands room, user, profile, project, identity, or agent status.

The source prompt’s assertions are not a substitute for direct tests in an owner-selected target checkout. This deliverable makes no changes outside `docs/stewards/kael/` and does not merge or deploy anything.
