"""Live hub export (Eric: "a live hub for a clean stylised world"): the film's final scene -> one
GLB + scene.json for the three.js page in site/live/.

    Blender -b 3d/hero_film.blend --python 3d/scripts/export_live.py

Never saves the .blend. At frame 600 (building open, world fully built) it:
  1. applies modifiers and decimates the heavy meshes (cliff 1.25M tris, apple tree / bush clumps
     ~15k tris each) so the whole scene fits a phone budget (~0.5M tris);
  2. bakes each material's albedo (procedural strata, snow, mottling) into vertex colours with
     Cycles, so the browser needs no textures and the look stays the film's flat stylised colours;
  3. writes a per-vertex `_sway` attribute (0 at a plant's base .. 1 at its top) for the wind shader;
  4. joins everything into a few named nodes: terrain, mountains, water, forest, building and one
     node per clickable (tree, bush, rock), tagged with `hub_id` / `sway` extras;
  5. writes site/live/assets/scene.json: the final camera (lens + shift), day sun, sky colours.
Units stay Blender's (1 unit = 100 m); the page scales the root x100 so three.js works in metres.
"""
import bpy, bmesh, json, math, os, sys, time
from collections import defaultdict
from mathutils import Vector

t0 = time.time()
ROOT = os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), ".."))
OUT = os.path.join(ROOT, "site", "live", "assets"); os.makedirs(OUT, exist_ok=True)
FINAL = 600
sc = bpy.context.scene
sc.frame_set(FINAL)
dg = bpy.context.evaluated_depsgraph_get()
log = lambda *a: print("LIVE", *a, flush=True)

PLANT_MATS = {"Trunk", "Leaves", "LeavesPlain", "Conifer", "Flower", "Apple", "GrassTuft", "Deadwood"}
STIFF = {"Trunk", "Deadwood"}         # bend less than foliage (still follow the crown at the top)


def category(ob):                     # same groups as ending_plates.category
    n = ob.name
    if any(c.name == "Model" for c in ob.users_collection) or (ob.parent and n not in ("water",) and
                                                                  any(c.name == "Model" for c in ob.parent.users_collection)):
        return "building"
    if n.startswith("hot_apple"): return "tree"
    if n.startswith(("hot_bush", "hot_flower")): return "bush"
    if n.startswith("hot_rock"): return "rock"
    if n == "water": return "water"
    if n == "mountains": return "mountains"
    if n.startswith("forest"): return "forest"
    return "terrain"                  # cliff, ground, buttresses, bark slabs


def plant_group(ob):
    """Objects that sway as one plant (trunk + crown clumps) share a group key -> one height range."""
    n = ob.name.rstrip(".0123456789")
    if n.startswith("hot_apple"): return "hot_apple_tree"
    if n.startswith(("hot_bush", "hot_flower")):
        parts = n.split("_"); return "_".join(parts[:3])
    if n == "forest_grass": return None              # merged tufts: per island
    return n.rsplit("_", 1)[0] if n.count("_") >= 2 else n


# ---- 1. bake the evaluated (posed, modified) meshes into plain world-space meshes
src = [o for o in sc.objects if o.type == "MESH" and not o.hide_render and o.visible_get()]
cams = {"HeroCam"}
new = []
for o in src:
    e = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(e, depsgraph=dg)
    me.transform(o.matrix_world)
    me.materials.clear()
    for s in o.material_slots:
        me.materials.append(s.material)
    ob = bpy.data.objects.new("L_" + o.name, me)
    ob["cat"], ob["pg"] = category(o), plant_group(o) or ""
    new.append(ob)
log("baked meshes", len(new), "tris", sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in new), f"{time.time()-t0:.0f}s")

# camera/water facts now, then empty the scene down to the new objects (file is never saved)
cam = bpy.data.objects["HeroCam"]
CAM_MW = cam.matrix_world.copy(); CAM_D = cam.data
live = sc
for o in list(sc.objects):
    if o.name != "HeroCam":
        bpy.data.objects.remove(o, do_unlink=True)
for ob in new:
    sc.collection.objects.link(ob)
bpy.context.view_layer.update()

# ---- 2. decimate
def ntris(me): return sum(len(p.vertices) - 2 for p in me.polygons)
TARGET = {"L_cliff": 60000, "L_ground": 45000}
for ob in new:
    t = ntris(ob.data)
    tgt = TARGET.get(ob.name)
    if tgt is None:
        if ob["cat"] in ("mountains", "water", "building") or t <= 1500: continue
        tgt = max(400, min(3500, int(t * 0.08)))
    if t <= tgt: continue
    m = ob.modifiers.new("dec", "DECIMATE"); m.ratio = tgt / t
    bpy.context.view_layer.objects.active = ob
    with bpy.context.temp_override(object=ob, active_object=ob):
        bpy.ops.object.modifier_apply(modifier="dec")
log("decimated tris", sum(ntris(ob.data) for ob in new), f"{time.time()-t0:.0f}s")

# ---- 3. sway attribute (before joining: needs each plant's own height range)
groups = defaultdict(list)
for ob in new:
    if ob["cat"] in ("forest", "tree", "bush") and ob["pg"]:
        groups[ob["pg"]].append(ob)
for ob in new:
    me = ob.data
    a = me.attributes.new("_sway", "FLOAT", "POINT")
    mats = [m.name if m else "" for m in me.materials]
    if ob["cat"] not in ("forest", "tree", "bush"):
        continue
    if not any(m in PLANT_MATS for m in mats):
        continue                                       # stones, rocks: still
    if ob["pg"]:
        zs = [v.co.z for g in groups[ob["pg"]] for v in g.data.vertices]
        z0, z1 = min(zs), max(zs)
        h = max(z1 - z0, 1e-6)
        vals = [max(0.0, (v.co.z - z0) / h) for v in me.vertices]
    else:                                              # merged grass tufts: per connected island
        bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
        vals = [0.0] * len(me.vertices); seen = set()
        for v in bm.verts:
            if v.index in seen: continue
            stack, isl = [v], []
            seen.add(v.index)
            while stack:
                x = stack.pop(); isl.append(x)
                for e_ in x.link_edges:
                    y = e_.other_vert(x)
                    if y.index not in seen: seen.add(y.index); stack.append(y)
            z0 = min(x.co.z for x in isl); z1 = max(x.co.z for x in isl); h = max(z1 - z0, 1e-6)
            for x in isl: vals[x.index] = (x.co.z - z0) / h
        bm.free()
    if "Conifer" in mats or "Trunk" in mats or "Deadwood" in mats:
        vals = [-v for v in vals]                      # sign = no leafy bump (pines and wood stay clean); wind uses |sway|
    a.data.foreach_set("value", vals)

# ---- 4. albedo -> vertex colours (Cycles DIFFUSE colour bake; strip reveal/haze/transparency first)
for m in bpy.data.materials:
    if not m.use_nodes: continue
    nt = m.node_tree
    out = next((n for n in nt.nodes if n.bl_idname == "ShaderNodeOutputMaterial" and n.is_active_output), None)
    pbs = [n for n in nt.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"]
    if not out or not pbs: continue
    pb = pbs[-1] if m.name == "FoamBoard" else pbs[0]     # FoamBoard: the concrete it fades into
    if m.name == "FoamBoard":
        conc = [n for n in pbs if n.inputs["Base Color"].is_linked]
        pb = conc[0] if conc else pb
    nt.links.new(pb.outputs["BSDF"], out.inputs["Surface"])
    if "Alpha" in pb.inputs and not pb.inputs["Alpha"].is_linked: pb.inputs["Alpha"].default_value = 1.0
for ob in new:
    me = ob.data
    if not me.materials: continue
    ca = me.color_attributes.new("Col", "BYTE_COLOR", "POINT")    # per vertex: corner colours split every vertex (3x file size)
    me.color_attributes.active_color = ca
live.render.engine = "CYCLES"
live.cycles.samples = 1; live.cycles.device = "CPU"
live.render.bake.target = "VERTEX_COLORS"
live.render.bake.use_pass_direct = False; live.render.bake.use_pass_indirect = False; live.render.bake.use_pass_color = True
bpy.ops.object.select_all(action="DESELECT")
bake = [ob for ob in new if ob.data.materials]
for ob in bake: ob.select_set(True)
bpy.context.view_layer.objects.active = bake[0]
bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, target="VERTEX_COLORS")
log("baked albedo", len(bake), f"{time.time()-t0:.0f}s")

# ambient occlusion into the same colours: the depth between crown clumps, under trees and in the
# cliff's recesses that EEVEE's raytraced AO gave the film (three.js then needs no SSAO pass)
import numpy as np
for ob in bake:
    a = ob.data.color_attributes.new("AO", "BYTE_COLOR", "POINT")
    ob.data.color_attributes.active_color = a
live.cycles.samples = 24
live.world = live.world or bpy.data.worlds.new("W")
live.world.light_settings.distance = 0.06                          # ~6 m reach: local contact, not sky-wide
bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
for ob in bake:
    me = ob.data; n = len(me.vertices)
    col = np.empty(n * 4, np.float32); ao = np.empty(n * 4, np.float32)
    me.color_attributes["Col"].data.foreach_get("color", col); me.color_attributes["AO"].data.foreach_get("color", ao)
    col, ao = col.reshape(-1, 4), ao.reshape(-1, 4)
    col[:, :3] *= (0.25 + 0.75 * ao[:, :1])
    me.color_attributes["Col"].data.foreach_set("color", col.ravel())
    me.color_attributes.remove(me.color_attributes["AO"])
    me.color_attributes.active_color = me.color_attributes["Col"]
log("baked AO", f"{time.time()-t0:.0f}s")

# ---- 5. join into named nodes; one plain white material each (vertex colours carry the albedo)
def plain(name, rough=0.9):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    pb = next(n for n in m.node_tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled")
    pb.inputs["Base Color"].default_value = (1, 1, 1, 1); pb.inputs["Roughness"].default_value = rough
    return m

NODES = {"terrain": ("terrain", None), "mountains": ("mountains", None), "water": ("water", None),
         "forest": ("forest", None), "building": ("building", "building"),
         "tree": ("hot_tree", "tree"), "bush": ("hot_bush", "bush"), "rock": ("hot_rock", "rock")}
final = []
by_cat = defaultdict(list)
for o in new:
    by_cat[o["cat"]].append(o)            # before joining: joined-away objects become invalid
for cat, (name, hub) in NODES.items():
    obs = by_cat.get(cat, [])
    if not obs: log("WARN no objects for", cat); continue
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    j = bpy.context.view_layer.objects.active
    j.name = name; j.data.name = name
    j.data.materials.clear(); j.data.materials.append(plain("M_" + name, 0.35 if cat == "water" else 0.9))
    for p in j.data.polygons: p.material_index = 0
    for k in ("cat", "pg"):
        if k in j: del j[k]
    if hub: j["hub_id"] = hub
    j["sway"] = 1 if cat in ("forest", "tree", "bush") else 0
    final.append(j)
    log("node", name, "tris", ntris(j.data))

# ---- 6. export
glb = os.path.join(OUT, "world.glb")
bpy.ops.object.select_all(action="DESELECT")
for j in final: j.select_set(True)
with bpy.context.temp_override(active_object=final[0], selected_objects=final):
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_extras=True,
                              export_cameras=False, export_lights=False, export_attributes=True,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                              export_normals=True, export_texcoords=False, export_apply=False,
                              export_meshopt_compression_enable=True, export_meshopt_extension="EXT_meshopt_compression")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "3d", "out", "live_world.blend"), copy=True)   # re-export without re-baking
log("glb", glb, f"{os.path.getsize(glb)/1e6:.1f} MB")

# ---- 7. scene.json: camera (Blender -> three: (x, y, z) -> (x, z, -y), x100 for metres), sun, sky
B = lambda v: [v[0] * 100, v[2] * 100, -v[1] * 100]
mw = CAM_MW
fwd = (mw.to_3x3() @ Vector((0, 0, -1))).normalized(); up = (mw.to_3x3() @ Vector((0, 1, 0))).normalized()
d = CAM_D
vfov = 2 * math.degrees(math.atan(d.sensor_width / 2 / d.lens * 9 / 16))   # sensor fit = horizontal, 16:9
alt, az = 53.07, 179.7                                                     # day plate 13:15 (manifest.json)
a_, z_ = math.radians(alt), math.radians(az)
to_sun = Vector((math.sin(z_) * math.cos(a_), math.cos(z_) * math.cos(a_), math.sin(a_)))
lin = lambda c: [round(x, 4) for x in c]
water = next(j for j in final if j.name == "water")
wz = sum(v.co.z for v in water.data.vertices) / len(water.data.vertices)
info = {
    "units": "metres (Blender units x100)",
    "camera": {"pos": B(mw.translation), "fwd": [fwd.x, fwd.z, -fwd.y], "up": [up.x, up.z, -up.y],
               "lens_mm": d.lens, "sensor_w_mm": d.sensor_width, "shift_x": d.shift_x, "shift_y": d.shift_y,
               "vfov_16x9": vfov, "clip_end": d.clip_end * 100},
    "sun": {"alt": alt, "az": az, "dir": [to_sun.x, to_sun.z, -to_sun.y], "color": [1.0, 0.96, 0.9]},
    "sky": {"zenith": lin((0.18, 0.36, 0.75)), "horizon": lin((0.60, 0.70, 0.85))},   # light_for(day=1), linear
    "water_y": wz * 100,
    "hotspots": ["building", "tree", "bush", "rock"],
}
json.dump(info, open(os.path.join(OUT, "scene.json"), "w"), indent=1)
log("done", f"{time.time()-t0:.0f}s")
