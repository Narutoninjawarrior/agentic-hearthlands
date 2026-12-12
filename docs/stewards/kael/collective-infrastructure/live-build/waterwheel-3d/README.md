# Waterwheel Receipt Observatory

A dependency-free, offline-capable browser view of Waterwheel receipts, parent-child branches, and recorded model outputs. It turns the actual `integrationExample()` output from this local Waterwheel module into a rotatable, clickable 3D graph; the right panel exposes the selected node's hashes and stored payload.

## Run

From this directory, regenerate the deterministic sample and serve the static folder on loopback:

```sh
node make_demo.mjs
python3 -m http.server 8765 --bind 127.0.0.1
```

Open `http://127.0.0.1:8765/`. Drag to rotate, scroll to zoom, click a node to inspect, or open a `waterwheel.scene-data.v1` JSON file. The viewer reads no network endpoints other than its same-origin sample file; importing JSON is local file input. There are no external scripts, models, or image dependencies.

## Data and boundaries

- `make_demo.mjs` calls `integrationExample()` from `../waterwheel.mjs`; the sample contains three real local demo receipts and one stored model output. It is labelled `LOCAL_FIXTURE_ONLY` and never implies Relay or production provenance.
- `waterwheel.scene-data.v1.schema.json` documents the bounded data contract. `app.js` has a small, explicit runtime validator for the material constraints (bounded JSON size, local-fixture boundary, verified local receipt-tree integrity, unique IDs, valid hashes, bounded coordinates, and parent references); it is not a general JSON Schema engine.
- Node labels and colors are presentation cues. The full selected receipt/output data and its source hash are shown in the inspector; colors, placement, or a visual pass do not imply approval.
- The viewer never calls an LLM, reruns a recorded model output, executes a tool, changes a receipt, or communicates with other apps. Future multi-application and mechanical-LLM adapters should produce typed, hash-bound Bellows proposals, then require a separate authorized executor and review path.
