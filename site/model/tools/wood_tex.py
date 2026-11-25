"""Painted-wood detail for the building (Poly Haven blue_painted_planks, CC0). Downloads the 2k originals into
3d/polyhaven/ (once), writes assets/tex/wood_d.jpg (grey paint/grain/plank-gap detail, mean 0.5: the page multiplies
its pastel colours by 2x this) and assets/tex/wood_n.jpg (GL normal map)."""
import json, os, urllib.request
from PIL import Image
import numpy as np
R = os.path.join(os.path.expanduser("~"), "projects", "scroll-video-sites")
S = os.path.join(R, "3d", "polyhaven"); A = os.path.join(R, "site", "model", "assets", "tex"); N = "blue_painted_planks"
def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "amy-portfolio/1.0"}), timeout=120).read()
src = {k: os.path.join(S, f"{N}_{k}_2k.jpg") for k in ("Diffuse", "nor_gl")}
if not all(os.path.exists(p) for p in src.values()):
    d = json.loads(get(f"https://api.polyhaven.com/files/{N}"))
    for k, p in src.items(): open(p, "wb").write(get(d[k]["2k"]["jpg"]["url"]))
g = np.asarray(Image.open(src["Diffuse"]).convert("L").resize((1024, 1024), Image.Resampling.LANCZOS)).astype(np.float32) / 255
g = g ** 2.2; g = g / g.mean() * 0.5
Image.fromarray(np.clip(g * 255, 0, 255).astype(np.uint8)).save(os.path.join(A, "wood_d.jpg"), quality=86)
Image.open(src["nor_gl"]).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS).save(os.path.join(A, "wood_n.jpg"), quality=86)
print("ok", [os.path.getsize(os.path.join(A, f)) // 1024 for f in ("wood_d.jpg", "wood_n.jpg")], "detail min/max", g.min().round(2), g.max().round(2), "p5/p95", np.percentile(g, [5, 95]).round(2))
