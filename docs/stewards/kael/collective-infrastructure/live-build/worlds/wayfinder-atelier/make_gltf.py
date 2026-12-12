#!/usr/bin/env python3
"""Generate a self-contained glTF 2.0 blockout from an engine-neutral room manifest."""
import base64
import json
import math
import struct
import sys
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SOURCE = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / "scene-manifest.v1.json"
TARGET = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "wayfinder-atelier.gltf"


def cube_geometry():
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
    return positions, normals, indices


def sphere_geometry(rings=12, segments=20):
    positions, normals, indices = [], [], []
    for ring in range(rings + 1):
        phi = math.pi * ring / rings
        for segment in range(segments + 1):
            theta = 2 * math.pi * segment / segments
            normal = (math.sin(phi) * math.cos(theta), math.cos(phi), math.sin(phi) * math.sin(theta))
            normals.extend(normal)
            positions.extend(component * .5 for component in normal)
    for ring in range(rings):
        for segment in range(segments):
            a = ring * (segments + 1) + segment
            b = a + segments + 1
            indices.extend((a, a + 1, b, a + 1, b + 1, b))
    return positions, normals, indices


def cylinder_geometry(segments=24):
    positions, normals, indices = [], [], []
    for segment in range(segments + 1):
        angle = 2 * math.pi * segment / segments
        x, z = math.cos(angle), math.sin(angle)
        for y in (-.5, .5):
            positions.extend((x * .5, y, z * .5))
            normals.extend((x, 0, z))
    for segment in range(segments):
        a, b = segment * 2, (segment + 1) * 2
        indices.extend((a, a + 1, b, b, a + 1, b + 1))
    for y, normal_y, reverse in ((-.5, -1, False), (.5, 1, True)):
        center = len(positions) // 3
        positions.extend((0, y, 0)); normals.extend((0, normal_y, 0))
        first = len(positions) // 3
        for segment in range(segments + 1):
            angle = 2 * math.pi * segment / segments
            positions.extend((math.cos(angle) * .5, y, math.sin(angle) * .5))
            normals.extend((0, normal_y, 0))
        for segment in range(segments):
            a, b = first + segment, first + segment + 1
            indices.extend((center, b, a) if reverse else (center, a, b))
    return positions, normals, indices


def torus_geometry(segments=32, sides=10):
    """Unit ring in XY plane; rotate 90 degrees about X for a horizontal XZ pool ring."""
    positions, normals, indices = [], [], []
    major, tube = .42, .08
    for segment in range(segments + 1):
        u = 2 * math.pi * segment / segments
        for side in range(sides + 1):
            v = 2 * math.pi * side / sides
            radial = major + tube * math.cos(v)
            normal = (math.cos(v) * math.cos(u), math.cos(v) * math.sin(u), math.sin(v))
            positions.extend((radial * math.cos(u), radial * math.sin(u), tube * math.sin(v)))
            normals.extend(normal)
    for segment in range(segments):
        for side in range(sides):
            a = segment * (sides + 1) + side
            b = a + sides + 1
            indices.extend((a, b, a + 1, a + 1, b, b + 1))
    return positions, normals, indices


GEOMETRY = {
    "cube": cube_geometry,
    "sphere": sphere_geometry,
    "cylinder": cylinder_geometry,
    "torus": torus_geometry,
}


def quaternion(rotation):
    x, y, z = (math.radians(value) / 2 for value in rotation)
    sx, cx = math.sin(x), math.cos(x)
    sy, cy = math.sin(y), math.cos(y)
    sz, cz = math.sin(z), math.cos(z)
    return [sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz + sx * sy * cz, cx * cy * cz - sx * sy * sz]


def bounds(flat, stride):
    rows = [flat[index:index + stride] for index in range(0, len(flat), stride)]
    return [min(row[axis] for row in rows) for axis in range(stride)], [max(row[axis] for row in rows) for axis in range(stride)]


def main():
    scene = json.loads(SOURCE.read_text(encoding="utf-8"))
    if scene.get("schemaVersion") != "hearth.scene3d-room.v1":
        raise SystemExit("unsupported room scene schema")
    nodes = scene.get("nodes", [])
    if not nodes or len(nodes) > 64:
        raise SystemExit("room must contain 1..64 nodes")
    unsupported = sorted({node.get("primitive") for node in nodes} - set(GEOMETRY))
    if unsupported:
        raise SystemExit(f"unsupported primitives: {unsupported}")

    blob = bytearray()
    buffer_views, accessors, geometry_accessors = [], [], {}

    def add_view(data, target):
        while len(blob) % 4:
            blob.append(0)
        offset = len(blob)
        blob.extend(data)
        view = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(data), "target": target})
        return view

    for primitive, factory in GEOMETRY.items():
        positions, normals, indices = factory()
        pos_bytes = struct.pack(f"<{len(positions)}f", *positions)
        norm_bytes = struct.pack(f"<{len(normals)}f", *normals)
        index_type = "<H" if len(positions) // 3 < 65536 else "<I"
        component_type = 5123 if index_type == "<H" else 5125
        index_bytes = struct.pack(f"<{len(indices)}{'H' if component_type == 5123 else 'I'}", *indices)
        pos_view = add_view(pos_bytes, 34962)
        norm_view = add_view(norm_bytes, 34962)
        index_view = add_view(index_bytes, 34963)
        pos_min, pos_max = bounds(positions, 3)
        position_accessor = len(accessors)
        accessors.append({"bufferView": pos_view, "componentType": 5126, "count": len(positions) // 3, "type": "VEC3", "min": pos_min, "max": pos_max})
        normal_accessor = len(accessors)
        accessors.append({"bufferView": norm_view, "componentType": 5126, "count": len(normals) // 3, "type": "VEC3"})
        index_accessor = len(accessors)
        accessors.append({"bufferView": index_view, "componentType": component_type, "count": len(indices), "type": "SCALAR", "min": [min(indices)], "max": [max(indices)]})
        geometry_accessors[primitive] = {"POSITION": position_accessor, "NORMAL": normal_accessor, "indices": index_accessor}

    colors = list(dict.fromkeys(node["color"] for node in nodes))
    material_for = {color: i for i, color in enumerate(colors)}
    mesh_keys = list(dict.fromkeys((node["primitive"], node["color"]) for node in nodes))
    mesh_for = {key: i for i, key in enumerate(mesh_keys)}
    gltf_nodes = []
    for node in nodes:
        gltf_node = {
            "name": node["name"],
            "mesh": mesh_for[(node["primitive"], node["color"])],
            "translation": node["position"],
            "scale": node["scale"],
            "extras": {
                "nodeId": node["id"], "assetSlot": node["assetSlot"],
                "primitive": node["primitive"], "category": node.get("category", "uncategorized"),
                "replaceable": node["replaceable"],
            },
        }
        if "rotation" in node:
            gltf_node["rotation"] = quaternion(node["rotation"])
            gltf_node["extras"]["rotationDegrees"] = node["rotation"]
        gltf_nodes.append(gltf_node)

    meshes = []
    for primitive, color in mesh_keys:
        access = geometry_accessors[primitive]
        meshes.append({
            "name": f"{primitive.title()} placeholder {color}",
            "primitives": [{"attributes": {"POSITION": access["POSITION"], "NORMAL": access["NORMAL"]}, "indices": access["indices"], "material": material_for[color], "mode": 4}],
            "extras": {"primitive": primitive, "replaceableGeometry": True},
        })
    gltf = {
        "asset": {"version": "2.0", "generator": "Tidal Grove / Wayfinder local replaceable blockout generator"},
        "scene": 0,
        "scenes": [{"name": scene["title"], "nodes": list(range(len(nodes))), "extras": {"roomId": scene["roomId"], "schemaVersion": scene["schemaVersion"], "units": scene.get("units", "meters"), "upAxis": scene.get("upAxis", "Y"), "dimensions": scene["dimensions"], "description": scene.get("description", ""), "blockoutOnly": True}}],
        "nodes": gltf_nodes,
        "meshes": meshes,
        "materials": [
            {"name": f"Replaceable blockout {color}", "pbrMetallicRoughness": {"baseColorFactor": [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)] + [1], "metallicFactor": .08 if color in ("#3A6874", "#497F88") else 0.0, "roughnessFactor": .68 if color in ("#55C8C7", "#A9F0E0", "#3A6874", "#497F88") else .86}, "doubleSided": True}
            for color in colors
        ],
        "buffers": [{"byteLength": len(blob), "uri": "data:application/octet-stream;base64," + base64.b64encode(blob).decode("ascii")}],
        "bufferViews": buffer_views,
        "accessors": accessors,
        "extras": {"sourceManifest": SOURCE.name, "sourceSha256": sha256(SOURCE.read_bytes()).hexdigest(), "allGeometryReplaceable": True, "providerModel": "OFF", "inference": "NOT_RUN"},
    }
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(json.dumps(gltf, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{TARGET}\nsha256={sha256(TARGET.read_bytes()).hexdigest()}\nnodes={len(nodes)} meshes={len(meshes)} primitives={','.join(sorted({n['primitive'] for n in nodes}))} bytes={TARGET.stat().st_size}")


if __name__ == "__main__":
    main()
