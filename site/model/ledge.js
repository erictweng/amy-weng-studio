// Layered ledge rock for the headland (Eric's photo: flat, stacked, tilted grey slabs forming one shelf; the Artlist
// ledges came out rounded, brown and banded). Each "slab" is a stack of thin angular plates: an irregular polygon with
// a few straight joint cuts, every plate a little smaller than the one below and pushed to one side, so one face is a
// stepped stair and the other a small cliff. Flat-shaded (non-indexed). Vertex colour: a tone per plate, darker in
// the seams under each plate. Normalised to a 1 x 1 x 1 box with its foot at y = 0; the page scales it (w, h, d).
// type 0 wide slab (4 plates), 1 block (6), 2 tall stack (9, near-vertical sides), 3 low flat ledge (2).
import * as THREE from "three";

export function slabGeo(seed, type = 0) {
  let st = seed * 7919 + 131; const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 5; i++) r();
  const nPl = [4, 6, 9, 2][type], NV = 12, pos = [], col = [];
  const cuts = [0, 1, 2, 3].map(() => { const a = r() * 6.283; return [Math.cos(a), Math.sin(a), 0.55 + 0.35 * r()]; });
  const base = [];
  for (let i = 0; i < NV; i++) {
    const a = (i + 0.7 * (r() - 0.5)) / NV * 6.283; let x = Math.cos(a), z = Math.sin(a);
    const k = (0.84 + 0.2 * r()) / Math.pow(Math.abs(x) ** 4 + Math.abs(z) ** 4, 0.25); x *= k; z *= k * 0.74;
    for (const [cx, cz, cd] of cuts) { const d = x * cx + z * cz; if (d > cd) { x -= cx * (d - cd); z -= cz * (d - cd); } }   // straight joint faces
    base.push([x, z]);
  }
  const tri = (a, b, c, out, ca, cb, cc) => {                      // keep the face pointing along `out`
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * out[0] + ny * out[1] + nz * out[2] < 0) { pos.push(...a, ...c, ...b); col.push(ca, ca, ca * 0.98, cc, cc, cc * 0.98, cb, cb, cb * 0.98); }
    else { pos.push(...a, ...b, ...c); col.push(ca, ca, ca * 0.98, cb, cb, cb * 0.98, cc, cc, cc * 0.98); }
  };
  const dir = r() * 6.283, dx = Math.cos(dir), dz = Math.sin(dir);
  let y = 0, sc = 1, ox = 0, oz = 0;
  for (let p = 0; p < nPl; p++) {
    const t = 0.45 + 1.5 * r() * r(), shade = 0.8 + 0.28 * r();
    const ring = base.map(([x, z]) => [x * (1 + 0.1 * (r() - 0.5)) * sc + ox, z * (1 + 0.1 * (r() - 0.5)) * sc + oz]);
    const tilt = (r() - 0.5) * 0.16, yb = p === 0 ? -0.4 : y - 0.25;
    const top = ring.map(([x, z]) => y + t * (1 + 0.1 * (r() - 0.5)) + tilt * (x * dx + z * dz));
    const cx = ring.reduce((s, q) => s + q[0], 0) / NV, cz = ring.reduce((s, q) => s + q[1], 0) / NV, cy = top.reduce((s, q) => s + q, 0) / NV + 0.04 * t * (r() - 0.5);
    for (let i = 0; i < NV; i++) {
      const j = (i + 1) % NV, a = ring[i], b = ring[j];
      tri([cx, cy, cz], [a[0], top[i], a[1]], [b[0], top[j], b[1]], [0, 1, 0], shade, shade * 0.97, shade * 0.97);
      const ins = type === 2 ? 0.99 : 0.95, out = [(a[0] + b[0]) / 2 - cx, 0, (a[1] + b[1]) / 2 - cz];
      const ab = [cx + (a[0] - cx) * ins, yb, cz + (a[1] - cz) * ins], bb = [cx + (b[0] - cx) * ins, yb, cz + (b[1] - cz) * ins];   // a slight undercut
      const sT = shade * 0.92, sB = shade * 0.62;
      tri([a[0], top[i], a[1]], ab, bb, out, sT, sB, sB); tri([a[0], top[i], a[1]], bb, [b[0], top[j], b[1]], out, sT, sB, sT);
    }
    y += t * 0.94;
    const s2 = sc * (type === 2 ? 0.86 + 0.1 * r() : type === 3 ? 0.6 + 0.2 * r() : 0.7 + 0.22 * r());
    const push = (sc - s2) * (0.5 + 0.45 * r()); ox += dx * push; oz += dz * push * 0.74; sc = s2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(col), 3));
  g.computeBoundingBox(); const b = g.boundingBox, sz = b.getSize(new THREE.Vector3());
  g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); g.scale(1 / sz.x, 1 / sz.y, 1 / sz.z);
  g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
