"""Hero film (M2b): the one continuous camera move the website scrubs.

    blender -b --factory-startup --python 3d/scripts/hero_film.py -- [--preview N] [--render] [--collide]

Eric's shot list, as beats (24 fps):
  B1   1-144  close-up from the middle, slow circle + zoom out, model ends on the RIGHT of frame
  B2 145-216  hold 3 s
  B3 217-288  facade opens; model slides to the LEFT of frame
  B4 289-372  hold open 1.5 s, then close (2 s)
  B5 373-492  scaffolding -> realism (materials + wooden pillars)   [materials: next step]
  B6 493-540  hold

How the camera works (the part worth learning):
  * The camera is placed by four numbers per frame: angle around the model, distance, height,
    and lens shift. Every frame is computed from those, then baked as keyframes, so the move is
    exactly the curve written here, nothing Blender interpolates behind our back.
  * "Model on the right/left of the screen" is LENS SHIFT, not aiming the camera elsewhere.
    Shift slides the picture sideways like an architect's tilt-shift lens: verticals stay
    vertical and the perspective doesn't change, the model just sits off-centre, leaving the
    other half of the screen clean for the website's text.
"""
import math
import os
import runpy
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys_argv = sys.argv
sys.argv = [sys.argv[0]]  # build the model without its own render flags
G = runpy.run_path(os.path.join(HERE, "build_model.py"))
sys.argv = sys_argv
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []

scene = bpy.context.scene
set_state, hinges = G["set_state"], (G["hinge_A"], G["hinge_B"], G["hinge_C"])
OUT = os.path.join(G["ROOT"], "3d", "out")

FPS = 24
BEATS = {"B1": (1, 144), "B2": (145, 216), "B3": (217, 288), "B4": (289, 372), "B5": (373, 492), "B6": (493, 540)}
END = BEATS["B6"][1]
AIM = Vector((0.0, 0.0, 0.16))   # middle of the model
SHIFT = 0.2                       # 0.2 of frame width: model centre lands at ~30% / ~70%


def ease(t):  # smoothstep: starts and stops gently
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def ease_out(t):  # fast start, long settle: reads as "slowly circling"
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def lerp(a, b, t):
    return a + (b - a) * t


def span(f, beat):
    a, b = BEATS[beat]
    return (f - a) / (b - a)


def camera_at(f):
    """(angle deg, distance m, height above AIM m, lens shift_x) for frame f."""
    if f <= BEATS["B1"][1]:
        t = span(f, "B1")
        ang = lerp(-60, 35, ease_out(t))          # 95 degrees of circling
        dist = lerp(0.30, 1.10, ease(t))          # close-up -> full model
        h = lerp(0.0, 0.13, ease(t))              # eye level in the middle -> slightly above
        sx = lerp(0.0, -SHIFT, ease(t))           # model drifts to the right of frame
    elif f <= BEATS["B2"][1]:
        ang, dist, h, sx = 35, 1.10, 0.13, -SHIFT
    elif f <= BEATS["B3"][1]:
        t = ease(span(f, "B3"))
        ang, dist, h, sx = lerp(35, 30, t), 1.10, 0.13, lerp(-SHIFT, SHIFT, t)
    elif f <= BEATS["B4"][1]:
        ang, dist, h, sx = 30, 1.10, 0.13, SHIFT
    else:  # B5-B6: centre up and drift slowly so the new materials catch the light
        t = ease(span(min(f, BEATS["B5"][1]), "B5"))
        ang, dist, h, sx = lerp(30, 50, t), 1.10, 0.13, lerp(SHIFT, 0.0, t)  # 0.95 m clipped the top
    return ang, dist, h, sx


def hinge_keys():
    """Closed until B3, open by end of B3, hold, closed again by end of B4."""
    keys = [(1, "closed"), (BEATS["B2"][1], "closed"), (BEATS["B3"][1], "open"),
            (BEATS["B4"][0] + 35, "open"), (BEATS["B4"][1], "closed")]
    for h in hinges:
        h.animation_data_clear()
    for f, st in keys:
        set_state(st)
        for h in hinges:
            h.keyframe_insert("rotation_euler", index=2, frame=f)
    for h in hinges:
        for fc in G["_fcurves"](h):
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"


# ---------------------------------------------------------------- camera rig
cam_data = bpy.data.cameras.new("HeroCam")
cam_data.lens = 50
cam_data.clip_start = 0.01  # the close-up is ~0.3 m away; default 0.1 m would be fine, 0.01 is safe
cam = bpy.data.objects.new("HeroCam", cam_data)
scene.collection.objects.link(cam)
aim = bpy.data.objects.new("hero_aim", None)
aim.location = AIM
scene.collection.objects.link(aim)
track = cam.constraints.new("TRACK_TO")
track.target = aim
scene.camera = cam

for f in range(1, END + 1):
    ang, dist, h, sx = camera_at(f)
    a = math.radians(ang)
    cam.location = AIM + Vector((dist * math.sin(a), -dist * math.cos(a), h))
    cam_data.shift_x = sx
    cam.keyframe_insert("location", frame=f)
    cam_data.keyframe_insert("shift_x", frame=f)

hinge_keys()
scene.frame_start, scene.frame_end = 1, END
scene.render.fps = FPS
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(G["ROOT"], "3d", "hero_film.blend"))
print("hero film:", END, "frames =", END / FPS, "s")

if "--collide" in ARGS:
    from mathutils.bvhtree import BVHTree
    import bmesh
    coll = G["coll"]
    moving = {o.name for o in hinges[0].children_recursive if o.type == "MESH"}
    meshes = [o for o in coll.objects if o.type == "MESH"]
    bad = {}
    for f in range(BEATS["B2"][1], BEATS["B4"][1] + 1):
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
                    continue
                bad.setdefault(pair, []).append(f)
    print("HERO COLLIDE:", "clean" if not bad else {k: (v[0], v[-1]) for k, v in bad.items()})

if "--preview" in ARGS:
    step = int(ARGS[ARGS.index("--preview") + 1])
    scene.render.resolution_percentage = 50
    for f in range(1, END + 1, step):
        scene.frame_set(f)
        scene.render.filepath = os.path.join(OUT, "hero_pv", f"{f:04d}.png")
        bpy.ops.render.render(write_still=True)
    print("preview frames written")

if "--render" in ARGS:
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = os.path.join(OUT, "hero", "")
    bpy.ops.render.render(animation=True)
    print("hero written")
