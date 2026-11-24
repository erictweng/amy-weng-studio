"""Copy a few named nodes out of a meshopt-compressed GLB, keeping their compressed data as-is.

  python3 site/model/tools/glb_subset.py site/live/assets/world.glb site/model/assets/building.glb building
  python3 site/model/tools/glb_subset.py site/live/assets/world.glb site/model/assets/mountains.glb mountains

The model page only needs her building (18 KB) and, outside the default downward view, the mountains;
the full live-hub GLB (8.4 MB: forest, terrain, hero plants) was being downloaded for them.
Buffer 0 holds the real bytes (meshopt streams + plain views); buffer 1 is the meshopt fallback
(no bytes, sized to the decoded data).
"""
import json, struct, sys

src, dst, *names = sys.argv[1:]
b = open(src, "rb").read()
jl = struct.unpack("<I", b[12:16])[0]
j = json.loads(b[20:20 + jl])
bin0 = b[20 + jl + 8:]

nodes = [n for n in j["nodes"] if n.get("name") in names]
assert len(nodes) == len(names), [n.get("name") for n in j["nodes"]]
acc_map, bv_map, mat_map, mesh_map = {}, {}, {}, {}
out = {k: [] for k in ("nodes", "meshes", "accessors", "bufferViews", "materials")}
data0, fallback_len = bytearray(), 0

def pad4(n): return (n + 3) & ~3

def copy_bv(i):
    global fallback_len
    if i in bv_map: return bv_map[i]
    v = dict(j["bufferViews"][i]); ext = v.get("extensions", {}).get("EXT_meshopt_compression")
    if ext:
        e = dict(ext); start = len(data0)
        data0.extend(bin0[ext["byteOffset"]:ext["byteOffset"] + ext["byteLength"]]); data0.extend(b"\0" * (pad4(len(data0)) - len(data0)))
        e["byteOffset"] = start
        v["extensions"] = {"EXT_meshopt_compression": e}
        v["buffer"] = 1; v["byteOffset"] = fallback_len; fallback_len = pad4(fallback_len + v["byteLength"])
    else:
        start = len(data0)
        data0.extend(bin0[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]); data0.extend(b"\0" * (pad4(len(data0)) - len(data0)))
        v["buffer"] = 0; v["byteOffset"] = start
    bv_map[i] = len(out["bufferViews"]); out["bufferViews"].append(v)
    return bv_map[i]

def copy_acc(i):
    if i not in acc_map:
        a = dict(j["accessors"][i]); a["bufferView"] = copy_bv(a["bufferView"])
        acc_map[i] = len(out["accessors"]); out["accessors"].append(a)
    return acc_map[i]

for n in nodes:
    n = dict(n)
    if "mesh" in n:
        mi = n["mesh"]
        if mi not in mesh_map:
            m = json.loads(json.dumps(j["meshes"][mi]))
            for p in m["primitives"]:
                p["attributes"] = {k: copy_acc(v) for k, v in p["attributes"].items()}
                if "indices" in p: p["indices"] = copy_acc(p["indices"])
                if "material" in p:
                    if p["material"] not in mat_map: mat_map[p["material"]] = len(out["materials"]); out["materials"].append(j["materials"][p["material"]])
                    p["material"] = mat_map[p["material"]]
            mesh_map[mi] = len(out["meshes"]); out["meshes"].append(m)
        n["mesh"] = mesh_map[mi]
    n.pop("children", None)
    out["nodes"].append(n)

g = {"asset": j["asset"], "extensionsUsed": j["extensionsUsed"], "extensionsRequired": j["extensionsRequired"],
     "scene": 0, "scenes": [{"name": "Scene", "nodes": list(range(len(out["nodes"])))}], **out,
     "buffers": [{"byteLength": len(data0)}, {"byteLength": fallback_len, "extensions": {"EXT_meshopt_compression": {"fallback": True}}}]}
js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * (pad4(len(js)) - len(js))
total = 12 + 8 + len(js) + 8 + len(data0)
with open(dst, "wb") as f:
    f.write(struct.pack("<4sII", b"glTF", 2, total))
    f.write(struct.pack("<I4s", len(js), b"JSON")); f.write(js)
    f.write(struct.pack("<I4s", len(data0), b"BIN\0")); f.write(data0)
print(dst, total, "bytes")
