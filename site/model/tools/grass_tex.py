"""Painted grass ground textures for the flat layout (Artlist Z-Image originals in 3d/artlist/grass_paint_{a,b}.png).
Makes each one tile (cross-fade over a half-tile shift), flattens its broad light/dark patches so the repeat doesn't
show (the page adds its own non-repeating colour drifts), writes site/model/assets/tex/grass_paint_{a,b}.jpg and a
contact sheet for review."""
import os
from PIL import Image, ImageFilter
import numpy as np
R = os.path.join(os.path.expanduser("~"), "projects", "scroll-video-sites")
S = os.path.join(R, "3d", "artlist"); A = os.path.join(R, "site", "model", "assets", "tex")
def wrap_blur(a, r):
    n = a.shape[0]; t = np.tile(a, (3, 3, 1)); im = Image.fromarray(np.clip(t, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))
    return np.asarray(im).astype(np.float32)[n:2 * n, n:2 * n]
def tileable(a):
    n = a.shape[0]; b = np.roll(a, (n // 2, n // 2), (0, 1)); x = np.abs(np.linspace(-1, 1, n))
    w = np.clip((np.maximum(x[:, None], x[None, :]) - 0.6) / 0.35, 0, 1)[..., None]; w = w * w * (3 - 2 * w)   # near the edges take the shifted copy (its middle)
    return a * (1 - w) + b * w
sheet = Image.new("RGB", (1024 * 2 + 8, 1024), "white")
for i, n in enumerate("ab"):
    src = Image.open(os.path.join(S, "grass_paint_" + n + ".png")).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    a = tileable(np.asarray(src).astype(np.float32)); lo = wrap_blur(a, 60); mean = a.mean((0, 1))
    out = a / np.maximum(lo, 1) * (0.65 * mean + 0.35 * lo)             # keep a third of the broad patches
    im = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)); im.save(os.path.join(A, "grass_paint_" + n + ".jpg"), quality=86)
    t2 = Image.new("RGB", (1024, 1024)); h = im.resize((512, 512))
    for x in (0, 512):
        for y in (0, 512): t2.paste(h, (x, y))
    sheet.paste(t2, (i * 1032, 0))
    print(n, os.path.getsize(os.path.join(A, "grass_paint_" + n + ".jpg")) // 1024, "KB", "mean linear", ((out / 255) ** 2.2).mean((0, 1)).round(3))
sheet.save(os.path.join(os.path.expanduser("~"), ".hermes", "cache", "scratch", "amy", "grass_sheet.jpg"), quality=88)
