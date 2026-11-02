"""Time-of-day versions of the film's world-building stretch (Eric: "it should showcase what time it
is at all times", from the moment the assets generate).

The opening (white model in the dark studio, frames 1..GEN_A) has no sun and is shared by all
versions. From GEN_A the world builds in the light of the chosen time: the sun / moon / interior lamp
come up with the build line (GEN_A -> GEN_B) and the sky fades from the studio void to that time's
sky (GEN_A+72 -> GEN_B, the sky still arrives last). The lighting rig is the SAME code as the final
plates (ending_plates.light_for), so each version's last frame equals that time's plate.

  Blender -b 3d/hero_film.blend --python 3d/scripts/hero_variants.py -- --variant night [--frames 420,600]

Writes 3d/out/variants/<name>/NNNN.jpg for frames FIRST..600.
"""
import bpy, sys, os, datetime

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ROOT = os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), ".."))
GEN_A, GEN_B, END = 348, 468, 600
FIRST = GEN_A - 12                     # a little overlap with the shared opening for a clean join

# name -> (time on the reference date, evening?)  None = night plate
VARIANTS = {
    "dawn":   ("07:00", False),
    "day":    ("13:15", True),
    "golden": ("18:45", True),       # sun ~6 deg: warmer and lower than 18:30 (still a plate time)
    "dusk":   ("19:45", True),
    "night":  (None, True),
}

name = ARGS[ARGS.index("--variant") + 1]
frames = [int(f) for f in ARGS[ARGS.index("--frames") + 1].split(",")] if "--frames" in ARGS else None

# load the plate rig (functions + lights) without running its --plates / --passes modes
g = {"__name__": "plates", "__file__": os.path.join(ROOT, "3d/scripts/ending_plates.py")}
_argv = sys.argv; sys.argv = [sys.argv[0], "--"]
exec(compile(open(g["__file__"]).read(), g["__file__"], "exec"), g)
sys.argv = _argv
sc = bpy.context.scene
SUN, MOON, lamp, AREAS, AREA_E = g["SUN"], g["MOON"], g["lamp"], g["AREAS"], g["AREA_E"]

t, evening = VARIANTS[name]
if t is None:
    alt, az = -20, 0
else:
    hh, mm = map(int, t.split(":"))
    alt, az = g["sun_alt_az"](datetime.datetime.combine(g["REF_DATE"], datetime.time(hh, mm)))
g["aim"](SUN, max(alt, 0.5), az)
g["light_for"](alt, evening)           # sets the TARGET rig + builds PlateWorld for this time
print(f"VARIANT {name} time {t} sun alt {alt:.1f} az {az:.1f}", flush=True)

# ---- the rig animates from the studio state (GEN_A) to the target (GEN_B)
def ramp(owner, path, start, end, f0=GEN_A, f1=GEN_B):
    setattr_path(owner, path, start); owner.keyframe_insert(path, frame=f0)
    setattr_path(owner, path, end); owner.keyframe_insert(path, frame=f1)

def setattr_path(owner, path, v):
    obj, attr = owner, path
    if "." in path:
        head, attr = path.rsplit(".", 1); obj = owner.path_resolve(head)
    setattr(obj, attr, v)

# Eric: the time of day must show from the moment the assets start generating -> the sun / moon /
# fill reach their target within the first second of the build, not at its end
L0, L1 = GEN_A - 12, GEN_A + 24
ramp(SUN.data, "energy", 0.0, SUN.data.energy, L0, L1)
ramp(MOON.data, "energy", 0.0, MOON.data.energy, L0, L1)
# the interior lamp and the night exposure arrive WITH the sky (a lit window in the grey studio read wrong)
ramp(lamp.data, "energy", 0.0, lamp.data.energy, GEN_A + 96, GEN_B)   # after the sky starts (was ahead at 440)
for o in AREAS:
    ramp(o.data, "energy", AREA_E[o.name], o.data.energy, L0, L1)
ramp(sc, "view_settings.exposure", 0.0, sc.view_settings.exposure, L0, L1)

# ---- sky: studio void -> this time's sky (stars + moon included), the sky still lands last
w = sc.world; nt = w.node_tree
out = next(n for n in nt.nodes if n.bl_idname == "ShaderNodeOutputWorld")
sky = out.inputs["Surface"].links[0].from_socket
studio = nt.nodes.new("ShaderNodeBackground")
# the studio void takes the time's tint as the build starts (the real sky still lands last)
TINT = {"dawn": (0.070, 0.062, 0.078), "day": (0.050, 0.064, 0.085), "golden": (0.085, 0.055, 0.030),
        "dusk": (0.050, 0.030, 0.060), "night": (0.010, 0.014, 0.032)}[name]
sv = studio.inputs["Color"]
sv.default_value = (0.035, 0.035, 0.037, 1); sv.keyframe_insert("default_value", frame=L0)
sv.default_value = (*TINT, 1); sv.keyframe_insert("default_value", frame=L1)
# the old studio floor/backdrop (visible as a grey band until it drops away at GEN_B) takes the same
# hue at its own brightness, so the whole void reads as this time of day
fm = bpy.data.objects["stage_floor"].material_slots[0].material
_mean = sum(TINT) / 3
_gain = 1.25 if name == "dawn" else 1.0                     # dawn: paler, not overcast
for n in fm.node_tree.nodes:
    sock = (n.inputs.get("Base Color") if n.bl_idname == "ShaderNodeBsdfPrincipled"
            else n.inputs.get("Color") if n.bl_idname == "ShaderNodeEmission" else None)
    if sock is None or sock.is_linked:
        continue
    c0 = tuple(sock.default_value)[:3]; m0 = sum(c0) / 3
    c1 = tuple(min(1.0, m0 * _gain * (0.35 + 0.65 * t / _mean)) for t in TINT)
    sock.default_value = (*c0, 1); sock.keyframe_insert("default_value", frame=L0)
    sock.default_value = (*c1, 1); sock.keyframe_insert("default_value", frame=L1)
mix = nt.nodes.new("ShaderNodeMixShader")
nt.links.new(studio.outputs[0], mix.inputs[1]); nt.links.new(sky, mix.inputs[2])
nt.links.new(mix.outputs[0], out.inputs["Surface"])
fac = mix.inputs["Fac"]
fac.default_value = 0.0; fac.keyframe_insert("default_value", frame=GEN_A + 72)
fac.default_value = 1.0; fac.keyframe_insert("default_value", frame=GEN_B)

# ---- studio backdrop (Eric picked "A"): the flat charcoal void becomes a cyclorama. Vertical falloff
# (lighter just above the horizon, darker overhead) times a large soft mottle like a painted canvas
# backdrop, both on the world's Generated direction so they orbit with the camera. The floor's far
# fade goes to Transparent (shows that world) instead of a flat emission, so there's still no horizon
# line. Matte floor: a satin one put a bright hotspot under the model in frame 1.
N = nt.nodes; Lk = nt.links.new
tc = N.new("ShaderNodeTexCoord"); sep = N.new("ShaderNodeSeparateXYZ")
Lk(tc.outputs["Generated"], sep.inputs["Vector"])
# vertical falloff: brighter band just above the horizon, darker overhead (reads as depth, not a flat wall)
vr = N.new("ShaderNodeMapRange"); vr.interpolation_type = "SMOOTHSTEP"
vr.inputs["From Min"].default_value, vr.inputs["From Max"].default_value = 0.0, 0.45
vr.inputs["To Min"].default_value, vr.inputs["To Max"].default_value = 1.35, 0.55
Lk(sep.outputs["Z"], vr.inputs["Value"])
# large, soft mottle like a painted canvas backdrop (direction-based so it orbits with the world)
nz = N.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 1.4
nz.inputs["Detail"].default_value = 3.0; nz.inputs["Roughness"].default_value = 0.45
Lk(tc.outputs["Generated"], nz.inputs["Vector"])
mr = N.new("ShaderNodeMapRange"); mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = 0.70, 1.30
mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = 0.3, 0.7
Lk(nz.outputs["Fac"], mr.inputs["Value"])
gain = N.new("ShaderNodeMath"); gain.operation = "MULTIPLY"
Lk(vr.outputs["Result"], gain.inputs[0]); Lk(mr.outputs["Result"], gain.inputs[1])
# keyed studio colour stays where hero_variants keyed it; we scale the node's Strength instead
Lk(gain.outputs["Value"], studio.inputs["Strength"])

# ---------- A: floor fades to TRANSPARENT (shows the mottled world) instead of a flat emission ----------
fnt = fm.node_tree
emit = next(n for n in fnt.nodes if n.bl_idname == "ShaderNodeEmission")
tr = fnt.nodes.new("ShaderNodeBsdfTransparent")
for l in list(emit.outputs[0].links):
    fnt.links.new(tr.outputs[0], l.to_socket)
pb = next(n for n in fnt.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled")
pb.inputs["Roughness"].default_value = 0.75          # satin: soft blurred reflection of the model
if "Specular IOR Level" in pb.inputs:
    pb.inputs["Specular IOR Level"].default_value = 0.15
if hasattr(fm, "blend_method"):
    fm.blend_method = "HASHED"

# ---- build edge: gently uneven AND feathered. The hard test (metric > line) becomes a smooth ramp
# over +/-EDGE_SOFT, with low-frequency noise on the metric; HASHED transparency + TAA turn the
# fractional value into a soft fade. Small amplitude so no islands of ground pop up ahead of the line.
# The world (fade in) and the studio floor (fade out) use the same noise, so they stay complementary.
EDGE_AMP, EDGE_SOFT, EDGE_SCALE = 0.012, 0.022, 4.0
for m in bpy.data.materials:
    nt = m.node_tree
    if nt is None or "reveal_z" not in nt.nodes or "edge_noise" in nt.nodes:
        continue
    val = nt.nodes["reveal_z"]
    for lk in list(val.outputs[0].links):
        cmp_ = lk.to_node
        if cmp_.bl_idname != "ShaderNodeMath" or cmp_.operation not in ("GREATER_THAN", "LESS_THAN") or not cmp_.inputs[0].links:
            continue
        metric = cmp_.inputs[0].links[0].from_socket
        geo = nt.nodes.new("ShaderNodeNewGeometry")
        nz = nt.nodes.new("ShaderNodeTexNoise"); nz.name = "edge_noise"
        nz.inputs["Scale"].default_value = EDGE_SCALE; nz.inputs["Detail"].default_value = 1.0
        off = nt.nodes.new("ShaderNodeMath"); off.operation = "MULTIPLY_ADD"
        off.inputs[1].default_value = EDGE_AMP * 2; off.inputs[2].default_value = -EDGE_AMP
        m_n = nt.nodes.new("ShaderNodeMath"); m_n.operation = "ADD"
        lo = nt.nodes.new("ShaderNodeMath"); lo.operation = "SUBTRACT"; lo.inputs[1].default_value = EDGE_SOFT
        hi = nt.nodes.new("ShaderNodeMath"); hi.operation = "ADD"; hi.inputs[1].default_value = EDGE_SOFT
        mr = nt.nodes.new("ShaderNodeMapRange"); mr.interpolation_type = "SMOOTHSTEP"; mr.clamp = True
        world_side = cmp_.operation == "GREATER_THAN"            # 1 = still unbuilt (transparent)
        mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = (0.0, 1.0) if world_side else (1.0, 0.0)
        nt.links.new(geo.outputs["Position"], nz.inputs["Vector"])
        nt.links.new(nz.outputs["Fac"], off.inputs[0])
        nt.links.new(metric, m_n.inputs[0]); nt.links.new(off.outputs[0], m_n.inputs[1])
        nt.links.new(val.outputs[0], lo.inputs[0]); nt.links.new(val.outputs[0], hi.inputs[0])
        nt.links.new(m_n.outputs[0], mr.inputs["Value"])
        nt.links.new(lo.outputs[0], mr.inputs["From Min"]); nt.links.new(hi.outputs[0], mr.inputs["From Max"])
        for l2 in list(cmp_.outputs[0].links):
            nt.links.new(mr.outputs["Result"], l2.to_socket)

# ---- render (same blocking quality as the film)
# --hd: full-HD final quality (1920x1080, 32 samples) into variants_hd/<name>/, so the 960x540
# blocking frames the normal film is built from are not overwritten (Eric: opening at full HD)
HD = "--hd" in ARGS
sc.render.resolution_percentage = 150 if HD else 75
if hasattr(sc.eevee, "taa_render_samples"):
    sc.eevee.taa_render_samples = 32 if HD else 16
sc.render.image_settings.file_format = "JPEG"; sc.render.image_settings.quality = 95 if HD else 88
d = os.path.join(ROOT, "3d", "out", "variants_hd" if HD else "variants", name); os.makedirs(d, exist_ok=True)
for f in (frames or range(FIRST, END + 1)):
    sc.frame_set(f)
    sc.render.filepath = os.path.join(d, f"{f:04d}.jpg")
    bpy.ops.render.render(write_still=True)
print(f"VARIANT {name} written", flush=True)
