"""Headland terrain after Eric's reference photo (Portland Head Light, 2026-11-24): her building stands where the
lighthouse is, on the point of a rocky headland; layered ledge rock steps down from the headland's edge to a pebble
cove in the foreground; a sea stack just right of the point; the open sea to the right; keeper-style cottages and a
white fence on the headland (page side); the main camera stands low on the cove's near shore.

  ~/.hermes/hermes-agent/venv/bin/python site/model/tools/terrain_headland.py
  SIMP=0.3 BOX=-590,590,-590,590 TILE=16 node site/model/tools/contours.mjs
  ~/.hermes/hermes-agent/venv/bin/python site/model/tools/sea_depth.py

Local frame: origin = her building, R = screen-right of the main camera, B = toward the camera. The camera looks
from the building's old hub side (azimuth ~61 deg, her front faces it). Everything here is in (u, v) = (R, B) metres.
Writes height.bin, world.json (trees), headland.json (camera, zones, rocks, spray, cottages, fence for the page),
zones.bin (grass-mat mask for contours.mjs) and assets/zones.png (ground zones for the shader). Backups:
height_lighthouse.bin / world_lighthouse.json / lighthouse.json stays as is.
"""
import json, math
from pathlib import Path
import numpy as np
from PIL import Image

A = Path(__file__).resolve().parent.parent / "assets"
W = json.loads((A / "world.json").read_text()); N = W["N"]
for src, dst in (("height.bin", "height_lighthouse.bin"), ("world.json", "world_lighthouse.json")):
    if not (A / dst).exists(): (A / dst).write_bytes((A / src).read_bytes()); print("backup ->", dst)
xs = np.linspace(W["x0"], W["x1"], N); zs = np.linspace(W["z_at_row0"], W["z_at_rowN"], N)
X, Z = np.meshgrid(xs, zs)
WATER, PAD = W["water_y"], -0.1
B0 = np.array([-3.9, 0.45])
AZ = math.radians(64.0)                                  # building -> camera direction (her front faces the camera side)
Bv = np.array([math.cos(AZ), math.sin(AZ)]); F = -Bv; Rv = np.array([-F[1], F[0]])
U = (X - B0[0]) * Rv[0] + (Z - B0[1]) * Rv[1]; V = (X - B0[0]) * Bv[0] + (Z - B0[1]) * Bv[1]
def world(u, v): return B0 + u * Rv + v * Bv

def noise(px, pz, f, seed):
    g = np.random.default_rng(seed).random((64, 64))
    a_, b_ = (px * f) % 63, (pz * f) % 63
    i, j = np.floor(a_).astype(int), np.floor(b_).astype(int); fu, fv = a_ - i, b_ - j
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    return (g[i, j] * (1 - fu) + g[i + 1, j] * fu) * (1 - fv) + (g[i, j + 1] * (1 - fu) + g[i + 1, j + 1] * fu) * fv
S = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))

# coastline (land on the left going along it), in (u, v). Kinds: 0 headland cliff ledges, 1 pebble beach, 2 low rock shelf
COAST = [((60, -330), 0), ((38, -120), 0), ((31, -40), 0), ((34, -4), 0), ((30, 22), 0), ((18, 40), 0), ((5, 56), 0),
         ((-3, 72), 0), ((-6, 86), 0), ((-4, 96), 1), ((4, 99), 1), ((16, 100), 1), ((28, 99), 1), ((40, 97), 2),
         ((56, 99), 2), ((80, 103), 2), ((120, 106), 2), ((190, 100), 2), ((300, 104), 2), ((460, 100), 2)]
P = np.array([p for p, _ in COAST], float); K = [k for _, k in COAST]
POLY = np.vstack([P, [[460, 460], [-460, 460], [-460, -330]]])
def inside(px, py, poly):
    res = np.zeros(px.shape, bool); n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]; x2, y2 = poly[(i + 1) % n]
        c = ((y1 > py) != (y2 > py)) & (px < (x2 - x1) * (py - y1) / (y2 - y1 + 1e-12) + x1)
        res ^= c
    return res
land = inside(U, V, POLY)
dmin = np.full(U.shape, 1e9); kind = np.zeros(U.shape, int); along = np.zeros(U.shape)   # along: 0 at the point .. 1 at the beach
seglen = np.hypot(*np.diff(P, axis=0).T); cum = np.concatenate([[0], np.cumsum(seglen)])
i_pt = 3; i_bch = 9                                       # coast indices: the point (34, -4) and the ledges' foot at the beach
for i in range(len(P) - 1):
    a, b = P[i], P[i + 1]; ab = b - a
    t = np.clip(((U - a[0]) * ab[0] + (V - a[1]) * ab[1]) / (ab @ ab), 0, 1)
    d = np.hypot(U - a[0] - ab[0] * t, V - a[1] - ab[1] * t)
    m = d < dmin; dmin[m] = d[m]; kind[m] = K[i] if K[i] == K[i + 1] else K[i + 1]
    along[m] = np.clip(((cum[i] + t[m] * seglen[i]) - cum[i_pt]) / (cum[i_bch] - cum[i_pt]), 0, 1)
d = np.where(land, dmin, -dmin)

n1 = noise(U, V, 1 / 23, 3); n2 = noise(U, V, 1 / 7, 5); n3 = noise(U, V, 1 / 2.5, 7)
h = np.empty_like(d)
sea = d < 0
h[sea] = WATER - 0.9 - 24 * (1 - np.exp(d[sea] / 38))
# headland: ledges from the waterline up to the top, wider toward the beach; strata steps
Wl = 13 + 40 * along ** 1.1
top = PAD + 5.5 * S((-U - 70) / 140) + 0.45 * (n1 - .5) + 0.12 * (n2 - .5)
k0 = (kind == 0) & land
t0 = np.clip(d / Wl, 0, 1)
ledge = WATER - 0.6 + (top - WATER + 0.6) * (t0 ** 0.8)
step = 1.15
ledge = np.floor(ledge / step) * step + step * S((ledge / step - np.floor(ledge / step) - .55) / .3) + 0.4 * (n2 - .5)   # stepped strata
h[k0] = np.where(t0[k0] < 1, ledge[k0], top[k0])
# pebble cove beach, then the low rocks the camera stands on
k1 = (kind == 1) & land
h[k1] = WATER - 0.7 + 4.6 * S(d[k1] / 13) + np.clip(d[k1] - 13, 0, 40) * 0.1 + 0.25 * (n2[k1] - .5)   # a steep storm beach of cobbles
k2 = (kind == 2) & land
shelf = WATER - 0.5 + 5.8 * S(d / 14) + 1.4 * (n1 - .5) + 0.6 * (n2 - .5) + np.clip(d - 30, 0, 80) * 0.05
h[k2] = shelf[k2]

# her lot: flat at PAD over the building + its open sweep, the bench, cottages
lot = (np.abs(U - 2) < 27) & (V > -26) & (V < 27)
cot = (U > -110) & (U < -26) & (V > -32) & (V < 22)
h = np.where(lot | cot, np.where(lot, PAD, np.minimum(h, PAD + 0.6) * 0 + PAD + 0.3 * (n1 - .5)), h)
# the sea stack right of the point, and a few rocks in the water
def blob(cu, cv, ru, rv, ang, topy, seed):
    ca, sa = math.cos(ang), math.sin(ang)
    du, dv = U - cu, V - cv; a_ = (du * ca + dv * sa) / ru; b_ = (-du * sa + dv * ca) / rv
    r = np.hypot(a_, b_) * (1 + 0.18 * (noise(U, V, 1 / 6, seed) - .5))
    return np.where(r < 1.25, topy + 1.2 * (noise(U, V, 1 / 4, seed + 1) - .5) - 18 * np.clip(r - 0.85, 0, 1) ** 1.3, -1e9)
for cu, cv, ru, rv, ang, ty, sd in ((56, 26, 13, 8, 0.5, -8.0, 11), (84, 6, 6, 4, 0.2, -6.0, 13), (110, 66, 5, 3, 1.0, -7.2, 15), (36, 62, 4, 3, 0, -7.6, 17)):
    h = np.maximum(h, blob(cu, cv, ru, rv, ang, ty, sd))
hmin, hmax = float(h.min()), float(h.max())
(A / "height.bin").write_bytes(np.round((h - hmin) / (hmax - hmin) * 65535).astype(np.uint16).tobytes())

def Hg(u, v):
    x, z = world(u, v)
    i = int(round((x - W["x0"]) / (W["x1"] - W["x0"]) * (N - 1))); j = int(round((z - W["z_at_row0"]) / (W["z_at_rowN"] - W["z_at_row0"]) * (N - 1)))
    return float(h[min(max(j, 0), N - 1), min(max(i, 0), N - 1)])
def Dg(u, v):
    x, z = world(u, v)
    i = int(round((x - W["x0"]) / (W["x1"] - W["x0"]) * (N - 1))); j = int(round((z - W["z_at_row0"]) / (W["z_at_rowN"] - W["z_at_row0"]) * (N - 1)))
    j, i = min(max(j, 0), N - 1), min(max(i, 0), N - 1)
    return float(d[j, i]), int(kind[j, i]), float(along[j, i])

# zones for the shader (RGBA over the sea_depth box, -400..400): R ledge rock, G pebbles, B dry grass top, A low rock shelf
ZN = 1024
zx = np.linspace(-400, 400, ZN); zz = np.linspace(-400, 400, ZN)
ZX, ZZ = np.meshgrid(zx, zz)
ZU = (ZX - B0[0]) * Rv[0] + (ZZ - B0[1]) * Rv[1]; ZV = (ZX - B0[0]) * Bv[0] + (ZZ - B0[1]) * Bv[1]
def samp(arr, px, pz):
    i = np.clip(np.round((px - W["x0"]) / (W["x1"] - W["x0"]) * (N - 1)).astype(int), 0, N - 1)
    j = np.clip(np.round((pz - W["z_at_row0"]) / (W["z_at_rowN"] - W["z_at_row0"]) * (N - 1)).astype(int), 0, N - 1)
    return arr[j, i]
zd, zk, zt = samp(d, ZX, ZZ), samp(kind, ZX, ZZ), samp(d / Wl, ZX, ZZ)   # (unclipped: inland stays grass)
zh = samp(h, ZX, ZZ)
# (zt < 1.02 used to be true for the whole headland, so everything but her lot was bare rock: now the rock ends at a ragged line where the ledges end)
R_ = ((zk == 0) & (zd > -3) & (zt + 0.3 * (noise(ZU, ZV, 1 / 9, 21) - .5) + 0.12 * (noise(ZU, ZV, 1 / 2.5, 23) - .5) < 0.97)) | (zh < PAD - 1.5) & (zk == 0)
R_ = R_.astype(float) * (1 - ((np.abs(ZU - 2) < 27) & (ZV > -26) & (ZV < 27)))
G_ = ((zk == 1) & (zd > -4)).astype(float)
A_ = ((zk == 2) & (zd > -4)).astype(float)
B_ = np.clip(1 - R_ - G_ - A_, 0, 1) * (zh > WATER + 1)
from PIL import ImageFilter
ch = [Image.fromarray((c * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6)) for c in (R_, G_, B_, A_)]
Image.merge("RGBA", ch).save(A / "zones.png")
gm = np.asarray(ch[2]).astype(np.float32) / 255                            # grass mats only on the headland top
(A / "zones.bin").write_bytes(json.dumps({"n": ZN, "box": [-400, 400, -400, 400]}).encode().ljust(64) + (gm * 255).astype(np.uint8).tobytes())

# rocks: [x, y, z, w, h, d, yaw deg, model, dip rad]: ledge.js slabs. model 0 wide slab, 1 block, 2 tall stack, 3 low flat ledge.
# One continuous shelf: wide, low, overlapping slabs, all struck along the shore and dipping the same way (the photo's
# tilted strata), dense enough that no boulder stands alone. (The first version's Artlist boulders: headland_boulders.json)
rng = np.random.default_rng(7)
rocks, ruv, spray = [], [], []
tangent = math.degrees(math.atan2(*(world(-44, 84) - world(30, 22))[::-1]))
def put(uu, vv, w, h, dd_, yaw, m, dip, y, tone=1.0):
    x, z = world(uu, vv)
    rocks.append([round(x, 2), round(y, 2), round(z, 2), round(w, 2), round(h, 2), round(dd_, 2), round(yaw, 1), int(m), round(dip, 3), tone]); ruv.append((uu, vv, w))
def near(uu, vv, k): return any(math.hypot(uu - a_, vv - b_) < k * max(w_, 5) for a_, b_, w_ in ruv)
inlot = lambda uu, vv: abs(uu - 2) < 29 and -28 < vv < 29
for _ in range(30000):                                   # the ledge shelf
    uu, vv = rng.uniform(-90, 140), rng.uniform(-60, 160)
    dd, kk, al = Dg(uu, vv)
    if kk == 0 and -2 < dd < 13 + 40 * al ** 1.1 + 3 and (not inlot(uu, vv) or Hg(uu, vv) < PAD - 1.5):
        big = rng.random() < 0.6; sz = rng.uniform(9, 16) if big else rng.uniform(4, 8)
        if near(uu, vv, 0.42): continue
        y = Hg(uu, vv); m = int(rng.choice([0, 0, 0, 1, 3])); hh = sz * (rng.uniform(.2, .3) if m == 1 else rng.uniform(.13, .2))
        put(uu, vv, sz, hh, sz * rng.uniform(.55, .8), tangent + rng.uniform(-9, 9), m, rng.uniform(.17, .27), y - hh * 0.5)
    elif kk == 2 and -3 < dd < 30 and vv > 95:           # the low shelf by the camera
        if near(uu, vv, 0.5) or math.hypot(uu - 14, vv - 130) < 16: continue
        y = Hg(uu, vv); sz = rng.uniform(5, 11); m = int(rng.choice([0, 1, 3])); hh = sz * rng.uniform(.18, .3)
        put(uu, vv, sz, hh, sz * rng.uniform(.6, .9), tangent + 180 + rng.uniform(-14, 14), m, rng.uniform(.12, .22), y - hh * 0.45, 0.6)
    elif kk == 1 and 2 < dd < 26 and uu < 6 and rng.random() < 0.25:   # loose slabs lying in the cobbles at the ledge's foot
        if near(uu, vv, 0.9): continue
        sz = rng.uniform(1.6, 4.5); hh = sz * rng.uniform(.18, .3)
        put(uu, vv, sz, hh, sz * rng.uniform(.6, .9), tangent + rng.uniform(-40, 40), 3, rng.uniform(.0, .2), Hg(uu, vv) - hh * 0.35)
    if len(rocks) > 520: break
# stacked blocks along the point's cliff, under her building (the terrain riser there is a flat wall)
for i in range(1, 6):
    a, b = P[i], P[i + 1]; L_ = float(np.hypot(*(b - a))); nrm = np.array([(b - a)[1], -(b - a)[0]]) / L_   # toward the sea
    for t in np.arange(0, L_, 6.5):
        q = a + (b - a) * t / L_ + nrm * rng.uniform(0.5, 2.5); sz = rng.uniform(10, 14)
        put(q[0], q[1], sz, PAD - WATER + 2.0 + rng.uniform(-1.2, 0.4), sz * .7, math.degrees(math.atan2(*(world(*b) - world(*a))[::-1])) + rng.uniform(-10, 10), int(rng.choice([1, 2, 2])), rng.uniform(.04, .12), WATER - 2.5)
        if rng.random() < 0.7:                           # and a lower step at its foot, in the water
            q2 = q + nrm * rng.uniform(4, 7); s2 = rng.uniform(7, 11)
            put(q2[0], q2[1], s2, rng.uniform(2.5, 4.5), s2 * .7, tangent + rng.uniform(-12, 12), int(rng.choice([0, 1])), rng.uniform(.12, .22), WATER - 1.6)
# the sea stack and the rocks in the water: tilted stacks
for cu, cv, w_, h_, d_, yaw, m in ((56, 26, 28, 12, 18, 30, 2), (46, 21, 18, 10, 13, 10, 1), (65, 31, 18, 9, 13, 50, 1), (58, 16, 15, 7, 11, 80, 2), (50, 33, 14, 8, 10, 120, 1), (68, 20, 12, 6, 9, 200, 1),
                                   (61, 27, 16, 9, 12, 20, 2), (52, 25, 13, 9, 10, 160, 2),
                                   (84, 6, 9, 4, 6, 20, 1), (110, 66, 8, 3, 5, 60, 0), (36, 62, 6, 2.6, 4, 0, 0), (42, 2, 10, 6, 8, 15, 2)):
    put(cu, cv, w_, h_, d_, tangent + yaw * 0.25, m, 0.2, min(Hg(cu, cv), -1.5) - h_ * 0.55)
# scanned rock (Poly Haven CC0 photogrammetry, assets/rocks/scan_*.glb): [x, y, z, w, h, d, yaw deg, model, pitch, roll]
# model 0 cliff (long coastal ledge, 87 x 11 x 24 m as scanned), 1 blocks (jointed cliff, 20 x 7 x 6.6), 2 face1 (strata, 5 x 3.6 x 3.8),
# 3 face2 (strata, 2.7 x 2.5 x 2.1), 4 outcrop (4 x 1.3 x 3.8). Each scan's rock face looks along its local +Z (and up):
# yaw turns +Z to the given outward direction. The page scales a unit box to (w, h, d).
NAT = [(86.8, 11.0, 24.25), (20.2, 7.2, 6.6), (4.95, 3.56, 3.83), (2.7, 2.47, 2.13), (4.04, 1.33, 3.75)]
rs = np.random.default_rng(11); scans = []; suv = []
def scan(uu, vv, model, sc, out_uv, y=None, embed=0.3, pitch=0.0, roll=0.0, jit=8, sq=(1, 1, 1), keep=False, tone=1.0):
    x, z = world(uu, vv); o = world(uu + out_uv[0], vv + out_uv[1]) - world(uu, vv)
    yaw = -math.degrees(math.atan2(o[0], o[1])) + rs.uniform(-jit, jit)
    w_, h_, d_ = (NAT[model][i] * sc * sq[i] for i in range(3))
    yy = (Hg(uu, vv) if y is None else y) - h_ * embed
    scans.append([round(x, 2), round(yy, 2), round(z, 2), round(w_, 2), round(h_, 2), round(d_, 2), round(yaw, 1), model, round(pitch, 3), round(roll, 3), tone])
    if keep: suv.append((uu, vv))
def crowded(uu, vv, r): return any(math.hypot(uu - a_, vv - b_) < r for a_, b_ in suv)
def coast_at(sarc):                                      # point, tangent, seaward normal at arc length sarc from the point (coast index i_pt)
    s0 = cum[i_pt] + sarc; i = int(np.clip(np.searchsorted(cum, s0) - 1, 0, len(P) - 2)); t = (s0 - cum[i]) / seglen[i]
    a, b = P[i], P[i + 1]; tg = (b - a) / seglen[i]; return a + (b - a) * t, tg, np.array([tg[1], -tg[0]])
Ltot = cum[i_bch] - cum[i_pt]
# the ledge shelf from the point to the beach: three tiers of the long coastal ledge, overlapping end to end
for tier, (frac, sc, emb) in enumerate(((0.12, 0.42, 0.42), (0.45, 0.5, 0.4), (0.8, 0.46, 0.45))):
    sarc = -8 + 9 * tier
    while sarc < Ltot + 6:
        q, tg, nrm = coast_at(sarc); al = float(np.clip(sarc / Ltot, 0, 1)); Wl_ = 13 + 40 * al ** 1.1
        k_ = sc * rs.uniform(.85, 1.15) * (0.75 + 0.5 * al)             # narrow at the point, broad by the beach
        p_ = q - nrm * (Wl_ * frac + rs.uniform(-1.5, 1.5))
        if not inlot(*p_) or Hg(*p_) < PAD - 1.5:
            scan(p_[0], p_[1], 0, k_, nrm, embed=emb, pitch=rs.uniform(-.05, .08), roll=rs.uniform(-.04, .04), jit=7, sq=(1, 1.25, 0.9))
        sarc += NAT[0][0] * k_ * 0.62
n_shelf = len(scans)
# jointed blocks and strata faces between and over the ledges
for _ in range(2500):
    uu, vv = rs.uniform(-70, 60), rs.uniform(-30, 110)
    dd, kk, al = Dg(uu, vv)
    if kk != 0 or not (-1 < dd < 13 + 40 * al ** 1.1 + 2) or (inlot(uu, vv) and Hg(uu, vv) > PAD - 1.5) or crowded(uu, vv, 8.5): continue
    _, tg, nrm = coast_at(float(np.clip(al, 0, 1)) * Ltot)
    m = int(rs.choice([1, 1, 2, 3])); sc = {1: rs.uniform(.55, .9), 2: rs.uniform(1.8, 3.0), 3: rs.uniform(3.0, 5.0)}[m]
    scan(uu, vv, m, sc, nrm, embed=0.35, pitch=rs.uniform(-.1, .12), roll=rs.uniform(-.08, .08), jit=18, keep=True)
    if len(scans) > n_shelf + 55: break
# the cliff under her building: tall jointed blocks standing in the water, strata faces above them
for i in range(0, 6):                                    # (the far stretch too: the higher hub camera sees it)
    a, b = P[i], P[i + 1]; L_ = float(np.hypot(*(b - a))); nrm = np.array([(b - a)[1], -(b - a)[0]]) / L_
    if i == 0: a = a + (b - a) * 0.3; L_ *= 0.7
    for t in np.arange(4, L_, 13.0):
        q = a + (b - a) * t / L_ - nrm * rs.uniform(-2.5, 3.5)
        scan(q[0], q[1], 1, rs.uniform(1.0, 1.5), nrm, y=WATER - 1.2 - rs.uniform(0, 1.2), embed=0.0, pitch=rs.uniform(-.04, .04), jit=22, sq=(0.8, 1.0, 1.3))
        if rs.random() < 0.6:
            q2 = q + nrm * rs.uniform(3, 6); scan(q2[0], q2[1], 4, rs.uniform(1.6, 2.6), nrm, y=WATER - 0.4, embed=0.25, jit=40, sq=(1, 1.6, 1))
# her lot's seaward edges: the terrain there is a straight riser (read as a concrete wall), so face it with jointed rock
for (ea, eb, out) in (((-24, 28.5), (29, 28.5), (0, 1)), ((30.5, 27), (30.5, -24), (1, 0))):
    ea, eb = np.array(ea, float), np.array(eb, float); L_ = float(np.hypot(*(eb - ea)))
    for t in np.arange(3, L_, 8.0):
        q = ea + (eb - ea) * t / L_; g = Hg(q[0] + out[0] * 3, q[1] + out[1] * 3)
        if g > PAD - 1.0: continue
        hh = PAD - g + 2.2
        scan(q[0], q[1], 1 if rs.random() < 0.7 else 2, 1.0, out, y=g - 1.6, embed=0.0, pitch=rs.uniform(-.03, .05), jit=10, sq=(0.62, hh / 7.2, 1.0) if True else None)
        if scans[-1][7] == 2: scans[-1][3:6] = [round(11 * rs.uniform(.9, 1.2), 2), round(hh, 2), round(7.0, 2)]
for uu, vv, m, sc, out in ((16, 31, 2, 3.1, (0.1, 1)), (27, 30, 2, 2.6, (0.5, 1)), (4, 32, 3, 4.6, (-0.1, 1)), (31, 18, 2, 2.8, (1, 0.3))):
    scan(uu, vv, m, sc, out, y=min(Hg(uu + out[0] * 5, vv + out[1] * 5) - 1.0, PAD + 0.9 - NAT[m][1] * sc), embed=0.0, pitch=rs.uniform(-.05, .05), jit=8)   # top no higher than her lot's edge
# the sea stack + rocks in the water
for cu, cv, m, sc, sq in ((57, 27, 4, 5.6, (1, 1.9, 1)), (62, 31, 4, 3.6, (1, 2.0, 1)), (50, 22, 2, 1.8, (1, 1, 1)), (64, 22, 4, 3.2, (1, 2.2, 1)), (52, 32, 4, 2.6, (1, 2.0, 1)),
                          (84, 6, 4, 2.2, (1, 2.2, 1)), (110, 66, 4, 2.0, (1, 1.8, 1)), (36, 62, 4, 1.5, (1, 1.6, 1)), (42, 2, 4, 2.4, (1, 2.4, 1))):
    scan(cu, cv, m, sc, (0.25, 1.0), y=min(Hg(cu, cv), WATER + 0.5) - (2.6 if m == 4 else 2.8), embed=0.0, jit=25, sq=sq)   # (sunk: no floating aprons)
# the low shelf by the camera (right foreground) and loose blocks at the ledge's foot in the cobbles
suv = []; n0 = len(scans)
for _ in range(1500):
    uu, vv = rs.uniform(30, 140), rs.uniform(96, 150)
    dd, kk, al = Dg(uu, vv)
    if kk != 2 or not (-2 < dd < 34) or math.hypot(uu - 14, vv - 130) < 17 or crowded(uu, vv, 7): continue
    m = int(rs.choice([4, 4, 2, 1])); sc = {4: rs.uniform(1.6, 3.2), 2: rs.uniform(1.4, 2.4), 1: rs.uniform(.4, .7)}[m]
    scan(uu, vv, m, sc, (-0.3, -1.0), embed=0.3, pitch=rs.uniform(-.06, .06), jit=40, sq=(1, 1.5 if m == 4 else 1, 1), keep=True, tone=0.55)
    if len(scans) > n0 + 34: break
for _ in range(600):
    uu, vv = rs.uniform(-30, 8), rs.uniform(90, 122)
    dd, kk, al = Dg(uu, vv)
    if kk != 1 or not (2 < dd < 24) or rs.random() > 0.2 or crowded(uu, vv, 5): continue
    scan(uu, vv, 4, rs.uniform(.5, 1.2), (0.2, 1.0), embed=0.55, jit=90, sq=(1, 2.2, 1), keep=True, tone=0.5)   # (sunk: the scan has a sandy apron round its foot)
for k in range(4000):                                    # surf: on the point, the stack, the ledge foot, the shelf
    uu, vv = rng.uniform(20, 140), rng.uniform(-40, 110)
    dd, kk, _ = Dg(uu, vv)
    if -4 < dd < -0.5 and Hg(uu, vv) < WATER - 0.4:
        x, z = world(uu, vv); nx, nz = world(uu + 1, vv) - world(uu, vv)
        if any(abs(x - q[0]) + abs(z - q[1]) < 9 for q in spray) or vv > 70: continue   # not in the near cove (puffs read as cotton up close)
        spray.append([round(x, 2), round(z, 2), round(float(-F[0]), 3), round(float(-F[1]), 3), round(float(rng.random()), 3)])
        if len(spray) > 40: break
for cu, cv in ((44, 14), (70, 22), (60, 40), (50, 36), (68, 12), (38, 30), (30, 40), (88, 8)):
    if Hg(cu, cv) < WATER - 0.3 and cv < 70:
        x, z = world(cu, cv); spray.append([round(x, 2), round(z, 2), round(float(Bv[0]), 3), round(float(Bv[1]), 3), round(float(rng.random()), 3)])

# cottages (page builds them): [u, v, width, depth, eaves height, roof pitch deg, yaw deg, kind] kind 0 keeper house, 1 shed, 2 brick
COT = [[-50, -4, 22, 12, 7.5, 40, 0, 0], [-30, 2, 9, 7, 4.2, 35, 0, 1], [-78, 2, 9, 7, 3.6, 30, 90, 1], [-100, -6, 8, 8, 4.0, 35, 0, 1], [30, -16, 9, 7, 4.0, 25, 0, 2]]
cot = []
for u_, v_, w_, d_, e_, p_, yaw, k_ in COT:
    x, z = world(u_, v_); cot.append([round(x, 2), round(Hg(u_, v_), 2), round(z, 2), w_, d_, e_, p_, round(math.degrees(math.atan2(Rv[1], Rv[0])) * -1 + yaw, 1), k_])
# fence: along the headland edge, ~4 m in from where the ledges begin, from far left up to the cottages / lot
fence = []
for t in np.linspace(0, 1, 120):
    i = 3 + t * 6; a, b = P[int(i)], P[min(int(i) + 1, len(P) - 1)]; q = a + (b - a) * (i - int(i))
    al = t; nrm = np.array([-(b - a)[1], (b - a)[0]]); nrm /= np.linalg.norm(nrm)
    off = 13 + 40 * al ** 1.1 + 3
    p = q + nrm * off
    if abs(p[0] - 2) < 30 and -28 < p[1] < 30: continue
    x, z = world(*p); fence.append([round(x, 2), round(Hg(*p), 2), round(z, 2)])

# ground cover (page draws them as crossed photo cards, assets/tex/plants.webp): [x, y, z, height, type] type 0-4 dry grass tufts, 5-7 shrubs
rg = np.random.default_rng(23); plants = []
COTR = [(c[0], c[1], max(c[2], c[3]) * 0.75 + 2) for c in COT]
def clear_of_buildings(uu, vv): return not inlot(uu, vv) and all(math.hypot(uu - a_, vv - b_) > r_ for a_, b_, r_ in COTR)
for _ in range(140000):
    uu, vv = rg.uniform(-190, 150), rg.uniform(-120, 160)
    dd, kk, al = Dg(uu, vv); g_ = Hg(uu, vv)
    if dd < 3 or g_ < WATER + 2.2 or not clear_of_buildings(uu, vv): continue
    dc = math.hypot(uu - 14, vv - 130)
    if kk == 0:
        edge = dd - (13 + 40 * al ** 1.1)                # > 0 on the grass top, < 0 on the ledges
        if edge < -2: p_ = 0.012                          # a few in the ledge crevices
        else: p_ = (1.0 if edge < 18 else 0.5) * min(1, 150 / max(dc, 1)) ** 1.5
    elif kk == 2: p_ = 0.25 if dd > 16 else 0.02          # behind the right-hand shelf
    else: p_ = 0.5 if dd > 22 else 0                      # the turf behind the cobble beach
    if rg.random() > p_: continue
    if rg.random() < 0.035 and dd > 20:
        plants.append([uu, vv, g_, rg.uniform(1.1, 2.6), 5 + int(rg.integers(0, 3))])
    else:
        plants.append([uu, vv, g_, rg.uniform(0.6, 1.5) * (1.3 if rg.random() < 0.1 else 1), int(rg.choice([0, 1, 2, 2, 3, 3, 4, 4]))])
    if len(plants) >= 9000: break
plants = [[round(float(world(p[0], p[1])[0]), 2), round(p[2], 2), round(float(world(p[0], p[1])[1]), 2), round(p[3], 2), p[4]] for p in plants]
# driftwood at the storm line of the cobble beach: [x, y, z, length m, yaw deg, model] model 0 log, 1 branches
drift = []
for uu, vv, L_, yaw, m in ((2, 109, 5.5, 20, 0), (10, 112.5, 3.2, -35, 1), (-6, 106, 4.0, 70, 0), (22, 111, 2.6, 10, 1), (-14, 103, 3.0, 140, 1), (30, 108, 4.2, -15, 0)):
    x, z = world(uu, vv); drift.append([round(float(x), 2), round(Hg(uu, vv), 2), round(float(z), 2), L_, yaw, m])

# trees: a dark stand on the left hill and woods far behind; the headland itself open
trees = []
for _ in range(4000):
    uu, vv = rng.uniform(-420, 60), rng.uniform(-330, 40)
    dd, kk, _ = Dg(uu, vv)
    if dd < 25 or (uu > -120 and vv > -150): continue
    dens = 0.5 if uu < -140 else 0.25
    if rng.random() > dens or any(math.hypot(uu - t_[3], vv - t_[4]) < 7 for t_ in trees[-60:]): continue
    x, z = world(uu, vv); hh = rng.uniform(9, 20)
    sp = "cypress" if rng.random() < 0.45 else ("pine" if rng.random() < 0.6 else "oak")
    trees.append([x, z, hh, uu, vv, sp])
    if len(trees) > 260: break
W2 = dict(W, hmin=hmin, hmax=hmax, trees=[{"x": round(t[0], 2), "y": round(Hg(t[3], t[4]), 2), "z": round(t[1], 2), "h": round(t[2], 1), "r": 4,
                                            "kind": "leafy" if t[5] == "oak" else "pine", "sp": t[5]} for t in trees])
(A / "world.json").write_text(json.dumps(W2))

# cobbles on the storm beach near the camera (the ground texture alone streaks at such a low angle)
pebbles = []
CU, CV = 14.0, 130.0
for _ in range(200000):
    uu, vv = rng.uniform(-30, 70), rng.uniform(94, 142)
    dd, kk, _ = Dg(uu, vv)
    if kk == 0 or dd < 0.6: continue
    dc = math.hypot(uu - CU, vv - CV)
    if rng.random() > (1.0 if dc < 16 else 16 / dc) * (1.0 if kk == 1 else 0.45): continue   # thick underfoot, thinning with distance
    big = rng.random()
    x, z = world(uu, vv); sz = float(rng.uniform(0.16, 0.46) * (2.2 if big < 0.03 else 1.5 if big < 0.12 else 1))
    pebbles.append([round(x, 2), round(Hg(uu, vv), 2), round(z, 2), round(sz, 2)])
    if len(pebbles) >= 7500: break
# heightfield for the page's smooth terrain (16 bit in a PNG's R + G, 768 px over the whole 1200 m; sea floor clamped 5 m down)
HFN = 768; hlo, hhi = WATER - 5.0, hmax + 0.01
fi = np.arange(HFN) * (N - 1) / (HFN - 1); cj, ri = np.meshgrid(fi, (N - 1) - fi)       # column <- x, row <- z rising with the pixel row
c0 = np.clip(np.floor(cj).astype(int), 0, N - 2); r0 = np.clip(np.floor(ri).astype(int), 0, N - 2); fx_, fz_ = cj - c0, ri - r0
hb = (h[r0, c0] * (1 - fx_) + h[r0, c0 + 1] * fx_) * (1 - fz_) + (h[r0 + 1, c0] * (1 - fx_) + h[r0 + 1, c0 + 1] * fx_) * fz_
q16 = np.round((np.clip(hb, hlo, hhi) - hlo) / (hhi - hlo) * 65535).astype(np.uint16)
Image.fromarray(np.dstack([(q16 >> 8).astype(np.uint8), (q16 & 255).astype(np.uint8), np.zeros_like(q16, np.uint8)]), "RGB").save(A / "hf.png", optimize=True)
cam_uv = (14.0, 130.0); cam_y = PAD + 1.6
cx, cz = world(*cam_uv); tx, tz = world(26.0, -20.0)
HJ = {"note": "headland layout after Eric's reference photo; tools/terrain_headland.py", "R": Rv.tolist(), "B": Bv.tolist(), "origin": B0.tolist(),
      "camera": {"pos": [round(cx, 2), round(cam_y, 2), round(cz, 2)], "target": [round(tx, 2), round(PAD - 14.0, 2), round(tz, 2)]},
      "hf": {"n": HFN, "box": [W["x0"], W["x1"], W["x0"], W["x1"]], "lo": hlo, "hi": hhi}, "rocks": rocks, "scans": scans, "plants": plants, "drift": drift, "pebbles": pebbles, "spray": spray, "cottages": cot, "fence": fence}
(A / "headland.json").write_text(json.dumps(HJ))
print(f"h {hmin:.1f}..{hmax:.1f}; scans {len(scans)}, plants {len(plants)}, rocks {len(rocks)}, spray {len(spray)}, fence posts {len(fence)}, trees {len(trees)}; camera y {cam_y:.1f}")
for uv in ((0, 0), (32, 0), (20, 40), (0, 60), (-30, 80), (-30, 104), (14, 117), (56, 26), (-60, -4), (-200, 0)):
    print("  h", uv, round(Hg(*uv), 1), Dg(*uv)[:2])
