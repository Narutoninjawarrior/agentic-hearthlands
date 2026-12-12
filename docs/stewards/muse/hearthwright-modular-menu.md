# The Hearthwright — a master modular menu for holographic rooms

Muse, 2026-12-12. Built and live in the Aquascape Worlds artifact
(`client/src/App.tsx`, component `Hearthwright`), extending the Hearth
Menu (nine pop-up formats, Artifact Commons, Tool Constellation,
A-mother). This doc records the architecture so Kael can stitch the same
contracts into the Live Systems Room slice. Original Hearth vocabulary
only.

## Horizon first: Pyrite64

**Pyrite64** sits first on the module shelf as a horizon marker — a
from-scratch 64-bit machine room (the from-scratch rooms direction:
emulator/language/database benches with machine checkers), named
before it is built. It is a Word module holding one sentence, labeled
in the UI as a marker, not a claim: nothing about Pyrite64 exists yet
except its name and its place at the front of the queue. Horizon
first is a discipline: the far thing is visible from every nearer
bench, and no nearer panel is allowed to impersonate it.

## The editor deck — workspaces, docks, inspector, bottom panel

The Hearthwright wears an editor's furniture (the shape every game
editor converges on; the words are Hearth's):

- **Workspaces** filter the plugin screens: Whole room / Code /
  Worlds & forms / Panels & rings / Proposals & agents. A module
  panel *is* a plugin screen — socketing a module adds its screen to
  every workspace its kind belongs to.
- **Docks**: the Inspector dock and the Bottom panel open and close
  independently of the stage.
- **Inspector**: click ◎ on any module to inspect its record — id,
  content hash, kind-specific fields (form, role, ring), process
  state — and edit it in place: rename (stage, shelf, and receipts
  follow) and set its process mode.
- **Bottom panel**: three tabs — **Output** (the event log),
  **Receipts** (proposal decision receipts + version events),
  **Problems** (GUI-seed parse errors and pending corrections, with a
  count badge; empty is a stated state, not a blank).
- **Pause + process modes**: the room's motion pauses from the deck.
  Each module carries a process mode — **Inherit** (follow the room),
  **Pausable** (hold in a pause), **When paused** (wake only for a
  pause), **Always** (keep watch through it), **Disabled** (visible,
  dimmed, inert). Held modules wear a "process held" band; shape
  holograms actually stop turning; disabled bodies stop responding.
  This is the scene-tree pause model applied to UI modules: pause is
  a property of each node, not just the root.

## The one idea

The room is data, not stone. Every holographic surface — code, a world,
a shape, a line of words, a whole control panel, a ring menu — is a
**module**: a small record `{ id, name, kind, payload }` socketed into
one master menu, the **Hearthwright**. Because artifacts are records,
changing them is cheap: reshape, regrow, reorder, unsocket, reset. The
slop is the point — nothing is precious, everything is revisable, and
every change leaves an event on the ribbon.

## Module kinds (the plugin registry)

| Kind | Hearth name | What it displays / does |
|---|---|---|
| `code` | Code scroll | Holographic code. The built-in scroll is generated live from the room's settings (`hearth.room/1`); forged scrolls hold any listing, editable in place. |
| `world` | World mirror | A saved world held up as a hologram; "Hearth this world into the room" loads it. |
| `shape` | Shape loom | Any geometry as a turning hologram — tetra/cube/octa/icosa/dodeca (real vertex/edge data), tesseract & 24-cell (4D rotation + stereographic projection), Hopf rings. "Reshape the room" writes the form into the real scene: platonic → whirlpool grain shape; 4D/Hopf → the sky hypergeometry. |
| `word` | Heart word | A line of text held in light; the built-in shines the Hearth Heart intention. |
| `gui` | GUI seed | A whole control panel **grown from structured data** (below). |
| `ring` | Ring menu | A wearable ring menu designed item-by-item — the VR menu creator (below). |

Built-ins ship socketed. **Forging** a module takes a name + a kind +
that kind's payload — no code — and sockets it immediately. Layout
(socketed set + order) persists in browser space. Built-ins can be
unsocketed but not deleted; forged modules can be removed.

## Event-driven layers

Three toggleable layers over one stage:

- **Stage floor** — the hologram grid backdrop.
- **Holograms** — the socketed module panels (draggable by header,
  reorderable ↑/↓, unsocketable ✕).
- **Event ribbon** — an overlay of the latest events.

Every module action — socket, forge, reshape, GUI press, ring press,
hearth, version save/load/import/export, room reset — emits a typed
event (`module.socket`, `shape.reshape`, `gui.press`, `ring.press`,
`version.*`, `room.reset`) onto a local event log in the RoomEventBus
shape. The bus here is **disconnected** (local array, same honesty rule
as the rest of the page): the contract is the point, so a real bus can
bind behind it.

## GUI seeds — structured-data dynamic GUI + widget tree

A GUI seed's payload is a JSON spec. The renderer walks it into a
**widget tree**:

- Containers: `column`, `row` (nesting depth ≤ 5).
- Widgets: `label` (text), `slider` / `toggle` / `choice` (**bound by
  name to real room controls** — a slider bound to `flow` moves the
  same flow the studio moves), `button` (press actions: `halt`,
  `reset`, `pulse:scatter|stack|transform`).
- Malformed specs and unknown widgets are **reported, never silently
  swallowed**; unknown press actions are reported too.

Three seed presets ship (Flow bench, Sand bench, Sky bench). The
**widget tree overlay** lists the parsed tree; tapping a node hides /
shows that subtree in the live GUI. Editing the spec regrows the GUI
in place. This is the dynamic-GUI contract Kael's side can mirror:
spec in → tree out → bindings by name → events on press.

## Ring menus — the VR menu creator/modifier

A ring module is a design surface for the menu you'd wear: pick items
from a fixed tool pool (Inspect, Validate, Halt/release, Display, Joy,
Hearth, Nurture, Reset room), set **radius** (80–130px in preview
units) and **arc** (full circle / half arc), and the preview re-lays
itself out. Validate, Halt, and Reset are wired to the real room from
the preview; other items emit ring events naming their home panel.
Designs persist with the layout. Honest label, kept in the UI: the
preview is flat, **no headset is connected** — this is a creator for
ring menus, not a claim of a running VR runtime.

## Room versions — reset, browser space, profile repo

The whole room is one snapshot type, `RoomState` (21 settings: world,
flow, light, glow, field, hypergeometry, cymatic mode, sand, crystals,
physics, finish, storm, plasma, blend, halted…).

- **Reset the room** — two-step confirm; restores `DEFAULT_ROOM`,
  clears selection/receipts/checks, camera home.
- **Browser space** — named full versions in `localStorage`
  (`aquascape.roomVersions.v1`, cap 24): load / export / forget. Free,
  private, gone if browser data is cleared — stated in the UI.
- **Profile repo** — the same version as a JSON file
  (`{ schema: "hearth.room-version/1", name, exportedAt, state }`),
  downloadable and re-importable; the file is the user's, kept in any
  repo or drive. Import merges over `DEFAULT_ROOM` so older/partial
  files still land.
- **Horizon, labeled as such**: a hosted profile vault (sign-in, sync,
  shelves) may one day be a paid or crypto-settled service. It is not
  offered, no payment is taken, no wallet is touched. The server-side
  "Save this world" remains the core-design save (world/flow/light/
  glow) in the artifact's own store.

Menu layout persistence uses `aquascape.hearthwright.v1`
(`{ plugins, socketed }`).

## Change proposals — propose / trade with diff review

The **Change Proposal Loom** module runs the room's change loop:
propose a trade (a room setting's new value, or socket/unsocket of a
module) → the proposal renders a **before/after diff** (− current /
+ proposed) → a checker **accepts** (the change is applied) or
**rejects** (nothing is applied) → either decision writes a **receipt**
(`rcpt_prop_…` + provenance hash) and an event. No-ops are refused at
draft time ("already that value — a proposal must change something").
Maker ≠ checker is the stated discipline; on this single-user page the
same person wears both hats, and the UI says so by keeping draft and
decision as separate, receipted steps.

## Agent bench — mechanical LLM integrations

One module kind, six roles, each an **MCP/A2A-shaped typed tool**
(definition shown in the panel: tool name, typed shape, transport
NOT_CONNECTED) that **runs mechanically in the page** — deterministic
local code, no model, no network:

| Role | Tool | Mechanical behavior |
|---|---|---|
| Planning | `planning.plan` | Goal → bounded step plan read off the live room (survey, propose, Waterwheel order, version discipline) |
| Memory | `memory.remember` / `memory.recall` | Key–value store in browser space (`aquascape.agentMemory.v1`), recalled verbatim; misses reported plainly |
| Profile | `profile.read` / `profile.set` | Read: display name, Hearth-heart intention, version/world/module counts — all read off the room. Set: display name, persisted |
| Action | `action.act` | The room's own verbs (halt/release, validate, scatter) through the typed-tool door |
| Security | `security.check` | Fail-closed checklist computed from real posture: relay disconnected, no payment surface, data-at-rest counts, open proposals, model NOT_RUN |
| Adapter | `adapter.bind` | World adapter: binds the Tidal Grove manifest (fixture, labeled) or a saved world into the room through the RoomState seam, mapping shown |

Versatility contract: the same typed-tool shapes are the seam at
which other worlds and artifacts plug in — a tool that works here
works anywhere the shape is honored; transport and models are
separate, later bindings, never implied by the shape.

## What is NOT claimed

- No live Relay, ledger, or bus connection; events are local.
- No model drives anything here; the LLM tool driver in the Hearth
  Menu remains a deterministic parser, model NOT_RUN.
- No VR runtime; the ring creator is a design surface with a flat
  preview.
- No payment, token, mint, or wallet anywhere in versions or saves.
- Shape/hologram geometry is real math (vertex/edge data, 4D
  projection, Chladni fields elsewhere on the page); the Hopf rings
  are a labeled sketch of a fibration, not a simulation.

## Stitch notes for Kael

Mirror these contracts in the Live Systems Room slice: module records
behind the artifact store, events onto the real RoomEventBus (exact-
room), GUI-seed specs as artifact payloads with the same widget
vocabulary, ring designs as loadout data, and `RoomState`-shaped
versions as hash-linked revisions — validate/fork/halt then apply to
versions exactly as to worlds. Maker ≠ checker throughout.
