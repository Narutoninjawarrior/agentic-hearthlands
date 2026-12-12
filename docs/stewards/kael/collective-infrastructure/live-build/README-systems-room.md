# Local Systems Room adapter

This adapter connects the local coordination workbench to the repository’s actual `HearthLedger`, `RoomEventBus`, artifact store, and Waterwheel receipt store. It is enabled only when those dependencies and the explicit `enableSystemsRoom: true` flag are injected into `server.mjs`; it is a local prototype adapter, not a production or Relay connection.

## Routes

- `GET /api/systems/rooms/:roomSlug` returns a `hearth.systems-room-read.v1` exact-room snapshot: ledger packets, receipts, reviews, quorum decisions and matching events; artifacts; Waterwheel receipts; the model-off Womb1 recipe and candidate count; and exact-room `RoomEventBus` replay.
- `GET /api/systems/rooms/:roomSlug/stream` streams exact-room `RoomEventBus` events, supports `Last-Event-ID` replay, signals replay gaps for snapshot resync, and closes when its short-lived read capability expires.
- `POST /api/systems/rooms/:roomSlug/womb1/compare` records a deterministic local comparison receipt and never selects a winner.
- `POST /api/systems/rooms/:roomSlug/womb1/validate` checks the bounded manifest, builds and validates inert Bellows proposal data, and stores a local receipt. It does not execute a proposal.
- `POST /api/systems/rooms/:roomSlug/womb1/fork` creates an idempotent Waterwheel child receipt only when the parent belongs to that room.
- `POST /api/systems/rooms/:roomSlug/womb1/halt` records `HALTED`, `activeInference: false`, and `operationsExecuted: 0`.

All routes require a room-scoped capability. Writes also require a fresh connected posture; a disconnected or stale posture is read-only. The Systems Room routes are disabled unless explicitly configured. The event bridge `publishLedgerRoomEvent` is an explicit caller action; the harness does not claim an automatic production ledger subscription.

## Scene and evidence

[Tidal Grove](./worlds/tidal-grove/) is a replaceable 57-node solarpunk waterworld blockout with stepped falls, whirlpool rings, a Waterwheel, solar canopy, aquaponic beds and commons. The browser canvas is an isometric preview; the generated self-contained glTF is the scene artifact. Bellows and Womb1 accept only bounded data and keep provider inference off.

Run the focused adapter and workbench tests from the repository root:

```sh
node --test docs/stewards/kael/collective-infrastructure/live-build/*.test.mjs
node docs/stewards/kael/collective-infrastructure/live-build/viewer/browser-smoke.mjs
```

The browser smoke uses an isolated loopback server with ephemeral test capabilities and fixtures. It does not contact Relay or mutate a live store.

## Authority boundaries

The local ledger adapter is real in-repo code over real local interfaces, but its source is `LOCAL_IN_REPO_HEARTH_LEDGER_ADAPTER`. Relay is `NOT_CONNECTED`; production authority is `NOT_VERIFIED`; model status is `OFF` and inference is `NOT_RUN`; approval is `NOT_GRANTED`; independent maker/checker is `NOT_RUN`. The browser, screenshots, schema checks and receipts are local evidence only. The geometry is blockout art, not a polished game scene or deployed room.
