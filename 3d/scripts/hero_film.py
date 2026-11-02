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
# An area light only shines from its front face, so its plane leaves a hard edge where it cuts
# the studio floor. The quarter-turn opening looks that way: push the side fill back along its
# line to the model (same direction, same brightness on the model) so the edge falls out of shot.
_fill = bpy.data.objects["Area.001"]
_k = 3.0
_fill.location = Vector((0.0, 0.0, 0.16)) + (_fill.location - Vector((0.0, 0.0, 0.16))) * _k
_fill.data.energy *= _k * _k; _fill.data.size *= _k

FPS = 24
# Eric's 3 stages (24 fps):
#  S1   1-144  quarter turn around the building; ends with the building on the RIGHT of frame (stop 1: name)
#  (S2 end = stop 2: bio, building on the LEFT; END = stop 3: the portfolio world. The site plays
#   the film from stop to stop, one scroll each, so the camera is at rest at every stop.)
#  S2 145-264  camera moves right -> the building ends on the LEFT of frame
#  S3 265-600  building opens while the camera pans LEFT (clockwise); once fully open (336) the
#              assets (rocks, cliff, river, trees) generate bottom-to-top while the camera keeps
#              panning and comes down to the final low view; 576-600 settle on the final screen.
S1, S2, S3 = (1, 144), (145, 264), (265, 600)
OPEN_A, OPEN_B = 265, 336            # hinges closed -> fully open (stays open)
GEN_A, GEN_B = 348, 468              # bottom-to-top generation (starts 0.5 s after fully open) + texture fade + daylight
DESC_B = 576                         # camera reaches the final view
END = S3[1]
BEATS = {"B1": S1}                   # (span() helper)
# B6: ground drops away -> building stands on a rock cliff above water; nature grows in
# B7: camera descends to a person's eye level on the shore, looking up   B8: hold
AIM = Vector((0.0, 0.0, 0.16))   # middle of the model
CLIFF_H = 0.08                      # Eric: 8 m real = 8 cm at 1:100
GROUND_Z, WATER_Z = -CLIFF_H, -CLIFF_H - 0.01  # riverbank at the cliff's foot; water 1 cm (1 m) lower
RIVER_HALF = lambda d: 0.025 + 0.10 * min(1.0, max(0.0, d - 0.3) / 1.2)  # narrow at the cliff foot, widens toward the viewer
END_X, END_Y = 0.45, -0.88          # the viewer's spot: river's edge, ~1.15 m (115 m) from the cliff
END_ANG, END_DIST = math.degrees(math.atan2(END_X, -END_Y)), math.hypot(END_X, END_Y)
END_EYE_Z = None                     # set from the terrain once ground_z exists (eyes 1.6 m above the shore)
# Eric (final scene): a LAKE at the ledge's foot instead of the river, and only 3 clickable things
# besides the building (one rock, one big apple tree, one flowering bush). Everything else is plain.
LAKE_SIDE = -0.05                     # shore line sits this far left of the sightline
LAKE = (0.0, -0.62, 0.5, 0.4)      # centre x, centre y, radius x, radius y (touches the cliff's foot)


def lake_e(x, y):
    """<1 inside the lake. The lake lies to the LEFT of the viewer's line of sight to the building
    (Eric: lake on the left, viewer standing on its right shore), inside a bounding ellipse."""
    ell = math.hypot((x - LAKE[0]) / LAKE[2], (y - LAKE[1]) / LAKE[3])
    dx, dy = -END_X, -0.25 - END_Y
    L = math.hypot(dx, dy); dx, dy = dx / L, dy / L
    s = dx * (y - END_Y) - dy * (x - END_X)                     # >0 = left of the sightline
    side = 1.0 + (LAKE_SIDE - s) / 0.06                         # 1 at the shore line, <1 to its left
    return max(ell, side)


def ground_z(x, y):
    """Terrain height: lake bowl, a low sloping shore, flat meadow, plain hills far away."""
    r_ = math.hypot(x, y)
    z = GROUND_Z + 0.07 * max(0.0, min(1.0, (r_ - 1.4) / 1.6)) + 0.35 * max(0.0, (r_ - 2.6) / 3.0) ** 1.5
    e = lake_e(x, y)
    if e < 1.0:
        return WATER_Z - 0.012
    if e < 1.5:
        return lerp(WATER_Z + 0.002, z, ease((e - 1.0) / 0.5))
    return z


# The final view is narrow (the lake fills the bottom), so the clickables sit where the eye already
# is: tree + bush on the ledge top either side of the building, the rock in the lake in front.
HOT_TREE = (0.47, -0.782, 0.045)      # (x, y, height) apple tree on the grass, right of the cliff, 10 m from the viewer (Eric)
HOT_ROCK = (0.24, -0.6, 0.032)      # (x, y, radius) one rock standing in the lake
HOT_BUSH = (0.396, -0.708, 0.022)      # (x, y, radius) flowering bush on the right shore, in front of the tree
S2_ANG = 70                          # S2 ends here (camera has moved right)
ANG_OPEN = 45                        # S3: angle when the building is fully open (pan keeps going)
SHIFT_END = 0.24                     # B5-B8: building left of centre; the right ~25% stays free for the contact bar
AIM_END_Z = 0.07                     # end aim height: ~9 deg up from the eye
SHIFT_R, SHIFT_L = -0.14, 0.17     # lens shift, fraction of frame width; tuned by the screen check to keep >=10% edge margin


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
    """(angle deg, distance m, height above AIM m, lens shift_x) for frame f.
    Angle: 0 = in front (-y); increasing = camera moves to its RIGHT (counter-clockwise from above)."""
    if f <= S1[1]:   # S1: circle + zoom out, building drifts to the right of frame
        t = span(f, "B1")
        ang = lerp(35 - 90, 35, ease(t))          # Eric: a QUARTER turn, starting and stopping gently (stop 1 = "Amy Weng")
        dist = lerp(1.0, 1.10, 1 - (1 - t) ** 2)    # start a bit wider: the whole building reads from the first frame
        h = lerp(0.09, 0.13, 1 - (1 - t) ** 2)
        sx = lerp(0.0, SHIFT_R, ease(t))
        return ang, dist, h, sx
    if f <= S2[1]:   # S2: camera moves right, building slides to the left of frame
        t = ease((f - S2[0]) / (S2[1] - S2[0]))
        return lerp(35, S2_ANG, t), 1.10, lerp(0.13, 0.20, t), lerp(SHIFT_R, SHIFT_L, t)
    # S3: one continuous clockwise pan. While the building opens (OPEN_A-OPEN_B) it eases in and
    # reaches cruising speed; after that it keeps going at the same speed and eases out as the
    # camera comes down to the final view (DESC_B). Speeds match at OPEN_B: no hitch.
    v = (S2_ANG - ANG_OPEN) / ((OPEN_B - OPEN_A) - 12)          # deg/frame at cruise
    if f <= OPEN_B:
        x = f - OPEN_A
        d = v * x * x / 48 if x < 24 else v * (x - 12)
        return S2_ANG - d, 1.10, 0.20, SHIFT_L
    t = min(1.0, (f - OPEN_B) / (DESC_B - OPEN_B))
    p = v * (DESC_B - OPEN_B) / (ANG_OPEN - END_ANG)             # ease-out power that matches v
    ang = ANG_OPEN - (ANG_OPEN - END_ANG) * (1 - (1 - t) ** p)
    te = ease(t)
    eye_h = (ground_z(END_X, END_Y) + 0.016) - AIM.z
    return ang, lerp(1.10, END_DIST, te), lerp(0.20, eye_h, te), lerp(SHIFT_L, SHIFT_END, te)


def hinge_keys():
    """Closed through S1-S2; opens OPEN_A-OPEN_B while the camera pans left; stays open."""
    keys = [(1, "closed"), (OPEN_A, "closed"), (OPEN_B, "open")]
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



# ---------------------------------------------------------------- B5: scaffolding -> realism
# Eric's call: the realism beat uses the BARK from photo 1 as landscape (a cliff on the left,
# a leaning slab on the right), no stilts. Material: board-formed concrete (my default; the
# photos only show white foam), openings stay dark voids.
import bmesh

B5a, B5b = GEN_A, GEN_B


def bark_material():
    m = bpy.data.materials.new("Bark")
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tex = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 60; noise.inputs["Detail"].default_value = 8
    vor = nt.nodes.new("ShaderNodeTexVoronoi"); vor.inputs["Scale"].default_value = 40
    vor.feature = "DISTANCE_TO_EDGE"
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.015, 0.011, 0.008, 1)  # deep cracks
    ramp.color_ramp.elements[1].color = (0.068, 0.050, 0.035, 1)  # #4A3F35 plates (linear)
    warm = ramp.color_ramp.elements.new(0.8); warm.color = (0.147, 0.070, 0.040, 1)  # #6B4A38 rusty patches
    bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.9
    # stretch the pattern 4:1 along the plate (x) so cracks run as long fibrous furrows
    mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (0.25, 1.0, 1.0)
    nt.links.new(tex.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Color"], vor.inputs["Vector"])  # noise-warped cells = organic plates
    mixf = nt.nodes.new("ShaderNodeMath"); mixf.operation = "MULTIPLY"
    nt.links.new(vor.outputs["Distance"], mixf.inputs[0]); mixf.inputs[1].default_value = 1.0
    nt.links.new(noise.outputs["Fac"], mixf.inputs[1])
    nt.links.new(mixf.outputs["Value"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(vor.outputs["Distance"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.88
    return m


BARK = bark_material()
bark_coll = bpy.data.collections.new("Bark")
scene.collection.children.link(bark_coll)


def bark(name, centre, size, rot_deg=(0, 0, 0), seed=0):
    """A chunk of bark: a box, finely subdivided, then pushed around by a cloud texture so the
    edges go ragged and flaky. Real pine bark is plates split by deep cracks; the material adds those."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]; v.co.y *= size[1]; v.co.z *= size[2]
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    bark_coll.objects.link(ob)
    ob.data.materials.append(BARK)
    sub = ob.modifiers.new("sub", "SUBSURF"); sub.subdivision_type = "SIMPLE"; sub.levels = sub.render_levels = 4
    tx = bpy.data.textures.new(name + "_n", "CLOUDS"); tx.noise_scale = 0.025; tx.noise_depth = 3
    d = ob.modifiers.new("disp", "DISPLACE"); d.texture = tx; d.strength = min(size) * 0.45; d.mid_level = 0.5
    d.texture_coords = "GLOBAL"
    ob.location = Vector(centre) + Vector((0, 0, seed * 0.0))
    ob.rotation_euler = [math.radians(a) for a in rot_deg]
    return ob


# Positions from photo 1 (estimates), trimmed so nothing intersects the model (checked below).
pieces = [
    # left cliff: stacked plates, x -0.33..-0.16, y -0.12..0.01, top ledge at ~0.17
    bark("bark_L1", (-0.25, -0.05, 0.025), (0.15, 0.12, 0.05), (0, 0, 8)),
    bark("bark_L2", (-0.26, -0.06, 0.07), (0.13, 0.10, 0.045), (0, 4, -6)),
    bark("bark_L3", (-0.24, -0.05, 0.11), (0.12, 0.09, 0.04), (0, -3, 12)),
    bark("bark_L4", (-0.27, -0.06, 0.145), (0.10, 0.08, 0.03), (0, 6, 3)),
    bark("bark_L5", (-0.245, -0.055, 0.175), (0.16, 0.07, 0.025), (0, -2, -4)),   # the overhanging ledge
    bark("bark_L6", (-0.30, -0.09, 0.03), (0.07, 0.06, 0.06), (0, 0, 30)),
    # right: a slab leaning up toward +x behind the cluster, a chunk propping it, one in front
    bark("bark_R_lean", (0.22, 0.10, 0.06), (0.25, 0.18, 0.038), (0, -22, 0)),
    bark("bark_R_prop", (0.29, 0.10, 0.03), (0.06, 0.07, 0.06), (0, 0, 15)),
    bark("bark_R_front", (0.17, -0.145, 0.022), (0.11, 0.05, 0.045), (0, 0, -10)),
]

def foam_to_concrete(mat):
    """Rebuild the foam material as foam + concrete, crossfaded by one keyframed value during B5."""
    nt = mat.node_tree
    foam = nt.nodes["Principled BSDF"]
    out = nt.nodes["Material Output"]
    conc = nt.nodes.new("ShaderNodeBsdfPrincipled")
    conc.inputs["Roughness"].default_value = 0.82
    tex = nt.nodes.new("ShaderNodeTexCoord")
    # board-formed concrete: horizontal board bands (wave) + mottling (noise)
    wave = nt.nodes.new("ShaderNodeTexWave"); wave.wave_type = "BANDS"; wave.bands_direction = "Z"
    wave.inputs["Scale"].default_value = 350; wave.inputs["Distortion"].default_value = 0.4  # ~2.5 mm boards = ~25 cm at 1:100
    noise = nt.nodes.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 25
    mixc = nt.nodes.new("ShaderNodeMix"); mixc.data_type = "RGBA"; mixc.blend_type = "MULTIPLY"
    mixc.inputs["Factor"].default_value = 0.12
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.17, 0.16, 0.145, 1)   # weathered patches
    ramp.color_ramp.elements[1].color = (0.26, 0.245, 0.22, 1)   # ~#8A857D: clearly darker than the foam
    bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.25
    nt.links.new(tex.outputs["Object"], wave.inputs["Vector"])
    nt.links.new(tex.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mixc.inputs["A"])
    nt.links.new(wave.outputs["Color"], mixc.inputs["B"])
    nt.links.new(mixc.outputs["Result"], conc.inputs["Base Color"])
    nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], conc.inputs["Normal"])
    # Eric: the building's real material FADES IN everywhere at once (no bottom-to-top wipe; the
    # rising bottom-up motion is kept for the landscape assets only). One keyframed number, 0 -> 1.
    fade = nt.nodes.new("ShaderNodeValue"); fade.name = "realism_fade"
    m1 = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(fade.outputs["Value"], m1.inputs["Fac"])
    nt.links.new(foam.outputs["BSDF"], m1.inputs[1])
    nt.links.new(conc.outputs["BSDF"], m1.inputs[2])
    nt.links.new(m1.outputs["Shader"], out.inputs["Surface"])
    v = fade.outputs[0]
    v.default_value = 0.0; v.keyframe_insert("default_value", frame=GEN_A)
    v.default_value = 1.0; v.keyframe_insert("default_value", frame=GEN_B)  # fades in while the assets generate


foam_to_concrete(bpy.data.materials["FoamBoard"])


# Opening readability: whatever the opening REVEALS gets a darker interior tone, so when it swings
# open a dark "inside" appears instead of white-on-white. Found by ray casting from the open-hold
# camera: faces visible with the model open but not with it closed = newly revealed.
import collections


def interior_faces():
    a_, d_, h_, _s = camera_at(OPEN_B + 20)
    eye = AIM + Vector((d_ * math.sin(math.radians(a_)), -d_ * math.cos(math.radians(a_)), h_))
    model = [o for o in G["coll"].objects if o.type == "MESH"]
    names = {o.name for o in model}

    def visible(state):
        set_state(state); bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        seen = collections.Counter()
        for i in range(160):
            for j in range(160):
                tgt = Vector((-0.22 + 0.44 * i / 159, -0.11 + 0.22 * ((i * 7 + j) % 160) / 159, 0.34 * j / 159))
                hit, loc, n_, idx, ob, _ = scene.ray_cast(dg, eye, (tgt - eye).normalized())
                if hit and ob.name in names:
                    seen[(ob.name, idx)] += 1
        return seen
    vo, vc = visible("open"), visible("closed")
    # a face counts as revealed if the opening at least doubles how much of it the camera sees
    revealed = {k for k, n_ in vo.items() if n_ >= 4 and n_ >= 2 * vc.get(k, 0)}
    set_state("closed")
    inner = FOAM.copy(); inner.name = "FoamInterior"
    inner.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.07, 0.068, 0.065, 1)  # ~30% grey: reads as "inside" at a glance
    for o in model:
        o.data.materials.append(inner)
    for name, idx in revealed:
        o = bpy.data.objects[name]
        o.data.polygons[idx].material_index = len(o.data.materials) - 1
    print("interior faces:", len(revealed))


FOAM = bpy.data.materials["FoamBoard"]
interior_faces()
# Opening legibility: the part that swings turns a light grey as it starts to move, so you see one
# piece separate from the white body (white-on-white read as the building "turning edge-on").
MOVING = FOAM.copy(); MOVING.name = "FoamMoving"
_b = MOVING.node_tree.nodes["Principled BSDF"].inputs["Base Color"]
_b.default_value = (0.8, 0.8, 0.8, 1); _b.keyframe_insert("default_value", frame=OPEN_A)
_b.default_value = (0.21, 0.21, 0.205, 1); _b.keyframe_insert("default_value", frame=OPEN_A + 12)  # ~50% grey
for o in hinges[0].children_recursive:
    if o.type == "MESH" and o.material_slots:
        o.material_slots[0].link = "OBJECT"; o.material_slots[0].material = MOVING

# Light: softer key (smaller floor hotspot); it warms up as the building becomes real.
key = next(o for o in bpy.data.objects if o.type == "LIGHT" and o.data.energy == 50)
key.data.size = 1.2
key.data.energy = 40
key.data.color = (0.93, 0.97, 1.0)  # cool neutral: warm light made the AI pass paint the concrete beige
for attr in ("use_raytracing", "use_shadows"):
    if hasattr(scene.eevee, attr):
        setattr(scene.eevee, attr, True)  # better contact shadows / AO in EEVEE Next


# ---------------------------------------------------------------- B6: cliff, water, nature
# Blocking only: readable shapes + material intent. The AI video pass makes it real.
B6a = GEN_A


def flat_mat(name, rgb, rough=0.9):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    return m


def rock_material():
    """Natural rock (Eric: the flat block read as a stone wall to the AI). Layered strata that wander
    (distorted bands along Z), mottled weathering, dark cracks (Voronoi edges) and a bump from both,
    so every face has irregular, rock-like detail and nothing reads as blocks or bricks.
    Scale: 1 unit = 100 m, so strata every ~0.6-1.5 m and cracks a few metres apart."""
    m = bpy.data.materials.new("Rock")
    nt = m.node_tree; L = nt.links
    bsdf = nt.nodes["Principled BSDF"]; bsdf.inputs["Roughness"].default_value = 0.92
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    warp = nt.nodes.new("ShaderNodeTexNoise"); warp.inputs["Scale"].default_value = 18; warp.inputs["Detail"].default_value = 4
    wv = nt.nodes.new("ShaderNodeVectorMath"); wv.operation = "MULTIPLY_ADD"
    wv.inputs[1].default_value = (0.012, 0.012, 0.006)
    L.new(warp.outputs["Color"], wv.inputs[0]); L.new(geo.outputs["Position"], wv.inputs[2])
    strata = nt.nodes.new("ShaderNodeTexWave"); strata.wave_type = "BANDS"; strata.bands_direction = "Z"
    strata.inputs["Scale"].default_value = 9.0; strata.inputs["Distortion"].default_value = 6.0
    strata.inputs["Detail"].default_value = 3.0; strata.inputs["Detail Roughness"].default_value = 0.6
    L.new(wv.outputs["Vector"], strata.inputs["Vector"])
    mott = nt.nodes.new("ShaderNodeTexNoise"); mott.inputs["Scale"].default_value = 70; mott.inputs["Detail"].default_value = 8
    mott.inputs["Roughness"].default_value = 0.65
    L.new(geo.outputs["Position"], mott.inputs["Vector"])
    # joints: cells stretched 3.5x vertically, so cracks run mostly up and down (jointed rock),
    # not a polygon mosaic (that read as crazy paving)
    crk = nt.nodes.new("ShaderNodeTexVoronoi"); crk.feature = "DISTANCE_TO_EDGE"; crk.inputs["Scale"].default_value = 30
    cm = nt.nodes.new("ShaderNodeMapping"); cm.inputs["Scale"].default_value = (1.0, 1.0, 0.28)
    L.new(wv.outputs["Vector"], cm.inputs["Vector"]); L.new(cm.outputs["Vector"], crk.inputs["Vector"])
    crk_r = nt.nodes.new("ShaderNodeMapRange"); crk_r.inputs["From Min"].default_value = 0.0; crk_r.inputs["From Max"].default_value = 0.03
    L.new(crk.outputs["Distance"], crk_r.inputs["Value"])                      # 0 in a crack, 1 on the face
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    e = ramp.color_ramp.elements
    e[0].position = 0.3; e[0].color = (0.026, 0.022, 0.018, 1)                # darker layers
    e[1].position = 0.7; e[1].color = (0.095, 0.080, 0.064, 1)                # weathered, lighter layers
    mid = e.new(0.55); mid.color = (0.050, 0.040, 0.031, 1)                   # the old rock tone
    mixv = nt.nodes.new("ShaderNodeMix"); mixv.data_type = "FLOAT"; mixv.inputs["Factor"].default_value = 0.3
    L.new(strata.outputs["Fac"], mixv.inputs["A"]); L.new(mott.outputs["Fac"], mixv.inputs["B"])
    L.new(mixv.outputs["Result"], ramp.inputs["Fac"])
    dark = nt.nodes.new("ShaderNodeMix"); dark.data_type = "RGBA"; dark.blend_type = "MULTIPLY"
    L.new(crk_r.outputs["Result"], dark.inputs["Factor"])
    dark.inputs["A"].default_value = (0.35, 0.33, 0.31, 1)
    # factor 1 (face) -> keep colour; factor 0 (crack) -> darken: mix(colour*0.35, colour)
    shade = nt.nodes.new("ShaderNodeMix"); shade.data_type = "RGBA"
    L.new(crk_r.outputs["Result"], shade.inputs["Factor"])
    mulc = nt.nodes.new("ShaderNodeMix"); mulc.data_type = "RGBA"; mulc.blend_type = "MULTIPLY"; mulc.inputs["Factor"].default_value = 1.0
    L.new(ramp.outputs["Color"], mulc.inputs["A"]); mulc.inputs["B"].default_value = (0.55, 0.53, 0.5, 1)
    L.new(mulc.outputs["Result"], shade.inputs["A"]); L.new(ramp.outputs["Color"], shade.inputs["B"])
    nt.nodes.remove(dark)
    L.new(shade.outputs["Result"], bsdf.inputs["Base Color"])
    hsum = nt.nodes.new("ShaderNodeMath"); hsum.operation = "MULTIPLY_ADD"; hsum.inputs[1].default_value = 0.5
    L.new(mott.outputs["Fac"], hsum.inputs[0]); L.new(crk_r.outputs["Result"], hsum.inputs[2])
    bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.7; bump.inputs["Distance"].default_value = 0.002
    L.new(hsum.outputs["Value"], bump.inputs["Height"]); L.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


ROCK = rock_material()  # was a flat #6B5A4A; same tone family, now with strata, cracks and bump
LEDGE = ROCK  # same rock, so ledges read as shelves of the cliff, not planks  # #6B5A4A: same family as the bark, so it reads as rock
WATER = flat_mat("Water", (0.014, 0.035, 0.05), rough=0.2)  # rougher: a mirror of the bright sky read as a pale floor  # #2C4652, glossy: reflects the cliff
GRASS = flat_mat("Grass", (0.04, 0.07, 0.025))
LEAF = flat_mat("Leaves", (0.03, 0.07, 0.025))
TRUNK = flat_mat("Trunk", (0.05, 0.03, 0.02))
nat = bpy.data.collections.new("Nature")
scene.collection.children.link(nat)


def lumpy(name, bm, mat, strength, scale=0.03, coll=nat):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob); ob.data.materials.append(mat)
    sub = ob.modifiers.new("sub", "SUBSURF"); sub.subdivision_type = "SIMPLE"; sub.levels = sub.render_levels = 3
    tx = bpy.data.textures.new(name + "_n", "CLOUDS"); tx.noise_scale = scale
    d = ob.modifiers.new("disp", "DISPLACE"); d.texture = tx; d.strength = strength; d.texture_coords = "GLOBAL"
    for p_ in me.polygons:
        p_.use_smooth = True                 # flat-shaded facets read as tiles/bricks to the AI
    return ob


# The cliff: a rock block under the whole footprint. Built from a fine grid so its TOP RIM can be
# notched: within 6 cm of the edge the top drops 0.3-1.1 m in irregular chunks (a straight rim read
# as a wall/plinth); the footprint of the building and bark stays perfectly flat.
from mathutils import noise as _noise, Matrix
CX, CY, RIM = 0.40, 0.25, 0.06


def top_z(x, y):
    """Height of the cliff's top surface at (x, y): 0 inside, notched near the rim."""
    r = min(CX - abs(x), CY - abs(y))
    if r >= RIM:
        return -0.001
    k = ease(1 - max(r, 0.0) / RIM)
    n = 0.5 + 0.5 * _noise.noise(Vector((x * 22, y * 22, 0.3)))   # 0..1, chunky at ~5 cm (5 m)
    n = n * n * (3 - 2 * n)                                       # push toward 0/1: steps, not a wave
    return -0.001 - k * (0.002 + 0.016 * n)


bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=96, y_segments=60, size=0.5)
for v in bm.verts:
    v.co.x *= CX / 0.5 * 2 * 0.5; v.co.y *= CY / 0.5 * 2 * 0.5
    v.co.z = top_z(v.co.x, v.co.y)
# Sides: many rings down the visible 8 m (one quad strip read as a flat wall the AI tiled into
# stone blocks). Each ring wanders in or out a little (a random walk), so the face has ledges,
# overhangs and recesses, then the foot tapers out and is buried.
DEPTHS = [0.006, 0.013, 0.02, 0.028, 0.036, 0.045, 0.054, 0.064, 0.075, 0.088, 0.11, 0.16, 0.26]
edges = [e for e in bm.edges if e.is_boundary]
s_prev = 1.0
for k, d_ in enumerate(DEPTHS):
    ext = bmesh.ops.extrude_edge_only(bm, edges=edges)
    new_v = [g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)]
    edges = [g for g in ext["geom"] if isinstance(g, bmesh.types.BMEdge) and g.is_boundary]
    s_k = 1 + 0.15 * d_ / 0.26
    for v in new_v:
        x, y = v.co.x, v.co.y
        v.co.x *= s_k / s_prev; v.co.y *= s_k / s_prev
        out = Vector((1 if x > 0 else -1, 0, 0)) if abs(x) / CX > abs(y) / CY else Vector((0, 1 if y > 0 else -1, 0))
        step = 0.008 * _noise.noise(Vector((x * 9, y * 9, k * 1.7)))         # +/- 0.8 m per ring: ledges + recesses
        v.co += out * step
        v.co.z = min(v.co.z - 0.003, -d_ + 0.002 * _noise.noise(Vector((x * 30, y * 30, k))))
    s_prev = s_k
cliff = lumpy("cliff", bm, ROCK, 0.018, 0.05)
cliff.modifiers["sub"].subdivision_type = "CATMULL_CLARK"
cliff.modifiers["sub"].levels = cliff.modifiers["sub"].render_levels = 2
vg = cliff.vertex_groups.new(name="sides")
for v in cliff.data.vertices:
    vg.add([v.index], max(0.0, min(1.0, (-v.co.z - 0.004) / 0.012)), "REPLACE")   # faces fracture, top stays as built
cliff.modifiers["disp"].direction = "NORMAL"
cliff.modifiers["disp"].vertex_group = "sides"
# angular chunks on top of the broad shape (clouds alone read as a smooth loaf): a Voronoi
# displacement gives flat facets meeting at edges, like fractured rock
cliff.modifiers["sub"].levels = cliff.modifiers["sub"].render_levels = 3
_vt = bpy.data.textures.new("cliff_facets", "VORONOI"); _vt.noise_scale = 0.022; _vt.distance_metric = "DISTANCE"
_d2 = cliff.modifiers.new("facets", "DISPLACE"); _d2.texture = _vt; _d2.texture_coords = "GLOBAL"
_d2.strength = 0.009; _d2.mid_level = 0.3; _d2.direction = "NORMAL"; _d2.vertex_group = "sides"
import random
# Rock buttresses and fractured columns around the face (the old flat ledges read as a slab/bench
# and the AI copied them). Uneven tops, varied widths, a few lean out: a natural 8 m rock ledge.
random.seed(31)
FACES = [("front", -0.25), ("back", 0.25), ("left", -0.40), ("right", 0.40)]
for i in range(30):
    side, c = FACES[i % 4]
    w = random.uniform(0.03, 0.10)                     # 3-10 m wide
    p = random.uniform(0.015, 0.045)                   # sticks out 1.5-4.5 m
    top = random.uniform(-0.03, -0.004)                # stops under the notched rim: rock of the face, not a pier
    if side in ("front", "back"):
        x_ = random.uniform(-0.40, 0.40); y_ = c + (0.012 + p * 0.5) * (1 if c > 0 else -1)
        if side == "front" and abs(x_) < 0.05:
            continue                                   # the river's source stays open
        sx, sy = w, p
    else:
        y_ = random.uniform(-0.24, 0.24); x_ = c + (0.012 + p * 0.5) * (1 if c > 0 else -1)
        sx, sy = p, w
    zb = GROUND_Z - 0.02
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x = x_ + v.co.x * sx * (0.8 if v.co.z > 0 else 1.15)   # wider at the foot
        v.co.y = y_ + v.co.y * sy * (0.8 if v.co.z > 0 else 1.15)
        v.co.z = zb + (v.co.z + 0.5) * (top - zb)
    ob = lumpy(f"buttress_{i}", bm, ROCK, 0.012, 0.01)            # rougher: a flat lit front read as a pale concrete pier
    ob.modifiers["sub"].subdivision_type = "CATMULL_CLARK"        # rounded, weathered rock, not a box column
    ob.rotation_euler = (math.radians(random.uniform(-6, 6)), math.radians(random.uniform(-6, 6)), math.radians(random.uniform(-15, 15)))
# Boulders at the foot: a few big ones with smaller ones around them (log-spread sizes), not a
# row of identical pebbles.
random.seed(5)
k = 0
for cx, cy in [(-0.35, -0.30), (0.30, -0.31), (-0.46, 0.05), (0.46, -0.12), (0.15, 0.31), (-0.2, 0.31), (-0.12, -0.31)]:
    for j in range(4):
        rr = 0.05 * (0.14 ** random.random()) if j else random.uniform(0.035, 0.055)
        x_ = cx + random.uniform(-0.06, 0.06) * (j > 0); y_ = cy + random.uniform(-0.03, 0.03) * (j > 0)
        if y_ < 0 and abs(x_) < RIVER_HALF(0.3) + rr:
            continue
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=rr)
        sq = random.uniform(0.5, 0.9)
        for v in bm.verts:
            v.co.z *= sq; v.co.x *= random.uniform(0.9, 1.3) if False else 1.15
        bmesh.ops.translate(bm, vec=(x_, y_, GROUND_Z + rr * sq * 0.4), verts=bm.verts)
        lumpy(f"boulder_{k}", bm, ROCK, rr * 0.35, max(0.01, rr * 0.6)); k += 1


# rock lumps breaking the cliff's top edge (kept clear of the building and bark; collision-checked)
for i, (x, y, r_) in enumerate([(-0.02, -0.24, 0.035), (0.17, -0.235, 0.03), (0.33, -0.12, 0.04)]):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r_)
    for v in bm.verts:
        v.co.z *= 0.6
    bmesh.ops.translate(bm, vec=(x, y, top_z(x, y) - 0.003), verts=bm.verts)
    lumpy(f"edge_rock_{i}", bm, ROCK, r_ * 0.4, 0.02)

# Ground at the cliff's foot, 16 cm (16 m real) below the building: rocky, wooded riverbanks with
# a river that starts at the cliff and runs out toward (and past) the viewer. A grid we sculpt in
# code: verts inside the river corridor are pushed below the water, the far edges rise into hills.


def river_dist(x, y):
    """Distance from the river's centre line (x = 0, running from the cliff toward -y)."""
    return abs(x) if y < 0.0 else 9.0


bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=200, y_segments=200, size=6.0)
for v in bm.verts:
    v.co.z = ground_z(v.co.x, v.co.y)
ground = lumpy("ground", bm, GRASS, 0.006, 0.4)  # gentle: a calm, uncluttered setting
ground.modifiers["sub"].levels = ground.modifiers["sub"].render_levels = 0
ground.modifiers["disp"].direction = "Z"

bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=1.0)
for v in bm.verts:
    v.co.x *= LAKE[2] * 2.6; v.co.y = LAKE[1] + v.co.y * LAKE[3] * 2.6; v.co.z = WATER_Z  # only the lake bowl is low enough to show it
me = bpy.data.meshes.new("water"); bm.to_mesh(me); bm.free()
water = bpy.data.objects.new("water", me); nat.objects.link(water); water.data.materials.append(WATER)

# Rocks along both banks, some half in the water.
import random
random.seed(11)
for i in range(30):
    side = 1 if i % 2 else -1
    yy = -random.uniform(0.32, 2.4)
    hw = RIVER_HALF(-yy)
    xx = side * (hw + random.uniform(-0.01, 0.05))
    rr = 0.04 * (0.2 ** random.random())  # 0.8-4 m, mostly small
    if math.hypot(xx - END_X, yy - END_Y) < 0.3:
        continue  # no boulder right in front of the lens (it hid the river)
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=rr)
    for v in bm.verts:
        v.co.z *= 0.7
    bmesh.ops.translate(bm, vec=(xx, yy, WATER_Z + 0.002), verts=bm.verts)  # on the low bank by the water
    lumpy(f"rock_{i}", bm, ROCK, rr * 0.35, 0.02)


def tree(name, x, y, z, h, r):
    """Blocking tree at 1:100: trunk cylinder + lumpy crown. h = total height (m, model scale)."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=r * 0.12, radius2=r * 0.08, depth=h * 0.45)
    bmesh.ops.translate(bm, vec=(0, 0, h * 0.225), verts=bm.verts)
    me = bpy.data.meshes.new(name + "_t"); bm.to_mesh(me); bm.free()
    trunk = bpy.data.objects.new(name + "_t", me); nat.objects.link(trunk); trunk.data.materials.append(TRUNK)
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
    for v in bm.verts:
        v.co.z *= 1.25
    bmesh.ops.translate(bm, vec=(0, 0, h * 0.40 + r * 1.1), verts=bm.verts)
    crown = lumpy(name + "_c", bm, LEAF, r * 0.35, r * 0.8)
    pivot_e = bpy.data.objects.new(name, None); nat.objects.link(pivot_e)
    pivot_e.location = (x, y, z)
    for o in (trunk, crown):
        o.parent = pivot_e
    return pivot_e


_PATH = []
for _f in range(GEN_A, END + 1, 3):
    _a, _d, _h, _s = camera_at(_f)
    _PATH.append((_d * math.sin(math.radians(_a)), -_d * math.cos(math.radians(_a))))


def in_camera_lane(x, y, clear=0.32):
    """True if (x, y) is within `clear` m of where the camera actually travels (sampled from
    camera_at, so it can't drift out of sync with the move), or in the end shot's sightline.
    Anything there wipes across the lens on the way down (a v5 bush filled half the frame)."""
    corridor = min(math.hypot(x - px, y - py) for px, py in _PATH) < clear
    sightline = abs(x - END_X * (-y) / -END_Y) < 0.13 and END_Y < y < -0.3  # cone from the eye to the cliff foot
    return corridor or sightline


_VIEWS = [camera_at(_f) for _f in range(GEN_A, END + 1, 6)]


def blocks_view(x, y, half=0.42):
    """True if a tall tree at (x, y) would stand between the camera and the building at any point
    from the terrain reveal to the end (the cone from the camera to the building's ~0.8 m width)."""
    for a_, d_, _h, _s in _VIEWS:
        cx, cy = d_ * math.sin(math.radians(a_)), -d_ * math.cos(math.radians(a_))
        L = math.hypot(cx, cy)
        s = ((x - cx) * -cx + (y - cy) * -cy) / (L * L)      # 0 at the camera, 1 at the building
        if 0.0 < s < 0.85:
            perp = abs((x - cx) * -cy - (y - cy) * -cx) / L
            if perp < half * s + 0.03:
                return True
    return False


# On the cliff top, around (not under) the building and bark; along the river, framing the end shot.
trees = [tree(f"tree_cliff_{i}", x, y, top_z(x, y), hh, rr) for i, (x, y, hh, rr) in enumerate([
    (-0.36, 0.17, 0.18, 0.045), (-0.12, 0.21, 0.14, 0.035), (0.05, 0.22, 0.17, 0.04),
    (0.36, -0.20, 0.12, 0.03), (-0.37, -0.21, 0.11, 0.028), (0.38, 0.21, 0.16, 0.04),
    (-0.25, 0.22, 0.12, 0.03), (0.22, 0.23, 0.13, 0.032), (-0.02, 0.23, 0.10, 0.026),
    (0.39, 0.0, 0.14, 0.034)])]
# Foreground: near the viewer's end spot, on the bank, framing the left edge and the right.
trees += [tree("tree_fg_L", -0.30, -0.80, GROUND_Z, 0.24, 0.055), tree("tree_fg_R", 0.42, -0.78, GROUND_Z, 0.22, 0.05)]
def bush(name, x, y, z, r):
    """Blocking bush: a squashed lumpy blob, 0.5-1.5 m tall at 1:100."""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
    for v in bm.verts:
        v.co.z *= 0.65
    bmesh.ops.translate(bm, vec=(x, y, z + r * 0.4), verts=bm.verts)
    ob = lumpy(name, bm, LEAF, r * 0.4, r)
    pe = bpy.data.objects.new(name + "_p", None); nat.objects.link(pe); ob.parent = pe
    return pe


# Eric: the right side gets bushes and trees too (as seen from the viewer: x > river).
random.seed(23)
k = 0
while k < 45:
    x_, y_ = random.uniform(0.18, 0.75), random.uniform(-0.8, -0.3)  # the right third of the end frame
    if river_dist(x_, y_) < RIVER_HALF(-y_) + 0.02 or in_camera_lane(x_, y_) or (abs(x_) < 0.55 and abs(y_) < 0.38):
        continue
    if math.hypot(x_ - END_X, y_ - END_Y) < 0.25:
        continue
    trees.append(bush(f"bush_R_{k}", x_, y_, GROUND_Z, random.uniform(0.018, 0.04)))
    k += 1
# The right bank's waterline right in front of the viewer: rocks + low bushes (no bare lawn),
# all to the right of the sightline so they frame the river instead of covering it.
for j, (x_, y_, rr) in enumerate([(0.17, -0.95, 0.018), (0.22, -0.88, 0.022), (0.16, -0.80, 0.015), (0.26, -0.98, 0.02),
                                  (0.20, -0.72, 0.016), (0.30, -0.85, 0.025)]):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=rr)
    for v in bm.verts:
        v.co.z *= 0.7
    bmesh.ops.translate(bm, vec=(x_, y_, WATER_Z + 0.004), verts=bm.verts)
    lumpy(f"rock_nearR_{j}", bm, ROCK, rr * 0.35, 0.02)
for j, (x_, y_, rr) in enumerate([(0.28, -0.92, 0.016), (0.24, -0.76, 0.014), (0.34, -0.80, 0.02)]):
    trees.append(bush(f"bush_nearR_{j}", x_, y_, GROUND_Z, rr))
for j, (x_, y_, hh) in enumerate([(0.62, -0.35, 0.2), (0.6, -0.65, 0.24), (0.5, -0.42, 0.18), (0.75, -0.9, 0.22)]):
    if not in_camera_lane(x_, y_) and not blocks_view(x_, y_):
        trees.append(tree(f"tree_R_{j}", x_, y_, GROUND_Z, hh, hh * 0.23))

# Woods on both banks and the hills: random, but never in the river, the cliff, or the camera lane.
random.seed(7)
n = 0
while n < 110:
    x_, y_ = random.uniform(-2.6, 2.6), random.uniform(-2.6, 2.6)
    if abs(x_) < 0.55 and abs(y_) < 0.38:            # cliff footprint (+ margin)
        continue
    if river_dist(x_, y_) < RIVER_HALF(-y_) + 0.05:   # river + bank
        continue
    if in_camera_lane(x_, y_) or math.hypot(x_, y_) > 3.2:
        continue
    if n < 40 and not (-1.3 < y_ < -0.3 and abs(x_) < 0.9):  # first 40: thicken the near banks
        continue
    r_ = math.hypot(x_, y_)
    s = random.uniform(0.7, 1.3) * (1.3 if r_ > 1.4 else 1.0)
    zz = GROUND_Z + 0.07 * max(0.0, min(1.0, (r_ - 1.4) / 1.6))
    if blocks_view(x_, y_):
        continue
    trees.append(tree(f"tree_wood_{n}", x_, y_, zz, 0.2 * s, 0.05 * s))
    n += 1

# Sky: the dark studio void becomes a daylight gradient while the floor sinks.
wnt = scene.world.node_tree
bg = wnt.nodes["Background"]
tc = wnt.nodes.new("ShaderNodeTexCoord"); sep = wnt.nodes.new("ShaderNodeSeparateXYZ")
ramp = wnt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].position = 0.5; ramp.color_ramp.elements[0].color = (0.48, 0.57, 0.65, 1)  # #B8C7D3 horizon
ramp.color_ramp.elements[1].position = 1.0; ramp.color_ramp.elements[1].color = (0.16, 0.25, 0.37, 1)  # #6F8BA3 top
mp = wnt.nodes.new("ShaderNodeMapRange"); mp.inputs["From Min"].default_value = -1.0
mixw = wnt.nodes.new("ShaderNodeMix"); mixw.data_type = "RGBA"
mixw.inputs["A"].default_value = (0.035, 0.035, 0.037, 1)
wnt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
wnt.links.new(sep.outputs["Z"], mp.inputs["Value"])
wnt.links.new(mp.outputs["Result"], ramp.inputs["Fac"])
wnt.links.new(ramp.outputs["Color"], mixw.inputs["B"])
wnt.links.new(mixw.outputs["Result"], bg.inputs["Color"])
fw = mixw.inputs["Factor"]
fw.default_value = 0.0; fw.keyframe_insert("default_value", frame=GEN_A + 72)
fw.default_value = 1.0; fw.keyframe_insert("default_value", frame=GEN_B)  # sky last: it is the "top"

# Generation (Eric): once the building is fully open, every asset is built from the BOTTOM UP: a
# horizontal "build line" rises from below the river to above the highest treetop; below it things
# exist, above it they don't yet. One number per material (reveal_z), keyed identically, so it's a
# single wipe across rocks, cliff, ground, water, trees and bark. The studio floor fades out first.
REVEAL = (-0.13, 0.80)
# Paced so each layer gets ~1 s instead of everything landing in 1 s (linear between keys):
LINE_KEYS = [(GEN_A, -0.10),        # nothing yet
             (GEN_A + 24, -0.05),   # river, banks, low rocks
             (GEN_A + 48, 0.0),     # cliff rises to the building's base
             (GEN_A + 72, 0.25),    # near trees, bark
             (GEN_A + 96, 0.5),     # far forest
             (GEN_B, 0.85)]         # hills, last treetops
# The build line is tilted a little with distance: "height + 0.15 x (distance beyond the cliff)".
# Flat ground can't be revealed bottom-to-top by height alone (it all sits at one height and
# popped in at once), so near/low things appear first and far/high things (hills, the far forest)
# last, which is how bottom-to-top reads from this camera.
K_FAR, R0 = 0.15, 0.47


def reveal_metric(nt, inside_value=None):
    """Node output = z + K_FAR * max(0, r - R0). With inside_value: that constant inside r < R0."""
    geo = nt.nodes.new("ShaderNodeNewGeometry"); sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geo.outputs["Position"], sep.inputs["Vector"])
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(sep.outputs["X"], comb.inputs["X"]); nt.links.new(sep.outputs["Y"], comb.inputs["Y"])
    ln = nt.nodes.new("ShaderNodeVectorMath"); ln.operation = "LENGTH"; nt.links.new(comb.outputs["Vector"], ln.inputs[0])
    sub = nt.nodes.new("ShaderNodeMath"); sub.operation = "SUBTRACT"; nt.links.new(ln.outputs["Value"], sub.inputs[0]); sub.inputs[1].default_value = R0
    mx_ = nt.nodes.new("ShaderNodeMath"); mx_.operation = "MAXIMUM"; nt.links.new(sub.outputs["Value"], mx_.inputs[0]); mx_.inputs[1].default_value = 0.0
    mad = nt.nodes.new("ShaderNodeMath"); mad.operation = "MULTIPLY_ADD"
    nt.links.new(mx_.outputs["Value"], mad.inputs[0]); mad.inputs[1].default_value = K_FAR
    nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 6.0
    nt.links.new(geo.outputs["Position"], nz.inputs["Vector"])
    jit = nt.nodes.new("ShaderNodeMath"); jit.operation = "MULTIPLY_ADD"     # +-2 cm: ragged, not a clean circle
    nt.links.new(nz.outputs["Fac"], jit.inputs[0]); jit.inputs[1].default_value = 0.04; jit.inputs[2].default_value = -0.02
    if inside_value is None:
        z_j = nt.nodes.new("ShaderNodeMath"); z_j.operation = "ADD"
        nt.links.new(sep.outputs["Z"], z_j.inputs[0]); nt.links.new(jit.outputs["Value"], z_j.inputs[1])
        nt.links.new(z_j.outputs["Value"], mad.inputs[2]); return mad.outputs["Value"]
    g_j = nt.nodes.new("ShaderNodeMath"); g_j.operation = "ADD"; g_j.inputs[0].default_value = GROUND_Z
    nt.links.new(jit.outputs["Value"], g_j.inputs[1]); nt.links.new(g_j.outputs["Value"], mad.inputs[2])  # floor goes as the ground under it appears
    # inside the cliff's footprint (a rectangle; a circle also covered the lake and held it back)
    ax = nt.nodes.new("ShaderNodeMath"); ax.operation = "ABSOLUTE"; nt.links.new(sep.outputs["X"], ax.inputs[0])
    ay = nt.nodes.new("ShaderNodeMath"); ay.operation = "ABSOLUTE"; nt.links.new(sep.outputs["Y"], ay.inputs[0])
    lx = nt.nodes.new("ShaderNodeMath"); lx.operation = "LESS_THAN"; nt.links.new(ax.outputs["Value"], lx.inputs[0]); lx.inputs[1].default_value = CX + 0.02
    ly = nt.nodes.new("ShaderNodeMath"); ly.operation = "LESS_THAN"; nt.links.new(ay.outputs["Value"], ly.inputs[0]); ly.inputs[1].default_value = CY + 0.02
    lt = nt.nodes.new("ShaderNodeMath"); lt.operation = "MULTIPLY"; nt.links.new(lx.outputs["Value"], lt.inputs[0]); nt.links.new(ly.outputs["Value"], lt.inputs[1])
    mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "FLOAT"
    nt.links.new(lt.outputs["Value"], mix.inputs["Factor"]); nt.links.new(mad.outputs["Value"], mix.inputs["A"])
    mix.inputs["B"].default_value = inside_value
    return mix.outputs["Result"]


def add_reveal(mat, floor=False):
    """Visible where metric < build line (new world). floor=True: the inverse (the old studio floor
    stays until the line passes; under the building it stays until the cliff top is built)."""
    nt = mat.node_tree
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    src = out.inputs["Surface"].links[0].from_socket
    metric = reveal_metric(nt, inside_value=0.0 if floor else None)
    cmp_ = nt.nodes.new("ShaderNodeMath"); cmp_.operation = "LESS_THAN" if floor else "GREATER_THAN"
    val = nt.nodes.new("ShaderNodeValue"); val.name = "reveal_z"
    tr_ = nt.nodes.new("ShaderNodeBsdfTransparent"); mx = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(metric, cmp_.inputs[0]); nt.links.new(val.outputs["Value"], cmp_.inputs[1])
    nt.links.new(cmp_.outputs["Value"], mx.inputs["Fac"])
    nt.links.new(src, mx.inputs[1]); nt.links.new(tr_.outputs["BSDF"], mx.inputs[2])
    nt.links.new(mx.outputs["Shader"], out.inputs["Surface"])
    for attr, v_ in (("surface_render_method", "DITHERED"), ("blend_method", "HASHED")):
        if hasattr(mat, attr):
            setattr(mat, attr, v_)
    o_ = val.outputs[0]
    for f_, v_ in LINE_KEYS:
        o_.default_value = v_; o_.keyframe_insert("default_value", frame=f_)
    fc = nt.animation_data.action.fcurves if hasattr(nt.animation_data.action, "fcurves") else None
    for c_ in (G["_fcurves"](nt) if "_fcurves" in G else (fc or [])):
        for kp in c_.keyframe_points:
            kp.interpolation = "LINEAR"
    if not floor:
        return
    # a floor fragment is "gone" once the line is above its metric (it sits on the ground's metric)


for m_ in {ROCK, GRASS, LEAF, TRUNK, WATER, BARK}:
    add_reveal(m_)

floor = bpy.data.objects["stage_floor"]
for slot in floor.material_slots:
    m_ = slot.material.copy(); slot.link = "OBJECT"; slot.material = m_
    add_reveal(m_, floor=True)
floor.hide_render = False; floor.keyframe_insert("hide_render", frame=GEN_B)
floor.hide_render = True; floor.keyframe_insert("hide_render", frame=GEN_B + 1)
floor.hide_viewport = False; floor.keyframe_insert("hide_viewport", frame=GEN_B)
floor.hide_viewport = True; floor.keyframe_insert("hide_viewport", frame=GEN_B + 1)  # so ray-cast QA ignores it after

# ---- Final scene, minimal (Eric): remove the clutter, add the 3 clickable assets.
for ob in list(nat.objects) + list(bark_coll.objects):
    if ob.name.startswith(("tree_", "bush_", "rock_", "boulder_", "edge_rock_")):  # keep bark mounts + ledge buttresses (Eric)
        bpy.data.objects.remove(ob, do_unlink=True)
    elif ob.name.startswith("buttress_") and ob.data.vertices[0].co.x > 0.3:
        # the right face's pillars land in the contact-bar strip from the right-shore viewpoint
        bpy.data.objects.remove(ob, do_unlink=True)

APPLE = flat_mat("Apple", (0.45, 0.02, 0.02))
FLOWER = flat_mat("Flower", (1.0, 0.25, 0.55))
for m_ in (APPLE, FLOWER):
    add_reveal(m_)
hot = bpy.data.collections.new("Hotspots"); scene.collection.children.link(hot)


def _dots(prefix, n, centre, radius, squash, ph_max, size, mat, seed):
    rnd = random.Random(seed)
    for k in range(n):
        th, ph = rnd.uniform(0, 2 * math.pi), rnd.uniform(0.15, ph_max)
        p = (centre[0] + radius * math.sin(ph) * math.cos(th), centre[1] + radius * math.sin(ph) * math.sin(th),
             centre[2] + radius * squash * math.cos(ph))
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=size)
        bmesh.ops.translate(bm, vec=p, verts=bm.verts)
        me_ = bpy.data.meshes.new(f"{prefix}_{k}"); bm.to_mesh(me_); bm.free()
        ob = bpy.data.objects.new(f"{prefix}_{k}", me_); hot.objects.link(ob); ob.data.materials.append(mat)


def hot_rock(x, y, r):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r)
    for v in bm.verts:
        v.co.z *= 0.75; v.co.x *= 1.25
    bmesh.ops.translate(bm, vec=(x, y, WATER_Z + r * 0.35), verts=bm.verts)   # sits in the lake
    m_ = flat_mat("HotRock", (0.18, 0.18, 0.17)); add_reveal(m_)   # lighter grey: reads apart from the cliff
    return lumpy("hot_rock", bm, m_, r * 0.3, r * 0.8, coll=hot)


def _limb(name, p0, p1, r0, r1, mat):
    """A tapered branch from p0 to p1."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=r0, radius2=r1, depth=d.length)
    rot = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)
    bmesh.ops.translate(bm, vec=(p0 + p1) / 2, verts=bm.verts)
    me_ = bpy.data.meshes.new(name); bm.to_mesh(me_); bm.free()
    ob = bpy.data.objects.new(name, me_); hot.objects.link(ob); ob.data.materials.append(mat)
    return ob


def _clumps(prefix, centre, spread, n, rmin, rmax, mat, seed, squash=0.8):
    """An irregular canopy: n lumpy blobs of mixed size around centre (no single ball)."""
    rnd = random.Random(seed); out = []
    for k in range(n):
        off = Vector((rnd.uniform(-1, 1) * spread[0], rnd.uniform(-1, 1) * spread[1], rnd.uniform(-0.5, 1) * spread[2]))
        c = Vector(centre) + off; r = rnd.uniform(rmin, rmax)
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r)
        for v in bm.verts:
            v.co.z *= squash
        bmesh.ops.translate(bm, vec=c, verts=bm.verts)
        lumpy(f"{prefix}_{k}", bm, mat, r * 0.35, r * 0.5, coll=hot); out.append((c, r))
    return out


def _dots_on(prefix, clumps, n, size, mat, seed, top_only=False, outer=0.92, max_ph=None):
    """Small fruit/flowers scattered on the clumps' outer surfaces."""
    rnd = random.Random(seed)
    for k in range(n):
        c, r = clumps[rnd.randrange(len(clumps))]
        th, ph = rnd.uniform(0, 2 * math.pi), rnd.uniform(0.1, max_ph or (1.3 if top_only else 2.2))
        p = c + Vector((math.sin(ph) * math.cos(th), math.sin(ph) * math.sin(th), 0.8 * math.cos(ph))) * r * outer
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=size * rnd.uniform(0.8, 1.2))
        bmesh.ops.translate(bm, vec=p, verts=bm.verts)
        me_ = bpy.data.meshes.new(f"{prefix}_{k}"); bm.to_mesh(me_); bm.free()
        ob = bpy.data.objects.new(f"{prefix}_{k}", me_); hot.objects.link(ob); ob.data.materials.append(mat)


def hot_apple_tree(x, y, h):
    """A real apple-tree silhouette: short trunk forking into 5 limbs; the crown is many SMALL
    clumps with sky gaps between them and drooping sides (a closed blob read as broccoli/topiary);
    apples sit on the clumps' outer skin, big enough to read at 10 m."""
    z0 = ground_z(x, y)
    fork = Vector((x, y, z0 + h * 0.24))  # shorter trunk
    _limb("hot_apple_tree_trunk", (x, y, z0), fork + Vector((h * 0.02, 0, 0)), h * 0.045, h * 0.03, TRUNK)
    rnd = random.Random(5); cl = []
    for k in range(5):
        a_ = k * 2 * math.pi / 5 + rnd.uniform(-0.3, 0.3)
        mid = fork + Vector((math.cos(a_) * h * 0.10, math.sin(a_) * h * 0.09, h * 0.20))   # level: a symmetric dome, not a wedge
        tip = mid + Vector((math.cos(a_) * h * 0.08, math.sin(a_) * h * 0.07, h * 0.08))
        _limb(f"hot_apple_tree_limb_{k}a", fork, mid, h * 0.022, h * 0.015, TRUNK)
        _limb(f"hot_apple_tree_limb_{k}b", mid, tip, h * 0.015, h * 0.008, TRUNK)
        cl += _clumps(f"hot_apple_tree_c{k}", tip, (h * 0.06, h * 0.06, h * 0.05), 5, h * 0.06, h * 0.09, LEAF, 10 + k)
        droop = tip + Vector((math.cos(a_) * h * 0.06, math.sin(a_) * h * 0.06, -h * 0.20))   # sides hang below the fork line
        cl += _clumps(f"hot_apple_tree_d{k}", droop, (h * 0.05, h * 0.05, h * 0.05), 3, h * 0.05, h * 0.07, LEAF, 30 + k)
        # second, inner layer around the middle of each limb: fills the crown into a deep dome
        cl += _clumps(f"hot_apple_tree_i{k}", mid + Vector((0, 0, h * 0.02)), (h * 0.06, h * 0.06, h * 0.05), 3, h * 0.06, h * 0.085, LEAF, 50 + k)
    cl += _clumps("hot_apple_tree_core", fork + Vector((0, 0, h * 0.32)), (h * 0.08, h * 0.08, h * 0.08), 5, h * 0.08, h * 0.10, LEAF, 70)
    # underside: a ring of clumps just above the fork closes the dome's bottom (only the lower
    # ~40% of the trunk stays visible), so no bare V of limbs against the sky
    for k in range(10):
        a_ = k * 2 * math.pi / 10
        cl += _clumps(f"hot_apple_tree_u{k}", fork + Vector((math.cos(a_) * h * 0.08, math.sin(a_) * h * 0.08, h * 0.07)),
                      (h * 0.02, h * 0.02, h * 0.02), 2, h * 0.08, h * 0.095, LEAF, 90 + k)
    _dots_on("hot_apple", cl, 70, h * 0.022, APPLE, 3, outer=1.02)   # on the skin, ~15 cm: visible at 10 m


def hot_bush(x, y, r):
    """A loose flowering shrub: wide, low, separate clumps; blossoms on tops AND sides."""
    c0 = (x, y, ground_z(x, y) + r * 0.3)
    cl = _clumps("hot_bush", c0, (r * 1.1, r * 0.9, r * 0.2), 9, r * 0.3, r * 0.5, LEAF, 9, squash=0.7)
    _dots_on("hot_flower", cl, 180, r * 0.05, FLOWER, 11, top_only=False, max_ph=1.9)


hot_apple_tree(*HOT_TREE)
hot_rock(*HOT_ROCK)
hot_bush(*HOT_BUSH)

# ---- Forest dressing (Eric): ordinary trees, fallen branches, plain bushes, rocks and grass
# tufts, so the end scene sits in a small forest. All deliberately MUNDANE (plain greens, no fruit,
# no flowers, darker rocks on land) so the three special things stand out by contrast: the apple
# tree (red apples), the flowering bush (pink) and the pale rock in the lake. Kept clear of the
# special ones, the lake, the viewer, the camera's path and the sightline to the building.
forest = nat
CONIFER = flat_mat("Conifer", (0.018, 0.038, 0.022))
LEAF_B = flat_mat("LeavesPlain", (0.035, 0.058, 0.026))
DEADWOOD = flat_mat("Deadwood", (0.055, 0.045, 0.036))
TUFT = flat_mat("GrassTuft", (0.05, 0.075, 0.03))
STONE = flat_mat("Stone", (0.05, 0.048, 0.044))         # darker than the special rock (0.18)
for m_ in (CONIFER, LEAF_B, DEADWOOD, TUFT, STONE):
    add_reveal(m_)
SPECIAL = [(HOT_TREE[0], HOT_TREE[1], 0.11), (HOT_BUSH[0], HOT_BUSH[1], 0.06), (HOT_ROCK[0], HOT_ROCK[1], 0.06)]
EYE = (END_X, END_Y)


def _seg_dist(p, a, b):
    ax, ay = a; bx, by = b; px, py = p
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - ax - t * dx, py - ay - t * dy), t


def hides_special(x, y, half=0.05, behind=False):
    """True if (x, y) stands between the viewer and a special thing; with behind=True also if it
    sits behind one on the same line of sight (its silhouette would merge with the special one)."""
    for sx, sy, _r in SPECIAL:
        d, t = _seg_dist((x, y), EYE, (sx, sy))
        if 0.0 < t < 1.0 and d < half:
            return True
        if behind and math.hypot(x - sx, y - sy) < 0.5:          # far trees behind it are fine (smaller, hazy)
            a0 = math.atan2(sy - EYE[1], sx - EYE[0]); a1 = math.atan2(y - EYE[1], x - EYE[0])
            if abs((a1 - a0 + math.pi) % (2 * math.pi) - math.pi) < math.radians(9 if _r > 0.1 else 5):
                return True
    return False


def open_ground(x, y, margin=0.0):
    if lake_e(x, y) < 1.25 + margin * 2:
        return False
    if abs(x) < CX + 0.04 and abs(y) < CY + 0.04:          # the cliff
        return False
    if any(math.hypot(x - sx, y - sy) < r + margin for sx, sy, r in SPECIAL):
        return False
    return math.hypot(x - EYE[0], y - EYE[1]) > 0.09 + margin


def _limb_f(name, p0, p1, r0, r1, mat, bm_into=None):
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0
    bm = bm_into or bmesh.new()
    rot = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r0, radius2=r1, depth=d.length,
                          matrix=Matrix.Translation((p0 + p1) / 2) @ rot)
    if bm_into is not None:
        return None
    me_ = bpy.data.meshes.new(name); bm.to_mesh(me_); bm.free()
    ob = bpy.data.objects.new(name, me_); forest.objects.link(ob); ob.data.materials.append(mat)
    return ob


def conifer(name, x, y, z, h, rnd=None):
    _limb_f(name + "_t", (x, y, z), (x, y, z + h * 0.3), h * 0.03, h * 0.02, TRUNK)
    bm = bmesh.new()
    for r_, z0, d_ in [(0.24, 0.18, 0.42), (0.18, 0.42, 0.36), (0.11, 0.66, 0.34)]:
        bmesh.ops.create_cone(bm, cap_ends=True, segments=9, radius1=h * r_, radius2=h * 0.01, depth=h * d_,
                              matrix=Matrix.Translation((x, y, z + h * (z0 + d_ / 2))))
    ob = lumpy(name + "_c", bm, CONIFER, h * 0.025, h * 0.08)
    ob.modifiers["sub"].levels = ob.modifiers["sub"].render_levels = 1


def plain_tree(name, x, y, z, h, rnd):
    _limb_f(name + "_t", (x, y, z), (x + rnd.uniform(-1, 1) * h * 0.03, y, z + h * 0.55), h * 0.035, h * 0.022, TRUNK)
    bm = bmesh.new()
    for k in range(rnd.randint(2, 4)):
        r_ = h * rnd.uniform(0.16, 0.24)
        c = (x + rnd.uniform(-1, 1) * h * 0.12, y + rnd.uniform(-1, 1) * h * 0.12, z + h * rnd.uniform(0.62, 0.8))
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r_, matrix=Matrix.Translation(c))
    ob = lumpy(name + "_c", bm, LEAF_B, h * 0.06, h * 0.15)
    ob.modifiers["sub"].levels = ob.modifiers["sub"].render_levels = 1


rnd = random.Random(404)
n_tall = 0
# 1) the forest wall: behind and around the cliff, both shores, out to the hills (far ones fade in haze)
for _ in range(4000):
    if n_tall >= 230:
        break
    a_, r_ = rnd.uniform(0, 2 * math.pi), 0.45 + 2.0 * rnd.random() ** 1.3   # denser near the clearing
    x, y = r_ * math.cos(a_), r_ * math.sin(a_)
    if not open_ground(x, y, 0.04) or in_camera_lane(x, y) or blocks_view(x, y, 0.3) or hides_special(x, y, 0.07, behind=True):
        continue
    z, h = ground_z(x, y), rnd.uniform(0.16, 0.30) * (1.15 if r_ > 1.2 else 1.0)
    if rnd.random() < 0.55:
        conifer(f"forest_pine_{n_tall}", x, y, z, h)
    else:
        plain_tree(f"forest_tree_{n_tall}", x, y, z, h * 0.8, rnd)
    n_tall += 1
# 2) on the cliff top behind the building (positions that cleared the model before)
for i, (x, y, h) in enumerate([(-0.36, 0.17, 0.17), (-0.12, 0.21, 0.13), (0.05, 0.22, 0.15), (0.38, 0.21, 0.15),
                               (-0.25, 0.22, 0.12), (0.22, 0.23, 0.13), (0.39, 0.0, 0.13)]):
    (conifer if i % 2 else plain_tree)(f"forest_cliff_{i}", x, y, top_z(x, y), h, rnd)
# 3) plain bushes, low rocks, fallen branches and grass tufts across the meadow and shores
def _blob(name, x, y, r_, mat, squash, strength):
    z = ground_z(x, y)
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r_)
    for v in bm.verts:
        v.co.z *= squash
    bmesh.ops.translate(bm, vec=(x, y, z + r_ * squash * 0.4), verts=bm.verts)
    ob = lumpy(name, bm, mat, r_ * strength, r_ * 0.9)
    ob.modifiers["sub"].levels = ob.modifiers["sub"].render_levels = 1


n_b = n_s = 0
for _ in range(3000):
    if n_b >= 40:
        break
    x, y = rnd.uniform(-1.0, 1.1), rnd.uniform(-1.15, 0.6)
    if open_ground(x, y, 0.02) and not hides_special(x, y, 0.04, behind=math.hypot(x - EYE[0], y - EYE[1]) < 0.6):
        _blob(f"forest_bush_{n_b}", x, y, rnd.uniform(0.010, 0.022), LEAF_B, 0.6, 0.4); n_b += 1
for _ in range(2000):
    if n_s >= 22:
        break
    x, y = rnd.uniform(-0.9, 1.0), rnd.uniform(-1.1, 0.5)
    if open_ground(x, y, 0.02) and not hides_special(x, y, 0.04):
        _blob(f"forest_stone_{n_s}", x, y, 0.004 + 0.012 * rnd.random() ** 2, STONE, 0.55, 0.3); n_s += 1
bm_br = bmesh.new(); n_br = 0
for _ in range(2000):
    if n_br >= 26:
        break
    x, y = rnd.uniform(-0.9, 1.0), rnd.uniform(-1.1, 0.5)
    if not open_ground(x, y, 0.03) or hides_special(x, y, 0.04):
        continue
    L_, a_ = rnd.uniform(0.02, 0.07), rnd.uniform(0, math.pi)
    p0 = Vector((x, y, ground_z(x, y) + 0.0015))
    p1 = p0 + Vector((math.cos(a_) * L_, math.sin(a_) * L_, rnd.uniform(-0.002, 0.004)))
    if not open_ground(p1.x, p1.y, 0.0):
        continue
    _limb_f(None, p0, p1, L_ * 0.05, L_ * 0.025, None, bm_into=bm_br)
    for _k in range(rnd.randint(1, 3)):                      # a couple of side twigs
        q = p0.lerp(p1, rnd.uniform(0.3, 0.8)); b_ = a_ + rnd.choice((-1, 1)) * rnd.uniform(0.4, 0.9)
        _limb_f(None, q, q + Vector((math.cos(b_), math.sin(b_), 0.15)) * L_ * rnd.uniform(0.25, 0.45), L_ * 0.02, L_ * 0.008, None, bm_into=bm_br)
    n_br += 1
me_ = bpy.data.meshes.new("forest_branches"); bm_br.to_mesh(me_); bm_br.free()
_ob = bpy.data.objects.new("forest_branches", me_); forest.objects.link(_ob); _ob.data.materials.append(DEADWOOD)
bm_g = bmesh.new(); n_g = 0
for _ in range(6000):
    if n_g >= 260:
        break
    x, y = rnd.uniform(-1.0, 1.1), rnd.uniform(-1.15, 0.6)
    if not open_ground(x, y, 0.0):
        continue
    z = ground_z(x, y)
    for _k in range(rnd.randint(5, 9)):                      # one tuft = a few thin leaning blades
        h_ = rnd.uniform(0.004, 0.009); a_ = rnd.uniform(0, 2 * math.pi); lean = rnd.uniform(0.1, 0.45)
        b0 = Vector((x + rnd.uniform(-0.003, 0.003), y + rnd.uniform(-0.003, 0.003), z))
        _limb_f(None, b0, b0 + Vector((math.cos(a_) * lean, math.sin(a_) * lean, 1)) * h_, 0.0006, 0.00005, None, bm_into=bm_g)
    n_g += 1
me_ = bpy.data.meshes.new("forest_grass"); bm_g.to_mesh(me_); bm_g.free()
_ob = bpy.data.objects.new("forest_grass", me_); forest.objects.link(_ob); _ob.data.materials.append(TUFT)
print(f"FOREST trees {n_tall}+7 bushes {n_b} stones {n_s} branches {n_br} tufts {n_g}", flush=True)

# ---- Snowy mountain range (Eric): far behind everything, 6-9 km out, pointy peaks, and tall
# enough behind the building to show around and above it. Ridged noise for sharp crests, snow above
# a wavy snowline and only where the slope is gentle enough to hold it. The distance haze turns them
# pale blue-grey; they have their own build keys (the shared line never reaches 60 units out), rising
# in with the sky at the end of the build.
VIEW_A = math.atan2(0.0 - END_Y, 0.0 - END_X)           # the end camera's heading
MT_MAT = bpy.data.materials.new("Mountain")
_nt = MT_MAT.node_tree; _L = _nt.links; _b = _nt.nodes["Principled BSDF"]; _b.inputs["Roughness"].default_value = 0.95
_geo = _nt.nodes.new("ShaderNodeNewGeometry"); _sep = _nt.nodes.new("ShaderNodeSeparateXYZ"); _L.new(_geo.outputs["Position"], _sep.inputs["Vector"])
_nsep = _nt.nodes.new("ShaderNodeSeparateXYZ"); _L.new(_geo.outputs["Normal"], _nsep.inputs["Vector"])
_wn = _nt.nodes.new("ShaderNodeTexNoise"); _wn.inputs["Scale"].default_value = 0.35; _wn.inputs["Detail"].default_value = 6
_L.new(_geo.outputs["Position"], _wn.inputs["Vector"])
_att = _nt.nodes.new("ShaderNodeAttribute"); _att.attribute_name = "rel"      # 0 at the foot .. 1 at that peak's summit
_zl = _nt.nodes.new("ShaderNodeMath"); _zl.operation = "MULTIPLY_ADD"; _zl.inputs[1].default_value = 0.25  # snowline wobble
_L.new(_wn.outputs["Fac"], _zl.inputs[0]); _L.new(_att.outputs["Fac"], _zl.inputs[2])
_sn = _nt.nodes.new("ShaderNodeMapRange"); _sn.inputs["From Min"].default_value = 0.78; _sn.inputs["From Max"].default_value = 0.84   # top ~third of each peak
_L.new(_zl.outputs["Value"], _sn.inputs["Value"])
_sl = _nt.nodes.new("ShaderNodeMapRange"); _sl.inputs["From Min"].default_value = 0.3; _sl.inputs["From Max"].default_value = 0.5
_L.new(_nsep.outputs["Z"], _sl.inputs["Value"])                                  # steep faces stay bare rock
_sm = _nt.nodes.new("ShaderNodeMath"); _sm.operation = "MULTIPLY"
_L.new(_sn.outputs["Result"], _sm.inputs[0]); _L.new(_sl.outputs["Result"], _sm.inputs[1])
_mc = _nt.nodes.new("ShaderNodeMix"); _mc.data_type = "RGBA"
_mc.inputs["A"].default_value = (0.022, 0.027, 0.038, 1)                          # dark blue-grey rock: the body reads through the haze
_mc.inputs["B"].default_value = (0.85, 0.87, 0.9, 1)                             # snow
_L.new(_sm.outputs["Value"], _mc.inputs["Factor"]); _L.new(_mc.outputs["Result"], _b.inputs["Base Color"])
add_reveal(MT_MAT)
_rv = MT_MAT.node_tree.nodes["reveal_z"].outputs[0]
_rv.keyframe_delete("default_value")
for f_, v_ in ((GEN_A + 84, -3.0), (GEN_B, 50.0)):   # -3 = below the range's foot: hidden in the studio (the quarter turn looks its way)                               # rises in with the sky
    _rv.default_value = v_; _rv.keyframe_insert("default_value", frame=f_)
# Peaks are placed by the ANGLE they reach above the end camera's eye, so they show where intended:
# 14-17 deg everywhere (Eric: the same height right across the screen; the spire is ~24 deg up). Each peak is a steep, concave cone (pointy alpine horn, not a
# rounded hill) roughed up by ridged noise; the range height at a point is the highest peak there.
_EYE_Z = -0.07
_pr = random.Random(77); PEAKS = []
_az = -82.0
while _az < 82.0:
    el = _pr.uniform(14, 17)                           # Eric: one even height across the whole view
    r_ = _pr.uniform(66, 92)
    a_ = VIEW_A + math.radians(_az)
    H = r_ * math.tan(math.radians(el)) - _EYE_Z + 2.5
    PEAKS.append((r_ * math.cos(a_), r_ * math.sin(a_), H, H * _pr.uniform(0.75, 1.05)))
    _az += _pr.uniform(2.2, 4.2)                       # close together: a continuous wall of peaks


def mt_height(x, y):
    """(height, height as a fraction of the local peak): snow goes on the top part of EACH peak."""
    z, top = 0.0, 1.0
    for px, py, H, w in PEAKS:
        d = math.hypot(x - px, y - py)
        if d < w:
            t = 1 - d / w
            if H * t ** 1.7 > z:
                z, top = H * t ** 1.7, H                 # concave flanks -> sharp summit
    rid = 1 - abs(_noise.noise(Vector((x * 0.11, y * 0.11, 2.2))))
    z = z * (0.82 + 0.25 * rid ** 3) + 1.2 * rid ** 2
    return z, z / max(top, 1.0)


NA, NR = 520, 70
bm = bmesh.new(); vs = []
_rel_l = bm.verts.layers.float.new("rel")
for i in range(NA + 1):
    a_ = VIEW_A + math.radians(-85 + 170 * i / NA)
    row = []
    for j in range(NR + 1):
        r_ = 52 + 62 * j / NR
        x, y = r_ * math.cos(a_), r_ * math.sin(a_)
        z_, rel_ = mt_height(x, y)
        v_ = bm.verts.new((x, y, -2.5 + z_)); v_[_rel_l] = rel_
        row.append(v_)
    vs.append(row)
for i in range(NA):
    for j in range(NR):
        bm.faces.new((vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
me_ = bpy.data.meshes.new("mountains"); bm.to_mesh(me_); bm.free()
mt = bpy.data.objects.new("mountains", me_); nat.objects.link(mt); mt.data.materials.append(MT_MAT)
for p_ in me_.polygons:
    p_.use_smooth = True
if sum(p_.normal.z for p_ in me_.polygons) < 0:
    me_.flip_normals()
print("MOUNTAINS peak z", round(max(v.co.z for v in me_.vertices), 2), flush=True)

# Aim + lens for the low shot: look a bit lower (cliff + water in frame) and go wider.

# ---------------------------------------------------------------- camera rig
cam_data = bpy.data.cameras.new("HeroCam")
cam_data.lens = 50
cam_data.clip_end = 400     # the mountains are 60-105 units away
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

B7a, B7b = OPEN_B, DESC_B
aim.keyframe_insert("location", frame=B7a)
aim.location = Vector((0.0, 0.0, AIM_END_Z))  # look up at the building  # aim above eye level = looking up; low enough to keep water + grass in frame
aim.keyframe_insert("location", frame=B7b)
cam_data.keyframe_insert("lens", frame=B7a)
cam_data.lens = 24  # wider: building, ledge, lake and the 3 clickables all in frame; longer lens = building bigger in frame (it was 4-5%)
cam_data.keyframe_insert("lens", frame=B7b)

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
    scene.frame_set(END)
    dg = bpy.context.evaluated_depsgraph_get()
    static = {}
    for o in [o for o in list(nat.objects) + list(hot.objects) if o.type == "MESH" and o.name not in ("water", "ground")] + list(bark_coll.objects):
        bm = bmesh.new(); bm.from_object(o, dg); bm.transform(o.matrix_world)
        static[o.name] = BVHTree.FromBMesh(bm); bm.free()
    frames = list(range(OPEN_A, END + 1))
    for f in frames:
        scene.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        trees = {}
        for o in meshes:
            bm = bmesh.new(); bm.from_object(o, dg); bm.transform(o.matrix_world)
            trees[o.name] = BVHTree.FromBMesh(bm); bm.free()
        if True:  # building opens and stays open over the cliff-top trees and bark
            trees.update(static)
        for m in moving:
            for n in trees:
                if n in moving or not trees[m].overlap(trees[n]):
                    continue
                pair = tuple(sorted((m, n)))
                if "slab_right" in pair and any(k in pair[0] for k in ("slab_left", "shard_")):
                    continue
                bad.setdefault(pair, []).append(f)
    print("HERO COLLIDE:", "clean" if not bad else {k: (v[0], v[-1]) for k, v in bad.items()})
    scene.frame_set(END)
    dg = bpy.context.evaluated_depsgraph_get()
    def tree(o):
        bm = bmesh.new(); bm.from_object(o, dg); bm.transform(o.matrix_world)
        tr = BVHTree.FromBMesh(bm); bm.free(); return tr
    bt = {o.name: tree(o) for o in bark_coll.objects}
    mt = {o.name: tree(o) for o in meshes}
    hits = [(b, m) for b in bt for m in mt if bt[b].overlap(mt[m])]
    print("BARK vs MODEL:", "clean" if not hits else hits)
    nt_ = {o.name: tree(o) for o in nat.objects if o.type == "MESH" and o.name not in ("water", "ground")}
    hits = [(a, b) for a in nt_ for b in list(mt) + list(bt) if nt_[a].overlap({**mt, **bt}[b])]
    ground = [p for p in hits if p[0] == "cliff" and p[1].startswith("bark_")]  # bark settled into the ground: intended
    hits = [p for p in hits if p not in ground]
    print("NATURE vs MODEL/BARK:", "clean" if not hits else hits, f"| {len(ground)} bark-in-ground contacts")

if "--preview" in ARGS:
    step = int(ARGS[ARGS.index("--preview") + 1])
    scene.render.resolution_percentage = 50
    for f in range(1, END + 1, step):
        scene.frame_set(f)
        scene.render.filepath = os.path.join(OUT, "hero_pv", f"{f:04d}.png")
        bpy.ops.render.render(write_still=True)
    print("preview frames written")

if "--render" in ARGS:
    # Medium quality on purpose: this is the BLOCKING pass (structure, camera, timing). The AI
    # video model does the realism on top (Eric's pipeline: Blender blocking -> AI video).
    scene.render.resolution_percentage = 75          # 960x540
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 16
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 88
    scene.render.filepath = os.path.join(OUT, "hero", "")
    bpy.ops.render.render(animation=True)
    print("hero written")
