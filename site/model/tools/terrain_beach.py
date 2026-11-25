"""Monterey beach terrain (Eric, 2026-11-24): replaces the plinth landscape in assets/height.bin.

  /usr/bin/python3 site/model/tools/terrain_beach.py [--from assets/height_plinth.bin]
  SIMP=0.3 BOX=-590,590,-590,590 TILE=16 node site/model/tools/contours.mjs

- The raised plinth (8 m cliff block the building stood on) goes. The tall rock beside the building (x -35..-5,
  z -15..20) is kept exactly as it was, standing on the new ground.
- Sea on the old lake side (front-left of the hub view: -x, +z). Shore ~SHORE m from the building, gently curved like a cove.
- Seaward of the shore: sandy seabed sloping down under the water. Beach: SAND m of nearly flat sand rising to a
  low berm. Inland of the beach the ground rises exponentially (slow at first, steeper towards the building), then
  eases into hills behind the building. The building keeps its old ground height (-0.1 m) on a graded lot, so the
  building, its rig, the camera framings and the rocks don't move.
- Trees that would stand on the sand or in the sea are dropped from world.json (backup kept).
"""
import json, math, sys
from pathlib import Path
import numpy as np

A = Path(__file__).resolve().parent.parent / "assets"
SRC = A / (sys.argv[sys.argv.index("--from") + 1].split("/")[-1] if "--from" in sys.argv else "height_plinth.bin")
W = json.loads((A / "world.json").read_text()); N = W["N"]
if not SRC.exists(): SRC.write_bytes((A / "height.bin").read_bytes()); print("backup ->", SRC.name)
WB = A / "world_plinth.json"
if not WB.exists(): WB.write_text((A / "world.json").read_text()); print("backup -> world_plinth.json")
W = json.loads(WB.read_text())
lo, hi = W["hmin"], W["hmax"]
old = lo + np.frombuffer(SRC.read_bytes(), dtype=np.uint16).reshape(N, N).astype(np.float64) / 65535 * (hi - lo)
xs = np.linspace(W["x0"], W["x1"], N); zs = np.linspace(W["z_at_row0"], W["z_at_rowN"], N)
X, Z = np.meshgrid(xs, zs)

WATER = W["water_y"]           # -9
PAD = -0.1                     # the building's ground (old plinth top), unchanged
BX, BZ = -3.9, 0.45            # building centre
SEA = np.array([-0.45, 0.89]); SEA /= np.linalg.norm(SEA)     # towards the sea (old lake side)
SHORE, SAND = 62.0, 16.0       # building -> waterline; width of the flat sand

s = (X - BX) * SEA[0] + (Z - BZ) * SEA[1]                     # seaward distance from the building
t = -(X - BX) * SEA[1] + (Z - BZ) * SEA[0]                    # along the shore
shore = SHORE + 9 * np.sin(t / 95) + 4 * np.sin(t / 37 + 1.3)  # a soft cove line
d = shore - s                                                  # inland distance from the waterline (<0 = sea)

def noise(px, pz, f, seed):    # smooth value noise
    rng = np.random.default_rng(seed); g = rng.random((64, 64))
    u, v = (px * f) % 63, (pz * f) % 63
    i, j = np.floor(u).astype(int), np.floor(v).astype(int); fu, fv = u - i, v - j
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    a, b, c, e = g[i, j], g[i + 1, j], g[i, j + 1], g[i + 1, j + 1]
    return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + e * fu) * fv

# 1) beach + exponential rise. At the building (d = SHORE) the curve meets PAD.
BERM = WATER + 1.1
# the rise ends at the front of a coastal terrace (D_LOT); the building stands back on the terrace, the hills
# start behind it (D_BACK)
D_LOT, D_BACK = SHORE - 26, SHORE + 34
L = 14.0
u_b = (D_LOT - SAND) / L
Aexp = (PAD - BERM) / (math.exp(u_b) - 1)
slope_b = Aexp / L * math.exp(u_b)
M = 75.0; S = 26.0                                              # hills behind: start flat, ~26 m up
dd = d.copy()
h = np.empty_like(d)
sea = dd < 0
h[sea] = WATER - 0.4 - 6 * (1 - np.exp(dd[sea] / 40))          # seabed: shelves down under the water
beach = (dd >= 0) & (dd < SAND)
h[beach] = WATER - 0.4 + (BERM - WATER + 0.4) * (dd[beach] / SAND) ** 0.7
up = (dd >= SAND) & (dd < D_LOT)
h[up] = BERM + Aexp * (np.exp((dd[up] - SAND) / L) - 1)
h[(dd >= D_LOT) & (dd < D_BACK)] = PAD
back = dd >= D_BACK
h[back] = PAD + S * (1 - np.exp(-((dd[back] - D_BACK) / M) ** 2))
# rolling ground inland (dunes near the beach, softer hills behind), none on the sand
roll = (noise(X, Z, 1 / 55, 3) - .5) * 2 + (noise(X, Z, 1 / 19, 7) - .5) * .8
h += roll * np.clip((dd - SAND) / 25, 0, 1) * (0.8 + 3.0 * np.clip((dd - D_BACK) / 120, 0, 1)) * (1 - np.clip(np.minimum(dd - D_LOT + 6, D_BACK + 6 - dd) / 6, 0, 1))

# 2) the building's graded lot: flat at PAD over the building, its open sweep, the rocks and the bench
def box(x0, x1, z0, z1, fe):
    ax = np.clip(np.minimum(X - x0, x1 - X) / fe, 0, 1); az = np.clip(np.minimum(Z - z0, z1 - Z) / fe, 0, 1)
    k = np.minimum(ax, az); return k * k * (3 - 2 * k)
# (the terrace itself is the building's flat lot: no extra grading needed)

# 3) keep the tall rock next to the building, standing on the new ground
win = (X > -38) & (X < -4) & (Z > -18) & (Z < 22) & (old > PAD + 0.4)
h[win] = np.maximum(h[win], PAD + (old[win] - PAD))

hmin, hmax = float(h.min()), float(h.max())
q = np.round((h - hmin) / (hmax - hmin) * 65535).astype(np.uint16)
(A / "height.bin").write_bytes(q.tobytes())

# trees: drop those on the sand / in the sea (and inside the lot, where the old plinth had none anyway)
def H(x, z):
    i = int(round((x - W["x0"]) / (W["x1"] - W["x0"]) * (N - 1))); j = int(round((z - W["z_at_row0"]) / (W["z_at_rowN"] - W["z_at_row0"]) * (N - 1)))
    return h[j, i], d[j, i]
keep = [tr for tr in W["trees"] if H(tr["x"], tr["z"])[1] > SAND + 6]
Wn = dict(W, hmin=hmin, hmax=hmax, trees=keep)
(A / "world.json").write_text(json.dumps(Wn))
print(f"height {hmin:.1f}..{hmax:.1f} m; trees {len(W['trees'])} -> {len(keep)}; exp A={Aexp:.2f} L={L} slope at terrace edge {slope_b:.2f}; hills +{S:.1f} m")
for z in (100, 80, 72, 60, 40, 24, 0, -30, -60, -120, -250):
    print(f"  x=0 z={z:5d}: {H(0, z)[0]:6.1f} m (inland {H(0, z)[1]:.0f} m)")
