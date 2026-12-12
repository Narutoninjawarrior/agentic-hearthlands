# Wayfinder Atelier — 3D room blockout

This is a new, engine-neutral room concept for the local coordination harness. The source of truth is `scene-manifest.v1.json`; all 14 nodes are cube placeholders with explicit `assetSlot` values so artist-provided meshes can replace them later. The open +Z entry, rear map board, central beacon table, workbench, and lantern positions create a navigators' workshop that could host a room-linked Waterwheel observatory. Its generator also accepts another bounded room manifest; [Tidal Grove](../tidal-grove/) uses the shared cube, sphere, cylinder, and torus geometry code.

Build a self-contained glTF 2.0 file with only Python's standard library:

```sh
python3 make_gltf.py
```

The generated `wayfinder-atelier.gltf` embeds its geometry and includes the source-manifest SHA-256 in glTF `extras`. Tidal Grove uses the two-argument form `python3 make_gltf.py <target.gltf> <source-manifest.json>` and validates its source binding with its own `validate_gltf.py`. These remain replaceable blockouts, not a game-engine project, polished art pack, room publication, or deployed world. The separate `../../waterwheel-3d/` viewer demonstrates how local receipt data can be spatially inspected without making the room itself authoritative.
