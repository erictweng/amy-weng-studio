// Contour-model terrain: heightmap -> stacked "cardboard" layers (flat tops + vertical cut edges).
//   SIMP=0.3 BOX=-590,590,-590,590 node site/model/tools/contours.mjs [step_m=0.75]   (the settings of the shipped file)
// In:  assets/height.bin + assets/world.json (3d/scripts/export_model_world.py)
// Out: assets/contours2.bin (TILE > 0, what the page loads; see C2 below), or with TILE=0 the old
//      assets/contours.bin  = header JSON (length-prefixed) + Float32/Uint32 buffers:
//      tops:  position (x,y,z) + index    one flat polygon set per layer, at the layer's top height
//      walls: position + normal + index   the layer's cut edge, from its top down by one step
// Marching squares per level (linear interpolation on grid edges, saddles split by the cell mean),
// segments chained into loops through shared grid-edge ids, loops simplified (RDP), classified as
// outlines/holes by which side the land is on, and triangulated with three.js' earcut.
import fs from "node:fs";
import path from "node:path";
import { ShapeUtils, Vector2 } from "../../live/vendor/three.module.min.js";

const DIR = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "assets");
const STEP = +(process.argv[2] || 0.75), SIMPLIFY = +(process.env.SIMP || 0.12), MIN_AREA = 2.0;
const W = JSON.parse(fs.readFileSync(path.join(DIR, "world.json")));
const N = W.N, raw = new Uint16Array(fs.readFileSync(path.join(DIR, "height.bin")).buffer.slice(0));
const G = N + 2;                                      // padded grid: a ring of "sea floor" closes every loop
const LOW = W.hmin - 50;
const h = new Float32Array(G * G).fill(LOW);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++)
  h[(j + 1) * G + (i + 1)] = W.hmin + raw[j * N + i] / 65535 * (W.hmax - W.hmin);
// the model's board: everything outside BOX is cut away, so the cards end in a clean section at the edge
const BOX = (process.env.BOX || "-110,150,-200,110").split(",").map(Number);   // x0, x1, z0, z1 (metres)
const inBox = (x, z) => x >= BOX[0] && x <= BOX[1] && z >= BOX[2] && z <= BOX[3];
const dx = (W.x1 - W.x0) / (N - 1), dz = (W.z_at_rowN - W.z_at_row0) / (N - 1);
const X = (i) => W.x0 + (i - 1) * dx, Z = (j) => W.z_at_row0 + (j - 1) * dz;
for (let j = 1; j <= N; j++) for (let i = 1; i <= N; i++) if (!inBox(X(i), Z(j))) h[j * G + i] = LOW;
const H = (i, j) => h[j * G + i];
function sampleH(x, z) {                              // bilinear, world metres
  const fi = (x - W.x0) / dx + 1, fj = (z - W.z_at_row0) / dz + 1;
  const i = Math.max(0, Math.min(G - 2, Math.floor(fi))), j = Math.max(0, Math.min(G - 2, Math.floor(fj)));
  const u = fi - i, v = fj - j;
  return (H(i, j) * (1 - u) + H(i + 1, j) * u) * (1 - v) + (H(i, j + 1) * (1 - u) + H(i + 1, j + 1) * u) * v;
}

// edge ids: horizontal edge (i,j)-(i+1,j) = 2*(j*G+i); vertical edge (i,j)-(i,j+1) = 2*(j*G+i)+1
const eH = (i, j) => 2 * (j * G + i), eV = (i, j) => 2 * (j * G + i) + 1;
function edgePoint(e, L) {
  const k = e >> 1, i = k % G, j = (k / G) | 0;
  const a = H(i, j), b = (e & 1) ? H(i, j + 1) : H(i + 1, j);
  const t = Math.min(1, Math.max(0, (L - a) / (b - a)));
  // an edge that crosses the board's border: put the cut exactly on the border (a straight section)
  if (e & 1) { const za = Z(j), zb = Z(j + 1); if (inBox(X(i), za) !== inBox(X(i), zb)) { const zc = [BOX[2], BOX[3]].find((v) => (v - za) * (v - zb) <= 0); if (zc !== undefined) return [X(i), zc]; } }
  else { const xa = X(i), xb = X(i + 1); if (inBox(xa, Z(j)) !== inBox(xb, Z(j))) { const xc = [BOX[0], BOX[1]].find((v) => (v - xa) * (v - xb) <= 0); if (xc !== undefined) return [xc, Z(j)]; } }
  return (e & 1) ? [X(i), Z(j) + t * dz] : [X(i) + t * dx, Z(j)];
}

// bucket cells by the levels they cross
const lvl0 = Math.floor(W.hmin / STEP) * STEP;
const nLev = Math.ceil((W.hmax - lvl0) / STEP);
const levelOf = (v) => Math.floor((v - lvl0) / STEP);   // level k = lvl0 + (k+1)*STEP .. contour at lvl0 + k*STEP
const crossing = Array.from({ length: nLev + 1 }, () => []);
for (let j = 0; j < G - 1; j++) for (let i = 0; i < G - 1; i++) {
  const a = H(i, j), b = H(i + 1, j), c = H(i + 1, j + 1), d = H(i, j + 1);
  const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
  for (let k = Math.max(1, Math.ceil((lo - lvl0) / STEP)); lvl0 + k * STEP <= hi && k <= nLev; k++)
    if (lvl0 + k * STEP > lo) crossing[k].push(j * G + i);
}

const next = new Map();
const tops = { pos: [], idx: [], key: [] }, walls = { pos: [], nrm: [], idx: [], key: [] };
// build animation key per card: [level index k, distance from the building (0 if the card runs under it)]
const BLD = (process.env.BLD || "-3.87,0.45").split(",").map(Number);
let kMaxUsed = 0;
const loopKey = (l, k) => { const d = inPoly(BLD[0], BLD[1], l.raw) ? 0 : Math.min(...l.raw.map((p) => Math.hypot(p[0] - BLD[0], p[1] - BLD[1]))); return [k, d]; };
// TILE > 0 (default 16 m): cards are cut into sheets on a world grid, each keyed by its own distance from the
// building (sheet centre; walls by the sheet their top edge sits on). TILE=0 = the old one-key-per-card build.
const TILE = +(process.env.TILE ?? 16);
let fullTiles = 0, edgeTiles = 0;
// compact copy of the same geometry (written as contours2.bin when TILE > 0): x/z as Int16 in 2 cm units,
// levels as Uint8, build distances as Uint16 in 10 cm units. The page rebuilds the identical meshes from it.
const QXZ = 50, C2 = { tile: [], tileS: [], tileK: [], tileD: [], pv: [], pn: [], pk: [], pd: [], wxz: [], wk: [], wf: [], wd: [] };
const qx = (v) => Math.round(v * QXZ), qd = (v) => Math.min(65535, Math.round(v * 10));
// Sheets get bigger away from the building (quadtree: a cell is split while its nearest point is within
// SPLIT[size] metres of the building), so the far board, mostly lost in the haze, stays cheap.
const BIG = TILE * 16, SPLIT = { [TILE * 16]: 460, [TILE * 4]: 210 };
function leafCells(x0, z0, s, out) {
  const nx = Math.max(x0, Math.min(BLD[0], x0 + s)), nz = Math.max(z0, Math.min(BLD[1], z0 + s));
  if (s > TILE && Math.hypot(nx - BLD[0], nz - BLD[1]) < SPLIT[s]) { const h = s / 4;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) leafCells(x0 + i * h, z0 + j * h, h, out); }
  else out.push([x0, z0, s]);
  return out;
}
function leafAt(x, z) {
  let s = BIG, x0 = Math.floor(x / s) * s, z0 = Math.floor(z / s) * s;
  for (;;) { const nx = Math.max(x0, Math.min(BLD[0], x0 + s)), nz = Math.max(z0, Math.min(BLD[1], z0 + s));
    if (s > TILE && Math.hypot(nx - BLD[0], nz - BLD[1]) < SPLIT[s]) { s /= 4; x0 += Math.min(3, Math.floor((x - x0) / s)) * s; z0 += Math.min(3, Math.floor((z - z0) / s)) * s; } else return [x0, z0, s]; }
}
const tileKey = (k, x0, z0, s) => [k, Math.hypot(x0 + s / 2 - BLD[0], z0 + s / 2 - BLD[1])];
const wallKey = (k, x, z, l) => { if (!TILE) return l.key; const [x0, z0, s] = leafAt(x, z); return tileKey(k, x0, z0, s); };
let loopsKept = 0, loopsDropped = 0;
function rdp(pts, eps) {                              // closed loop -> simplified (keeps first point)
  if (pts.length < 8) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop(); let md = 0, mi = -1;
    const [ax, az] = pts[s], [bx, bz] = pts[e], lx = bx - ax, lz = bz - az, ll = Math.hypot(lx, lz) || 1e-9;
    for (let k = s + 1; k < e; k++) { const d = Math.abs((pts[k][0] - ax) * lz - (pts[k][1] - az) * lx) / ll; if (d > md) { md = d; mi = k; } }
    if (md > eps) { keep[mi] = 1; stack.push([s, mi], [mi, e]); }
  }
  return pts.filter((_, k) => keep[k]);
}
const area = (p) => { let s = 0; for (let k = 0; k < p.length; k++) { const q = p[(k + 1) % p.length]; s += p[k][0] * q[1] - q[0] * p[k][1]; } return s / 2; };
function inPoly(x, z, p) { let c = false; for (let k = 0, m = p.length - 1; k < p.length; m = k++) {
  if ((p[k][1] > z) !== (p[m][1] > z) && x < (p[m][0] - p[k][0]) * (z - p[k][1]) / (p[m][1] - p[k][1]) + p[k][0]) c = !c; } return c; }

for (let k = 1; k <= nLev; k++) {
  const L = lvl0 + k * STEP;
  next.clear();
  for (const cell of crossing[k]) {
    const i = cell % G, j = (cell / G) | 0;
    const A = H(i, j) >= L, B = H(i + 1, j) >= L, C = H(i + 1, j + 1) >= L, D = H(i, j + 1) >= L;
    const top = eH(i, j), right = eV(i + 1, j), bot = eH(i, j + 1), left = eV(i, j);
    // segments directed so land (>= L) is on the RIGHT when walking in (x, z) grid space
    const seg = (p, q) => next.set(p, q);
    const code = (A ? 1 : 0) | (B ? 2 : 0) | (C ? 4 : 0) | (D ? 8 : 0);
    const mid = (H(i, j) + H(i + 1, j) + H(i + 1, j + 1) + H(i, j + 1)) / 4 >= L;
    switch (code) {
      case 1: seg(left, top); break;        case 14: seg(top, left); break;
      case 2: seg(top, right); break;       case 13: seg(right, top); break;
      case 4: seg(right, bot); break;       case 11: seg(bot, right); break;
      case 8: seg(bot, left); break;        case 7: seg(left, bot); break;
      case 3: seg(left, right); break;      case 12: seg(right, left); break;
      case 6: seg(top, bot); break;         case 9: seg(bot, top); break;
      case 5: if (mid) { seg(left, bot); seg(right, top); } else { seg(left, top); seg(right, bot); } break;
      case 10: if (mid) { seg(top, left); seg(bot, right); } else { seg(top, right); seg(bot, left); } break;
    }
  }
  // chain loops
  const loops = [];
  for (const start of next.keys()) {
    if (!next.has(start)) continue;
    const ids = []; let e = start;
    while (next.has(e)) { const n = next.get(e); next.delete(e); ids.push(e); e = n; if (e === start) break; }
    if (e !== start || ids.length < 3) continue;
    const ring = ids.map((id) => edgePoint(id, L));
    let far = 0, fd = -1;                                // closed loop: split at the point farthest from the start
    for (let q = 1; q < ring.length; q++) { const d = Math.hypot(ring[q][0] - ring[0][0], ring[q][1] - ring[0][1]); if (d > fd) { fd = d; far = q; } }
    let pts = rdp(ring.slice(0, far + 1), SIMPLIFY).concat(rdp(ring.slice(far).concat([ring[0]]), SIMPLIFY).slice(1, -1));
    const A_ = area(pts);
    if (Math.abs(A_) < MIN_AREA || pts.length < 3) { loopsDropped++; continue; }
    const fine = rdp(ring.slice(0, far + 1), 0.002).concat(rdp(ring.slice(far).concat([ring[0]]), 0.002).slice(1, -1));   // exact minus duplicates/collinear
    loops.push({ pts, raw: fine, A: Math.abs(A_), sA: Math.sign(A_), bb: bbox(pts) });
    loopsKept++;
  }
  // Classify by nesting: outside every loop is the padded border (below every level), so a loop inside
  // an even number of others is an outline, an odd number a hole. (Orientation and point-sampling tests
  // both misjudged loops on this terrain.)
  loops.sort((p, q) => q.A - p.A);
  const contains = (o, l) => { const [x, z] = l.pts[0]; const bb = o.bb; return x >= bb[0] && x <= bb[2] && z >= bb[1] && z <= bb[3] && inPoly(x, z, o.raw); };
  for (let a_ = 0; a_ < loops.length; a_++) {
    let depth = 0, parent = null;
    for (let b_ = 0; b_ < a_; b_++) if (contains(loops[b_], loops[a_])) { depth++; parent = loops[b_]; }   // last = smallest container
    loops[a_].depth = depth; loops[a_].parent = parent;
  }
  const outers = loops.filter((l) => l.depth % 2 === 0), holesOf = outers.map(() => []);
  for (const l of loops) if (l.depth % 2 === 1 && l.parent) holesOf[outers.indexOf(l.parent)].push(l);
  const holes = loops.filter((l) => l.depth % 2 === 1);
  for (const l of loops) { const pk = l.depth % 2 === 1 && l.parent ? l.parent : l; l.key = pk.key || (pk.key = loopKey(pk, k)); }
  if (loops.length) kMaxUsed = k;
  // walls: the cut edge of this card, from L down one step, facing away from the land
  for (const l of loops) {
    const away = l.sA * (l.depth % 2 === 0 ? 1 : -1);    // outline: outward; hole: inward (towards the lower ground)
    const pts = l.pts;
    for (let s_ = 0; s_ < pts.length; s_++) {
      const p0 = pts[s_], q0 = pts[(s_ + 1) % pts.length];
      // cut the edge where it crosses sheet lines, so each piece of wall drops with the sheet above it
      const ts = [0, 1];
      if (TILE) for (const ax of [0, 1]) {
        const a = p0[ax], b = q0[ax]; if (a === b) continue;
        for (let g = Math.ceil(Math.min(a, b) / TILE) * TILE; g < Math.max(a, b); g += TILE) { const t = (g - a) / (b - a); if (t > 1e-6 && t < 1 - 1e-6) ts.push(t); }
      }
      ts.sort((a, b) => a - b);
      if (TILE) {            // keep only the cuts where the sheet actually changes (big sheets far out)
        const cell = (t0, t1) => { const tm = (t0 + t1) / 2; return leafAt(p0[0] + tm * (q0[0] - p0[0]), p0[1] + tm * (q0[1] - p0[1])).join(","); };
        for (let c_ = ts.length - 2; c_ >= 1; c_--) if (cell(ts[c_ - 1], ts[c_]) === cell(ts[c_], ts[c_ + 1])) ts.splice(c_, 1);
      }
      for (let c_ = 0; c_ < ts.length - 1; c_++) {
      const lp = (t) => [p0[0] + t * (q0[0] - p0[0]), p0[1] + t * (q0[1] - p0[1])];
      const p = lp(ts[c_]), q = lp(ts[c_ + 1]);
      const ex = q[0] - p[0], ez = q[1] - p[1], el = Math.hypot(ex, ez) || 1;
      const nx = ez / el * away, nz = -ex / el * away;
      const key = wallKey(k, (p[0] + q[0]) / 2 - nx * 1e-3, (p[1] + q[1]) / 2 - nz * 1e-3, l);   // nudged onto the land side
      const b = walls.pos.length / 3;
      walls.pos.push(p[0], L, p[1], q[0], L, q[1], q[0], L - STEP, q[1], p[0], L - STEP, p[1]);
      for (let r_ = 0; r_ < 4; r_++) walls.key.push(key[0], key[1]);
      C2.wxz.push(qx(p[0]), qx(p[1]), qx(q[0]), qx(q[1])); C2.wk.push(k); C2.wf.push(away > 0 ? 1 : 0); C2.wd.push(qd(key[1]));
      for (let r_ = 0; r_ < 4; r_++) walls.nrm.push(nx, 0, nz);
      // front face towards n: (q-p) x (down) has normal (-ez, 0, ex)*(-1)... check sign numerically
      const fx = ez * STEP, fz = -ex * STEP;                 // normal of triangle (p_top, q_top, q_bot) = (q-p) x (0,-STEP,0)
      if (fx * nx + fz * nz >= 0) walls.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); else walls.idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
      }
    }
  }
  const unassigned = holes.length - holesOf.reduce((a, x) => a + x.length, 0);
  if (process.env.DBG && (k % 10 === 0 || unassigned)) console.log("L", L.toFixed(2), "outers", outers.length, "holes", holes.length, "unassigned", unassigned, "maxOuterA", Math.round(Math.max(0, ...outers.map((o) => o.A))));
  let fixed = 0;
  outers.forEach((o, n) => {
    // earcut on the simplified loops; if the triangles don't add up to the land area (a simplified hole
    // grazing its outline), fall back to the exact loops for this outline
    const tri = (outer, hl) => {
      const contour = outer.map((p) => new Vector2(p[0], p[1])), hs = hl.map((hp) => hp.map((p) => new Vector2(p[0], p[1])));
      const tris = ShapeUtils.triangulateShape(contour, hs), all = contour.concat(...hs);
      let ta = 0; for (const t of tris) { const [a, b, c] = t.map((q) => all[q]); ta += Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2; }
      return { tris, all, ta };
    };
    const want = Math.abs(area(o.raw)) - holesOf[n].reduce((s_, ho) => s_ + Math.abs(area(ho.raw)), 0);
    let r = tri(o.pts, holesOf[n].map((ho) => ho.pts));
    if (Math.abs(r.ta - want) > 0.01 * want + 5) { r = tri(o.raw, holesOf[n].map((ho) => ho.raw)); fixed++;
      if (Math.abs(r.ta - want) > 0.01 * want + 5) console.log("STILL BAD L", L.toFixed(2), Math.round(r.ta), Math.round(want)); }
    if (!TILE) {
      const b = tops.pos.length / 3;
      for (const v of r.all) { tops.pos.push(v.x, L, v.y); tops.key.push(o.key[0], o.key[1]); }
      for (const t of r.tris) {
        const [A1, B1, C1] = t.map((q) => r.all[q]);
        const ny = (C1.x - A1.x) * (B1.y - A1.y) - (B1.x - A1.x) * (C1.y - A1.y);   // y of (B-A)x(C-A) with (x, z) = (v.x, v.y)
        if (ny >= 0) tops.idx.push(b + t[0], b + t[1], b + t[2]); else tops.idx.push(b + t[0], b + t[2], b + t[1]);
      }
      return;
    }
    // Split the card into TILE x TILE sheets on a world grid (Eric: the big bottom cards appeared all at once).
    // Each sheet gets its own build key (distance of the sheet from the building), so every layer is laid
    // sheet by sheet outwards. A sheet the card covers completely becomes one quad.
    const bins = new Map();
    r.tris.forEach((t, n) => {
      const [A1, B1, C1] = t.map((q) => r.all[q]);
      const ti0 = Math.floor(Math.min(A1.x, B1.x, C1.x) / BIG), ti1 = Math.floor(Math.max(A1.x, B1.x, C1.x) / BIG);
      const tj0 = Math.floor(Math.min(A1.y, B1.y, C1.y) / BIG), tj1 = Math.floor(Math.max(A1.y, B1.y, C1.y) / BIG);
      for (let tj = tj0; tj <= tj1; tj++) for (let ti = ti0; ti <= ti1; ti++) {
        const id = ti + "," + tj; if (!bins.has(id)) bins.set(id, []); bins.get(id).push(n);
      }
    });
    for (const [id, list] of bins) {
      const [bi, bj] = id.split(",").map(Number);
      const big = [];
      for (const n of list) { const poly = clipRect(r.tris[n].map((q) => [r.all[q].x, r.all[q].y]), bi * BIG, bi * BIG + BIG, bj * BIG, bj * BIG + BIG); if (poly.length >= 3) big.push(poly); }
      if (!big.length) continue;
      for (const [x0, z0, s] of leafCells(bi * BIG, bj * BIG, BIG, [])) {
        const x1 = x0 + s, z1 = z0 + s;
        const pieces = []; let pa = 0;
        for (const bp of big) {
          const poly = clipRect(bp, x0, x1, z0, z1);
          if (poly.length < 3) continue;
          const a_ = Math.abs(area(poly)); if (a_ < 1e-4) continue;
          pieces.push(poly); pa += a_;
        }
        if (!pieces.length) continue;
        const key = tileKey(k, x0, z0, s);
        const emit = (poly) => {
          const b = tops.pos.length / 3;
          for (const [x, z] of poly) { tops.pos.push(x, L, z); tops.key.push(key[0], key[1]); }
          const up = area(poly) < 0;          // (x, z) winding that faces +y
          for (let q = 1; q < poly.length - 1; q++) if (up) tops.idx.push(b, b + q, b + q + 1); else tops.idx.push(b, b + q + 1, b + q);
        };
        if (Math.abs(pa - s * s) < 1e-3 * s * s) { emit([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]); fullTiles++;
          C2.tile.push(qx(x0), qx(z0)); C2.tileS.push(s); C2.tileK.push(k); C2.tileD.push(qd(key[1])); }
        else { pieces.forEach(emit); edgeTiles++;
          for (const poly of pieces) { for (const [x, z] of poly) C2.pv.push(qx(x), qx(z)); C2.pn.push(poly.length); C2.pk.push(k); C2.pd.push(qd(key[1])); } }
      }
    }
  });
}
// Sutherland-Hodgman: convex polygon (a clipped triangle) against an axis-aligned rectangle
function clipRect(poly, x0, x1, z0, z1) {
  const cut = (P, inside, hit) => { const out = []; for (let k = 0; k < P.length; k++) {
    const a = P[k], b = P[(k + 1) % P.length], ia = inside(a), ib = inside(b);
    if (ia) out.push(a); if (ia !== ib) out.push(hit(a, b)); } return out; };
  const lerpX = (v) => (a, b) => { const t = (v - a[0]) / (b[0] - a[0]); return [v, a[1] + t * (b[1] - a[1])]; };
  const lerpZ = (v) => (a, b) => { const t = (v - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), v]; };
  let P = poly;
  P = cut(P, (p) => p[0] >= x0, lerpX(x0)); if (P.length < 3) return [];
  P = cut(P, (p) => p[0] <= x1, lerpX(x1)); if (P.length < 3) return [];
  P = cut(P, (p) => p[1] >= z0, lerpZ(z0)); if (P.length < 3) return [];
  P = cut(P, (p) => p[1] <= z1, lerpZ(z1));
  return P;
}
function bbox(p) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, z] of p) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); } return [a, b, c, d]; }

const bufs = [new Float32Array(tops.pos), new Uint32Array(tops.idx), new Float32Array(walls.pos), new Float32Array(walls.nrm), new Uint32Array(walls.idx), new Float32Array(tops.key), new Float32Array(walls.key)];
const header = JSON.stringify({ step: STEP, lvl0, box: BOX, levels: nLev, kMax: kMaxUsed, bld: BLD, tile: TILE, parts: ["tops.pos", "tops.idx", "walls.pos", "walls.nrm", "walls.idx", "tops.key", "walls.key"], lengths: bufs.map((b) => b.length) });
const hb = Buffer.from(header.padEnd(Math.ceil((header.length + 4) / 4) * 4 - 4));
const out = Buffer.concat([Buffer.from(new Uint32Array([hb.length]).buffer), hb, ...bufs.map((b) => Buffer.from(b.buffer))]);
if (!TILE) fs.writeFileSync(path.join(DIR, "contours.bin"), out);
else {
  // what the page used to read height.bin (4.7 MB) for, baked here: the ground under each tree, under the
  // building, and the grass-mat mask (flat within ~7 m, above the shore, clear of the building)
  const hAt = (x, z) => { const i = Math.round((x - W.x0) / dx), j = Math.round((z - W.z_at_row0) / dz);
    return i < 0 || j < 0 || i >= N || j >= N ? W.hmin : W.hmin + raw[j * N + i] / 65535 * (W.hmax - W.hmin); };
  const sst = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // bare ground (assets/bare.json, written by tools/terrain_edit.py): no grass mats inside these rectangles
  // ([x0, x1, z0, z1, feather m]); e.g. where the rock right of her building was, so the building can open there
  const BARE = fs.existsSync(path.join(DIR, "bare.json")) ? JSON.parse(fs.readFileSync(path.join(DIR, "bare.json"))).rects || [] : [];
  const PATHS = fs.existsSync(path.join(DIR, "bare.json")) ? JSON.parse(fs.readFileSync(path.join(DIR, "bare.json"))).paths || [] : [];
  const segD = (x, z, [ax, az], [bx, bz]) => { const ux = bx - ax, uz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz))); return Math.hypot(x - ax - ux * t, z - az - uz * t); };
  const SAND = fs.existsSync(path.join(DIR, "bare.json")) ? JSON.parse(fs.readFileSync(path.join(DIR, "bare.json"))).sand : null;
  const SANDF = (x, z) => SAND ? 1 - sst((x - SAND[2]) * SAND[0] + (z - SAND[3]) * SAND[1], SAND[4] - 6 - SAND[5], SAND[4] - 6) : 1;   // grass mats stop short of the ragged sand line
  // lighthouse layout: no grass mats on the sand ramp up the back of the island (assets/lighthouse.json)
  const LHJ = fs.existsSync(path.join(DIR, "lighthouse.json")) ? JSON.parse(fs.readFileSync(path.join(DIR, "lighthouse.json"))) : null;
  const rampFree = (x, z) => { if (!LHJ) return 1; const [cx, cz] = LHJ.island.c, [hx, hz] = LHJ.island.h;
    const e = Math.pow(Math.pow(Math.abs(x - cx) / hx, 4) + Math.pow(Math.abs(z - cz) / hz, 4), 0.25);
    const r = Math.hypot(x - cx, z - cz) || 1, side = ((x - cx) * 0.451 + (z - cz) * -0.892) / r;
    return 1 - sst(e, 0.86, 0.94) * sst(side, -0.4, -0.1) * (1 - sst(e, 1.8, 2)); };
  // headland layout: grass mats only on the dry headland top (assets/zones.bin from tools/terrain_headland.py)
  const ZB = fs.existsSync(path.join(DIR, "zones.bin")) && !fs.existsSync(path.join(DIR, "lighthouse_active")) ? fs.readFileSync(path.join(DIR, "zones.bin")) : null;
  const ZH = ZB ? JSON.parse(ZB.subarray(0, 64).toString().trim()) : null;
  const zoneTop = (x, z) => { if (!ZB) return 1; const i = Math.round((x - ZH.box[0]) / (ZH.box[1] - ZH.box[0]) * (ZH.n - 1)), j = Math.round((z - ZH.box[2]) / (ZH.box[3] - ZH.box[2]) * (ZH.n - 1));
    return i < 0 || j < 0 || i >= ZH.n || j >= ZH.n ? 1 : ZB[64 + j * ZH.n + i] / 255; };
  const bareAt = (x, z) => zoneTop(x, z) * rampFree(x, z) * BARE.reduce((m, [x0, x1, z0, z1, f]) => {
    const d = Math.max(x0 - x, x - x1, z0 - z, z - z1);          // < 0 inside the rectangle
    return m * sst(d, 0, f || 3);
  }, 1) * SANDF(x, z) * PATHS.reduce((m, [pts, hw]) => { let d = 1e9; for (let k = 0; k + 1 < pts.length; k++) d = Math.min(d, segD(x, z, pts[k], pts[k + 1])); return m * sst(d, hw, hw + 2); }, 1);
  const GN = 512, sx = (BOX[1] - BOX[0]) / GN, sz = (BOX[3] - BOX[2]) / GN, hh = new Float32Array(GN * GN), gm = new Float32Array(GN * GN);
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) hh[j * GN + i] = hAt(BOX[0] + (i + 0.5) * sx, BOX[2] + (j + 0.5) * sz);
  const rr = Math.max(1, Math.round(7 / sx));
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
    let lo = 1e9, hi = -1e9;
    for (let b = -rr; b <= rr; b++) for (let a = -rr; a <= rr; a++) { const v = hh[Math.min(GN - 1, Math.max(0, j + b)) * GN + Math.min(GN - 1, Math.max(0, i + a))]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const x = BOX[0] + (i + 0.5) * sx, z = BOX[2] + (j + 0.5) * sz;
    gm[j * GN + i] = (1 - sst(hi - lo, 0.8, 1.6)) * sst(hh[j * GN + i], W.water_y + 2.0, W.water_y + 3.0) * sst(Math.hypot(x - BLD[0], z - BLD[1]), 13, 20) * bareAt(x, z);
  }
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
    let sm_ = 0, c = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < GN && jj < GN) { sm_ += gm[jj * GN + ii]; c++; } }
    C2.grass = C2.grass || []; C2.grass[j * GN + i] = Math.round(255 * sm_ / c);
  }
  const treeY = W.trees.map((t) => hAt(t.x, t.z)), bldY = hAt(BLD[0], BLD[1]);
  // compact file: Int16/Uint16 arrays first, then the Uint8 ones (keeps every array aligned)
  const arrs = [["tile", Int16Array], ["tileS", Uint16Array], ["tileD", Uint16Array], ["pv", Int16Array], ["pd", Uint16Array], ["wxz", Int16Array], ["wd", Uint16Array],
                ["tileK", Uint8Array], ["pn", Uint8Array], ["pk", Uint8Array], ["wk", Uint8Array], ["wf", Uint8Array], ["grass", Uint8Array]].map(([n, T]) => [n, T.from(C2[n])]);
  const h2 = JSON.stringify({ v: 2, step: STEP, lvl0, box: BOX, levels: nLev, kMax: kMaxUsed, bld: BLD, tile: TILE, qxz: QXZ, grassN: GN, treeY, bldY,
    parts: arrs.map(([n, a]) => [n, a.constructor.name, a.length]) });
  const hb2 = Buffer.from(h2.padEnd(Math.ceil((h2.length + 4) / 4) * 4 - 4));
  const out2 = Buffer.concat([Buffer.from(new Uint32Array([hb2.length]).buffer), hb2, ...arrs.map(([, a]) => Buffer.from(a.buffer))]);
  fs.writeFileSync(path.join(DIR, "contours2.bin"), out2);
  console.log(`contours2.bin ${(out2.length / 1e6).toFixed(2)} MB (${C2.tileK.length} sheets, ${C2.pn.length} sheet pieces, ${C2.wk.length} edge pieces)`);
}
console.log(`step ${STEP} m, ${nLev} levels, loops kept ${loopsKept} dropped ${loopsDropped}, top tris ${tops.idx.length / 3}, wall tris ${walls.idx.length / 3}, ${(out.length / 1e6).toFixed(1)} MB` + (TILE ? `, ${TILE} m sheets: ${fullTiles} whole + ${edgeTiles} edge` : ""));
