"""Plant the Monterey forest in natural groves (Eric: the trees looked planted, not grown: an even orchard on the
right, a crammed clump behind the building, all one height). Rewrites assets/world.json trees, then rebuild the cards
so their ground heights are baked:
  ~/.hermes/hermes-agent/venv/bin/python site/model/tools/forest_scatter.py
  SIMP=0.3 BOX=-590,590,-590,590 TILE=16 node site/model/tools/contours.mjs
A low-frequency grove field decides where woods stand (dense cores, thinning ragged edges, open meadows between, a
few lone trees); trees are taller in grove cores. Species come in patches from a second field: wind-shaped cypress
on the bluff toward the sea, oak woodland, pine, fir, and redwood groves (far inland). Each tree gets "sp" for the
page. Nothing on the beach / ice-plant rise, the forecourt terrace, the beach path, the granite crag, the building's
open sweep (assets/bare.json), or the decor rocks. Deterministic (seeded).
"""
import json, math, collections
from pathlib import Path
import numpy as np
A = Path(__file__).resolve().parent.parent / "assets"
W = json.loads((A / "world.json").read_text()); N = W["N"]
h = W["hmin"] + np.frombuffer((A / "height.bin").read_bytes(), dtype=np.uint16).reshape(N, N).astype(np.float32) / 65535 * (W["hmax"] - W["hmin"])
def H(x, z):
    i = int(round((x - W["x0"]) / (W["x1"] - W["x0"]) * (N - 1))); j = int(round((z - W["z_at_row0"]) / (W["z_at_rowN"] - W["z_at_row0"]) * (N - 1)))
    return float(h[min(max(j, 0), N - 1), min(max(i, 0), N - 1)])
BJ = json.loads((A / "bare.json").read_text())
rects, paths = BJ.get("rects", []), BJ.get("paths", [])
rng = np.random.default_rng(23)

def field(seed, cell):                       # smooth value noise in 0..1
    g = np.random.default_rng(seed).random((64, 64))
    def f(x, z):
        u, v = (x + 700) / cell, (z + 700) / cell; i, j = int(u), int(v); fu, fv = u - i, v - j
        fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
        a, b, c, d = g[j % 64, i % 64], g[j % 64, (i + 1) % 64], g[(j + 1) % 64, i % 64], g[(j + 1) % 64, (i + 1) % 64]
        return (a + (b - a) * fu) * (1 - fv) + (c + (d - c) * fu) * fv
    return f
F1, F2, F3, FS = field(1, 150), field(2, 60), field(3, 22), field(4, 110)
def grove(x, z):                             # + a backdrop bias: woods behind her building (screen-up = -z), open toward the sea
    s = (x + 3.9) * -0.451 + (z - 0.45) * 0.892
    # framing groves round the main view: back-left, far left, behind, front-right (centre x, z, radius m)
    anc = sum(0.3 * math.exp(-((x - ax) ** 2 + (z - az) ** 2) / (r * r)) for ax, az, r in ((-75, -65, 42), (-120, 5, 32), (15, -100, 40), (75, 65, 34)))
    return 0.55 * F1(x, z) + 0.3 * F2(x, z) + 0.15 * F3(x, z) + 0.12 * sst(-z, 25, 110) - 0.08 * sst(s, -20, 30) + anc
def sst(x, a, b):
    t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
GLO, GHI = float(__import__("os").environ.get("GLO", 0.62)), float(__import__("os").environ.get("GHI", 0.82))

BX, BZ = -3.9, 0.45
SEA = np.array([-0.45, 0.89]); SEA /= np.linalg.norm(SEA)
def segd(x, z, a, b):
    ux, uz = b[0] - a[0], b[1] - a[1]; t = min(1, max(0, ((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz)))
    return math.hypot(x - a[0] - ux * t, z - a[1] - uz * t)
LHJ = json.loads((A / "lighthouse.json").read_text()) if (A / "lighthouse.json").exists() else None
def inland(x, z):                             # lighthouse layout: (distance inland of the beach waterline, along-shore)
    s_ = (x - BX) * SEA[0] + (z - BZ) * SEA[1]; t_ = -(x - BX) * SEA[1] + (z - BZ) * SEA[0]
    return -LHJ["shore_in"] + 10 * math.sin(t_ / 110) + 4 * math.sin(t_ / 41 + 1.3) - s_, t_
def allowed(x, z):
    if LHJ:
        ic, ih = LHJ["island"]["c"], LHJ["island"]["h"]
        if ((abs(x - ic[0]) / ih[0]) ** 4 + (abs(z - ic[1]) / ih[1]) ** 4) ** 0.25 < 1.25: return False   # the island (fixed trees only)
        a, b = LHJ["causeway"]["a"], LHJ["causeway"]["b"]
        if segd(x, z, a, b) < 14: return False
        d_, t_ = inland(x, z)
        if d_ < 55: return False                                           # beach (40 m wide) + dune
        if d_ < 230 and abs(t_) < 200 and rng.random() > 0.06: return False   # the future town: only a few lone trees
    if abs(x) > 335 or abs(z) > 335: return False
    sd = BJ.get("sand")
    if sd and (x - sd[2]) * sd[0] + (z - sd[3]) * sd[1] > sd[4] - 7: return False   # nothing on the sand (Eric: building on sand)
    if (x - BX) * SEA[0] + (z - BZ) * SEA[1] > 40: return False          # nothing seaward of the bluff
    if H(x, z) < W["water_y"] + 7.0: return False                          # off the beach and the ice-plant rise
    for r in rects:
        if r[0] - 6 < x < r[1] + 6 and r[2] - 6 < z < r[3] + 6: return False   # terrace, crag, open sweep (+ room)
    for pts, hw in paths:
        if min(segd(x, z, pts[k], pts[k + 1]) for k in range(len(pts) - 1)) < hw + 4: return False
    if 20 < x < 40 and -18 < z < 9: return False                           # decor rocks
    return True

CELL = 4.0; grid = {}
def near_ok(x, z, sp):
    gi, gj = int(x // CELL), int(z // CELL)
    for a in range(gi - 3, gi + 4):
        for b in range(gj - 3, gj + 4):
            for (tx, tz, ts) in grid.get((a, b), ()):
                if math.hypot(x - tx, z - tz) < 0.5 * (sp + ts): return False
    return True
trees = []
for _ in range(60000):
    x, z = rng.uniform(-335, 335), rng.uniform(-335, 335)
    D = grove(x, z)
    core = sst(D, GLO, GHI)                                                # 0 = meadow .. 1 = deep wood
    p = 0.95 * core + (0.0025 * sst(F3(x + 300, z), 0.65, 0.8) * 8 if D < GLO else 0)   # a few lone trees, in loose pairs/threes
    if rng.random() > p or not allowed(x, z): continue
    spacing = 5.2 + 3.5 * (1 - core) + rng.uniform(-0.8, 0.8)               # dense cores, loose ragged edges
    if not near_ok(x, z, spacing): continue
    s = (x - BX) * SEA[0] + (z - BZ) * SEA[1]
    S = FS(x, z) + 0.12 * (rng.random() - 0.5)
    if (LHJ and inland(x, z)[0] < 60 and rng.random() < 0.6) or (not LHJ and s > -55 and rng.random() < 0.55): sp = "cypress"   # wind-shaped cypress by the shore
    elif S < 0.26: sp = "oak"
    elif S < 0.52: sp = "pine"
    elif S < 0.7 or s > -90: sp = "fir"
    else: sp = "redwood"
    hh = (9 + 14 * core) * rng.uniform(0.75, 1.2) * (0.8 if D < GLO else 1)   # tall in the cores, smaller at the edges
    trees.append({"x": round(x, 2), "y": round(H(x, z), 2), "z": round(z, 2), "h": round(hh, 1), "r": round(spacing / 2, 2),
                  "kind": "leafy" if sp == "oak" else "pine", "sp": sp})
    grid.setdefault((int(x // CELL), int(z // CELL)), []).append((x, z, spacing))
if LHJ:                                       # a few wind-shaped cypress on the island rim, clear of the building's sweep
    for x, z, hh in ((-44, -14, 11), (-40, 14, 9), (30, -22, 10), (-20, -27, 8)):
        trees.append({"x": x, "y": round(H(x, z), 2), "z": z, "h": hh, "r": 4, "kind": "pine", "sp": "cypress", "fixed": True})
W["trees"] = trees
(A / "world.json").write_text(json.dumps(W))
print("trees", len(trees), dict(collections.Counter(t["sp"] for t in trees)), "h", min(t["h"] for t in trees), max(t["h"] for t in trees))
