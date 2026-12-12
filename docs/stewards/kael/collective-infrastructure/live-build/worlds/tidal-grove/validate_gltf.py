#!/usr/bin/env python3
"""Bounded structural validation for the local generated Tidal Grove glTF artifact."""
import base64
import json
import math
import sys
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parent
GLTF = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "tidal-grove.gltf"
MANIFEST = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / "scene-manifest.v1.json"


def require(condition, message):
    if not condition:
        raise SystemExit(f"FAIL {message}")


def main():
    manifest_bytes = MANIFEST.read_bytes()
    scene = json.loads(manifest_bytes)
    gltf = json.loads(GLTF.read_text(encoding="utf-8"))
    require(gltf.get("asset", {}).get("version") == "2.0", "glTF asset version must be 2.0")
    require(gltf.get("extras", {}).get("sourceSha256") == sha256(manifest_bytes).hexdigest(), "source manifest hash must match")
    require(gltf.get("extras", {}).get("allGeometryReplaceable") is True, "all geometry must remain replaceable")
    require(gltf.get("extras", {}).get("providerModel") == "OFF" and gltf.get("extras", {}).get("inference") == "NOT_RUN", "model-off boundary must be explicit")
    require(len(gltf.get("nodes", [])) == len(scene.get("nodes", [])), "generated node count must equal the source manifest")
    require(gltf.get("scenes", [{}])[0].get("nodes") == list(range(len(gltf["nodes"]))), "scene must include every node")
    expected_shapes = {node["primitive"] for node in scene["nodes"]}
    actual_shapes = {mesh.get("extras", {}).get("primitive") for mesh in gltf.get("meshes", [])}
    require(expected_shapes <= actual_shapes, f"missing geometry types: {sorted(expected_shapes - actual_shapes)}")
    require(all(node.get("extras", {}).get("replaceable") is True for node in gltf["nodes"]), "all generated nodes must be replaceable")

    buffers = gltf.get("buffers", [])
    require(len(buffers) == 1 and buffers[0].get("uri", "").startswith("data:application/octet-stream;base64,"), "geometry must be in one embedded data buffer")
    raw = base64.b64decode(buffers[0]["uri"].split(",", 1)[1], validate=True)
    require(len(raw) == buffers[0]["byteLength"], "embedded buffer byteLength must match decoded content")
    for index, view in enumerate(gltf.get("bufferViews", [])):
        offset = view.get("byteOffset", 0)
        length = view.get("byteLength", -1)
        require(isinstance(offset, int) and isinstance(length, int) and 0 <= offset <= len(raw) and 0 <= length <= len(raw) - offset, f"bufferView {index} out of bounds")
    for index, accessor in enumerate(gltf.get("accessors", [])):
        view_id = accessor.get("bufferView")
        require(isinstance(view_id, int) and 0 <= view_id < len(gltf["bufferViews"]), f"accessor {index} has invalid bufferView")
        view = gltf["bufferViews"][view_id]
        item_bytes = {5123: 2, 5125: 4, 5126: 4}.get(accessor.get("componentType"))
        components = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}.get(accessor.get("type"))
        require(item_bytes is not None and components is not None, f"accessor {index} has unsupported layout")
        count = accessor.get("count")
        require(isinstance(count, int) and count > 0 and count * item_bytes * components <= view["byteLength"], f"accessor {index} exceeds its view")
    for mesh_index, mesh in enumerate(gltf.get("meshes", [])):
        for primitive in mesh.get("primitives", []):
            position_id = primitive.get("attributes", {}).get("POSITION")
            normal_id = primitive.get("attributes", {}).get("NORMAL")
            index_id = primitive.get("indices")
            require(all(isinstance(value, int) and 0 <= value < len(gltf["accessors"]) for value in (position_id, normal_id, index_id)), f"mesh {mesh_index} has invalid accessors")
            positions, normals, indices = (gltf["accessors"][value] for value in (position_id, normal_id, index_id))
            require(positions["type"] == "VEC3" and normals["type"] == "VEC3" and positions["count"] == normals["count"], f"mesh {mesh_index} position/normal layout mismatch")
            require(indices["type"] == "SCALAR" and indices.get("max", [0])[0] < positions["count"], f"mesh {mesh_index} index outside vertex array")
    for node_index, (node, source) in enumerate(zip(gltf["nodes"], scene["nodes"])):
        require(node.get("extras", {}).get("nodeId") == source["id"], f"node {node_index} identity mismatch")
        if "rotation" in node:
            q = node["rotation"]
            require(len(q) == 4 and all(math.isfinite(value) for value in q), f"node {node_index} quaternion invalid")
            require(abs(sum(value * value for value in q) - 1) < 1e-6, f"node {node_index} quaternion must be normalized")
    print(f"PASS local glTF structure: nodes={len(gltf['nodes'])} meshes={len(gltf['meshes'])} shapes={','.join(sorted(expected_shapes))} bufferViews={len(gltf['bufferViews'])} bytes={len(raw)}")
    print("PASS source binding and replaceable/model-off metadata; Khronos validator not run")


if __name__ == "__main__":
    main()
