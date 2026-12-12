# Bellows isolated builders

Bellows provides a dependency-free, inert JSON API for constructing and validating bounded `intent -> proposal graph` values. It is deliberately not an executor, scheduler, approval system, trace authority, artifact store, or network client.

## API

`bellows.mjs` exports:

- `buildForm(options)` — deterministic `form.define` proposal.
- `buildDeclarativeDataPipeline(options)` — deterministic ordered `pipeline.map`/`pipeline.filter` proposal; steps are data only.
- `buildWasm4Metadata(options)` — bounded WASM4 metadata proposal (1–160 dimensions, 1–4 `#RRGGBB` palette colors, 1–4 memory pages); it does not compile or run WASM.
- `build3DRoomScene(options)` — inert `scene3d.describe-room` proposal with bounded dimensions and up to 64 replaceable cube, sphere, cylinder, or torus placeholders. It does not create or publish a live room.
- `validateBellows(value, options)` — returns a deterministic array of validation errors; an empty array is valid.
- `assertValidBellows(value, options)` — throws `TypeError` on invalid data and otherwise returns the same value.
- `validateComponentGraph(value, options)` — alias for the proposal graph validator.
- `deterministicJson(value)` and the exported vocabulary/limits constants.

The validator enforces exact fields, finite allowlisted components and actions, action/component pairing, scalar argument types, HTML/script/arbitrary-URL rejection, lower-case SHA-256 artifact hashes, a non-empty proposal precondition set, complete matching operation bindings for every precondition, allowlisted capabilities declared by the proposal and granted by the caller, operation/cost/byte aggregate budgets, hard collection limits, dependency references, duplicate IDs, and DAG acyclicity. The scene builder bounds room dimensions, node count, transforms, primitive vocabulary and colors, and insists that every blockout node is replaceable. Inputs are treated as untrusted data; malformed shapes produce errors rather than being traversed as trusted structures.

## Connecting an artifact store

The caller owns the artifact store. Before accepting a proposal, look up each `artifactPreconditions[].artifactId` in that store and compare its canonical content digest to the supplied `sha256`. For every operation, the corresponding `artifactHashes` entry must equal the proposal-level precondition. A store adapter should be read-only during validation and must not infer approval or authority from a valid result. Bellows does not fetch, lock, mutate, or upload artifacts.

A minimal integration is:

```js
const errors = validateBellows(proposal, { grantedCapabilities: actorCapabilities });
if (errors.length) throw new Error(errors.join('; '));
for (const precondition of proposal.artifactPreconditions) {
  if (await store.sha256(precondition.artifactId) !== precondition.sha256) throw new Error('artifact changed');
}
// A separate, explicitly authorized system may review the inert graph.
```

The caller must supply `grantedCapabilities`; if it is omitted or not an array, Bellows treats the trusted grant set as empty. A capability must therefore be both declared by the proposal and present in caller-supplied grants. This option is only an input to validation; Bellows cannot grant capabilities or make an authorization claim. Validity is local structural evidence, not identity, authorization, approval, or proof of execution. No raw HTML, arbitrary URL, script, shell/tool action, dynamic component, or execution callback is accepted. The implementation has no third-party package dependency and performs no filesystem or network writes.

## Limitations

The validator does not cryptographically sign proposals, authenticate actors, resolve artifact content, guarantee that a later store read is unchanged, or execute a pipeline/form/WASM/3D action. It does not provide a persistent audit trail or automatic approval. Schema files describe the JSON envelope and vocabulary; semantic cross-field checks (hash matching and cycle checks) remain in `bellows.mjs`. The Tidal Grove Womb1 route stores a Bellows-validated inert proposal as a local receipt; it does not run scene operations. The generated Wayfinder and Tidal Grove glTFs are replaceable blockouts, not engine-ready rooms or shipped worlds. See [README-systems-room.md](./README-systems-room.md) for integration boundaries.
