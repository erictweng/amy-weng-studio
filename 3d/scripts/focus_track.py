"""Per-frame screen position of the building (the film's subject), for phone framing.

A portrait phone shows ~a quarter of the 16:9 film, so the page pans the video to keep the subject
in view. This writes, for every frame, the building's horizontal extent in the camera view (0..1).

  Blender -b 3d/hero_film.blend --python 3d/scripts/focus_track.py
-> site/focus.json  {"frames": 600, "x": [[x0, x1], ...]}   (index 0 = frame 1)
"""
import bpy, json, os
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

sc = bpy.context.scene
cam = sc.camera
ROOT = os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), ".."))
model = [o for o in sc.objects if o.type == "MESH" and any(c.name == "Model" for c in o.users_collection)]
out = []
for f in range(1, sc.frame_end + 1):
    sc.frame_set(f)
    xs = []
    for o in model:
        if o.hide_render:
            continue
        for c in o.bound_box:
            v = world_to_camera_view(sc, cam, o.matrix_world @ Vector(c))
            if v.z > 0:
                xs.append(v.x)
    out.append([round(max(0.0, min(xs)), 4), round(min(1.0, max(xs)), 4)] if xs else [0.4, 0.6])
p = os.path.join(ROOT, "site", "focus.json")
json.dump({"frames": len(out), "x": out}, open(p, "w"))
print("FOCUS", len(out), out[0], out[300], out[-1])
