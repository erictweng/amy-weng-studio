"""Lighthouse island terrain (Eric, 2026-11-24): her building stands on a big rock out in the water, with a classic
lighthouse beside it, joined to the beach by a causeway of piled boulders; waves break on the rocks and the beach;
inland the forest thins out to leave room for a town later.

  ~/.hermes/hermes-agent/venv/bin/python site/model/tools/terrain_lighthouse.py
  ~/.hermes/hermes-agent/venv/bin/python site/model/tools/forest_scatter.py
  SIMP=0.3 BOX=-590,590,-590,590 TILE=16 node site/model/tools/contours.mjs
  ~/.hermes/hermes-agent/venv/bin/python site/model/tools/sea_depth.py

Layout (hub view: screen-down = +z, left = -x; SEA = toward open water, front-left of the view):
- ISLAND: a granite rock around the building, flat at PAD (-0.1, the building's old ground: rig, camera, rocks and
  bench don't move) over the lot, ragged cliffs dropping ~16 m into the sea. The page dresses the cliffs with boulders.
- The shore is moved inland: the beach waterline is ~SHORE_IN m behind the building (toward the back-right).
- CAUSEWAY: a raised spine from the island's back-right edge to the beach (the page piles boulders on it), its top
  sloping from the island down to the beach.
- Inland: beach, a gentle rise to a broad flat shelf (the future town), hills far behind.
Writes height.bin + world.json (trees are replanted after by forest_scatter.py). Backups: height_beachsand.bin,
world_beachsand.json (the previous beach-past-the-building layout). Shapes shared with the page: lighthouse.json.
"""
import json, math
from pathlib import Path
import numpy as np

A = Path(__file__).resolve().parent.parent / "assets"
W = json.loads((A / "world.json").read_text()); N = W["N"]
for src, dst in (("height.bin", "height_beachsand.bin"), ("world.json", "world_beachsand.json")):
    if not (A / dst).exists(): (A / dst).write_bytes((A / src).read_bytes()); print("backup ->", dst)
xs = np.linspace(W["x0"], W["x1"], N); zs = np.linspace(W["z_at_row0"], W["z_at_rowN"], N)
X, Z = np.meshgrid(xs, zs)

WATER = W["water_y"]           # -9
PAD = -0.1
BX, BZ = -3.9, 0.45
SEA = np.array([-0.45, 0.89]); SEA /= np.linalg.norm(SEA)
INL = -SEA
SHORE_IN, SAND = 98.0, 40.0     # Eric: beach twice as wide     # building -> beach waterline (inland); beach width

def noise(px, pz, f, seed):
    rng = np.random.default_rng(seed); g = rng.random((64, 64))
    u, v = (px * f) % 63, (pz * f) % 63
    i, j = np.floor(u).astype(int), np.floor(v).astype(int); fu, fv = u - i, v - j
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    a, b, c, e = g[i, j], g[i + 1, j], g[i, j + 1], g[i + 1, j + 1]
    return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + e * fu) * fv

# 1) mainland: seabed -> beach -> rise -> town shelf -> hills
s = (X - BX) * SEA[0] + (Z - BZ) * SEA[1]                  # seaward distance from the building (< 0 = inland)
t = -(X - BX) * SEA[1] + (Z - BZ) * SEA[0]
shore = -SHORE_IN + 10 * np.sin(t / 110) + 4 * np.sin(t / 41 + 1.3)
d = shore - s                                               # inland distance from the waterline (< 0 = sea)
BERM = WATER + 1.1
TOWN = 1.5                                                  # the flat shelf for the town later
h = np.empty_like(d)
sea = d < 0
h[sea] = WATER - 0.6 - 26 * (1 - np.exp(d[sea] / 50))       # seabed: shelves to ~-35 offshore (reads deep blue)
beach = (d >= 0) & (d < SAND)
h[beach] = WATER - 0.6 + (BERM - WATER + 0.6) * (d[beach] / SAND) ** 0.7
up = d >= SAND
k = 1 - np.exp(-(d[up] - SAND) / 16)
h[up] = BERM + (TOWN - BERM) * k
far = d >= 230
h[far] += 30 * (1 - np.exp(-((d[far] - 230) / 110) ** 2))   # hills behind the town
roll = (noise(X, Z, 1 / 60, 3) - .5) * 2 + (noise(X, Z, 1 / 21, 7) - .5) * .6
h += roll * np.clip((d - SAND - 10) / 30, 0, 1) * (0.5 + 3.5 * np.clip((d - 230) / 100, 0, 1))

# 2) the island: superellipse round the lot, ragged edge, cliffs down to the seabed
IC, IH = np.array([-3.0, -4.0]), np.array([45.0, 31.0])
ang = np.arctan2(Z - IC[1], X - IC[0])
rag = 1 + 0.07 * (noise(np.cos(ang) * 40, np.sin(ang) * 40, 1 / 9, 11) - .5) * 2 + 0.03 * (noise(X, Z, 1 / 5, 13) - .5) * 2
e = ((np.abs(X - IC[0]) / IH[0]) ** 4 + (np.abs(Z - IC[1]) / IH[1]) ** 4) ** 0.25 / rag   # 1 at the cliff edge
top = PAD + 1.4 * np.clip((e - 0.72) / 0.25, 0, 1) ** 1.5 * (noise(X, Z, 1 / 7, 17) - .25)   # rough ground near the rim
cliff = np.clip((e - 1.0) / 0.16, 0, 1)                   # 0 at the rim .. 1 at the foot (~6 m out)
cliff = cliff ** 0.6 + 0.12 * np.sin(cliff * 9) * (cliff < 1)   # a few ledges on the way down
isl = np.where(e < 1.0, top, top + (h - top) * np.clip(cliff, 0, 1))
h = np.where(e < 1.16, np.maximum(isl, h) if False else isl, np.maximum(h, h))
# Eric (more natural): the top is a bumpy headland, flat only where things stand (building + its open sweep,
# the tor, the lighthouse, the decor rocks, the bench), eased in over a few metres
def boxk(x0, x1, z0, z1, fe):
    ax = np.clip(np.minimum(X - x0, x1 - X) / fe + 1, 0, 1); az = np.clip(np.minimum(Z - z0, z1 - Z) / fe + 1, 0, 1)
    k = np.minimum(ax, az); return k * k * (3 - 2 * k)
flat = np.maximum.reduce([boxk(-24, 23, -14, 18, 5), boxk(-41, -19, -8, 22, 4), boxk(22, 39, -19, 8, 4),
                          np.clip(1 - (np.hypot(X + 35, Z + 19) - 7) / 4, 0, 1), boxk(-12, -5, 13, 19, 3)])
bump = 1.3 * (noise(X, Z, 1 / 13, 31) - .45) + 0.5 * (noise(X, Z, 1 / 5, 37) - .5)
TOPZ = (e < 1.0)
h = np.where(TOPZ, np.where(flat > 0.999, PAD, h + (1 - flat) * bump * np.clip((1.0 - e) / 0.08, 0, 1)), h)
h[TOPZ & (flat > 0.999)] = PAD

# 3) the causeway: island back-right edge -> beach
C0 = np.array([BX, BZ]) + INL * 30.0                        # on the island rim
C1 = np.array([BX, BZ]) + INL * (SHORE_IN + 8.0)             # up on the beach
u = C1 - C0; L = np.linalg.norm(u); u /= L
tt = np.clip(((X - C0[0]) * u[0] + (Z - C0[1]) * u[1]) / L, 0, 1)
dist = np.hypot(X - (C0[0] + u[0] * L * tt), Z - (C0[1] + u[1] * L * tt))
ctop = (PAD - 1.0) + (BERM + 0.8 - (PAD - 1.0)) * tt ** 0.8  # top slopes down from the island to the beach
cw, cs = 4.0, 6.5                                            # flat half-width, side slope run
cz = np.where(dist < cw, ctop, ctop - (dist - cw) / cs * 14)
h = np.maximum(h, np.where(dist < cw + cs * 1.2, cz, -1e9))

# 4) Eric: the beach runs out round the causeway (a sand spit, wide at the beach, narrowing toward the island) and
# drifts up against the foot of the island, so sand blends into the rock mound; open water stays on the seaward side
SPIT_C = WATER + 1.1                                         # crest just above the water
along = tt                                                   # 0 at the island .. 1 at the beach
halfw = 34 + 36 * along ** 1.2 + 6 * (noise(X, Z, 1 / 23, 19) - .5) * 2
spit = SPIT_C - 2.8 * (dist / halfw) ** 4 + 0.25 * (noise(X, Z, 1 / 9, 23) - .5)
h = np.maximum(h, np.where(dist < halfw * 1.6, spit, -1e9))
inl = ((X - IC[0]) * INL[0] + (Z - IC[1]) * INL[1]) / np.hypot(X - IC[0], Z - IC[1]).clip(1)   # 1 = island side facing the beach
apron = SPIT_C + 0.9 - 2.8 * np.clip((e - 1.0) / 0.55, 0, 2) ** 2.2 + 0.6 * np.clip((1.06 - e) / 0.06, 0, 1)
k_ap = np.clip((inl + 0.35) / 0.6, 0, 1)                     # sand banks on the beach-facing half, fading round the sides
h = np.where((e > 0.97) & (e < 2.0), np.maximum(h, np.where(k_ap > 0, apron - (1 - k_ap) * 4, -1e9)), h)
# Eric: a soft sand ramp up the back of the island: from the spit up to just under the rim, ~25 m long, easing in
ramp_t = np.clip((e - 1.0) / 0.62, 0, 1)                     # 0 at the rim .. 1 out on the spit
ramp = (PAD - 0.5) + (SPIT_C + 0.3 - (PAD - 0.5)) * (1 - (1 - ramp_t) ** 2) + 0.3 * (noise(X, Z, 1 / 11, 29) - .5)
k_r = np.clip((inl + 0.1) / 0.45, 0, 1) ** 1.5
h = np.where((e > 0.99) & (e < 1.7) & (k_r > 0), np.maximum(h, ramp - (1 - k_r) * 9), h)

hmin, hmax = float(h.min()), float(h.max())
q = np.round((h - hmin) / (hmax - hmin) * 65535).astype(np.uint16)
(A / "height.bin").write_bytes(q.tobytes())
W = dict(W, hmin=hmin, hmax=hmax)
(A / "world.json").write_text(json.dumps(W))
def Hg(x, z):
    i = int(round((x - W["x0"]) / (W["x1"] - W["x0"]) * (N - 1))); j = int(round((z - W["z_at_row0"]) / (W["z_at_rowN"] - W["z_at_row0"]) * (N - 1)))
    return float(h[min(max(j, 0), N - 1), min(max(i, 0), N - 1)])
rng = np.random.default_rng(5)
# boulders [x, y, z, w, h, d, turn deg, seed] dressing the cliffs (the cards there are 0.75 m steps), the waterline
# and the causeway; spray sites [x, z, nx, nz (outward), phase] where waves break on the rocks
boulders, spray = [], []
for k in range(150):
    th = k / 150 * 2 * math.pi + rng.uniform(-0.01, 0.01)
    dx, dz = math.cos(th), math.sin(th)
    r, rim, wl = 10.0, None, None
    while r < 80:
        x, z = IC[0] + dx * r, IC[1] + dz * r; y = Hg(x, z)
        if rim is None and y < PAD - 1.2: rim = r
        if y < WATER - 0.3: wl = r; break
        r += 0.5
    if rim is None or wl is None: continue
    if np.linalg.norm(np.array([IC[0] + dx * rim, IC[1] + dz * rim]) - (C0 + u * min(8, L))) < 9: continue   # the causeway lands here
    for f0, f1, s0, s1 in ((0.1, 0.35, 6, 9), (0.4, 0.75, 7, 11)):   # big blocks down the cliff face, two tiers
        if k % 2 and f0 > 0.3: continue
        f = rng.uniform(f0, f1); rr = rim + (wl - rim) * f; x, z = IC[0] + dx * rr, IC[1] + dz * rr
        sz = rng.uniform(s0, s1)
        boulders.append([round(x, 2), round(Hg(x, z) - sz * 0.35, 2), round(z, 2), round(sz, 2), round(sz * rng.uniform(.75, 1.1), 2), round(sz * rng.uniform(.8, 1.1), 2), int(rng.uniform(0, 360)), int(rng.integers(30, 34))])
    rr = wl + rng.uniform(-1, 2.5); x, z = IC[0] + dx * rr, IC[1] + dz * rr     # tumbled rocks in the surf
    sz = rng.uniform(2.5, 5.5)
    if k % 3 != 1: boulders.append([round(x, 2), round(WATER - sz * 0.5, 2), round(z, 2), round(sz, 2), round(sz * .7, 2), round(sz * .9, 2), int(rng.uniform(0, 360)), int(rng.integers(34, 38))])
    if k % 3 == 0: spray.append([round(IC[0] + dx * (wl + 1.5), 2), round(IC[1] + dz * (wl + 1.5), 2), round(dx, 3), round(dz, 3), round(float(rng.random()), 3)])
nrm = np.array([-u[1], u[0]])
HALF = 7.0
for k in range(int(L / 2.1)):
    f = (k + 0.5) / int(L / 2.1); P = C0 + u * L * f; top = (PAD - 1.0) + (BERM + 0.8 - (PAD - 1.0)) * f ** 0.8 + 0.8
    for _ in range(4):                                         # the heap: big stones in the middle, smaller at the toes
        off = rng.uniform(-HALF, HALF) * (0.55 + 0.45 * rng.random()); x, z = P + nrm * off + u * rng.uniform(-1.1, 1.1)
        cen = 1 - (off / HALF) ** 2
        sz = rng.uniform(2.4, 3.6) + 2.6 * cen * rng.random()
        y = max(top - 2.4 * (off / HALF) ** 2, Hg(x, z)) - sz * rng.uniform(0.35, 0.6)
        boulders.append([round(x, 2), round(y, 2), round(z, 2), round(sz, 2), round(sz * rng.uniform(.6, .9), 2), round(sz * rng.uniform(.75, 1.05), 2), int(rng.uniform(0, 360)), int(rng.integers(38, 42))])
    if k % 2 == 0:                                             # walkway: flat-topped stones along the crest
        x, z = P + nrm * rng.uniform(-0.8, 0.8)
        sz = rng.uniform(3.0, 3.8)
        boulders.append([round(x, 2), round(top - 0.45, 2), round(z, 2), round(sz, 2), 1.0, round(sz * rng.uniform(.8, 1.), 2), int(rng.uniform(0, 360)), int(rng.integers(42, 46))])
    for side in (-1, 1):
        pp = P + nrm * side * (HALF + 5)
        if Hg(*pp) < WATER - 0.6 and k % 3 == 0: spray.append([round(pp[0], 2), round(pp[1], 2), round(nrm[0] * side, 3), round(nrm[1] * side, 3), round(float(rng.random()), 3)])
# a few outcrops poking through the island's turf, away from the flat pads
for _ in range(400):
    x, z = rng.uniform(IC[0] - IH[0], IC[0] + IH[0]), rng.uniform(IC[1] - IH[1], IC[1] + IH[1])
    i_, j_ = int(round((x - W["x0"]) / (W["x1"] - W["x0"]) * (N - 1))), int(round((z - W["z_at_row0"]) / (W["z_at_rowN"] - W["z_at_row0"]) * (N - 1)))
    ee = e[j_, i_]; fl = flat[j_, i_]
    if ee > 0.93 or fl > 0.05 or rng.random() > 0.35 + 0.6 * ee: continue
    if np.hypot(x - C0[0], z - C0[1]) < 10: continue
    sz = rng.uniform(1.6, 4.2) * (0.6 + 0.6 * ee)
    boulders.append([round(x, 2), round(Hg(x, z) - sz * 0.55, 2), round(z, 2), round(sz, 2), round(sz * .6, 2), round(sz * .85, 2), int(rng.uniform(0, 360)), int(rng.integers(30, 34))])
    if len([b for b in boulders if b[7] < 34 and abs(b[1]) < 3]) > 60: break
# waves break mostly on the side the swell comes from (it travels toward the beach, -SEA): keep exposed spray sites
spray = [p for p in spray if p[2] * SEA[0] + p[3] * SEA[1] > -0.25 or rng.random() < 0.2]
boulders = [b for b in boulders if b[1] + b[4] > Hg(b[0], b[2]) + 0.6]           # drop stones buried in the new sand
spray = [p for p in spray if Hg(p[0], p[1]) < WATER - 0.6]                       # waves only break where there's water
print("boulders", len(boulders), "spray sites", len(spray))
LH = {"note": "lighthouse layout, written by tools/terrain_lighthouse.py (shapes the page shares)", "boulders": boulders, "spray": spray,
      "island": {"c": IC.tolist(), "h": IH.tolist(), "pad": PAD},
      "causeway": {"a": C0.round(2).tolist(), "b": C1.round(2).tolist(), "topA": PAD - 1.0, "topB": round(BERM + 0.8, 2), "w": cw},
      "lighthouse": [-35.0, -19.0], "path": [C0.round(2).tolist(), [6.0, -19.5], [-4.0, -17.5], [-18.0, -18.5], [-28.0, -20.5]], "shore_in": SHORE_IN, "sea": SEA.tolist()}
(A / "lighthouse.json").write_text(json.dumps(LH, indent=1))
def H(x, z):
    i = int(round((x - W["x0"]) / (W["x1"] - W["x0"]) * (N - 1))); j = int(round((z - W["z_at_row0"]) / (W["z_at_rowN"] - W["z_at_row0"]) * (N - 1)))
    return h[j, i]
print(f"height {hmin:.1f}..{hmax:.1f}; causeway {C0.round(1)} -> {C1.round(1)} ({L:.0f} m)")
for p in ((-3.9, 0.45), (-35, -19), (30, -5), (-50, 0), (-60, 0), (0, 40), (0, 30), (*C0,), (*(C0 + u * L / 2),), (*C1,), (80, -150), (150, -300)):
    print("  h(%.0f,%.0f) = %.1f" % (p[0], p[1], H(*p)))
