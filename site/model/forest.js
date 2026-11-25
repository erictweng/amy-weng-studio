// Procedural forest trees for the Monterey coast (Eric: tall forest trees, similar style, different species; the old
// foam trees' base textures were poor). Each species is built once per variant from a few numbers: a tapered trunk,
// branches and crossed leaf cards along each branch, textured with alpha-cut foliage photos made with Artlist
// (assets/tex/leaf_*.png, bark_*.jpg). Geometry is in units of tree height (base y = 0, top y = 1), so the page
// plants it with one uniform scale = height in metres.
import * as THREE from "three";

export const SPECIES = {
  redwood: { trunkR: 0.022, crown: [0.38, 1.0], radius: 0.11, shape: "cone",  pitch: -0.25, droop: 0.15, branches: 46, leaf: 0.055, perBranch: 5, bark: "red",  leafTex: "redwood" },
  fir:     { trunkR: 0.018, crown: [0.1, 1.0],  radius: 0.2,  shape: "cone",  pitch: -0.12, droop: 0.2,  branches: 54, leaf: 0.06,  perBranch: 5, bark: "grey", leafTex: "fir" },
  pine:    { trunkR: 0.02,  crown: [0.45, 1.0], radius: 0.24, shape: "round", pitch: 0.35,  droop: 0.0,  branches: 30, leaf: 0.085, perBranch: 4, bark: "grey", leafTex: "pine", tufts: true },
  cypress: { trunkR: 0.03,  crown: [0.32, 0.92], radius: 0.34, shape: "flat", pitch: 0.12,  droop: 0.05, branches: 34, leaf: 0.09,  perBranch: 6, bark: "red",  leafTex: "cypress", pads: true },
  oak:     { trunkR: 0.035, crown: [0.3, 0.88], radius: 0.42, shape: "dome", pitch: 0.45,  droop: 0.1,  branches: 26, leaf: 0.1,   perBranch: 6, bark: "grey", leafTex: "oak", fork: true },
};

function rng(seed) { let s = (seed * 9301 + 49297) % 2147483647 || 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

// crown radius at height fraction u (0 = crown bottom, 1 = top), as a fraction of the max radius
function profile(shape, u) {
  if (shape === "cone") return Math.pow(1 - u, 0.9) * (0.6 + 0.4 * Math.min(1, u * 6));
  if (shape === "round") return Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.85)) ** 0.7;
  if (shape === "flat") return (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, u * 1.1)) ** 0.5) * (u > 0.8 ? 1 - (u - 0.8) * 2.5 : 1);
  return Math.sqrt(Math.max(0, 1 - (1 - u) ** 2 * 0.7 - (u > 0.6 ? (u - 0.6) ** 2 * 4 : 0)));   // dome
}

function tube(out, a, b, r0, r1, sides) {              // a tapered open cylinder from a to b
  const dir = new THREE.Vector3().subVectors(b, a), len = dir.length(); dir.normalize();
  const t1 = new THREE.Vector3(Math.abs(dir.y) < 0.9 ? 0 : 1, Math.abs(dir.y) < 0.9 ? 1 : 0, 0).cross(dir).normalize(), t2 = new THREE.Vector3().crossVectors(dir, t1);
  const base = out.pos.length / 3;
  for (let ring = 0; ring < 2; ring++) {
    const c = ring ? b : a, r = ring ? r1 : r0;
    for (let k = 0; k <= sides; k++) {
      const th = (k / sides) * Math.PI * 2, n = t1.clone().multiplyScalar(Math.cos(th)).addScaledVector(t2, Math.sin(th));
      out.pos.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r); out.nrm.push(n.x, n.y, n.z);
      out.uv.push(k / sides * 2, (ring ? len : 0) * 8 + a.y * 8);
    }
  }
  for (let k = 0; k < sides; k++) { const i = base + k, j = base + sides + 1 + k; out.idx.push(i, j, i + 1, i + 1, j, j + 1); }
}

function card(out, c, size, rnd, outward) {            // two crossed quads; normals bent outward (soft crown light)
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28));
  for (let k = 0; k < 2; k++) {
    const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(q), ay = new THREE.Vector3(0, k ? 1 : 0, k ? 0 : 1).applyQuaternion(q);
    const base = out.pos.length / 3, h = size / 2;
    for (const [sx, sy, u, v] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) {
      out.pos.push(c.x + (ax.x * sx + ay.x * sy) * h, c.y + (ax.y * sx + ay.y * sy) * h, c.z + (ax.z * sx + ay.z * sy) * h);
      out.nrm.push(outward.x, outward.y, outward.z); out.uv.push(u, v);
    }
    out.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function toGeo(o) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(o.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(o.nrm, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(o.uv, 2));
  g.setIndex(o.idx); g.computeBoundingSphere(); return g;
}

// one tree of a species (the seed changes the branch layout). Returns { wood, leaves } geometries.
export function buildTree(name, seed = 1, lod = 0) {
  // lod 1 (far trees): half the branches, bigger leaf cards, no inner fill: ~1/3 of the triangles, same silhouette
  const S0 = SPECIES[name], S = lod ? { ...S0, branches: Math.round(S0.branches * 0.5), perBranch: Math.max(2, Math.round(S0.perBranch * 0.6)), leaf: S0.leaf * 1.6 } : S0, rnd = rng(seed * 7 + name.length * 131);
  const wood = { pos: [], nrm: [], uv: [], idx: [] }, leaves = { pos: [], nrm: [], uv: [], idx: [] };
  const [c0, c1] = S.crown, R = S.radius * (0.9 + 0.2 * rnd());
  const lean = new THREE.Vector2((rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.05);
  const axis = (y) => new THREE.Vector3(lean.x * y * y, y, lean.y * y * y);
  const top = S.fork ? c0 + 0.08 : 0.98, segs = 6;
  for (let i = 0; i < segs; i++) {
    const y0 = (i / segs) * top, y1 = ((i + 1) / segs) * top, k = S.fork ? 0.4 : 0.95;
    tube(wood, axis(y0), axis(y1), S.trunkR * (1.25 - (y0 / top) * k) * (i === 0 ? 1.3 : 1), S.trunkR * (1.25 - (y1 / top) * k), 8);
  }
  if (S.fork) {                                          // the oak: three or four big limbs out of the fork
    const nL = 3 + Math.floor(rnd() * 2);
    for (let l = 0; l < nL; l++) {
      const az = (l / nL) * 6.28 + rnd() * 0.6, a = axis(top);
      tube(wood, a, a.clone().add(new THREE.Vector3(Math.cos(az) * R * 0.55, 0.32 + rnd() * 0.12, Math.sin(az) * R * 0.55)), S.trunkR * 0.75, S.trunkR * 0.3, 6);
    }
  }
  for (let i = 0; i < S.branches; i++) {
    const u = (i + rnd() * 0.8) / S.branches, y = c0 + (c1 - c0) * u, az = i * 2.39996 + rnd() * 0.5;
    const len = R * profile(S.shape, u) * (0.75 + 0.4 * rnd());
    if (len < 0.01) continue;
    const pitch = S.pitch + (rnd() - 0.5) * 0.3;
    const dir = new THREE.Vector3(Math.cos(az) * Math.cos(pitch), Math.sin(pitch), Math.sin(az) * Math.cos(pitch));
    const a = axis(Math.min(y, 0.97)), b = a.clone().addScaledVector(dir, len); b.y -= S.droop * len * len / R;
    tube(wood, a, b, S.trunkR * 0.32 * (1 - u * 0.5), S.trunkR * 0.06, 4);
    const n = S.perBranch + Math.floor(rnd() * 2);
    for (let k = 0; k < n; k++) {
      const f = 0.35 + 0.65 * (k + rnd() * 0.6) / n;
      const c = a.clone().lerp(b, f); c.x += (rnd() - 0.5) * S.leaf * 0.6; c.y += (rnd() - 0.5) * S.leaf * 0.5 + (S.pads ? S.leaf * 0.2 : 0); c.z += (rnd() - 0.5) * S.leaf * 0.6;
      const out = new THREE.Vector3(c.x, (c.y - (c0 + c1) / 2) * 0.6 + 0.35, c.z).normalize();
      card(leaves, c, S.leaf * (0.8 + 0.5 * rnd()) * (S.tufts && f > 0.8 ? 1.3 : 1), rnd, out);
      if (S.pads && rnd() < 0.6) card(leaves, c.clone().add(new THREE.Vector3(0, -S.leaf * 0.25, 0)), S.leaf * 1.1, rnd, out);
    }
  }
  const fill = lod ? 0 : Math.round(S.branches * 0.5);              // inner cards so the crown reads dense from afar
  for (let i = 0; i < fill; i++) {
    const u = rnd(), y = c0 + (c1 - c0) * u, r = R * profile(S.shape, u) * Math.sqrt(rnd()) * 0.75, az = rnd() * 6.28;
    card(leaves, axis(y).add(new THREE.Vector3(Math.cos(az) * r, 0, Math.sin(az) * r)), S.leaf * (0.9 + 0.5 * rnd()), rnd, new THREE.Vector3(Math.cos(az), 0.5, Math.sin(az)).normalize());
  }
  return { wood: toGeo(wood), leaves: toGeo(leaves) };
}
