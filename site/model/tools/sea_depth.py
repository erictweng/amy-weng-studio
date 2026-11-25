"""Bake assets/sea_depth.png for the ocean shader (Eric: waves, shore foam, shallow colour).
R = depth below the water line, (water_y - h + 2) / 14 -> 0..1 (so -2 m land .. 12 m deep), over SEA_BOX.
  ~/.hermes/hermes-agent/venv/bin/python site/model/tools/sea_depth.py   (after terrain_beach.py)
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
A = Path(__file__).resolve().parent.parent / "assets"
W = json.loads((A / "world.json").read_text()); N = W["N"]
h = W["hmin"] + np.frombuffer((A / "height.bin").read_bytes(), dtype=np.uint16).reshape(N, N).astype(np.float32) / 65535 * (W["hmax"] - W["hmin"])
X0, X1, Z0, Z1, R = -400., 400., -400., 400., 512           # SEA_BOX (metres), resolution
xs = np.linspace(X0, X1, R); zs = np.linspace(Z0, Z1, R)       # image row 0 = Z0
ii = np.clip(np.round((xs - W["x0"]) / (W["x1"] - W["x0"]) * (N - 1)).astype(int), 0, N - 1)
jj = np.clip(np.round((zs - W["z_at_row0"]) / (W["z_at_rowN"] - W["z_at_row0"]) * (N - 1)).astype(int), 0, N - 1)
H = h[np.ix_(jj, ii)]
d = np.clip((W["water_y"] - H + 2) / 14, 0, 1)
img = Image.fromarray((d * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
img.save(A / "sea_depth.png", optimize=True)
print("sea_depth.png", R, "px over", (X0, X1, Z0, Z1), "shallow(<2m) px:", int(((W["water_y"] - H) > 0).sum() - ((W["water_y"] - H) > 2).sum()))
