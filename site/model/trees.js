// Model-maker trees, built procedurally. Every geometry is unit height (0 at the base, 1 at the top),
// about unit width, with only position + normal, so model.js can instance them and sway them by height.
// Each type returns { crown, stem }: crown = foliage (flocked material), stem = wire/dowel (plain).
//   foam   flocked foam ball / oval / two-tier on a dowel           (the classic)
//   lichen spongy clump of lumpy blobs on a short twig               (reindeer-moss / lichen trees)
//   wire   twisted multi-strand wire armature + small flock clusters (hand-made armature trees)
//   pine   bottle-brush: stacked, drooping discs on a wire spine
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const clean = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k); return g; };
const merge = (list) => mergeGeometries(list.map(clean));
function rng(seed) { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t, h = (i, j, k) => hash3(xi + i, yi + j, zi + k);
  return L(L(L(h(0, 0, 0), h(1, 0, 0), u), L(h(0, 1, 0), h(1, 1, 0), u), v), L(L(h(0, 0, 1), h(1, 0, 1), u), L(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
// lumpy blob: icosphere pushed in/out by two octaves of noise (sponge / clump silhouette)
function blob(r, detail, seed, amp = 0.28) {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const d = v.clone().normalize();
    const n = 0.65 * vnoise(d.x * 2.2 + seed, d.y * 2.2, d.z * 2.2) + 0.35 * vnoise(d.x * 6 + seed, d.y * 6 + 3, d.z * 6);
    v.copy(d).multiplyScalar(r * (1 - amp * 0.5 + amp * n)); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}
// tube along points (wire, twig)
function tube(pts, r0, r1, seg = 6) {
  const curve = new THREE.CatmullRomCurve3(pts), n = Math.max(4, pts.length * 4);
  const g = new THREE.TubeGeometry(curve, n, 1, seg, false), p = g.attributes.position;
  // taper: TubeGeometry has constant radius 1 -> rescale ring by ring around the curve
  const frames = curve.computeFrenetFrames(n, false), c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, c); const r = r0 + (r1 - r0) * (i / n);
    for (let j = 0; j <= seg; j++) { const k = i * (seg + 1) + j; v.fromBufferAttribute(p, k).sub(c).multiplyScalar(r).add(c); p.setXYZ(k, v.x, v.y, v.z); }
  }
  g.computeVertexNormals(); return g;
}

export function foam(variant) {
  let crown;
  if (variant === 0) crown = new THREE.SphereGeometry(0.5, 28, 18).scale(1, 0.62, 1).translate(0, 0.66, 0);
  else if (variant === 1) crown = new THREE.SphereGeometry(0.42, 24, 16).scale(1, 0.95, 1).translate(0, 0.6, 0);
  else crown = merge([new THREE.SphereGeometry(0.42, 22, 14).scale(1, 0.6, 1).translate(0, 0.52, 0),
                      new THREE.SphereGeometry(0.3, 22, 14).scale(1, 0.6, 1).translate(0.04, 0.82, 0)]);
  return { crown: clean(crown), stem: clean(new THREE.CylinderGeometry(0.012, 0.016, 0.5, 6).translate(0, 0.25, 0)), stemKind: "dowel" };
}

export function lichen(seed) {
  const r = rng(seed * 7919 + 13), parts = [];
  const n = 9 + Math.floor(r() * 5);
  for (let i = 0; i < n; i++) {                          // clumps packed into an irregular dome
    const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * 0.32, y = 0.34 + r() * 0.4 - rad * 0.35;
    const s = 0.13 + r() * 0.1;
    parts.push(blob(s, 3, seed * 3 + i, 0.5).scale(1, 0.85, 1).translate(Math.cos(a) * rad, y, Math.sin(a) * rad));
  }
  parts.push(blob(0.2, 3, seed + 99, 0.45).translate(0, 0.78, 0));
  const twig = merge([0, 1, 2].map((k) => {
    const a = k * 2.1 + r();
    return tube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.01, 0.16, 0), new THREE.Vector3(Math.cos(a) * 0.1, 0.34, Math.sin(a) * 0.1)], 0.022, 0.01, 5);
  }));
  return { crown: merge(parts), stem: twig, stemKind: "twig" };
}

export function wire(seed) {
  const r = rng(seed * 104729 + 7), wires = [], clumps = [];
  const tips = [];
  function branch(from, dir, len, depth, strands) {
    const pts = [from.clone()];
    const ctrl = from.clone().addScaledVector(dir, len * 0.5).add(new THREE.Vector3((r() - .5) * .05, 0, (r() - .5) * .05));
    const end = from.clone().addScaledVector(dir, len);
    pts.push(ctrl, end);
    // strands twisted around the branch axis
    const S = strands, rad = 0.004 * strands;
    for (let s = 0; s < S; s++) {
      const sp = [], turns = 1.2 * len / 0.3;
      for (let i = 0; i <= 10; i++) {
        const t = i / 10, c = new THREE.CatmullRomCurve3(pts).getPointAt(t);
        const a = s / S * Math.PI * 2 + t * turns * Math.PI * 2;
        const side = new THREE.Vector3(1, 0, 0).cross(dir).normalize(), up = dir.clone().cross(side).normalize();
        sp.push(c.addScaledVector(side, Math.cos(a) * rad * (1 - 0.5 * t)).addScaledVector(up, Math.sin(a) * rad * (1 - 0.5 * t)));
      }
      wires.push(tube(sp, 0.0045, 0.0035, 4));
    }
    if (depth === 0 || strands <= 1) { tips.push(end); return; }
    const kids = 2 + (r() < 0.45 ? 1 : 0);
    let left = strands;
    for (let k = 0; k < kids; k++) {
      const share = k === kids - 1 ? left : Math.max(1, Math.round(strands / kids)); left -= share; if (share <= 0) continue;
      const a = k / kids * Math.PI * 2 + r() * 1.2, tilt = 0.45 + r() * 0.35;
      const nd = dir.clone().multiplyScalar(1 - tilt).add(new THREE.Vector3(Math.cos(a) * tilt, 0.15, Math.sin(a) * tilt)).normalize();
      branch(end, nd, len * (0.62 + r() * 0.15), depth - 1, share);
    }
  }
  branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3((r() - .5) * .1, 1, (r() - .5) * .1).normalize(), 0.36, 3, 8);
  // flock clusters on the tips (sparse: the armature should show through)
  for (const [i, t] of tips.entries()) clumps.push(blob(0.07 + r() * 0.05, 2, seed * 11 + i, 0.55).translate(t.x, t.y + 0.02, t.z));
  // normalise to unit height
  const g = merge(clumps), w = merge(wires);
  const bb = new THREE.Box3().setFromBufferAttribute(g.attributes.position).union(new THREE.Box3().setFromBufferAttribute(w.attributes.position));
  const sy = 1 / bb.max.y, sx = 1 / Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
  for (const geo of [g, w]) { geo.scale(sx, sy, sx); geo.computeVertexNormals(); }
  return { crown: g, stem: w, stemKind: "wire" };
}

export function pine(seed) {
  const r = rng(seed * 31337 + 5), discs = [];
  const tiers = 8 + Math.floor(r() * 3);
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y = 0.14 + t * 0.78, rad = 0.36 * (1 - t) + 0.05;
    // a drooping, slightly ragged skirt: a cone with a lumpy rim
    const c = new THREE.ConeGeometry(rad, 0.16 + 0.04 * (1 - t), 14, 1, true), p = c.attributes.position, v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); if (v.y < 0) { const a = Math.atan2(v.z, v.x); const f = 0.85 + 0.3 * vnoise(Math.cos(a) * 2 + seed + i, Math.sin(a) * 2, i); p.setXYZ(k, v.x * f, v.y - 0.03 * f, v.z * f); } }
    c.computeVertexNormals();
    discs.push(c.rotateY(r() * 6.28).translate((r() - .5) * 0.02, y, (r() - .5) * 0.02));
  }
  const spine = tube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(0, 0.98, 0)], 0.014, 0.004, 5);
  return { crown: merge(discs), stem: spine, stemKind: "wire", doubleSide: true };
}

// which trees get which type (deterministic per tree)
export function pickType(t, k) {
  if (t.kind === "pine") return ["pine", k % 3];
  const u = (Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1, a = Math.abs(u);
  if (a < 0.36) return ["lichen", k % 3];
  if (a < 0.62) return ["wire", k % 3];
  return ["foam", k % 3];
}
export const BUILD = { foam, lichen: (v) => lichen(v + 1), wire: (v) => wire(v + 1), pine: (v) => pine(v + 1) };
