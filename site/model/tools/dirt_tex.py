"""Flatten the dirt texture's broad light/dark patches so it tiles without a visible repeat (the page adds its own
non-repeating drifts). Reads the Poly Haven originals in 3d/polyhaven/, writes assets/tex/dirt*.jpg."""
import os
from PIL import Image, ImageFilter
import numpy as np
S = os.path.join(os.path.expanduser("~"), "projects", "scroll-video-sites", "3d", "polyhaven")
A = os.path.join(os.path.expanduser("~"), "projects", "scroll-video-sites", "site", "model", "assets", "tex")
def wrap_blur(a, r):
    n = a.shape[0]; t = np.tile(a, (3, 3, 1)); im = Image.fromarray(np.clip(t, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))
    return np.asarray(im).astype(np.float32)[n:2 * n, n:2 * n]
d = np.asarray(Image.open(os.path.join(S, "dry_ground_rocks_diff_2k.jpg")).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)).astype(np.float32)
lo = wrap_blur(d, 40); mean = d.mean((0, 1))
out = d / np.maximum(lo, 1) * mean
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(os.path.join(A, "dirt.jpg"), quality=84)
n = np.asarray(Image.open(os.path.join(S, "dry_ground_rocks_nor_gl_2k.jpg")).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)).astype(np.float32)
nl = wrap_blur(n, 40); n2 = n.copy(); n2[..., :2] = n[..., :2] - nl[..., :2] + 127.5
Image.fromarray(np.clip(n2, 0, 255).astype(np.uint8)).save(os.path.join(A, "dirt_n.jpg"), quality=86)
print("ok", [os.path.getsize(os.path.join(A, f)) // 1024 for f in ("dirt.jpg", "dirt_n.jpg")], (out / 255).mean((0, 1)).round(3))
