// Granite crags for the Monterey coast (Eric: the tall rock beside her building looked like a box, a stack of 0.75 m
// terrain cards with flat sides and square corners). Each crag is a welded, smooth-shaded mesh: a boxy superellipsoid
// (granite weathers into rounded blocks), a few flat joint faces cut through it, and layered noise for the knobs and
// cracks. Normalised to a 1 x 1 x 1 box with its foot at y = 0, so the page scales it to width / height / depth (m).
// Vertex colour carries a crevice darkening (low spots darker) that the granite photo texture is multiplied by.
import * as THREE from "three";

function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz), L = (a, b, t) => a + (b - a) * t;
  const c = (a, b, d) => hash3(ix + a, iy + b, iz + d);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
function fbm(x, y, z, oct = 4) { let a = 0, s = 0.5, f = 1; for (let i = 0; i < oct; i++) { a += s * vnoise(x * f, y * f, z * f); f *= 2.03; s *= 0.5; } return a; }

export function cragGeo(seed, { detail = 18, boxy = 0.62, rough = 1 } = {}) {
  let st = seed * 7919 + 13; const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
  const g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position, o = [r() * 50, r() * 50, r() * 50];
  // joint faces: granite splits along a few planes, leaving flat facets and square-ish shoulders
  const cuts = [0, 1, 2, 3, 4, 5, 6].map((k) => [new THREE.Vector3(r() - 0.5, (r() - 0.35) * (k < 2 ? 0.4 : 1.2), r() - 0.5).normalize(), 0.5 + 0.35 * r(), 0.55 + 0.4 * r()]);
  const key = new Map(), verts = [], index = [], dent = [], v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i); const k = v.x.toFixed(4) + "," + v.y.toFixed(4) + "," + v.z.toFixed(4);
    if (!key.has(k)) {
      const b = new THREE.Vector3(Math.sign(v.x) * Math.abs(v.x) ** boxy, Math.sign(v.y) * Math.abs(v.y) ** boxy, Math.sign(v.z) * Math.abs(v.z) ** boxy);
      let f = 1;
      for (const [d, at, a] of cuts) f -= a * Math.max(0, b.clone().normalize().dot(d) * b.length() - at) * 0.9;
      const n1 = fbm(b.x * 1.6 + o[0], b.y * 1.6 + o[1], b.z * 1.6 + o[2]), n2 = fbm(b.x * 5 + o[1], b.y * 5 + o[2], b.z * 5 + o[0], 3);
      const crack = Math.abs(vnoise(b.x * 3.2 + o[2], b.y * 7 + o[0], b.z * 3.2 + o[1]) - 0.5);   // thin seams, stretched sideways
      const d = (n1 - 0.5) * 0.22 * rough + (n2 - 0.5) * 0.07 * rough - Math.max(0, 0.035 - crack) * 1.0 * rough;
      f = Math.max(0.35, f + d);
      const w = b.multiplyScalar(f); w.y = Math.max(w.y, -0.55);                      // flat foot, bedded in the ground
      key.set(k, verts.length); verts.push(w); dent.push(d);
    }
    index.push(key.get(k));
  }
  const bb = new THREE.Box3().setFromPoints(verts), sz = bb.getSize(new THREE.Vector3());
  const pos = new Float32Array(verts.length * 3), col = new Float32Array(verts.length * 3);
  verts.forEach((p, i) => {
    pos.set([(p.x - (bb.min.x + bb.max.x) / 2) / sz.x, (p.y - bb.min.y) / sz.y, (p.z - (bb.min.z + bb.max.z) / 2) / sz.z], i * 3);
    const c = THREE.MathUtils.clamp(0.82 + dent[i] * 2.2, 0.55, 1.08); col.set([c, c, c * 0.98], i * 3);
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3)); out.setAttribute("color", new THREE.BufferAttribute(col, 3));
  out.setIndex(index); out.computeVertexNormals(); out.computeBoundingSphere();
  return out;
}
