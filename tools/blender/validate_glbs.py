#!/usr/bin/env python3
"""Validate exported car GLBs: parse, node contract, orientation, bounds, tris.
Usage: python3 tools/blender/validate_glbs.py [car_id ...]"""
import json, os, struct, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
GLB_DIR = os.path.join(ROOT, "public", "assets", "cars")

def load_glb(path):
    data = open(path, "rb").read()
    magic, version, length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "bad magic"
    clen, ctype = struct.unpack_from("<II", data, 12)
    assert ctype == 0x4E4F534A, "first chunk not JSON"
    return json.loads(data[20:20 + clen]), len(data)

def world_positions(gltf):
    """Node name -> world translation (our hierarchy has no scaled/rotated parents
    above steer nodes except identity, so summing translations is exact here;
    rotations are identity on empties)."""
    pos = {}
    def walk(idx, acc):
        node = gltf["nodes"][idx]
        t = node.get("translation", [0, 0, 0])
        w = [acc[i] + t[i] for i in range(3)]
        if "name" in node: pos[node["name"]] = w
        for c in node.get("children", []): walk(c, w)
    for root in gltf["scenes"][gltf.get("scene", 0)]["nodes"]:
        walk(root, [0, 0, 0])
    return pos

def bounds_and_tris(gltf):
    lo = [1e9] * 3; hi = [-1e9] * 3; tris = 0
    pos = world_positions(gltf)
    def walk(idx, acc):
        nonlocal tris
        node = gltf["nodes"][idx]
        t = node.get("translation", [0, 0, 0])
        w = [acc[i] + t[i] for i in range(3)]
        if "mesh" in node:
            for prim in gltf["meshes"][node["mesh"]]["primitives"]:
                acc_pos = gltf["accessors"][prim["attributes"]["POSITION"]]
                for i in range(3):
                    lo[i] = min(lo[i], acc_pos["min"][i] + w[i])
                    hi[i] = max(hi[i], acc_pos["max"][i] + w[i])
                if "indices" in prim:
                    tris += gltf["accessors"][prim["indices"]]["count"] // 3
                else:
                    tris += acc_pos["count"] // 3
        for c in node.get("children", []): walk(c, w)
    for root in gltf["scenes"][gltf.get("scene", 0)]["nodes"]:
        walk(root, [0, 0, 0])
    return lo, hi, tris

REQUIRED = ["body", "glass", "lights_head", "lights_tail",
            "steer_FL", "steer_FR", "steer_RL", "steer_RR",
            "wheel_FL", "wheel_FR", "wheel_RL", "wheel_RR",
            "tyre_FL", "rim_FL", "brake_FL"]
MATS = ["paint", "glass", "tyre", "rim", "chrome", "carbon",
        "light_head", "light_tail", "plate", "interior"]

def check(cid):
    path = os.path.join(GLB_DIR, cid + ".glb")
    gltf, size = load_glb(path)
    names = [n.get("name", "") for n in gltf["nodes"]]
    missing = [r for r in REQUIRED if r not in names]
    mats = [m.get("name", "") for m in gltf.get("materials", [])]
    missing_mats = [m for m in MATS if m not in mats and not (m == "interior" and cid.startswith("traffic_"))]
    pos = world_positions(gltf)
    lo, hi, tris = bounds_and_tris(gltf)
    problems = []
    if missing: problems.append(f"missing nodes {missing}")
    if missing_mats: problems.append(f"missing materials {missing_mats}")
    # orientation: nose -Z in glTF/Three
    if not (pos["steer_FL"][2] < pos["steer_RL"][2]): problems.append("front wheels not toward -Z")
    if abs(lo[1]) > 0.02: problems.append(f"ground y_min={lo[1]:.3f} != 0")
    if abs((lo[0] + hi[0]) / 2) > 0.06: problems.append(f"x not centred {(lo[0]+hi[0])/2:.3f}")
    if abs((lo[2] + hi[2]) / 2) > 0.35: problems.append(f"z not centred {(lo[2]+hi[2])/2:.3f}")
    dims = [round(hi[i] - lo[i], 2) for i in range(3)]
    print(f"{cid:16s} {size//1024:5d} KB  {tris:6d} tris  WxHxL={dims}  "
          f"y_min={lo[1]:.3f}  FL_z={pos['steer_FL'][2]:.2f} RL_z={pos['steer_RL'][2]:.2f}  "
          f"{'OK' if not problems else 'PROBLEMS: ' + '; '.join(problems)}")
    return dict(id=cid, kb=size // 1024, tris=tris, dims=dims, problems=problems,
                nodes=sorted(set(names)), materials=mats)

if __name__ == "__main__":
    ids = sys.argv[1:] or sorted(f[:-4] for f in os.listdir(GLB_DIR) if f.endswith(".glb"))
    out = [check(i) for i in ids]
    bad = [r for r in out if r["problems"]]
    print(f"\n{len(out)} GLBs parsed, {len(bad)} with problems")
    sys.exit(1 if bad else 0)
