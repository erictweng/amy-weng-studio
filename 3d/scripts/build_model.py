"""Blocking reconstruction of the cousin's foam-board model (M1).

Run headless (never touches Eric's open Blender session):
    blender -b --factory-startup --python 3d/scripts/build_model.py -- [--stills] [--orbit]

Why a script instead of clicking in Blender:
  * Every panel is a line of data (size + position), so a fix is a one-number edit and a re-run.
  * The same script makes the .blend, the stills and the orbit playblast, so they never disagree.

Units are metres at real scale. The physical model is roughly 34 cm tall and built from
5 mm foam board, so every panel is a thin box 5 mm thick.
Axes: X = model's left/right as seen in the front photo, Y = depth (+ is away from camera), Z = up.
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "3d", "out")
os.makedirs(OUT, exist_ok=True)
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []

T = 0.005  # foam board thickness

# ---------------------------------------------------------------- scene reset
for ob in list(bpy.data.objects):  # factory scene ships a cube, camera and light
    bpy.data.objects.remove(ob)
scene = bpy.context.scene
coll = bpy.data.collections.new("Model")
scene.collection.children.link(coll)

white = bpy.data.materials.new("FoamBoard")
white.use_nodes = True
bsdf = white.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.86, 0.86, 0.85, 1)
bsdf.inputs["Roughness"].default_value = 0.85


def panel(name, x, y, z, plane="XZ", cuts=()):
    """A flat foam-board panel.

    plane "XZ" = faces the camera (front/back walls), "YZ" = side walls, "XY" = floors/ledges.
    x, y, z are (min, max) ranges; the axis normal to the plane gets thickness T around its value.
    cuts = list of ((x0,x1),(z0,z1)) or ((y0,y1),(z0,z1)) rectangles punched through (windows, slots).
    """
    def rng(v, normal):
        if normal:
            c = v if isinstance(v, (int, float)) else v[0]
            return (c - T / 2, c + T / 2)
        return v

    xr = rng(x, plane == "YZ")
    yr = rng(y, plane == "XZ")
    zr = rng(z, plane == "XY")
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x = xr[0] if v.co.x < 0 else xr[1]
        v.co.y = yr[0] if v.co.y < 0 else yr[1]
        v.co.z = zr[0] if v.co.z < 0 else zr[1]
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(white)
    coll.objects.link(ob)
    for i, (a, b) in enumerate(cuts):
        cut = bpy.data.objects.new(f"{name}_cut{i}", bpy.data.meshes.new(f"{name}_cut{i}"))
        cbm = bmesh.new()
        bmesh.ops.create_cube(cbm, size=1.0)
        for v in cbm.verts:
            if plane == "XZ":
                v.co.x = a[0] if v.co.x < 0 else a[1]
                v.co.y = yr[0] - 0.01 if v.co.y < 0 else yr[1] + 0.01
            else:
                v.co.y = a[0] if v.co.y < 0 else a[1]
                v.co.x = xr[0] - 0.01 if v.co.x < 0 else xr[1] + 0.01
            v.co.z = b[0] if v.co.z < 0 else b[1]
        cbm.to_mesh(cut.data)
        cbm.free()
        scene.collection.objects.link(cut)
        mod = ob.modifiers.new(f"cut{i}", "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.object = cut
        mod.solver = "EXACT"
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(cut)
    return ob


def tri(name, pts):
    """A triangular foam-board shard (the folded 'Z' fins). pts = 3 xyz points; extruded by T."""
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in pts]
    f = bm.faces.new(vs)
    bmesh.ops.recalc_face_normals(bm, faces=[f])
    n = f.normal.copy()
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=n * T, verts=[e for e in r["geom"] if isinstance(e, bmesh.types.BMVert)])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(white)
    coll.objects.link(ob)
    return ob


# ---------------------------------------------------------------- the model
# Read off the front photo (IMG front view): total width ~40 cm, height ~34 cm.

# 1. Core: a square tube, the "spine" everything else hangs off. Open top.
# v5: the video shows empty space behind the opened right slab above ~16 cm, so the core stops there.
# v6: moved behind the LEFT slab; at x>0 the video shows empty space once the right slab swings.
panel("core_back", (-0.07, -0.005), 0.07, (0, 0.16))
panel("core_left", -0.07, (0, 0.07), (0, 0.16), plane="YZ")
panel("core_right", -0.005, (0, 0.07), (0, 0.16), plane="YZ")

# 2. The two tall front slabs that rise past the core: stepped top on the left, hook on the right.
panel("slab_left", (-0.07, 0.0), -0.004, (0, 0.285),
      cuts=[((-0.065, -0.03), (0.277, 0.283)),          # long thin slot
            ((-0.025, 0.0), (0.232, 0.247)),             # left half of the big window
            ((-0.055, -0.012), (0.083, 0.093)),          # lower double-bar window (heights disputed:
            ((-0.055, -0.012), (0.069, 0.079)),          #  photo reads ~0.06-0.11, video ~0.12-0.135)
            ((-0.012, -0.008), (0.069, 0.093))])         # its vertical slot
panel("slab_left_step1", (-0.07, -0.045), -0.004, (0.285, 0.30))
panel("slab_left_step2", (-0.045, -0.02), -0.004, (0.285, 0.315))
panel("slab_left_step3", (-0.02, 0.0), -0.004, (0.285, 0.33))
panel("slab_right", (0.0, 0.065), -0.004, (0, 0.33),
      cuts=[((0.0, 0.04), (0.232, 0.247)),                # right half of the big window
            ((0.038, 0.045), (0.15, 0.17)),               # the "II" slots (they swing with this slab)
            ((0.050, 0.057), (0.15, 0.17))])
panel("slab_right_hook", (0.065, 0.085), -0.004, (0.31, 0.33))
panel("slab_right_hook_drop", (0.075, 0.085), -0.004, (0.285, 0.31))

# 3. (v5) The "back tower" from v1-v4 is gone: the video shows nothing behind the opened slab.

# 4. Left cantilever: a long panel shooting out sideways, sitting on a thin tray.
panel("cantilever", (-0.19, -0.07), 0.02, (0.12, 0.185))
panel("cantilever_tray", (-0.18, -0.07), (0.02, 0.06), 0.12, plane="XY")
panel("upper_arm", (-0.115, -0.07), 0.01, (0.24, 0.252))
panel("upper_arm_drop", (-0.09, -0.08), 0.01, (0.225, 0.24))

# 5. Lower left box (open top) behind the cantilever.
panel("lowbox_front", (-0.155, -0.075), 0.035, (0, 0.11))
panel("lowbox_left", -0.155, (0.035, 0.08), (0, 0.11), plane="YZ")

# 6. Front cross fin: two panels crossing in plan, landing on the ground (an "X" footprint).
panel("fin_a", (-0.07, -0.01), -0.06, (0, 0.045))
panel("fin_b", -0.04, (-0.065, -0.025), (0, 0.045), plane="YZ")
# ...and the open stepped box it carries.
panel("finbox_front", (-0.15, -0.075), -0.07, (0.10, 0.165))
panel("finbox_left", -0.15, (-0.07, -0.035), (0.10, 0.175), plane="YZ")
panel("finbox_right", -0.075, (-0.07, -0.035), (0.09, 0.16), plane="YZ")

# 7. The folded zig-zag shards between the slabs (the sharp triangles in every photo).
def chevron(name, z_edge, z_tip):
    """A folded V: two triangles meeting in a valley at x -0.04, 1.5 cm below the outer edges."""
    tip = (-0.04, -0.07, z_tip)
    valley = (-0.04, 0.0, z_edge - 0.015)
    tri(name + "_l", [(-0.075, 0.0, z_edge), valley, tip])
    tri(name + "_r", [valley, (0.0, 0.0, z_edge), tip])


chevron("shard_a", 0.205, 0.22)
chevron("shard_b", 0.17, 0.185)  # valley (0.155) clears the folded leaf + cluster (0.15)
# Tall blade seen edge-on in front of the left slab (missing in v1).
panel("front_blade", -0.07, (-0.06, 0.0), (0, 0.26), plane="YZ")  # v8: 5 mm left so the folded cluster clears it

# 8. Right leaf + the cluster riding on it. In the video the leaf folds across the front and
# the cluster ends up hidden BEHIND it, so the cluster sits on the camera side (-y) of the leaf.
leaf = [
    panel("right_wing", (0.065, 0.135), -0.004, (0, 0.15)),
]
# v7: the cluster gets its OWN hinge (C) at the leaf's free edge. Closed it reaches out to the
# right like the photo; folded it swings 180 deg and tucks between the leaf and the facade.
# It sits behind the leaf plane (+y) and above z 0.05 so the fold clears front_blade and fin_b.
cluster = [  # v9: depth 0.05 -> 0.035 so it clears front_blade MID-fold (frames 130-133); v8: raised to z 0.095-0.15 (photo) and starts 3 mm off the leaf edge (no visible gap)
    panel("cluster_front", (0.138, 0.19), 0.003, (0.118, 0.15)),
    panel("cluster_mid", (0.143, 0.19), 0.0175, (0.095, 0.14)),
    panel("cluster_back", (0.138, 0.185), 0.032, (0.113, 0.15)),
    panel("cluster_x1", 0.16, (0.001, 0.035), (0.1, 0.15), plane="YZ"),
    panel("cluster_x2", 0.18, (0.001, 0.035), (0.095, 0.145), plane="YZ"),
    panel("cluster_floor", (0.138, 0.19), (0.001, 0.035), 0.104, plane="XY"),
]

# 9. Lower-left sawtooth stair (seen in every video frame, hidden in the front photo).
for i in range(5):
    panel(f"stair_{i}", (-0.13, -0.08), (0.0 + i * 0.006, 0.03), 0.018 * (i + 1), plane="XY")

# ---------------------------------------------------------------- hinges
# Why empties: rotating an Empty rotates every child around the Empty's origin, so the origin IS
# the hinge. Parent B to A and leaf B automatically rides along when slab A swings.
def hinge(name, loc, parent=None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.03
    scene.collection.objects.link(e)
    if parent:
        e.parent = parent
    e.location = loc  # local to parent
    return e


def attach(ob, parent):
    bpy.context.view_layer.update()
    mw = ob.matrix_world.copy()
    ob.parent = parent
    ob.matrix_parent_inverse = parent.matrix_world.inverted()
    ob.matrix_world = mw


hinge_A = hinge("hinge_A", (0.0, -0.004, 0.0))                 # taped seam between the two slabs
hinge_B = hinge("hinge_B", (0.065, 0.0, 0.0), parent=hinge_A)   # seam at slab_right's free edge
hinge_C = hinge("hinge_C", (0.07, 0.0, 0.0), parent=hinge_B)    # leaf's free edge, carries the cluster
bpy.context.view_layer.update()
for n in ("slab_right", "slab_right_hook", "slab_right_hook_drop"):
    attach(bpy.data.objects[n], hinge_A)
for ob in leaf:
    attach(ob, hinge_B)
for ob in cluster:
    attach(ob, hinge_C)

STATES = {  # (hinge A, hinge B, hinge C) in degrees, each relative to its parent
    "closed": (0, 0, 0),
    "open": (-90, 90, 35),     # slab swings toward camera; leaf stays parallel; cluster angles out
    "folded": (-90, -90, 180),  # leaf swings across the lower front; cluster tucks behind it
}


def set_state(name):
    a, b, c = STATES[name]
    hinge_A.rotation_euler = (0, 0, math.radians(a))
    hinge_B.rotation_euler = (0, 0, math.radians(b))
    hinge_C.rotation_euler = (0, 0, math.radians(c))
    bpy.context.view_layer.update()

# ---------------------------------------------------------------- stage
bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))  # M2: big enough that no edge is in shot
floor = bpy.context.object
floor.name = "stage_floor"
dark = bpy.data.materials.new("Backdrop")
dark.use_nodes = True
dark.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.035, 0.035, 0.037, 1)
dark.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
floor.data.materials.append(dark)
# M2b: fade the floor into the world colour with distance from the model, so there is no
# horizon line anywhere the camera orbits, and the text half of the frame is one smooth tone.
_nt = dark.node_tree
_geo = _nt.nodes.new("ShaderNodeNewGeometry")
_len = _nt.nodes.new("ShaderNodeVectorMath"); _len.operation = "LENGTH"
_map = _nt.nodes.new("ShaderNodeMapRange")
_map.inputs["From Min"].default_value, _map.inputs["From Max"].default_value = 0.35, 1.6
_emit = _nt.nodes.new("ShaderNodeEmission")
_emit.inputs["Color"].default_value = (0.035, 0.035, 0.037, 1)
_mix = _nt.nodes.new("ShaderNodeMixShader")
_out = _nt.nodes["Material Output"]
_nt.links.new(_geo.outputs["Position"], _len.inputs[0])
_nt.links.new(_len.outputs["Value"], _map.inputs["Value"])
_nt.links.new(_map.outputs["Result"], _mix.inputs["Fac"])
_nt.links.new(_nt.nodes["Principled BSDF"].outputs["BSDF"], _mix.inputs[1])
_nt.links.new(_emit.outputs["Emission"], _mix.inputs[2])
_nt.links.new(_mix.outputs["Shader"], _out.inputs["Surface"])

bpy.ops.object.light_add(type="AREA", location=(-0.6, -0.5, 0.7))
key = bpy.context.object
key.data.energy = 50
key.data.size = 0.6
key.rotation_euler = (math.radians(50), 0, math.radians(-50))
bpy.ops.object.light_add(type="AREA", location=(0.7, -0.3, 0.3))
fill = bpy.context.object
fill.data.energy = 25
fill.data.size = 1.0
fill.rotation_euler = (math.radians(75), 0, math.radians(65))
world = bpy.data.worlds.new("World")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.035, 0.035, 0.037, 1)  # = floor, no horizon seam

# Camera on an orbit: an Empty at the model's centre spins; the camera is its child.
# Rotating one object (the pivot) is easier to reason about than animating a camera path.
pivot = bpy.data.objects.new("orbit_pivot", None)
pivot.location = (0, 0.02, 0.15)
scene.collection.objects.link(pivot)
cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 50
cam = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam)
cam.parent = pivot
cam.location = (0, -1.10, 0.12)
track = cam.constraints.new("TRACK_TO")
track.target = pivot
scene.camera = cam

FPS, SECONDS = 24, 10
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 1, FPS * SECONDS
# LINEAR keys = constant speed, so on the website scroll position maps 1:1 to viewing angle.
bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
pivot.rotation_euler = (0, 0, 0)
pivot.keyframe_insert("rotation_euler", index=2, frame=1)
pivot.rotation_euler = (0, 0, math.radians(360))
pivot.keyframe_insert("rotation_euler", index=2, frame=FPS * SECONDS + 1)

scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
scene.render.resolution_x, scene.render.resolution_y = 1280, 720
if hasattr(scene.eevee, "use_gtao"):
    scene.eevee.use_gtao = True  # contact shadows separate stacked white panels
scene.view_settings.view_transform = "AgX" if "AgX" in [v.identifier for v in scene.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"

# ---------------------------------------------------------------- M2: the opening sequence
# Separate scene so the orbit and the opening never fight over the timeline.
# Holds at each state give the website room to put copy on screen while nothing moves.
OPEN_KEYS = [  # (frame, state)
    (1, "closed"), (18, "closed"),     # hold closed
    (66, "open"), (90, "open"),        # 2 s swing, 1 s hold
    (138, "folded"), (156, "folded"),  # fold finishes, hold
]
OPEN_END = OPEN_KEYS[-1][0]


def key_open_sequence():
    """Keyframe the three hinges. Eased (Bezier) on purpose: a hand-moved model speeds up and
    settles, and the website's scroll maps to frames, so easing is baked in, not added in JS."""
    for frame, st in OPEN_KEYS:
        set_state(st)
        for h in (hinge_A, hinge_B, hinge_C):
            h.keyframe_insert("rotation_euler", index=2, frame=frame)
    for h in (hinge_A, hinge_B, hinge_C):
        for fc in _fcurves(h):
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"


def _fcurves(ob):
    act = ob.animation_data.action
    if hasattr(act, "fcurves") and len(act.fcurves):
        return act.fcurves
    from bpy_extras import anim_utils  # Blender 4.4+ slotted actions
    return anim_utils.action_get_channelbag_for_slot(act, ob.animation_data.action_slot).fcurves


bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "3d", "cousin_model.blend"))
print("panels:", len(coll.objects))

if "--collide" in ARGS:
    # Numeric check: do any MOVING parts intersect any STATIC parts in each state?
    # BVH overlap tests triangles, so it catches pass-throughs a render can hide.
    from mathutils.bvhtree import BVHTree
    moving = {o.name for o in hinge_A.children_recursive if o.type == "MESH"}
    meshes = [o for o in coll.objects if o.type == "MESH"]
    dg = bpy.context.evaluated_depsgraph_get()
    for st in ("closed", "open", "folded"):
        set_state(st)
        dg = bpy.context.evaluated_depsgraph_get()
        trees = {}
        for o in meshes:
            bm = bmesh.new(); bm.from_object(o, dg); bm.transform(o.matrix_world)
            trees[o.name] = BVHTree.FromBMesh(bm); bm.free()
        hits = sorted({tuple(sorted((m, n))) for m in moving for n in trees
                       if n not in moving and trees[m].overlap(trees[n])})
        # Parts that meet slab_right along the hinge seam (x = 0) touch by design.
        seam = [h for h in hits if "slab_right" in h and any(k in h[0] for k in ("slab_left", "shard_"))]
        real = [h for h in hits if h not in seam]
        print(f"COLLIDE {st}: {len(real)} real {real} | {len(seam)} seam contacts")
    set_state("closed")

if "--collide-anim" in ARGS:
    # Same BVH test, sampled every 3 frames THROUGH the motion: end states can be clean while
    # a panel passes through another mid-swing.
    from mathutils.bvhtree import BVHTree
    pivot.animation_data_clear()
    key_open_sequence()
    moving = {o.name for o in hinge_A.children_recursive if o.type == "MESH"}
    meshes = [o for o in coll.objects if o.type == "MESH"]
    bad = {}
    for f in range(1, OPEN_END + 1):
        scene.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        trees = {}
        for o in meshes:
            bm = bmesh.new(); bm.from_object(o, dg); bm.transform(o.matrix_world)
            trees[o.name] = BVHTree.FromBMesh(bm); bm.free()
        for m in moving:
            for n in trees:
                if n in moving or not trees[m].overlap(trees[n]):
                    continue
                pair = tuple(sorted((m, n)))
                if "slab_right" in pair and any(k in pair[0] for k in ("slab_left", "shard_")):
                    continue  # hinge seam
                bad.setdefault(pair, []).append(f)
    print("COLLIDE-ANIM:", "clean" if not bad else {k: (v[0], v[-1]) for k, v in bad.items()})

def frame_union(frames, margin=0.10, elev=0.23):
    """Aim at the centre of everything the model does over `frames`, then pull the camera back
    until every vertex in every frame sits inside the frame with `margin` on each side.
    One framing for the whole clip = no camera drift the visitor didn't ask for."""
    from bpy_extras.object_utils import world_to_camera_view
    meshes = [o for o in coll.objects if o.type == "MESH"]
    pts = []
    for f in frames:
        scene.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        for o in meshes:
            ev = o.evaluated_get(dg)
            pts += [ev.matrix_world @ v.co for v in ev.data.vertices]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    pivot.location = (lo + hi) / 2
    for _ in range(4):  # re-centre in screen space, then fit distance
        for dist in [0.5 + 0.02 * i for i in range(80)]:
            cam.location = (0, -dist, dist * elev)
            bpy.context.view_layer.update()
            uv = [world_to_camera_view(scene, cam, p) for p in pts]
            xs, ys = [c.x for c in uv], [c.y for c in uv]
            if min(xs) > margin and max(xs) < 1 - margin and min(ys) > margin and max(ys) < 1 - margin:
                break
        # nudge pivot so the union's screen centre lands at 0.5, 0.5
        cx, cy = (min(xs) + max(xs)) / 2 - 0.5, (min(ys) + max(ys)) / 2 - 0.5
        right = cam.matrix_world.to_3x3() @ Vector((1, 0, 0))
        up = cam.matrix_world.to_3x3() @ Vector((0, 1, 0))
        w = 2 * dist * math.tan(cam.data.angle / 2)
        pivot.location += right * cx * w + up * cy * w * scene.render.resolution_y / scene.render.resolution_x
    print(f"framed: dist {dist:.2f} m, x {min(xs):.2f}-{max(xs):.2f}, y {min(ys):.2f}-{max(ys):.2f}")


if "--open-seq" in ARGS:
    # Fixed 3/4 camera, hinges animated. PNG frames: the site scrubs an image sequence on canvas.
    # +35 deg: the swinging slab keeps a visible face the whole way (at 25 it went edge-on).
    pivot.animation_data_clear()
    pivot.rotation_euler = (0, 0, math.radians(float(os.environ.get("OPEN_CAM_DEG", "35"))))
    key_open_sequence()
    frame_union(range(1, OPEN_END + 1, 6))
    scene.frame_start, scene.frame_end = 1, OPEN_END
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = os.path.join(OUT, "open_seq", "")
    if "--preview" in ARGS:  # just the 12 review frames
        for f in range(1, OPEN_END + 1, 13):
            scene.frame_set(f)
            scene.render.filepath = os.path.join(OUT, "open_seq_pv", f"{f:04d}.png")
            bpy.ops.render.render(write_still=True)
    else:
        bpy.ops.render.render(animation=True)
    print("open sequence written:", OPEN_END, "frames")

if "--states" in ARGS:
    pivot.animation_data_clear()
    for st in ("closed", "open", "folded"):
        set_state(st)
        for view, deg in (("front", 0), ("tq", 30)):
            pivot.rotation_euler = (0, 0, math.radians(deg))
            scene.render.filepath = os.path.join(OUT, f"state_{st}_{view}.png")
            bpy.ops.render.render(write_still=True)
    set_state("closed")
    print("states written")

if "--stills" in ARGS:
    for name, frame in [("front", 1), ("right", 61), ("back", 121), ("left", 181), ("three_quarter", 31)]:
        scene.frame_set(frame)
        scene.render.filepath = os.path.join(OUT, f"still_{name}.png")
        bpy.ops.render.render(write_still=True)
    print("stills written")

if "--orbit" in ARGS:
    set_state("closed")
    frame_union([1])  # same elevation + fit rule as the opening clip; tall model, so height-limited
    scene.frame_start, scene.frame_end = 1, FPS * SECONDS
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = os.path.join(OUT, "orbit", "")
    bpy.ops.render.render(animation=True)
    print("orbit written")
