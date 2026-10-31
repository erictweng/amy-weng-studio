"""Measure what colour each material ACTUALLY renders at, instead of eyeballing a sheet.

    blender -b 3d/hero_film.blend --python 3d/scripts/qa/measure_colors.py -- <frame> <png>

For a grid of pixels: cast a ray from the camera through the pixel, see which object it hits
(model / bark / floor), and average the rendered PNG's colour per group. Prints sRGB hex,
which is what a reviewer (or the website) sees after lighting + colour management.
"""
import sys
import bpy
from bpy_extras.view3d_utils import region_2d_to_vector_3d  # noqa (not needed headless)
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
frame, png = int(args[0]), args[1]
sc = bpy.context.scene
sc.frame_set(frame)
cam = sc.camera
img = bpy.data.images.load(png)
W, H = img.size
px = list(img.pixels)
dg = bpy.context.evaluated_depsgraph_get()
groups = {"Model": [], "Bark": [], "floor": []}
model = {o.name for o in bpy.data.collections["Model"].objects}
bark = {o.name for o in bpy.data.collections["Bark"].objects}
frame_pts = cam.data.view_frame(scene=sc)  # 4 corners in camera space at depth -1
tr, br, bl, tl = [cam.matrix_world @ p for p in frame_pts]
origin = cam.matrix_world.translation
STEP = 6
for j in range(0, H, STEP):
    for i in range(0, W, STEP):
        u, v = (i + 0.5) / W, (j + 0.5) / H          # v=0 bottom row (Blender pixel order)
        p = bl + (br - bl) * u + (tl - bl) * v
        hit, loc, nrm, idx, ob, _ = sc.ray_cast(dg, origin, (p - origin).normalized())
        if not hit:
            continue
        name = ob.name
        g = "Model" if name in model else "Bark" if name in bark else "floor" if name == "stage_floor" else None
        if g is None:
            continue
        k = (j * W + i) * 4
        lum = 0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]
        groups[g].append((lum, px[k:k + 3]))
for g, vals in groups.items():
    if not vals:
        print(f"{g}: no hits"); continue
    vals.sort()
    def hx(c): return "#" + "".join(f"{round(max(0,min(1,x))*255):02X}" for x in c)
    def avg(sl): return [sum(c[1][n] for c in sl) / len(sl) for n in range(3)]
    n = len(vals)
    lit = vals[int(n * 0.6):]           # brightest 40% = lit faces
    shade = vals[:int(n * 0.3)] or vals  # darkest 30% = shadowed faces
    print(f"MEASURE {g}: n={n} lit {hx(avg(lit))} shade {hx(avg(shade))} mean {hx(avg(vals))}")
