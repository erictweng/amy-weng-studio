"""Backdrop plate for ?backdrop=1: Eric's reference photo with the lighthouse tower painted out against the sky
(row-wise fill from the sky on both sides; the part between the houses is hidden behind Amy's building).
MODE=probe prints tower edges and writes a crop; default writes site/model/assets/backdrop_headland.jpg."""
import os, sys
from PIL import Image, ImageFilter
import numpy as np
root = os.path.join(os.path.expanduser("~"), "projects", "scroll-video-sites")
src = os.path.join(root, "docs", "plans", "ref", "headland_" + "reference.png")
out = os.path.join(os.path.expanduser("~"), ".hermes", "cache", "scratch", "amy", "h3")
im = Image.open(src).convert("RGB"); a = np.asarray(im).astype(np.float32); H, W, _ = a.shape
if os.environ.get("MODE") == "probe":
    for y in range(140, 620, 30):
        row = a[y, 1150:1420]; lum = row.mean(1); base = np.median(lum); xs = np.where(np.abs(lum - base) > 14)[0]
        print(y, (int(xs.min()) + 1150, int(xs.max()) + 1150) if len(xs) else None, int(base))
    im.crop((1100, 100, 1500, 700)).save(os.path.join(out, "tower.jpg"), quality=92); sys.exit()
X0, X1, Y0, Y1 = (int(v) for v in os.environ.get("BOX", "1196,1372,120,522").split(","))
b = a.copy(); rng = np.random.default_rng(3)
for y in range(Y0, Y1):
    l = a[y, X0 - 14:X0 - 2].mean(0); r = a[y, X1 + 2:X1 + 14].mean(0); t = np.linspace(0, 1, X1 - X0)[:, None]; t = t * t * (3 - 2 * t)
    b[y, X0:X1] = l * (1 - t) + r * t
reg = Image.fromarray(np.clip(b, 0, 255).astype(np.uint8))
blur = reg.filter(ImageFilter.GaussianBlur(5)); m = Image.new("L", reg.size, 0); m.paste(255, (X0 - 6, Y0 - 6, X1 + 6, Y1)); m = m.filter(ImageFilter.GaussianBlur(4))
reg = Image.composite(blur, reg, m)                       # soften the fill's row streaks
arr = np.asarray(reg).astype(np.float32); arr[Y0:Y1, X0:X1] += rng.normal(0, 1.6, (Y1 - Y0, X1 - X0, 1)); reg = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
reg.crop((1000, 60, 1600, 720)).save(os.path.join(out, "tower_gone.jpg"), quality=92)
dst = os.path.join(root, "site", "model", "assets", "backdrop_headland.jpg")
reg.resize((2560, round(2560 * H / W)), Image.Resampling.LANCZOS).save(dst, quality=85); print(dst, os.path.getsize(dst) // 1024, "KB", W, H)
