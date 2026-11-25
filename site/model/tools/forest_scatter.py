"""Scatter extra forest trees inland (Eric: tall forest trees surrounding the landscape). Appends trees marked
"extra": true to assets/world.json (rerunnable: old extras are dropped first), then rebuild the cards so their
ground heights are baked:
  ~/.hermes/hermes-agent/venv/bin/python site/model/tools/forest_scatter.py
  SIMP=0.3 BOX=-590,590,-590,590 TILE=16 node site/model/tools/contours.mjs
Clusters (stands) on the hills behind and beside her building; none on the beach / ice-plant slope, the forecourt,
the building's open sweep (bare.json), the decor rocks or the tall rock, and not crowding existing trees.
"""
import json, math
from pathlib import Path
import numpy as np
A = Path(__file__).resolve().parent.parent / "assets"
W = json.loads((A / "world.json").read_text()); N = W["N"]
h = W["hmin"] + np.frombuffer((A / "height.bin").read_bytes(), dtype=np.uint16).reshape(N, N).astype(np.float32) / 65535 * (W["hmax"] - W["hmin"])
def H(x, z):
    i = int(round((x - W["x0"]) / (W["x1"] - W["x0"]) * (N - 1))); j = int(round((z - W["z_at_row0"]) / (W["z_at_rowN"] - W["z_at_row0"]) * (N - 1)))
    return float(h[min(max(j, 0), N - 1), min(max(i, 0), N - 1)])
bare = json.loads((A / "bare.json").read_text()).get("rects", []) if (A / "bare.json").exists() else []
trees = [t for t in W["trees"] if not t.get("extra")]
rng = np.random.default_rng(11)
BX, BZ = -3.9, 0.45
SEA = np.array([-0.45, 0.89]); SEA /= np.linalg.norm(SEA)
def ok(x, z, r):
    if abs(x) > 330 or abs(z) > 330: return False
    s = (x - BX) * SEA[0] + (z - BZ) * SEA[1]
    if s > 40: return False                                   # nothing seaward of the terrace front
    if H(x, z) < W["water_y"] + 7.0: return False              # off the beach and the rise
    if math.hypot((x - BX) / 40, (z - BZ) / 32) < 1: return False   # forecourt + room round the building
    if -40 < x < 2 and -20 < z < 24: return False             # tall rock
    if 20 < x < 40 and -15 < z < 15: return False             # decor rocks
    for rect in bare:
        x0, x1, z0, z1 = rect[:4]
        if x0 - 3 < x < x1 + 3 and z0 - 3 < z < z1 + 3: return False
    return all(math.hypot(x - t["x"], z - t["z"]) > 0.9 * (r + min(t["r"], 5.5)) for t in trees)   # some old trees carry huge r (crown clumps)
added = 0
centres = [(rng.uniform(-320, 320), rng.uniform(-320, 320)) for _ in range(220)]
for cx, cz in centres:
    n = rng.integers(3, 9)
    for _ in range(n * 3):
        if n <= 0: break
        x, z = cx + rng.normal(0, 14), cz + rng.normal(0, 14)
        r = float(rng.uniform(3.2, 5.0))
        if ok(x, z, r):
            trees.append({"x": round(x, 2), "y": round(H(x, z), 2), "z": round(z, 2), "h": round(float(rng.uniform(14, 26)), 1), "r": round(r, 2),
                          "kind": "pine" if rng.random() < 0.75 else "leafy", "extra": True}); added += 1; n -= 1
W["trees"] = trees
(A / "world.json").write_text(json.dumps(W))
print("added", added, "total", len(trees))
