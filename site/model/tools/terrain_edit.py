"""Edit the model's terrain heightmap (assets/height.bin), then rebuild the cards with tools/contours.mjs.

  /usr/bin/python3 site/model/tools/terrain_edit.py remove-rock 22 -10      # x z of a point on the rock (metres)
  SIMP=0.3 BOX=-590,590,-590,590 TILE=16 node site/model/tools/contours.mjs

remove-rock: takes the raised lump under (x, z) (everything connected that stands more than 0.5 m above the
ground around it), grows it by ~2.5 m so its foot goes too, and fills that patch with a smooth surface pinned to
the ground just outside it (Laplace fill), so the ground continues flat as if the rock was never there. Trees whose
trunk stood on the removed patch are listed, and with --bare the patch is recorded in assets/bare.json (no grass mats there) (world.json) and, with --drop-trees, removed.
Eric (2026-11-24): the slanted rock right of her building goes, to leave room for the building to open up.
The film's Blender scene (3d/hero_film.blend) still has the rock; this edits only the model page's terrain.
"""
import array, json, math, sys
from pathlib import Path

A = Path(__file__).resolve().parent.parent / "assets"
W = json.loads((A / "world.json").read_text())
N = W["N"]
raw = array.array("H"); raw.frombytes((A / "height.bin").read_bytes())
dx = (W["x1"] - W["x0"]) / (N - 1); dz = (W["z_at_rowN"] - W["z_at_row0"]) / (N - 1)
lo, hi = W["hmin"], W["hmax"]
Hm = lambda i, j: lo + raw[j * N + i] / 65535 * (hi - lo)
ij = lambda x, z: (round((x - W["x0"]) / dx), round((z - W["z_at_row0"]) / dz))
xz = lambda i, j: (W["x0"] + i * dx, W["z_at_row0"] + j * dz)


def remove_rock(x, z, drop_trees=False, bare=False, grow_m=2.5, window_m=90):
    si, sj = ij(x, z)
    r = int(window_m / abs(dx))
    i0, i1, j0, j1 = max(0, si - r), min(N - 1, si + r), max(0, sj - r), min(N - 1, sj + r)
    def flood(up):
        rock, st = {(si, sj)}, [(si, sj)]
        while st:
            a, b = st.pop()
            for na, nb in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
                if i0 <= na <= i1 and j0 <= nb <= j1 and (na, nb) not in rock and Hm(na, nb) > up:
                    rock.add((na, nb)); st.append((na, nb))
        return rock
    def ring_median(cells, r0=3, r1=6):           # the ground just outside a set of cells
        a0, b0 = min(a for a, _ in cells) - r1, min(b for _, b in cells) - r1
        out = [Hm(a, b) for a in range(a0, max(a for a, _ in cells) + r1 + 1) for b in range(b0, max(b for _, b in cells) + r1 + 1)
               if (a, b) not in cells and min(abs(a - c) + abs(b - d) for c, d in list(cells)[::7]) in range(r0, r1 + 1)]
        out.sort(); return out[len(out) // 2]
    # lower the cut-off from the rock's top until the lump would spill into the surrounding ground (it suddenly grows
    # past 2500 m2 or reaches the window edge): the last level before that is the rock's foot
    rock, t = None, Hm(si, sj) - 0.25
    while t > lo:
        c = flood(t)
        if len(c) * abs(dx * dz) > 2500 or any(a in (i0, i1) or b in (j0, j1) for a, b in c): break
        rock, t = c, t - 0.25
    if rock is None: sys.exit("couldn't separate the rock from the ground around it")
    ground = ring_median(rock)
    if any(a in (i0, i1) or b in (j0, j1) for a, b in rock): sys.exit("that lump runs out of the window: a hillside, not a rock")
    g = max(1, round(grow_m / abs(dx)))
    mask = set()
    for a, b in rock:
        for u in range(-g, g + 1):
            for v in range(-g, g + 1):
                if u * u + v * v <= g * g: mask.add((a + u, b + v))
    # Laplace fill: the masked cells relax towards the average of their neighbours; cells outside stay put
    val = {c: ground for c in mask}
    get = lambda a, b: val[(a, b)] if (a, b) in val else Hm(a, b)
    for _ in range(600):
        md = 0
        for c in mask:
            a, b = c
            nv = (get(a + 1, b) + get(a - 1, b) + get(a, b + 1) + get(a, b - 1)) / 4
            md = max(md, abs(nv - val[c])); val[c] = nv
        if md < 1e-4: break
    for (a, b), v in val.items():
        raw[b * N + a] = max(0, min(65535, round((v - lo) / (hi - lo) * 65535)))
    (A / "height.bin").write_bytes(raw.tobytes())
    xs = [xz(a, b)[0] for a, b in rock]; zs = [xz(a, b)[1] for a, b in rock]
    print(f"removed rock: {len(rock) * abs(dx * dz):.0f} m2 (x {min(xs):.1f}..{max(xs):.1f}, z {min(zs):.1f}..{max(zs):.1f}), "
          f"patch {len(mask) * abs(dx * dz):.0f} m2 filled to the ground around it (~{ground:.2f} m)")
    # --bare: keep the cleared patch bare, no grass mats there (contours.mjs reads assets/bare.json)
    if bare:
        mx = [xz(a, b)[0] for a, b in mask]; mz = [xz(a, b)[1] for a, b in mask]
        bf = A / "bare.json"; bare = json.loads(bf.read_text()) if bf.exists() else {"rects": []}
        bare["rects"].append([round(min(mx), 1), round(max(mx), 1), round(min(mz), 1), round(max(mz), 1), 3])
        bf.write_text(json.dumps(bare, indent=1) + "\n")
        print(f"  bare (no grass): x {min(mx):.1f}..{max(mx):.1f}, z {min(mz):.1f}..{max(mz):.1f}")
    on = [t for t in W["trees"] if ij(t["x"], t["z"]) in mask]
    for t in on: print(f"  tree on the patch: {t.get('kind')} at ({t['x']:.1f}, {t['z']:.1f}) h {t.get('h', 0):.1f}")
    if drop_trees and on:
        W["trees"] = [t for t in W["trees"] if t not in on]
        (A / "world.json").write_text(json.dumps(W, separators=(",", ":")))
        print(f"  dropped {len(on)} tree(s) from world.json")


if __name__ == "__main__":
    cmd, *rest = sys.argv[1:]
    if cmd == "remove-rock":
        remove_rock(float(rest[0]), float(rest[1]), drop_trees="--drop-trees" in rest, bare="--bare" in rest)
    else:
        sys.exit(__doc__)
