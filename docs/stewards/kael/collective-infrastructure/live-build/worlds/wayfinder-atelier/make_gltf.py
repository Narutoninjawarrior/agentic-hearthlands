#!/usr/bin/env python3
"""Generate a tiny self-contained glTF 2.0 cube-blockout from the room manifest."""
import base64
import json
import struct
import sys
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "scene-manifest.v1.json"
TARGET = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "wayfinder-atelier.gltf"


def cube_geometry():
    # Face-local vertices keep normals flat and make one reusable cube accessor.
    faces = [
        ((1, 0, 0), ((.5, -.5, -.5), (.5, .5, -.5), (.5, .5, .5), (.5, -.5, .5))),
        ((-1, 0, 0), ((-.5, -.5, .5), (-.5, .5, .5), (-.5, .5, -.5), (-.5, -.5, -.5))),
        ((0, 1, 0), ((-.5, .5, -.5), (-.5, .5, .5), (.5, .5, .5), (.5, .5, -.5))),
        ((0, -1, 0), ((-.5, -.5, .5), (-.5, -.5, -.5), (.5, -.5, -.5), (.5, -.5, .5))),
        ((0, 0, 1), ((.5, -.5, .5), (.5, .5, .5), (-.5, .5, .5), (-.5, -.5, .5))),
        ((0, 0, -1), ((-.5, -.5, -.5), (-.5, .5, -.5), (.5, .5, -.5), (.5, -.5, -.5))),
    ]
    positions, normals, indices = [], [], []
    for face_index, (normal, vertices) in enumerate(faces):
        base = face_index * 4
        positions.extend(component for vertex in vertices for component in vertex)
        normals.extend(normal * 4)
        indices.extend((base, base + 1, base + 2, base, base + 2, base + 3))
    position_bytes = struct.pack("<72f", *positions)
    normal_bytes = struct.pack("<72f", *normals)
    index_bytes = struct.pack("<36H", *indices)
    return position_bytes + normal_bytes + index_bytes


def main():
    scene = json.loads(SOURCE.read_text(encoding="utf-8"))
    if scene.get("schemaVersion") != "hearth.scene3d-room.v1":
        raise SystemExit("unsupported room scene schema")
    nodes = scene.get("nodes", [])
    if not nodes or len(nodes) > 64:
        raise SystemExit("room must contain 1..64 nodes")
    if any(n.get("primitive") != "cube" for n in nodes):
        raise SystemExit("this prototype renderer supports cube blockouts only")
    colors = list(dict.fromkeys(n["color"] for n in nodes))
    material_for = {color: i for i, color in enumerate(colors)}
    blob = cube_geometry()
    b64 = base64.b64encode(blob).decode("ascii")
    position_min, position_max = [-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]
    gltf = {
        "asset": {"version": "2.0", "generator": "Wayfinder Atelier local blockout generator"},
        "scene": 0,
        "scenes": [{"name": scene["title"], "nodes": list(range(len(nodes))), "extras": {"roomId": scene["roomId"], "schemaVersion": scene["schemaVersion"], "units": scene["units"], "upAxis": scene["upAxis"], "dimensions": scene["dimensions"], "description": scene["description"], "blockoutOnly": True}}],
        "nodes": [
            {"name": n["name"], "mesh": material_for[n["color"]], "translation": n["position"], "scale": n["scale"], "extras": {"nodeId": n["id"], "assetSlot": n["assetSlot"], "primitive": n["primitive"], "replaceable": n["replaceable"]}}
            for n in nodes
        ],
        "meshes": [
            {"name": f"Cube blockout {color}", "primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1}, "indices": 2, "material": i, "mode": 4}]}
            for i, color in enumerate(colors)
        ],
        "materials": [
            {"name": f"Blockout {color}", "pbrMetallicRoughness": {"baseColorFactor": [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)] + [1], "metallicFactor": 0.0, "roughnessFactor": 0.9}, "doubleSided": True}
            for color in colors
        ],
        "buffers": [{"byteLength": len(blob), "uri": "data:application/octet-stream;base64," + b64}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": 288, "target": 34962},
            {"buffer": 0, "byteOffset": 288, "byteLength": 288, "target": 34962},
            {"buffer": 0, "byteOffset": 576, "byteLength": 72, "target": 34963},
        ],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": 24, "type": "VEC3", "min": position_min, "max": position_max},
            {"bufferView": 1, "componentType": 5126, "count": 24, "type": "VEC3"},
            {"bufferView": 2, "componentType": 5123, "count": 36, "type": "SCALAR", "min": [0], "max": [23]},
        ],
        "extras": {"sourceManifest": SOURCE.name, "sourceSha256": sha256(SOURCE.read_bytes()).hexdigest(), "allGeometryReplaceable": True},
    }
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(json.dumps(gltf, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{TARGET}\nsha256={sha256(TARGET.read_bytes()).hexdigest()}\nnodes={len(nodes)} colors={len(colors)} bytes={TARGET.stat().st_size}")


if __name__ == "__main__":
    main()
