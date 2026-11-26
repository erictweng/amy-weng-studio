"""Baked light for her building on the model page (Eric: "7 - baked light on the building").

    blender -b 3d/hero_film.blend --python 3d/scripts/bake_building_light.py

Same panels and hinge rig as export_building_rig.py, plus:
  * one shared lightmap UV layout for all the panels (TEXCOORD_0 in the GLB);
  * a Cycles bake of how much light from an even white sky reaches every point of every panel, including light bounced off the
    ground and between the panels, for two poses: at rest (hinges -90, 90, 35 deg) and open (0, 0, 0).
Writes site/model/assets/building_rig_lm.glb and site/model/assets/tex/building_lm.png (R = rest, G = open, B = their mean; values are
irradiance / 1.25, gamma 2.2: 0.8 linear = a flat roof under open sky). The page divides by what an unoccluded surface with the same
normal would receive, and uses the ratio to scale its own sky and fill light, so the bake works for day, dusk and night.
Never saves the .blend. The original building_rig.glb is untouched (?lm=0 on the page uses it).
"""
import bpy, math, os, sys, time
import numpy as np

t0 = time.time()
ROOT = os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), ".."))
OUT = os.path.join(ROOT, "site", "model", "assets")
RES = int(os.environ.get("LM_RES", 1024)); SPP = int(os.environ.get("LM_SPP", 192)); GROUND = 0.35; WALL = 0.6
log = lambda *a: print("LMBAKE", *a, flush=True)
sc = bpy.context.scene
sc.frame_set(600)
H = [bpy.data.objects[n] for n in ("hinge_A", "hinge_B", "hinge_C")]
for h in H:
    if h.animation_data: h.animation_data.action = None
    h.rotation_mode = "XYZ"; h.rotation_euler = (0, 0, 0)
model = [o for o in bpy.data.objects if any(c.name == "Model" for c in o.users_collection) and o.type == "MESH"]
log(len(model), "panels; scales", sorted({tuple(round(v, 3) for v in o.matrix_world.to_scale()) for o in model})[:4])

# ---- only the panels (and a ground) are rendered
for o in sc.objects: o.hide_render = True
for o in model + H: o.hide_set(False); o.hide_viewport = False; o.hide_render = False
for o in bpy.context.selected_objects: o.select_set(False)
for o in model:
    if o.data.users > 1: o.data = o.data.copy()
    o.select_set(True)
bpy.context.view_layer.objects.active = model[0]

# ---- one lightmap UV layout for all panels
for o in model:
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name="lm")
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.006, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
for op, kw in ((bpy.ops.uv.average_islands_scale, {}), (bpy.ops.uv.pack_islands, {"margin": 0.006, "rotate": True})):
    try: op(**kw)
    except Exception as e: log("skip", op, str(e)[:80])
bpy.ops.object.mode_set(mode="OBJECT")

# ---- bake material, world, ground
img = bpy.data.images.new("lm_bake", RES, RES, float_buffer=True, alpha=False); img.colorspace_settings.name = "Non-Color"
mat = bpy.data.materials.new("LMBake"); mat.use_nodes = True
nt = mat.node_tree; bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Base Color"].default_value = (WALL, WALL, WALL, 1); bsdf.inputs["Roughness"].default_value = 1
tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img; nt.nodes.active = tex
for o in model:
    o.data.materials.clear(); o.data.materials.append(mat)
world = bpy.data.worlds.new("LMWorld"); world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND"); bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 1
sc.world = world
bpy.context.view_layer.update()
zmin = min((o.matrix_world @ v.co).z for o in model for v in o.data.vertices)
bpy.ops.mesh.primitive_plane_add(size=400, location=(model[0].matrix_world.translation.x, model[0].matrix_world.translation.y, zmin - 0.0002))
ground = bpy.context.active_object; gm = bpy.data.materials.new("LMGround"); gm.use_nodes = True
gb = next(n for n in gm.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); gb.inputs["Base Color"].default_value = (GROUND, GROUND, GROUND, 1); gb.inputs["Roughness"].default_value = 1
ground.data.materials.append(gm); ground.hide_render = False

sc.render.engine = "CYCLES"; sc.cycles.samples = SPP; sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 4
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences; prefs.compute_device_type = "METAL"; prefs.get_devices()
    for d in prefs.devices: d.use = True
    sc.cycles.device = "GPU"
except Exception as e: log("cpu", str(e)[:80])
sc.render.bake.use_pass_direct = True; sc.render.bake.use_pass_indirect = True; sc.render.bake.use_pass_color = False
sc.render.bake.margin = 6; sc.render.bake.use_clear = False; sc.render.bake.use_selected_to_active = False

def bake(angles):
    for h, a in zip(H, angles): h.rotation_euler = (0, 0, math.radians(a))
    bpy.context.view_layer.update()
    img.pixels.foreach_set(np.zeros(RES * RES * 4, dtype=np.float32))
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in model: o.select_set(True)
    bpy.context.view_layer.objects.active = model[0]
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=6, use_clear=False)
    px = np.empty(RES * RES * 4, dtype=np.float32); img.pixels.foreach_get(px)
    a = px.reshape(RES, RES, 4)[..., 0].copy(); log("pose", angles, "min/mean/max", a.min().round(3), a[a > 0].mean().round(3), a.max().round(3), round(time.time() - t0), "s")
    return a

def soften(a, n=2):
    """Light masked blur (1-2-1, n passes): takes the path-tracing grain out without bleeding the empty atlas into the islands."""
    m = (a > 0).astype(np.float32); v = a.copy()
    for _ in range(n):
        for ax in (0, 1):
            v = (np.roll(v, 1, ax) + 2 * v + np.roll(v, -1, ax)); m2 = (np.roll(m, 1, ax) + 2 * m + np.roll(m, -1, ax))
            v = np.where(m2 > 0, v / np.maximum(m2, 1e-6), 0) * (m > 0); m = (m > 0).astype(np.float32)
    return v

rest, opened = soften(bake((-90, 90, 35))), soften(bake((0, 0, 0)))
enc = lambda a: (np.clip(a / 1.25, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)
rgb = np.stack([enc(rest), enc(opened), enc((rest + opened) / 2)], -1)[::-1]
out = bpy.data.images.new("lm_out", RES, RES, alpha=False)
flat = np.concatenate([rgb[::-1].astype(np.float32) / 255, np.ones((RES, RES, 1), np.float32)], -1)
out.colorspace_settings.name = "Non-Color"; out.pixels.foreach_set(flat.ravel())
out.filepath_raw = os.path.join(OUT, "tex", "building_lm.png"); out.file_format = "PNG"; out.save()

# ---- the rig again, now with the lightmap UVs (hinges at 0, like building_rig.glb)
for h in H: h.rotation_euler = (0, 0, 0)
ground.hide_set(True)
bpy.context.view_layer.update()
for o in bpy.context.selected_objects: o.select_set(False)
for o in model + H: o.select_set(True)
bpy.context.view_layer.objects.active = H[0]
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "building_rig_lm.glb"), export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                          export_normals=True, export_texcoords=True, export_materials="NONE", export_animations=False, export_extras=False)
log("done", round(time.time() - t0), "s")

# after the bake, the page copy: PIL -> site/model/assets/tex/building_lm.webp (quality 92); the PNG stays as the source
