"""Interactive ending, E1: plates + data passes from the EXACT final camera (frame 600).

Run (from the repo root):
  Blender -b 3d/hero_film.blend --python 3d/scripts/ending_plates.py -- --plates [--test]
  Blender -b 3d/hero_film.blend --python 3d/scripts/ending_plates.py -- --passes

--plates  sun-path time-lapse for Monterey: one still every 15 min from 30 min before sunrise to
          30 min after sunset on the reference date, plus one night plate. The sun is a real Sun
          light, so shadows move. Writes 3d/out/ending/plates/*.jpg + manifest.json (time, sun
          altitude/azimuth per plate). The page picks the plate whose sun altitude matches
          Monterey's sun right now (same side of noon) and crossfades to the next.
--passes  data layers the page's shader reads (same camera, same pixels):
          id.png      flat colours per clickable (building/tree/bush/rock), no anti-aliasing
          depth.png   16-bit, camera distance (0 near .. 1 = DEPTH_MAX)
          up.png      how much each surface faces up (wet darkening when raining)
          water.png   lake mask (ripples)
          sway.png    plant mask weighted by height (0 at the base .. 1 at the top: wind bend)

Assumptions (change here if needed): +Y is north; Monterey 36.600 N, 121.895 W; reference date
2027-03-20 (equinox, mid-range sun path), PDT (UTC-7).
"""
import bpy, math, sys, os, json, datetime
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ROOT = os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), ".."))
OUT = os.path.join(ROOT, "3d", "out", "ending")
LAT, LON, UTC_OFF = 36.600, -121.895, -7
REF_DATE = datetime.date(2027, 3, 20)
NORTH_DEG = 0.0          # compass bearing of +Y (0 = +Y points north)
DEPTH_MAX = 4.0          # scene units (1:100, so 400 m) mapped to depth 1.0; sky = 1.0 (far)
FINAL_FRAME = 600
AMBIENT = 0.35           # how much the sky lights the scene (the camera still sees it at full strength)

ID_COLOURS = {"building": (1, 0, 0), "tree": (0, 1, 0), "bush": (0, 0, 1), "rock": (1, 1, 0)}

sc = bpy.context.scene
sc.frame_set(FINAL_FRAME)
sc.render.resolution_percentage = 75
sc.render.image_settings.file_format = "JPEG"
sc.render.image_settings.quality = 90


# ---------------------------------------------------------------- sun position (NOAA)
def sun_alt_az(local_dt):
    """Solar altitude and azimuth (degrees, azimuth clockwise from north) for Monterey."""
    utc = local_dt - datetime.timedelta(hours=UTC_OFF)
    doy = utc.timetuple().tm_yday
    hr = utc.hour + utc.minute / 60 + utc.second / 3600
    g = 2 * math.pi / 365 * (doy - 1 + (hr - 12) / 24)
    eqt = 229.18 * (0.000075 + 0.001868 * math.cos(g) - 0.032077 * math.sin(g)
                    - 0.014615 * math.cos(2 * g) - 0.040849 * math.sin(2 * g))
    dec = (0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g)
           + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g))
    tst = hr * 60 + eqt + 4 * LON
    ha = math.radians(tst / 4 - 180)
    la = math.radians(LAT)
    cz = math.sin(la) * math.sin(dec) + math.cos(la) * math.cos(dec) * math.cos(ha)
    zen = math.acos(max(-1, min(1, cz)))
    az = math.degrees(math.atan2(math.sin(ha), math.cos(ha) * math.sin(la) - math.tan(dec) * math.cos(la))) + 180
    return 90 - math.degrees(zen), az % 360


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def lerp3(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


# ---------------------------------------------------------------- categories
def category(ob):
    n = ob.name
    if any(c.name == "Model" for c in ob.users_collection):
        return "building"
    if n.startswith(("hot_apple",)):
        return "tree"
    if n.startswith(("hot_bush", "hot_flower")):
        return "bush"
    if n.startswith("hot_rock"):
        return "rock"
    if n == "water":
        return "water"
    if n.startswith(("forest_pine", "forest_tree", "forest_cliff", "forest_bush")) or n == "forest_grass":
        return "plant"                                    # ordinary plants: sway in the wind, not clickable
    return "other"


MESHES = [o for o in sc.objects if o.type == "MESH" and not o.hide_render]


def bounds(cat):
    zs, ps = [], []
    for o in MESHES:
        if category(o) == cat:
            for c in o.bound_box:
                w = o.matrix_world @ Vector(c); zs.append(w.z); ps.append(w)
    return (min(zs), max(zs), sum(ps, Vector()) / len(ps)) if zs else (0, 1, Vector())


# ---------------------------------------------------------------- horizon haze
# Distance haze (aerial perspective): far ground fades into the horizon colour of the current time.
# It hides the hard edge where the terrain ends and softens the far band at dusk. Installed in every
# world material BEFORE the build reveal (so not-yet-built ground stays invisible, not hazy); the
# colour is set per time by light_for(). Scale: 1 unit = 100 m; the building is ~1.15 units away.
HAZE_NEAR, HAZE_FAR, HAZE_MAX = 1.6, 5.0, 0.75
_model_mats = {s.material for o in sc.objects if o.type == "MESH" and any(c.name == "Model" for c in o.users_collection)
               for s in o.material_slots if s.material}
HAZE_NODES = []


def add_haze(mat):
    nt = mat.node_tree
    if nt is None or "haze_col" in nt.nodes:
        if nt is not None and "haze_col" in nt.nodes:
            HAZE_NODES.append(nt.nodes["haze_col"])
        return
    out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None)
    if out is None or not out.inputs["Surface"].links:
        return
    top = out.inputs["Surface"].links[0]
    # with a build reveal, the haze goes on the base shader (input 1 of the reveal mix)
    target = top.from_node.inputs[1] if ("reveal_z" in nt.nodes and top.from_node.type == "MIX_SHADER") else out.inputs["Surface"]
    if not target.links:
        return
    src = target.links[0].from_socket
    cd = nt.nodes.new("ShaderNodeCameraData")
    mr = nt.nodes.new("ShaderNodeMapRange"); mr.interpolation_type = "SMOOTHSTEP"; mr.clamp = True
    mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = HAZE_NEAR, HAZE_FAR
    # mountains: less haze, so the rock body reads (full haze left only floating white caps, like clouds)
    mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = 0.0, (0.6 if mat.name == "Mountain" else HAZE_MAX)
    em = nt.nodes.new("ShaderNodeEmission"); em.name = "haze_col"
    mx = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(cd.outputs["View Distance"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], mx.inputs["Fac"])
    nt.links.new(src, mx.inputs[1]); nt.links.new(em.outputs["Emission"], mx.inputs[2])
    nt.links.new(mx.outputs["Shader"], target)
    HAZE_NODES.append(em)


for _o in sc.objects:
    if _o.type != "MESH" or _o.name == "stage_floor" or any(c.name == "Model" for c in _o.users_collection):
        continue
    for _s in _o.material_slots:
        if _s.material and _s.material not in _model_mats:
            add_haze(_s.material)
HAZE_NODES = list({n.as_pointer(): n for n in HAZE_NODES}.values())
print("HAZE materials:", len(HAZE_NODES), flush=True)


def set_haze(rgb, strength):
    for n in HAZE_NODES:
        n.inputs["Color"].default_value = (*rgb, 1)
        n.inputs["Strength"].default_value = strength


# ---------------------------------------------------------------- lighting rig
AREAS = [o for o in sc.objects if o.type == "LIGHT" and o.data.type == "AREA"]
AREA_E = {o.name: o.data.energy for o in AREAS}


def make_sun(name):
    ob = bpy.data.objects.get(name)
    if ob is None:
        ld = bpy.data.lights.new(name, "SUN"); ob = bpy.data.objects.new(name, ld); sc.collection.objects.link(ob)
    ob.data.angle = math.radians(1.0)
    if hasattr(ob.data, "use_shadow"):
        ob.data.use_shadow = True
    return ob


SUN, MOON = make_sun("PlateSun"), make_sun("PlateMoon")
b_lo, b_hi, b_c = bounds("building")
lamp = bpy.data.objects.get("PlateInterior")
if lamp is None:
    ld = bpy.data.lights.new("PlateInterior", "POINT"); lamp = bpy.data.objects.new("PlateInterior", ld)
    sc.collection.objects.link(lamp)
lamp.location = (b_c.x, b_c.y, b_lo + (b_hi - b_lo) * 0.35)
lamp.data.color = (1.0, 0.52, 0.22)   # amber; lamp.data.shadow_soft_size = 0.01


def aim(ob, alt, az):
    a, z = math.radians(alt), math.radians(az + NORTH_DEG)
    to_sun = Vector((math.sin(z) * math.cos(a), math.cos(z) * math.cos(a), math.sin(a)))
    ob.rotation_euler = (-to_sun).to_track_quat("-Z", "Y").to_euler()


def world(horizon, zenith, strength, stars=0.0, moon=None):
    """Sky gradient; optional star field (stars 0..1) and a visible moon disc + halo (moon = direction)."""
    w = bpy.data.worlds.get("PlateWorld") or bpy.data.worlds.new("PlateWorld")
    w.use_nodes = True
    nt = w.node_tree; nt.nodes.clear(); N, L = nt.nodes.new, nt.links.new
    tc = N("ShaderNodeTexCoord"); sp = N("ShaderNodeSeparateXYZ")
    mr = N("ShaderNodeMapRange"); mx = N("ShaderNodeMix"); mx.data_type = "RGBA"
    bg = N("ShaderNodeBackground"); out = N("ShaderNodeOutputWorld")
    L(tc.outputs["Generated"], sp.inputs[0]); L(sp.outputs["Z"], mr.inputs["Value"])
    mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = 0.0, 0.6
    L(mr.outputs["Result"], mx.inputs["Factor"])
    mx.inputs["A"].default_value = (*horizon, 1); mx.inputs["B"].default_value = (*zenith, 1)
    L(mx.outputs["Result"], bg.inputs["Color"])
    # the camera sees the full sky, but the sky lights the scene at only AMBIENT x (keeps sun shadows readable)
    lp = N("ShaderNodeLightPath"); st = N("ShaderNodeMath"); st.operation = "MULTIPLY_ADD"
    L(lp.outputs["Is Camera Ray"], st.inputs[0]); st.inputs[1].default_value = strength * (1 - AMBIENT)
    st.inputs[2].default_value = strength * AMBIENT; L(st.outputs[0], bg.inputs["Strength"])
    shader = bg.outputs["Background"]
    if stars > 0:
        # Voronoi cells on the view direction: a star where the point is near the cell centre,
        # only in ~35% of cells (random colour channel), fading out towards the horizon.
        vo = N("ShaderNodeTexVoronoi"); vo.voronoi_dimensions = "3D"; vo.inputs["Scale"].default_value = 140
        L(tc.outputs["Generated"], vo.inputs["Vector"])
        core = N("ShaderNodeMapRange"); core.inputs["From Min"].default_value, core.inputs["From Max"].default_value = 0.14, 0.0
        L(vo.outputs["Distance"], core.inputs["Value"])
        sep = N("ShaderNodeSeparateColor"); L(vo.outputs["Color"], sep.inputs[0])
        pick = N("ShaderNodeMapRange"); pick.inputs["From Min"].default_value, pick.inputs["From Max"].default_value = 0.78, 1.0   # ~22% of cells, varied brightness
        L(sep.outputs[0], pick.inputs["Value"])
        hz = N("ShaderNodeMapRange"); hz.inputs["From Min"].default_value, hz.inputs["From Max"].default_value = 0.08, 0.5     # thin out towards the horizon
        L(sp.outputs["Z"], hz.inputs["Value"])
        m1 = N("ShaderNodeMath"); m1.operation = "MULTIPLY"; L(core.outputs["Result"], m1.inputs[0]); L(pick.outputs["Result"], m1.inputs[1])
        m2 = N("ShaderNodeMath"); m2.operation = "MULTIPLY"; L(m1.outputs[0], m2.inputs[0]); L(hz.outputs["Result"], m2.inputs[1])
        m3 = N("ShaderNodeMath"); m3.operation = "MULTIPLY"; L(m2.outputs[0], m3.inputs[0]); m3.inputs[1].default_value = 6.0 * stars
        sb = N("ShaderNodeBackground"); sb.inputs["Color"].default_value = (0.85, 0.9, 1.0, 1)
        L(m3.outputs[0], sb.inputs["Strength"])
        ad = N("ShaderNodeAddShader"); L(shader, ad.inputs[0]); L(sb.outputs[0], ad.inputs[1]); shader = ad.outputs[0]
    if moon is not None:
        dot = N("ShaderNodeVectorMath"); dot.operation = "DOT_PRODUCT"
        L(tc.outputs["Generated"], dot.inputs[0]); dot.inputs[1].default_value = tuple(moon)
        disc = N("ShaderNodeMapRange")
        disc.inputs["From Min"].default_value = math.cos(math.radians(1.25)); disc.inputs["From Max"].default_value = math.cos(math.radians(1.05))
        L(dot.outputs["Value"], disc.inputs["Value"])
        halo = N("ShaderNodeMapRange")
        halo.inputs["From Min"].default_value = math.cos(math.radians(3.2)); halo.inputs["From Max"].default_value = 1.0   # ~2.5x the disc
        L(dot.outputs["Value"], halo.inputs["Value"])
        hp = N("ShaderNodeMath"); hp.operation = "POWER"; L(halo.outputs["Result"], hp.inputs[0]); hp.inputs[1].default_value = 3.0
        hk = N("ShaderNodeMath"); hk.operation = "MULTIPLY"; L(hp.outputs[0], hk.inputs[0]); hk.inputs[1].default_value = 0.35
        sm = N("ShaderNodeMath"); sm.operation = "MULTIPLY_ADD"; L(disc.outputs["Result"], sm.inputs[0])
        sm.inputs[1].default_value = 10.0; L(hk.outputs[0], sm.inputs[2])
        mb = N("ShaderNodeBackground"); mb.inputs["Color"].default_value = (0.9, 0.93, 1.0, 1); L(sm.outputs[0], mb.inputs["Strength"])
        ad = N("ShaderNodeAddShader"); L(shader, ad.inputs[0]); L(mb.outputs[0], ad.inputs[1]); shader = ad.outputs[0]
    L(shader, out.inputs["Surface"])
    sc.world = w


def moon_dir():
    """Moon placed IN the frame: left of the view centre, in the upper sky (solved by projection)."""
    from bpy_extras.object_utils import world_to_camera_view
    cam = sc.camera; o = cam.matrix_world.translation
    f = cam.matrix_world.to_3x3() @ Vector((0, 0, -1)); caz = math.degrees(math.atan2(f.x, f.y))
    best = None   # target: open sky between the building and the tree, upper frame
    for daz in range(-40, 41):
        for alt in range(4, 45):
            a, z = math.radians(alt), math.radians(caz + daz)
            d = Vector((math.sin(z) * math.cos(a), math.cos(z) * math.cos(a), math.sin(a)))
            p = world_to_camera_view(sc, cam, o + d * 50)
            err = (p.x - 0.46) ** 2 + (p.y - 0.86) ** 2
            if best is None or err < best[0]:
                best = (err, d, p, alt, (caz + daz) % 360)
    _, d, p, alt, az = best
    print(f"MOON az {az:.0f} alt {alt} screen x {p.x:.2f} y {p.y:.2f}", flush=True)
    return d, alt, az


MOON_D, MOON_ALT, MOON_AZ = moon_dir()


def light_for(alt, evening=True):
    """Sun + sky + fill for a given sun altitude (degrees). Ambient is kept LOW against the sun so
    shadows read; twilight (sun -8..0 deg) keeps a lit sky so dawn/dusk differ from night."""
    day = smooth(-2, 15, alt)                              # 0 night .. 1 full day
    tw = smooth(-9, -1, alt) * (1 - smooth(2, 12, alt))    # twilight glow, peaks around sunrise/sunset
    gold = smooth(-1, 3, alt) * (1 - smooth(8, 22, alt))   # warm low sun
    SUN.data.energy = 7.0 * smooth(-0.5, 2, alt) * (1 + 2.6 * gold)   # strong low golden sun (amber on white faces)
    SUN.data.color = lerp3((1.0, 0.96, 0.9), (1.0, 0.36, 0.08), gold)
    SUN.data.angle = math.radians(0.6)
    night = 1 - smooth(-10, -4, alt)
    MOON.data.energy = 2.4 * night; MOON.data.color = (0.62, 0.72, 1.0); aim(MOON, MOON_ALT, MOON_AZ)   # light comes FROM the visible moon
    for o in AREAS:                                        # soft fill = skylight; small so the sun shadows show
        o.data.energy = AREA_E[o.name] * (0.015 + 0.11 * night + 0.08 * tw + 0.10 * day) * (1 - 0.5 * gold)   # less cool fill at golden hour
    # lights on at dusk, off at dawn (the "if evening" used to sit inside the comment, so dawn was lit)
    lamp.data.energy = (1.1 * (1 + 0.45 * night) * (1 - smooth(-7, 1, alt))) if (evening or night > 0.5) else 0.0
    night_z, night_h = (0.012, 0.018, 0.045), (0.03, 0.04, 0.075)   # moonlit navy, not black
    zen = lerp3(lerp3(night_z, (0.06, 0.09, 0.22), tw), (0.18, 0.36, 0.75), day)
    hor = lerp3(lerp3(night_h, (0.82, 0.66, 0.66) if not evening else (0.75, 0.42, 0.45), tw), (0.60, 0.70, 0.85), day)
    hor = lerp3(hor, (1.0, 0.55, 0.30), gold * 0.8)
    zen = lerp3(zen, (0.36, 0.34, 0.40), gold * 0.55)     # golden hour: warmer, less blue/lavender upper sky
    sc.view_settings.exposure = -0.6 * night + 0.4 * tw   # Eric: night mean brightness 20/255   # night/twilight camera exposure lift (like a night photo)
    stars = 1 - smooth(-14, -5, alt)                       # first stars at deep dusk, full at night
    world(hor, zen, 0.35 + 0.35 * tw + 0.4 * day, stars=stars, moon=MOON_D if alt < -9 else None)    # moon only once it's properly dark
    set_haze(hor, 0.35 + 0.35 * tw + 0.4 * day)       # haze = the horizon as the camera sees it


# ---------------------------------------------------------------- plates
def plates(test=False):
    d = os.path.join(OUT, "plates"); os.makedirs(d, exist_ok=True)
    t0 = datetime.datetime.combine(REF_DATE, datetime.time(5, 0))
    times = [t0 + datetime.timedelta(minutes=15 * i) for i in range(4 * 17)]       # 05:00-21:45
    alts = [sun_alt_az(t)[0] for t in times]
    keep = [t for t, a in zip(times, alts) if a > -7]                             # ~30 min of twilight each side
    if test:
        keep = [keep[1], keep[len(keep) // 3], keep[len(keep) // 2], keep[-4], keep[-1]]
        keep = sorted(set(keep + [t for t in times if t.strftime('%H%M') in ('0915', '1600')]))
    man = []
    for t in keep:
        alt, az = sun_alt_az(t)
        aim(SUN, max(alt, 0.5), az); light_for(alt, evening=t.hour >= 13)
        name = t.strftime("%H%M") + ".jpg"
        sc.render.filepath = os.path.join(d, name); bpy.ops.render.render(write_still=True)
        man.append({"file": name, "time": t.strftime("%H:%M"), "alt": round(alt, 2), "az": round(az, 1)})
        print(f"PLATE {name} alt {alt:6.2f} az {az:6.1f}", flush=True)
    aim(SUN, -10, 0); light_for(-20, evening=True)
    sc.render.filepath = os.path.join(d, "night.jpg"); bpy.ops.render.render(write_still=True)
    man.append({"file": "night.jpg", "time": "night", "alt": -20, "az": None})
    print("PLATE night.jpg", flush=True)
    json.dump({"location": [LAT, LON], "date": str(REF_DATE), "north_deg": NORTH_DEG, "plates": man},
              open(os.path.join(d, "manifest.json"), "w"), indent=1)


# ---------------------------------------------------------------- passes
def emit_mat(name, build):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    em = nt.nodes.new("ShaderNodeEmission"); out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    build(nt, em)
    return m


def flat(c):
    def b(nt, em):
        em.inputs["Color"].default_value = (*c, 1)
    return b


def scalar(fn):
    """Emission colour = a grey value computed by fn(nt) -> output socket."""
    def b(nt, em):
        nt.links.new(fn(nt), em.inputs["Color"])
    return b


def depth_sock(nt):
    cam = nt.nodes.new("ShaderNodeCameraData"); mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Max"].default_value = DEPTH_MAX
    nt.links.new(cam.outputs["View Distance"], mr.inputs["Value"]); return mr.outputs["Result"]


def up_sock(nt):
    g = nt.nodes.new("ShaderNodeNewGeometry"); sp = nt.nodes.new("ShaderNodeSeparateXYZ")
    mr = nt.nodes.new("ShaderNodeMapRange")
    nt.links.new(g.outputs["Normal"], sp.inputs[0]); nt.links.new(sp.outputs["Z"], mr.inputs["Value"])
    return mr.outputs["Result"]                       # clamps <0 to 0


def height_sock(lo, hi):
    def f(nt):
        g = nt.nodes.new("ShaderNodeNewGeometry"); sp = nt.nodes.new("ShaderNodeSeparateXYZ")
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = lo, hi
        nt.links.new(g.outputs["Position"], sp.inputs[0]); nt.links.new(sp.outputs["Z"], mr.inputs["Value"])
        return mr.outputs["Result"]
    return f


def assign(per_cat, default):
    for o in MESHES:
        m = per_cat.get(category(o), default)
        o.data.materials.clear(); o.data.materials.append(m)
        for p in o.data.polygons:
            p.material_index = 0


def passes():
    d = os.path.join(OUT, "passes"); os.makedirs(d, exist_ok=True)
    vs = sc.view_settings; vs.view_transform = "Standard"; vs.look = "None"; vs.exposure = 0; vs.gamma = 1
    sc.render.dither_intensity = 0.0          # exact ID colours, no noise
    for o in sc.objects:
        if o.type == "LIGHT":
            o.hide_render = True
    world((0, 0, 0), (0, 0, 0), 0)
    if hasattr(sc.render, "film_transparent"):
        sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGB"
    black = emit_mat("P_black", flat((0, 0, 0)))

    def shoot(name, bit16=False, crisp=False):
        sc.render.image_settings.color_depth = "16" if bit16 else "8"
        sc.render.filter_size = 0.0 if crisp else 1.5
        if hasattr(sc.eevee, "taa_render_samples"):
            sc.eevee.taa_render_samples = 1 if crisp else 16
        sc.render.filepath = os.path.join(d, name); bpy.ops.render.render(write_still=True)
        print("PASS", name, flush=True)

    assign({k: emit_mat("P_" + k, flat(c)) for k, c in ID_COLOURS.items()}, black); shoot("id.png", crisp=True)
    dm = emit_mat("P_depth", scalar(depth_sock)); assign({}, dm)
    world((1, 1, 1), (1, 1, 1), 1); shoot("depth.png", bit16=True); world((0, 0, 0), (0, 0, 0), 0)
    um = emit_mat("P_up", scalar(up_sock)); assign({}, um); shoot("up.png")
    assign({"water": emit_mat("P_water", flat((1, 1, 1)))}, black); shoot("water.png")
    t_lo, t_hi, _ = bounds("tree"); s_lo, s_hi, _ = bounds("bush")
    assign({"tree": emit_mat("P_tsway", scalar(height_sock(t_lo, t_hi))),
            "bush": emit_mat("P_bsway", scalar(height_sock(s_lo, s_hi))),
            "plant": emit_mat("P_psway", scalar(height_sock(-0.08, 0.22)))}, black); shoot("sway.png")
    json.dump({"id_colours": {k: [int(255 * v) for v in c] for k, c in ID_COLOURS.items()},
               "depth_max_m": DEPTH_MAX * 100, "size": [sc.render.resolution_x * 3 // 4, sc.render.resolution_y * 3 // 4]},
              open(os.path.join(d, "passes.json"), "w"), indent=1)


if "--plates" in ARGS:
    plates(test="--test" in ARGS)
if "--passes" in ARGS:
    passes()
