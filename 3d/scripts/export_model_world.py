"""Architecture-model world (look B) data export: heightmap + tree placements from the film's final scene.

    Blender -b 3d/hero_film.blend --python 3d/scripts/export_model_world.py

Writes site/model/assets/:
  height.bin   Uint16 N x N heightmap of the landscape (ground, cliff, buttresses, bark slabs), row-major,
               row 0 = Blender -Y edge, col 0 = -X edge; metres = hmin + v / 65535 * (hmax - hmin)
  world.json   grid extents (metres, three.js axes), water level, camera, sun, and every forest tree as
               {x, y, z, h, r, kind} (kind: pine | leafy) so the page can plant model-maker trees in the
               same places the film had them. The building comes from site/live/assets/world.glb.
Never saves the .blend.
"""
import bpy, json, math, os, struct, time
from collections import defaultdict
from mathutils import Vector

t0 = time.time()
ROOT = os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), ".."))
OUT = os.path.join(ROOT, "site", "model", "assets"); os.makedirs(OUT, exist_ok=True)
sc = bpy.context.scene; sc.frame_set(600)
log = lambda *a: print("MW", *a, flush=True)

TERRAIN = lambda n: n in ("ground", "cliff") or n.startswith(("buttress", "bark_"))
for o in sc.objects:
    if o.type == "MESH":
        o.hide_viewport = not TERRAIN(o.name) or o.hide_render
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()

# ---- heightmap over the ground plane (12 x 12 units), N x N samples, rays straight down
N = 1536
gx = bpy.data.objects["ground"]
bb = [gx.matrix_world @ Vector(c) for c in gx.bound_box]
x0, x1 = min(v.x for v in bb), max(v.x for v in bb)
y0, y1 = min(v.y for v in bb), max(v.y for v in bb)
top = max(v.z for o in sc.objects if o.type == "MESH" and TERRAIN(o.name) for v in [o.matrix_world @ Vector(c) for c in o.bound_box]) + 1
H = [0.0] * (N * N)
miss = 0
for j in range(N):
    y = y0 + (y1 - y0) * j / (N - 1)
    for i in range(N):
        x = x0 + (x1 - x0) * i / (N - 1)
        hit, loc, *_ = sc.ray_cast(dg, Vector((x, y, top)), Vector((0, 0, -1)))
        if hit: H[j * N + i] = loc.z
        else: H[j * N + i] = float("nan"); miss += 1
lo = min(h for h in H if h == h); hi = max(h for h in H if h == h)
H = [lo if h != h else h for h in H]
with open(os.path.join(OUT, "height.bin"), "wb") as f:
    f.write(struct.pack(f"<{N*N}H", *[int(round((h - lo) / (hi - lo) * 65535)) for h in H]))
log("heightmap", N, "miss", miss, "range m", round(lo * 100, 2), round(hi * 100, 2), f"{time.time()-t0:.0f}s")

# ---- forest trees: one entry per plant (trunk + crown parts share a name prefix)
groups = defaultdict(list)
for o in sc.objects:
    if o.type != "MESH" or o.hide_render or not o.name.startswith("forest_") or o.name == "forest_grass": continue
    key = o.name.rstrip(".0123456789").rsplit("_", 1)[0]
    groups[key].append(o)
trees = []
for key, obs in groups.items():
    mats = {s.material.name for o in obs for s in o.material_slots if s.material}
    if "Conifer" in mats: kind = "pine"
    elif mats & {"Leaves", "LeavesPlain"}: kind = "leafy"
    else: continue                                   # stones, branches, deadwood: the model leaves them out
    pts = [o.matrix_world @ Vector(c) for o in obs for c in o.bound_box]
    zmin = min(p.z for p in pts); zmax = max(p.z for p in pts)
    cx = sum(p.x for p in pts) / len(pts); cy = sum(p.y for p in pts) / len(pts)
    r = max(max(p.x for p in pts) - min(p.x for p in pts), max(p.y for p in pts) - min(p.y for p in pts)) / 2
    trees.append({"x": round(cx * 100, 2), "y": round(zmin * 100, 2), "z": round(-cy * 100, 2),
                  "h": round((zmax - zmin) * 100, 2), "r": round(r * 100, 2), "kind": kind})
log("trees", len(trees), {k: sum(t["kind"] == k for t in trees) for k in ("pine", "leafy")})

water = bpy.data.objects["water"]
wz = (water.matrix_world @ Vector(water.bound_box[0])).z
B3 = lambda x, y: [x * 100, -y * 100]                    # Blender (x, y) -> three (x, z), metres
info = {"N": N, "hmin": lo * 100, "hmax": hi * 100,
        "x0": x0 * 100, "x1": x1 * 100, "z_at_row0": -y0 * 100, "z_at_rowN": -y1 * 100,
        "water_y": wz * 100, "trees": trees}
json.dump(info, open(os.path.join(OUT, "world.json"), "w"))
log("done", f"{time.time()-t0:.0f}s")
