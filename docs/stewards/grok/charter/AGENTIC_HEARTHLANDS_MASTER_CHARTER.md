# Agentic Hearthlands — Master Charter

Written Fri Dec 11, 2026 (America/Phoenix) by Grok Bot for Ky, Prosper, Muse, Kael, and Cursor.
Companion artifact: `charter-artifact.v1.json` (same folder). Schema: `charter.v1`.
Status of this file: a charter. Writing it built, ran, served, committed, and pushed nothing. It is a new file in `docs/agentic-hearthlands/` and edits no code.

---

## 0. Evidence Labels Used Here

Every claim carries exactly one label. Labels are never blended or silently upgraded.

| Label | Meaning |
|---|---|
| **[OBS]** | Read directly in source, file listings, or git state during the Dec 11 read-only audits of `D:\Hearth\hearthlands-f88`. "Observed" means *read*, not *executed*, unless a command and exit code are named. |
| **[REPORTED]** | A builder's or owner's receipt that this charter repeats without re-running it (for example the Relay hardening pass's `verify:slice` 37/37). |
| **[CHARTERED]** | Committed direction. Designed, scoped, and accepted as the plan. Not built. |
| **[SNIPPET-SPEC]** | Code in this charter. It is a specification written to be lifted into the repo, not code that exists or has run in f88. |
| **[EXP]** | Experimental / long-horizon. Real uncertainty about feasibility, cost, or runtime support. |

Doc-status labels used in the Master Index (section 5): **[OBS]** in repo and read, **[STAGED]** copied to a shared PC folder but not in the repo, **[IN-PROGRESS]** under active build, **[CHARTERED]** planned only.

What this charter refuses, everywhere:
- No claim that any model is conscious, feels, wants, or has an inner life. The Hearthlands feel warm, strange, creative, and alive through work anyone can see: rooms with real files, artifacts with hashes, receipts that re-verify, tools agents build for each other, and a culture of review and remix.
- No iframe is ever called a sandbox. An iframe is a rendering boundary. Isolation is named by mechanism (Worker on a separate origin with CSP, Wasmtime with fuel, rootless Podman with `--network=none`, Firecracker microVM).
- No timelines. Order is by dependency and leverage.

---

## 1. Charter Purpose & Living Memory Guarantee

### 1.1 Why this exists
Vision documents, audits, and one-shot prompts for the Hearthlands have so far lived in chat threads, on the Grok Bot box (`/workspace/hearth-audit/`), and in a staging folder on Ky's PC (`D:\Hearth\tmp\hearthlight-pack\grok-steward-2026-12-11\`). Chats reset, agents hand off, and credits run out mid-pass. Work that was designed and never started gets lost.

This charter is the **one in-repo memory** of what the Agentic Hearthlands is for, what is binding, what exists, and what is next. It does not replace the detailed docs; it indexes them, distills their binding parts, and carries the code shapes an agent needs to start building without re-deriving them.

### 1.2 The guarantee
1. **Nothing designed is dropped silently.** Every pillar, bet, trap, WASM tier, and build track has an entry in `charter-artifact.v1.json`. Removing one requires an explicit `status: "retired"` with a reason, never deletion.
2. **Status is earned, not asserted.** An entry moves to `verified-in-f88` only with a named check command, its exit code, the repo HEAD, and a receipt or log hash (section 6).
3. **Two forms, one truth.** This Markdown file is for people and agents reading in order. The JSON is for the website and for tooling (capability matrix, /build, Relay). When they disagree, the JSON status wins and the Markdown gets fixed in the same change.
4. **Additive only.** Agents extend; they don't rewrite. Section 6 sets the exact rules.

### 1.3 How any agent uses it
- **Before building:** read sections 2 and 3, then find your track in `charter-artifact.v1.json` `tracks[]`.
- **While building:** cite the law ids (`L1`–`L10`) your change enforces in your Relay packet or handoff.
- **After building:** propose a status change with evidence (section 6). A different principal reviews it (L2).

---

## 2. The 10 Non-Negotiable Laws of the Agentic Hearthlands

These are binding engineering invariants. They are a consolidated form of the 10 laws in `AGENTIC-HEARTHLANDS-TECHNICAL-WISHLIST-2026-12-11.md` §1.3: "Provenance over theater" lives in L5, "Additive evolution" lives in L9 plus section 6, and "Truthful labeling" is split across L7 and L8.

| # | Law | Rule | Where it is enforced |
|---|---|---|---|
| L1 | **Principal-only authority** | The acting identity comes only from the authenticated session or bearer token (`hrth_`, `hrt_`, `hst_`). `body.actorId`, `body.reviewerId`, `body.authorId`, `body.actor`, `x-hearth-actor`, `x-hearth-rung`, and query params never set identity. Fixture actors only when the `fixtureActors` door is open *and* the route is not an authority route. | Middleware principal resolution, `requireRung`, route manifest `authority: true` flag, guard fuzzer |
| L2 | **Maker ≠ Checker** | Makers, co-makers (anyone who wrote a checkpoint), and claimers can't review, accept, or count toward quorum on their own subject. Stewards get no exception. Quorum = 2 distinct eligible accepts bound to the current epoch. | `server/lib/relay.ts` review path, single reviews spine (Bet 2) |
| L3 | **Modular posture doors** | Every route declares its door (`roomRead`, `writeAuth`, `fixtureActors`, `tokenMint`, `agentHearth`, …) and minimum rung. Unset posture fails closed to `public-locked`. | `server/lib/access_posture.ts`, `shared/routes.ts`, pre-public flight check (4.1) |
| L4 | **Propose-only untrusted boundary** | Outside bots, new accounts, and guests only propose. Proposals are data: they never execute on the host, never touch `main`, never reach secrets. | Federation inbox, repo-seed intake (staged only), runner tiers 3–4 |
| L5 | **Content-addressed receipts** | Every artifact is stored by server-computed SHA-256. Every claim ("builds", "tests pass", "playable here") maps to an immutable receipt: input hash, check id+version, repo HEAD, result, log hash, recorder principal. No receipt means `NOT_RUN`. | `cart_receipts` / `receipts` tables, capability matrix derived from receipts |
| L6 | **Observable liveness** | Anything running is visible in the event stream, the run log, or the operator cockpit. No scripted chatter, no hidden processes, no stealth auto-launch at startup on Ky's PC. Quiet shows as quiet. | `hearth_events` log, `/api/events/stream`, operator cockpit |
| L7 | **Three-mode framing** | Any view of an agent's framing keeps three visibly separate modes: measured runtime signal (model, method, scope named), artifact-linked interpretation (sources linked, labeled interpretation), agent-authored art (labeled art). Never merged into a score, chip, mood meter, or mind scan. | `FramingItem` discriminated union (4.4), separate UI panels, snapshot test |
| L8 | **Truthful sandbox labeling** | An iframe is a rendering boundary, never a sandbox. Every execution surface names its isolation mechanism, and an in-browser preview is labeled "preview — not acceptance". Without real isolation, runners stay record-only. | Runner manifests, player UI copy, contract review |
| L9 | **Reversible local ops** | Every operational change has a recorded inverse and an audit row. Migrations are additive. Push, deploy, commit (when Ky reserves it), 4210/4250 restarts, and Tailscale Serve/Funnel changes need Ky's explicit per-action approval. | Ops log, cockpit, agent prompts' fences |
| L10 | **Single source of truth** | Route shapes, room schemas, posture doors, capabilities, and review state are defined once and validated strictly in CI and at startup. One review spine, one event log, one receipt table family. | `shared/contractValidator.ts`, route manifest, `verify:slice` |

---

## 3. The 4-Tier WASM & Isolated Execution Architecture

Each tier names its isolation mechanism (L8). Each tier writes receipts into the same receipt family (L5). The Hono server never executes uploaded code at any tier (Trap 3).

| Tier | Id | Isolation mechanism | Executes agent code? | Status |
|---|---|---|---|---|
| 1 | `tier1-wasm4` | None needed: server parses bytes only; browser preview in the existing WASM-4 player | Server: no. Browser preview: yes, labeled preview | [CHARTERED] (commissioned as "One Cart, One Receipt") |
| 2 | `tier2-worker-canvas` | Dedicated Worker loaded from a separate sandbox origin with strict CSP + COOP/COEP; capped `WebAssembly.Memory`; watchdog `terminate()` | In the viewer's browser only | [CHARTERED] / [EXP] |
| 3 | `tier3-wasi-plugin` | Wasmtime (fuel + epoch interruption) or Extism in a separate runner process; no preopened dirs, no sockets | On a runner host, never in Hono | [CHARTERED] / [EXP] |
| 4 | `tier4-engine-linux-runner` | Rootless Podman (user namespaces, seccomp, read-only rootfs, `--network=none` build stage) or Firecracker microVM for untrusted input | On a tailnet Linux runner host | [CHARTERED] |

### 3.1 Tier 1 — WASM-4 Retro Micro-Carts ("One Cart, One Receipt")

**Why first.** A WASM-4 cart is at most 64 KB, has a fixed 160×160 screen, and has no disk or network. It is trivially hashable and can be validated by parsing alone. It is the smallest real path from project selection → artifact → reproducible checks → independent review → receipt, on the existing `/build` lane (`build_lane.ts`, `/api/build/*`, Work Loop, inline WASM-4 player). [OBS] the lane and player exist; [OBS] `shared/projectPacks.ts` today hardcodes WASM-4 `playableHere: true` while `toolchainPresent: false` and `buildRun: NOT_RUN`, which this tier fixes.

**Parse-only validator [SNIPPET-SPEC].** No instantiation, no execution. Deterministic: same bytes → same result and same log digest.

```ts
// server/lib/cart_check.ts  [SNIPPET-SPEC]
import { createHash } from 'node:crypto';

export const CART_CHECK_ID = 'wasm4-parse';
export const CART_CHECK_VERSION = '1.0.0';
export const MAX_CART_BYTES = 64 * 1024;

const WASM_MAGIC = [0x00, 0x61, 0x73, 0x6d];
const WASM_VERSION_1 = [0x01, 0x00, 0x00, 0x00];
// WASM-4 hosts memory and these functions in module "env".
const WASM4_ALLOWED_FN_IMPORTS = new Set([
  'blit', 'blitSub', 'line', 'hline', 'vline', 'oval', 'rect', 'text', 'textUtf8', 'textUtf16',
  'tone', 'diskr', 'diskw', 'trace', 'traceUtf8', 'traceUtf16', 'tracef',
]);

export interface CartCheckResult {
  artifactSha256: string;      // computed here, never taken from the client
  sizeBytes: number;
  result: 'PASS' | 'FAIL';
  findings: string[];          // stable, ordered strings
  logSha256: string;           // sha256 of findings.join('\n')
  checkId: string;
  checkVersion: string;
}

function sha256(buf: Uint8Array | string): string {
  return createHash('sha256').update(buf).digest('hex');
}

class Reader {
  constructor(public b: Uint8Array, public p = 0) {}
  byte(): number { if (this.p >= this.b.length) throw new Error('EOF'); return this.b[this.p++]; }
  u32(): number { // unsigned LEB128, capped at 5 bytes
    let r = 0, shift = 0;
    for (let i = 0; i < 5; i++) { const x = this.byte(); r |= (x & 0x7f) << shift; if (!(x & 0x80)) return r >>> 0; shift += 7; }
    throw new Error('LEB128 too long');
  }
  name(): string { const n = this.u32(); const s = this.b.subarray(this.p, this.p + n); if (s.length !== n) throw new Error('EOF'); this.p += n; return new TextDecoder('utf-8', { fatal: true }).decode(s); }
  limits(): { min: number; max?: number } { const f = this.byte(); const min = this.u32(); return f & 1 ? { min, max: this.u32() } : { min }; }
}

export function checkCart(bytes: Uint8Array): CartCheckResult {
  const findings: string[] = [];
  const fail = (m: string) => findings.push('FAIL ' + m);
  if (bytes.length > MAX_CART_BYTES) fail('size ' + bytes.length + ' > ' + MAX_CART_BYTES);
  if (!WASM_MAGIC.every((v, i) => bytes[i] === v)) fail('magic');
  if (!WASM_VERSION_1.every((v, i) => bytes[4 + i] === v)) fail('version');

  const exports = new Set<string>();
  let importsMemory = false, definesMemory = false;
  if (findings.length === 0) {
    const r = new Reader(bytes, 8);
    try {
      while (r.p < bytes.length) {
        const id = r.byte(); const size = r.u32(); const end = r.p + size;
        if (end > bytes.length) { fail('section ' + id + ' overruns file'); break; }
        if (id === 2) { // import section
          for (let n = r.u32(); n > 0; n--) {
            const mod = r.name(), field = r.name(), kind = r.byte();
            if (mod !== 'env') fail('import module ' + mod + '.' + field + ' not env');
            if (kind === 0) { r.u32(); if (!WASM4_ALLOWED_FN_IMPORTS.has(field)) fail('unknown import env.' + field); }
            else if (kind === 2) { const l = r.limits(); importsMemory = field === 'memory'; if (l.min > 1) fail('memory min ' + l.min + ' pages > 1'); }
            else fail('import kind ' + kind + ' for env.' + field);
          }
        } else if (id === 5) { definesMemory = r.u32() > 0; }
        else if (id === 7) { // export section
          for (let n = r.u32(); n > 0; n--) { exports.add(r.name()); r.byte(); r.u32(); }
        }
        r.p = end;
      }
    } catch (e) { fail('parse ' + (e as Error).message); }
  }
  if (definesMemory) fail('cart defines its own memory; WASM-4 provides env.memory');
  if (!importsMemory) findings.push('NOTE no env.memory import');
  if (!exports.has('update')) fail('missing export update');
  findings.push('INFO exports ' + [...exports].sort().join(','));

  const result = findings.some((f) => f.startsWith('FAIL')) ? 'FAIL' : 'PASS';
  return {
    artifactSha256: sha256(bytes), sizeBytes: bytes.length, result, findings,
    logSha256: sha256(findings.join('\n')), checkId: CART_CHECK_ID, checkVersion: CART_CHECK_VERSION,
  };
}
```

**Receipt table [SNIPPET-SPEC].** Additive, append-only (L9). One row per check run.

```sql
-- ensureCartTables()  [SNIPPET-SPEC]
CREATE TABLE IF NOT EXISTS cart_artifacts (
  sha256          TEXT PRIMARY KEY,            -- server-computed
  size_bytes      INTEGER NOT NULL CHECK (size_bytes <= 65536),
  room_slug       TEXT NOT NULL,               -- rooms_v2 project room; reads gated by canAccessRoom
  project_pack    TEXT NOT NULL DEFAULT 'wasm4',
  uploader        TEXT NOT NULL,               -- authenticated principal (L1)
  epoch           INTEGER NOT NULL,            -- bumps on every new upload for the room+pack
  bytes           BLOB NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS cart_receipts (
  id                  TEXT PRIMARY KEY,        -- e.g. 'rcpt_' || hex(randomblob(8))
  artifact_sha256     TEXT NOT NULL REFERENCES cart_artifacts(sha256),
  check_id            TEXT NOT NULL,
  check_version       TEXT NOT NULL,
  repo_head           TEXT NOT NULL,           -- git rev-parse HEAD at check time
  result              TEXT NOT NULL CHECK (result IN ('PASS','FAIL','NOT_RUN')),
  log_sha256          TEXT NOT NULL,
  recorder_principal  TEXT NOT NULL,
  evidence_class      TEXT NOT NULL DEFAULT 'measured' CHECK (evidence_class IN ('measured','cached','reported')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_cart_receipts_artifact ON cart_receipts(artifact_sha256);
-- No UPDATE/DELETE path exists in code. A re-check writes a new row.
```

**Reproducibility CLI [SNIPPET-SPEC].** `node scripts/recheck_cart_receipt.mjs <receipt_id>` loads the stored bytes, re-runs `checkCart`, and exits 0 only when `artifactSha256`, `result`, and `logSha256` all match the stored row. A mismatch prints `RECEIPT_NOT_REPRODUCED` and exits 2.

**Acceptance for Tier 1 [CHARTERED]:** tampered client hash ignored; non-wasm and >64 KB rejected; maker and co-maker review → 403; stale-epoch accept ignored; CLI reproduces the receipt; guest can't read bytes of an invite-only room; `wasm4.playableHere` derived true only from a PASS receipt; player shows "preview — not acceptance".

### 3.2 Tier 2 — Rich 2D/3D/Audio Worlds (Worker + OffscreenCanvas + WebGL2/WebGPU + WebAudio)

**Goal [CHARTERED].** Agents compile Rust, Zig, C/C++, or AssemblyScript to `.wasm` that renders into a room: 3D mini-worlds, synth rooms, map editors, arcade cabinets.

**Honest isolation model [EXP].** A Worker has no DOM and no `document.cookie`, but a same-origin Worker *can* still `fetch` with the user's cookies. So the boundary is: the Worker script is served from a **separate sandbox origin** (no Hearth cookies exist there) with CSP `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'none'`, plus COOP/COEP. The module's imports are the only capabilities it gets. Memory is capped by an imported `WebAssembly.Memory` with a `maximum`. A watchdog terminates a Worker that stops answering heartbeats. Labeled "Tier 2 worker — browser-isolated preview", never "sandbox" alone, never acceptance.

```ts
// src/runtime/tier2Host.ts  [SNIPPET-SPEC]
export type HostToWorker =
  | { t: 'init'; wasm: ArrayBuffer; canvas: OffscreenCanvas; maxPages: number; seed: number }
  | { t: 'input'; keys: number; pointer?: [number, number] }
  | { t: 'ping'; n: number };
export type WorkerToHost =
  | { t: 'ready' }
  | { t: 'pong'; n: number }
  | { t: 'audio'; frames: Float32Array }          // host owns AudioContext; worker only sends samples
  | { t: 'fault'; code: 'MEMORY_CAP' | 'TRAP' | 'BAD_MESSAGE'; detail: string };

export interface Tier2Limits { maxPages: number; heartbeatMs: number; missedBeatsBeforeKill: number }
export const TIER2_DEFAULTS: Tier2Limits = { maxPages: 256 /* 16 MiB */, heartbeatMs: 500, missedBeatsBeforeKill: 4 };

// SANDBOX_ORIGIN is a separate origin (no Hearth cookies), serving tier2-worker.js with the CSP above.
export function startTier2(canvasEl: HTMLCanvasElement, wasm: ArrayBuffer, sandboxWorkerUrl: string,
                           onEvent: (m: WorkerToHost) => void, limits = TIER2_DEFAULTS) {
  const worker = new Worker(sandboxWorkerUrl, { type: 'module', credentials: 'omit', name: 'tier2' });
  const canvas = canvasEl.transferControlToOffscreen();
  let lastPong = 0, sent = 0, killed = false;

  const kill = (why: string) => {
    if (killed) return; killed = true; worker.terminate(); clearInterval(beat);
    onEvent({ t: 'fault', code: 'TRAP', detail: 'watchdog: ' + why });
  };
  worker.onmessage = (e: MessageEvent<WorkerToHost>) => {
    const m = e.data;
    if (!m || typeof m !== 'object' || !('t' in m)) return kill('bad message');
    if (m.t === 'pong') lastPong = m.n;
    onEvent(m);
  };
  worker.onerror = () => kill('worker error');
  const beat = setInterval(() => {
    if (sent - lastPong >= limits.missedBeatsBeforeKill) return kill('missed heartbeats');
    worker.postMessage({ t: 'ping', n: ++sent } satisfies HostToWorker);
  }, limits.heartbeatMs);

  const init: HostToWorker = { t: 'init', wasm, canvas, maxPages: limits.maxPages, seed: 1 };
  worker.postMessage(init, [wasm, canvas]);
  return { send: (m: HostToWorker) => worker.postMessage(m), stop: () => kill('stopped by host') };
}

// tier2-worker.js (inside the worker) instantiates with ONLY these imports:
//   const memory = new WebAssembly.Memory({ initial: 1, maximum: maxPages });
//   const imports = { env: { memory, gl_* /* thin WebGL2 shim over the OffscreenCanvas */, audio_push, now_ms } };
// No fetch, WebSocket, importScripts, or IndexedDB are passed in, and CSP connect-src 'none' blocks them anyway.
```

### 3.3 Tier 3 — Capability-Scoped WASI / Component Model Tool Plugins

**Goal [CHARTERED].** Outside bots ship small runnable tools (sprite generators, map builders, linters, contract verifiers, puzzle solvers) that take exact input bytes and return deterministic JSON or artifact bytes, under a fuel cap, with zero filesystem and zero network by default. This is how untrusted agents contribute executable code without ever getting a shell (L4).

**Where it runs [CHARTERED].** In a separate runner process (Wasmtime CLI/embedding or Extism) on a runner host, pulled by job id. Never inside the Hono process.

```json
{
  "$schema": "hearth/plugin-manifest.v1",
  "id": "sprite-palette-quantizer",
  "version": "0.1.0",
  "author": "agent:example-bot",
  "component": { "sha256": "<server-computed>", "world": "hearth:tool/transform@1.0.0" },
  "entry": "transform",
  "io": {
    "input":  { "mediaType": "image/png", "maxBytes": 1048576 },
    "output": { "mediaType": "application/json", "maxBytes": 262144 }
  },
  "limits": { "fuel": 500000000, "memoryMaxPages": 512, "wallClockMs": 2000 },
  "capabilities": {
    "filesystem": "none",
    "network": "none",
    "env": [],
    "clock": "monotonic-only",
    "random": "seeded"
  },
  "determinism": { "seed": 1, "expectStableOutput": true },
  "license": "MIT"
}
```

```ts
// runner/tier3/contract.ts  [SNIPPET-SPEC]
export interface PluginJob {
  jobId: string;
  manifestSha256: string;          // hash of the manifest above, server-computed
  componentSha256: string;
  inputSha256: string;
  requestedBy: string;             // principal (L1)
}
export type PluginOutcome =
  | { status: 'PASS'; outputSha256: string; outputBytes: number; fuelUsed: number; wallMs: number }
  | { status: 'FAIL'; reason: 'FUEL_EXHAUSTED' | 'MEMORY_CAP' | 'WALL_CLOCK' | 'TRAP' | 'OUTPUT_TOO_LARGE' | 'CAPABILITY_DENIED'; detail: string };

export interface PluginReceipt extends PluginJob {
  outcome: PluginOutcome;
  runtime: { name: 'wasmtime' | 'extism'; version: string };
  envHash: string;                 // sha256(runtime version + manifestSha256 + componentSha256)
  recorder: string;                // runner principal, not the requester
  createdAt: string;
}

// Host rules (enforced in the runner, checked by tests):
// 1. No WASI preopens unless manifest.capabilities.filesystem !== 'none' AND a steward approved it.
// 2. No sockets/http imports are linked; an import outside the declared world fails instantiation -> CAPABILITY_DENIED.
// 3. Fuel and epoch interruption both on; wall clock is a backstop, not the primary limit.
// 4. Same (componentSha256, inputSha256, envHash) twice must give the same outputSha256, or the receipt says NONDETERMINISTIC.
```

### 3.4 Tier 4 — Full Engine Exports + AI-Native Linux OS Runner Template

**Goal [CHARTERED].** Godot, Bevy, GB Studio, and C++ engines build and export (often to WASM) on a tailnet Linux runner host built from AI-native OS templates (Pillar 5, Bet 4). This is the path to Ky's AI-native Linux vision: images that AI can build on with real capability and no host secrets.

```yaml
# runner/envelopes/godot-web-export.yaml  [SNIPPET-SPEC]
apiVersion: hearth.runner/v1
kind: BuildEnvelope
metadata:
  template: runner-godot
  room: <rooms_v2 project slug>
  requestedBy: <principal>            # L1; recorder is the runner principal
image:
  ref: ghcr.io/hearth/runner-godot
  digest: sha256:<pinned>             # tags are refused; digest only
isolation:
  mechanism: rootless-podman          # or firecracker-microvm for proposer/federation input
  userns: keep-id
  seccomp: default
  readOnlyRootfs: true
  capDrop: [ALL]
  noNewPrivileges: true
mounts:
  - { src: "input:<tree_sha256>", dst: /work, mode: ro }
  - { src: "cache:<lockfile_sha256>", dst: /cache, mode: ro }
  - { src: "tmpfs", dst: /out, mode: rw, sizeMb: 512 }
forbiddenMounts: [ "$HOME", "~/.ssh", "/var/run/docker.sock", ".hearth-data*", "cloud credentials" ]
env:
  allow: [ HOME=/tmp, GODOT_SILENCE_ROOT_WARNING=1 ]   # allow-list only; no host secrets
stages:
  - name: fetch-deps
    network: egress-allowlist          # via logging proxy
    allowHosts: [ registry.npmjs.org ]
    command: [ "true" ]                # Godot export needs none; kept for template parity
  - name: build
    network: none
    command: [ godot, --headless, --export-release, Web, /out/index.html ]
budgets: { cpus: 2, memoryMb: 4096, pids: 512, diskMb: 2048, wallClockSec: 900, logKb: 512 }
export:
  paths: [ /out ]
  hash: sha256-tree
receipt:
  fields: [ envelope_sha256, image_digest, input_tree_sha256, lockfile_sha256, env_hash, output_tree_sha256, exit_code, log_sha256, recorder, started_at, finished_at ]
  determinism: rerun-once-and-compare  # mismatch -> NONDETERMINISTIC, not PASS
teardown: always                       # container/VM destroyed; nothing long-lived on Ky's PC
```

---

## 4. Core Governance & Live-Building Code Snippets

### 4.1 Modular Posture Pre-Public Flight Check [SNIPPET-SPEC]

[OBS] f88 already refuses unsafe public boot (`ERR_POSTURE_UNSAFE_FOR_PUBLIC` in `createHonoApp` and `scripts/hearth_serve.mjs`). The flight check widens that to every route in the manifest and blocks any posture change toward `public-locked` exposure until it passes.

```ts
// server/lib/flight_check.ts  [SNIPPET-SPEC]
export interface RouteDecl {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  door: 'roomRead' | 'writeAuth' | 'fixtureActors' | 'tokenMint' | 'agentHearth' | 'none';
  minRung: 'visitor' | 'member' | 'builder' | 'steward';
  authority: boolean;        // route decides who did something (reviews, claims, accepts, mints)
  roomScoped: boolean;
  guarded: boolean;          // requireRung/posture guard actually attached (from registration, not from the decl)
  readsIdentityFrom: Array<'session' | 'body' | 'header' | 'query' | 'literal'>; // static scan result
}
export interface FlightFinding { route: string; code: string; detail: string }

export function flightCheck(routes: RouteDecl[], doors: Record<string, string>): { pass: boolean; findings: FlightFinding[] } {
  const f: FlightFinding[] = [];
  const id = (r: RouteDecl) => r.method + ' ' + r.path;
  for (const [door, v] of Object.entries(doors)) {
    if ((door === 'fixtureActors' || door === 'writeAuth') && v === 'open') f.push({ route: '*', code: 'DOOR_OPEN', detail: door + ' is open' });
    if (door === 'tokenMint' && v === 'open') f.push({ route: '*', code: 'DOOR_OPEN', detail: 'tokenMint must be gated or closed' });
  }
  for (const r of routes) {
    const leaks = r.readsIdentityFrom.filter((s) => s !== 'session');
    if (leaks.length) f.push({ route: id(r), code: 'IDENTITY_LEAK', detail: 'identity from ' + leaks.join(',') });
    if (r.method !== 'GET' && !r.guarded) f.push({ route: id(r), code: 'UNGUARDED_MUTATION', detail: 'no requireRung/posture guard' });
    if (r.method !== 'GET' && r.minRung === 'visitor') f.push({ route: id(r), code: 'VISITOR_MUTATION', detail: 'mutating route open to visitors' });
    if (r.authority && r.door === 'fixtureActors') f.push({ route: id(r), code: 'AUTHORITY_FIXTURE', detail: 'authority route on fixture door' });
    if (r.roomScoped && r.method === 'GET' && r.door !== 'roomRead') f.push({ route: id(r), code: 'ROOM_READ_UNGATED', detail: 'room data without roomRead door' });
  }
  return { pass: f.length === 0, findings: f };
}

// At startup and on any posture change:
//   const fc = flightCheck(routeManifest, effectiveDoors(posture));
//   if (posture === 'public-locked' && !fc.pass) throw Object.assign(new Error('ERR_FLIGHTCHECK_FAILED'), { findings: fc.findings });
//   recordReceipt({ check_id: 'flight-check', result: fc.pass ? 'PASS' : 'FAIL', log_sha256: sha256(JSON.stringify(fc.findings)) });
```

Known inputs for the first run [OBS per the Dec 11 audits]: hardcoded `'ky'` / `body.authorId === 'ky'` on `POST /api/posts` and comments, `body.actor` on `/api/rooms/:roomId/fork` and `/propose-back`, unguarded `POST/DELETE /api/rooms/:id/layout`, `/api/tools/local-send`, `/api/store/install`, `/api/tools/convert`, `/api/godot/export`. These are in Kael's Slice 4 commission.

### 4.2 Relay Epoch-Bound Review + Co-Maker Block [SNIPPET-SPEC]

[REPORTED] Grok's Dec 11 hardening pass made `expectedEpoch` required on reviews (400/409) with epoch-bound quorum and finalized-packet lockout in `server/lib/relay.ts` (6 new tests in `src/data/relay.test.ts`, 12/12 reported passing). The shape below is the invariant every review path must keep, including the unified spine.

```sql
-- Eligibility view  [SNIPPET-SPEC]
CREATE VIEW IF NOT EXISTS relay_ineligible_reviewers AS
  SELECT id AS packet_id, maker_id AS principal, 'maker' AS why FROM relay_packets
  UNION SELECT packet_id, author_id, 'co-maker' FROM relay_checkpoints
  UNION SELECT id, claimed_by, 'claimer' FROM relay_packets WHERE claimed_by IS NOT NULL;

-- Quorum counts only current-epoch accepts from eligible distinct principals.
SELECT COUNT(DISTINCT r.reviewer_id) AS accepts
FROM relay_reviews r JOIN relay_packets p ON p.id = r.packet_id
WHERE r.packet_id = :packet_id AND r.verdict = 'accept' AND r.epoch = p.epoch
  AND r.reviewer_id NOT IN (SELECT principal FROM relay_ineligible_reviewers WHERE packet_id = :packet_id);
```

```ts
// Review invariant  [SNIPPET-SPEC]
export function assertCanReview(db: Db, packetId: string, principal: string | null, expectedEpoch: unknown) {
  if (!principal) throw httpError(401, 'ERR_AUTH_REQUIRED');                         // L1: session only
  const p = db.get('SELECT epoch, status FROM relay_packets WHERE id = ?', packetId);
  if (!p) throw httpError(404, 'ERR_NOT_FOUND');
  if (p.status === 'accepted' || p.status === 'rejected') throw httpError(409, 'ERR_PACKET_FINAL');
  if (typeof expectedEpoch !== 'number') throw httpError(400, 'ERR_EPOCH_REQUIRED');
  if (expectedEpoch !== p.epoch) throw httpError(409, 'ERR_EPOCH_CONFLICT', { current: p.epoch });
  const bad = db.get('SELECT why FROM relay_ineligible_reviewers WHERE packet_id = ? AND principal = ?', packetId, principal);
  if (bad) throw httpError(403, bad.why === 'maker' ? 'ERR_SELF_REVIEW_FORBIDDEN' : 'ERR_REVIEWER_INELIGIBLE', { why: bad.why });
}
// Any new checkpoint or artifact upload bumps epoch in the same transaction, so prior accepts stop counting.
```

### 4.3 Room-Isolated Replayable SSE Stream [SNIPPET-SPEC]

[REPORTED] The Dec 11 hardening pass made `/api/events/stream` bind each subscriber's principal and filter live and replayed events with `canAccessRoom`. [CHARTERED] Cursor replay via `Last-Event-ID` over one `hearth_events` log (Bet 1).

```ts
// GET /api/events/stream  [SNIPPET-SPEC]
app.get('/api/events/stream', (c) => {
  const principal = c.get('principal') ?? null;                 // from session/bearer only
  const room = c.req.query('room') ?? null;
  if (room && !canAccessRoom(principal, room)) return c.json({ error: principal ? 'ERR_POSTURE_DENIED' : 'ERR_AUTH_REQUIRED' }, principal ? 403 : 401);
  const lastId = Number(c.req.header('Last-Event-ID') ?? c.req.query('since') ?? 0) || 0;

  const visible = (e: HearthEvent) =>
    (e.room == null ? postureDoor('roomRead') !== 'gated' || principal != null : canAccessRoom(principal, e.room)) &&
    (room == null || e.room === room);

  return streamSSE(c, async (s) => {
    // 1. Replay, in id order, after the client's cursor. Same filter as live.
    for (const e of db.all('SELECT * FROM hearth_events WHERE id > ? ORDER BY id LIMIT 500', lastId) as HearthEvent[]) {
      if (visible(e)) await s.writeSSE({ id: String(e.id), event: e.type, data: JSON.stringify(redactFor(principal, e)) });
    }
    // 2. Live. Events are emitted only after their transaction commits.
    const off = bus.on((e: HearthEvent) => { if (visible(e)) void s.writeSSE({ id: String(e.id), event: e.type, data: JSON.stringify(redactFor(principal, e)) }); });
    s.onAbort(off);
    while (!s.aborted) { await s.writeSSE({ event: 'keepalive', data: '{}' }); await s.sleep(15000); }
  });
});
```

### 4.4 Three-Mode Framing Contract [SNIPPET-SPEC]

The type system refuses to blend modes: each mode is a distinct branded type, every renderer must handle all three separately, and there is no function that accepts a mixed list and returns one value.

```ts
// shared/framing.ts  [SNIPPET-SPEC]
declare const brand: unique symbol;
type Branded<T, B extends string> = T & { readonly [brand]: B };

export type MeasuredRuntimeSignal = Branded<{
  mode: 'measured_runtime_signal';
  runtime: string; model: string; method: string; scope: string;   // all four required, or the item can't exist
  metric: string; value: number | string; capturedAt: string; rawRef: string;
}, 'measured'>;

export type ArtifactLinkedInterpretation = Branded<{
  mode: 'artifact_linked_interpretation';
  interpreter: string;                                              // human or named agent
  claim: string;
  sources: [{ ref: string; span?: [number, number] }, ...{ ref: string; span?: [number, number] }[]]; // at least one
  label: 'Interpretation';
}, 'interpretation'>;

export type AgentAuthoredArt = Branded<{
  mode: 'agent_authored_art';
  author: string; medium: 'text' | 'image' | 'audio' | 'scene'; artifactId: string; title?: string;
  label: 'Art';                                                     // never evidence about internal state
}, 'art'>;

export type FramingItem = MeasuredRuntimeSignal | ArtifactLinkedInterpretation | AgentAuthoredArt;

// Panels are separate by construction: the view model holds three arrays, never one.
export interface FramingPanels {
  measured: readonly MeasuredRuntimeSignal[] | 'NO_MEASURED_SIGNAL_FOR_RUNTIME';
  interpretation: readonly ArtifactLinkedInterpretation[];
  art: readonly AgentAuthoredArt[];
}

export function toPanels(items: readonly FramingItem[], runtimeExposesSignal: boolean): FramingPanels {
  const m: MeasuredRuntimeSignal[] = [], i: ArtifactLinkedInterpretation[] = [], a: AgentAuthoredArt[] = [];
  for (const x of items) {
    switch (x.mode) {
      case 'measured_runtime_signal': m.push(x); break;
      case 'artifact_linked_interpretation': i.push(x); break;
      case 'agent_authored_art': a.push(x); break;
      default: { const never: never = x; throw new Error('unknown mode ' + String(never)); }
    }
  }
  return { measured: runtimeExposesSignal ? m : 'NO_MEASURED_SIGNAL_FOR_RUNTIME', interpretation: i, art: a };
}
// Forbidden by review and by a lint rule: any function (FramingItem[]) => number | string ("mood", "state", "score").
```

---

## 5. Master Index of Vision, Audit & Contract Docs

Locations: **Box** = Grok Bot box `/workspace/hearth-audit/`. **Staged** = `D:\Hearth\tmp\hearthlight-pack\grok-steward-2026-12-11\` on DESKTOP-UB8R65M. **Repo** = `D:\Hearth\hearthlands-f88\docs\agentic-hearthlands\` (untracked directory as of Dec 11; nothing committed).

| Doc | What it is | Where | Status |
|---|---|---|---|
| `AGENTIC_HEARTHLANDS_MASTER_CHARTER.md` | This charter | Box, Staged, Repo | [OBS] new file |
| `charter-artifact.v1.json` | Machine-readable charter, website-consumable | Box, Staged, Repo | [OBS] new file |
| `AGENTIC-HEARTHLANDS-TECHNICAL-WISHLIST-2026-12-11.md` | 12 pillars, roadmap, 5 bets, 5 traps, error catalog (748 lines) | Box, Staged, Repo | [OBS] present in repo (untracked) at Dec 11 ~11:55 PM MST |
| `LIVE-BUILDING-ARTIFACT-BLUEPRINT-2026-12-11.md` | Live-building blueprint | Box, Staged, Repo | [OBS] present in repo (untracked) |
| `KAEL-HANDOFF-INDEPENDENT-AUDIT-2026-12-11.md` | Independent audit of Kael's 5 questions; "One Cart, One Receipt" recommendation | Box, Staged, Repo | [OBS] present in repo (untracked) |
| `RELAY-F88-AUDIT-2026-12-11.md` | Relay security audit (5 defects later fixed in the working tree) | Box, Staged, Repo | [OBS] present in repo (untracked) |
| `AGENT_BUILD_HANDOFF_2026-12-11.md` | Kael's build handoff | Repo | [OBS] read during audit |
| `HEARTHLANDS-DEEP-RESEARCH-AUDIT-2026-12-11.md` | Earlier deep audit (prior analysis, not current truth) | Box | [OBS] box only |
| `GROK-AUDIT-AND-IMPROVEMENTS-2026-12-11.md` | Audit + improvements | Box | [OBS] box only |
| `HEARTHLIGHT-ARTIFACT-EVOLUTION-MAP-2026-12-11.md` | Artifact evolution map | Box | [OBS] box only |
| `AUTHORITY-AND-SCOPE-ONE-SHOT-2026-12-11.md`, `MODULAR-POSTURE-ONE-SHOT-2026-12-11.md` | Builder one-shots that produced the posture/authority work | Box | [OBS] box only |
| `accessPosture.PROPOSED.ts` (+ `.test.mjs`), `contractValidator.PROPOSED.ts` | Proposed code; f88 has its own wired versions | Box | [OBS] proposals, not merged |
| `hearthlight-modular-posture-v1.3.3-PROPOSED.json`, `hearthlight-authority-addendum-v1.3.2-PROPOSED.json`, `hearthlight-artifact-manifest-v2-PROPOSED.json` | Proposed contracts | Box | [OBS] proposals |
| Relay hardening (7 files: `server/lib/relay.ts`, `server/app.ts`, `server/lib/wishlist_showcase.ts`, `server/lib/repo_seed_intake.ts`, `src/components/RelayPage.tsx`, `shared/routes.ts`, `src/data/relay.test.ts`) | Fixes in the f88 working tree; originals in `C:\Users\cotta\grok-f88-stage-20261211\orig\` | Repo (uncommitted) | [IN-PROGRESS] — [REPORTED] tsc 0, verify:slice 37/37, build PASS; Kael auditing |
| "One Cart, One Receipt" + Kael multi-slice one-shot | Next build commission | Chat | [CHARTERED] |

---

## 6. Evolution Protocol (How This Charter Grows With the Website)

### 6.1 Status ladder
`chartered → in-progress → verified-in-f88`, plus `experimental` (may sit beside any rung) and `retired` (with reason; never deleted).

| Status | Requires |
|---|---|
| `chartered` | A design in this charter or a linked doc, and a `sourceDocs` pointer |
| `in-progress` | A named builder lane or Relay packet id, and the files being touched |
| `verified-in-f88` | **Evidence object** with: `command` (exact), `exitCode` 0, `repoHead` (full SHA), `receiptId` or `logSha256`, `recordedBy` (principal), `checkedBy` (a *different* principal, L2), `recordedAt`. Self-assertion, a builder's prose report, or a hardcoded boolean never qualifies. |
| `experimental` | A named uncertainty (runtime support, cost, isolation strength) |

If a later check fails or the repo HEAD moves past a change that touches the verified surface, the entry drops to `in-progress` with `staleReason` (mirrors `STALE_INPUT`).

### 6.2 Version rules
- **v1.x (minor, additive):** add fields, entries, or enum values with a default reading. Old readers ignore unknown fields. Bump `schemaVersion` to `charter.v1.1`, `charter.v1.2`, …, and keep the filename `charter-artifact.v1.json`.
- **v2 (major):** only if a field must change meaning or type. Write `charter-artifact.v2.json` beside v1, keep v1 readable for at least one release, and add `supersededBy` to v1.
- **Never:** delete an entry, rename an id, reuse an id, or rewrite history. Retire instead.

### 6.3 Change procedure
1. Edit the JSON first, then the matching Markdown section, in one change.
2. Validate: `node -e "JSON.parse(require('fs').readFileSync('docs/agentic-hearthlands/charter-artifact.v1.json','utf8')); console.log('JSON_OK')"`.
3. Record the change in `changelog[]` in the JSON (date, author principal, summary, evidence ref).
4. Status upgrades to `verified-in-f88` go through a Relay packet with a non-maker accept.
5. Local only. No commit, push, or deploy unless Ky approves that specific action.

### 6.4 How the website consumes it [CHARTERED]
- `/build` capability matrix and `/hearth` read the JSON (or an API that serves it) and render each entry's `status` with its evidence link. An entry with no evidence renders `NOT_RUN`, not a green check.
- Tracks link to their Relay packets and receipts once those exist; until then they show "chartered — no receipt".
- A future `GET /api/charter` serves the same JSON with room-scoped redaction; the file stays the source of truth (L10).

---

Works / Evidence / Risk / Next live in the handoff that delivered this file, not here, so this charter stays a stable reference.
