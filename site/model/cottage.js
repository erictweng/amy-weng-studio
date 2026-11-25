// Keeper-style cottages for the headland (Eric: "the cottages are plain boxes"). New England light-station buildings:
// white clapboard with lapped boards, corner boards and eave trim, red shingle roofs with overhangs and ridge caps,
// six-over-six sash windows in frames with sills (shutters on the keeper's house), panelled doors, a stone foundation,
// brick chimneys with caps, and a covered porch with posts, rails and steps on the keeper's house.
// buildCottage({ w, d, e, pitch, kind, night }) -> THREE.Group in metres, origin at the middle of the footprint on the
// ground, front = +z, ridge along x. kind 0 keeper's house, 1 outbuilding, 2 brick oil house.
// Every part is merged into one mesh per material (7 draw calls a cottage). Textures are drawn on canvases once.
import * as THREE from "three";

class Batch {
  constructor() { this.p = []; this.n = []; this.u = []; }
  // uv: "world" (walls: along the wall + height), "local" (roof slabs: along the ridge + down the slope), "own" (the part's own uvs)
  add(geo, m, uv = "world", s = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    const nm = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3(), lv = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      lv.fromBufferAttribute(P, i); v.copy(lv).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z);
      if (uv === "own") this.u.push(U.getX(i), U.getY(i));
      else if (uv === "local") this.u.push(lv.x * s, lv.z * s);
      else { const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
        if (ay > ax && ay > az) this.u.push(v.x * s, v.z * s); else if (ax > az) this.u.push(v.z * s, v.y * s); else this.u.push(v.x * s, v.y * s); }
    }
    return this;
  }
  mesh(mat) {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2));
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
  }
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const T = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), new THREE.Vector3(1, 1, 1));
function tri(a, b, c) {
  const g = new THREE.BufferGeometry(), n = new THREE.Vector3().subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a)).cross(new THREE.Vector3().subVectors(new THREE.Vector3(...c), new THREE.Vector3(...a))).normalize();
  g.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute([...n.toArray(), ...n.toArray(), ...n.toArray()], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, .5, 1], 2)); return g;
}

// ---- canvas textures
let MATS = null;
function rnd(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function materials(night) {
  if (MATS) return MATS;
  const r = rnd(7);
  // clapboard: 16 boards per tile (tile = 2 m high -> 12.5 cm exposure); each board lighter at its top, a shadow under its lap
  const clapDraw = (bump) => (x, w, h) => {
    const n = 16, bh = h / n;
    for (let i = 0; i < n; i++) {
      const g = x.createLinearGradient(0, i * bh, 0, (i + 1) * bh), tone = 236 + Math.floor(r() * 12);
      if (bump) { g.addColorStop(0, "#fff"); g.addColorStop(0.82, "#9a9a9a"); g.addColorStop(0.86, "#000"); g.addColorStop(1, "#222"); }
      else { g.addColorStop(0, `rgb(${tone + 6},${tone + 5},${tone})`); g.addColorStop(0.8, `rgb(${tone},${tone - 1},${tone - 6})`); g.addColorStop(0.87, "rgb(150,148,142)"); g.addColorStop(1, "rgb(196,194,188)"); }
      x.fillStyle = g; x.fillRect(0, i * bh, w, bh);
      if (!bump) { for (let k = 0; k < 3; k++) { x.fillStyle = `rgba(120,110,95,${0.05 + r() * 0.06})`; x.fillRect(r() * w, i * bh, 1.5, bh * 0.85); }   // board joints
        for (let k = 0; k < 14; k++) { x.fillStyle = `rgba(150,140,120,${r() * 0.05})`; x.fillRect(r() * w, i * bh + r() * bh, 30 + r() * 80, 1); } }                // weathering streaks
    }
  };
  const clap = canvasTex(512, 512, clapDraw(false)), clapB = canvasTex(512, 512, clapDraw(true)); clapB.colorSpace = THREE.NoColorSpace;
  // red shingles: 10 courses per tile (tile = 2 m), staggered tabs, each a slightly different red, dark shadow line under each course
  const shDraw = (bump) => (x, w, h) => {
    const rows = 10, rh = h / rows, tabs = 8, tw = w / tabs;
    for (let j = 0; j < rows; j++) for (let i = -1; i < tabs; i++) {
      const ox = (j % 2) * tw / 2 + i * tw, t = r();
      if (bump) { const g = x.createLinearGradient(0, j * rh, 0, (j + 1) * rh); g.addColorStop(0, "#666"); g.addColorStop(0.85, "#fff"); g.addColorStop(0.9, "#000"); x.fillStyle = g; }
      else x.fillStyle = `rgb(${Math.floor(112 + t * 34)},${Math.floor(34 + t * 16)},${Math.floor(30 + t * 12)})`;
      x.fillRect(ox, j * rh, tw - (bump ? 2 : 1), rh);
      if (!bump) { x.fillStyle = "rgba(30,8,6,.55)"; x.fillRect(ox, (j + 1) * rh - 3, tw, 3); x.fillStyle = "rgba(40,12,10,.35)"; x.fillRect(ox + tw - 1.5, j * rh, 1.5, rh);
        for (let k = 0; k < 5; k++) { x.fillStyle = `rgba(${r() < .5 ? "20,10,8" : "190,120,100"},${r() * 0.12})`; x.fillRect(ox + r() * tw, j * rh + r() * rh, 3 + r() * 9, 2); } }
    }
  };
  const sh = canvasTex(512, 512, shDraw(false)), shB = canvasTex(512, 512, shDraw(true)); shB.colorSpace = THREE.NoColorSpace;
  // brick: 12 courses per tile (tile = 0.9 m), running bond
  const brick = canvasTex(512, 512, (x, w, h) => { x.fillStyle = "#b9b2a6"; x.fillRect(0, 0, w, h); const rows = 12, bh = h / rows, bw = w / 4;
    for (let j = 0; j < rows; j++) for (let i = -1; i < 4; i++) { const t = r(); x.fillStyle = `rgb(${Math.floor(128 + t * 40)},${Math.floor(62 + t * 22)},${Math.floor(48 + t * 16)})`; x.fillRect((j % 2) * bw / 2 + i * bw + 2, j * bh + 2, bw - 4, bh - 4); } });
  // sash window: dark glass picking up the sky, white muntins (six over six), the meeting rail
  const win = canvasTex(128, 208, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, night ? "#ffd58a" : "#5f7590"); g.addColorStop(0.5, night ? "#f2b765" : "#2b3644"); g.addColorStop(1, night ? "#d99a4c" : "#161c24"); x.fillStyle = g; x.fillRect(0, 0, w, h);
    if (!night) { x.fillStyle = "rgba(235,232,220,.22)"; x.beginPath(); x.moveTo(0, 0); x.lineTo(w * .42, 0); x.lineTo(0, h * .8); x.fill(); x.beginPath(); x.moveTo(w, 0); x.lineTo(w * .58, 0); x.lineTo(w, h * .8); x.fill(); }   // curtains
    x.fillStyle = "#f4f2ec"; const b = 7; x.fillRect(0, 0, w, b); x.fillRect(0, h - b, w, b); x.fillRect(0, 0, b, h); x.fillRect(w - b, 0, b, h); x.fillRect(0, h / 2 - 5, w, 10);
    for (const fx of [1 / 3, 2 / 3]) x.fillRect(w * fx - 1.5, 0, 3, h); for (const fy of [1 / 6, 2 / 6, 4 / 6, 5 / 6]) x.fillRect(0, h * fy - 1.5, w, 3);
  }, false);
  const door = canvasTex(128, 256, (x, w, h) => { x.fillStyle = "#24392f"; x.fillRect(0, 0, w, h); x.strokeStyle = "rgba(0,0,0,.45)"; x.lineWidth = 3;
    for (const [px, py, pw, ph] of [[14, 14, 44, 90], [70, 14, 44, 90], [14, 122, 44, 110], [70, 122, 44, 110]]) { x.strokeRect(px, py, pw, ph); x.fillStyle = "rgba(255,255,255,.05)"; x.fillRect(px + 3, py + 3, pw - 6, ph - 6); }
    x.fillStyle = "#b99a55"; x.beginPath(); x.arc(110, 128, 4, 0, 7); x.fill(); }, false);
  const std = (o) => new THREE.MeshStandardMaterial({ metalness: 0, ...o });
  MATS = {
    wall: std({ map: clap, bumpMap: clapB, bumpScale: 2.5, color: night ? 0x9a9aa2 : 0xf3f0e8, roughness: 0.78, side: THREE.DoubleSide }),
    trim: std({ color: night ? 0x9c9ca4 : 0xf7f5ef, roughness: 0.6 }),
    roof: std({ map: sh, bumpMap: shB, bumpScale: 3, color: night ? 0x777777 : 0xffffff, roughness: 0.86 }),
    brick: std({ map: brick, color: night ? 0x777777 : 0xffffff, roughness: 0.9, side: THREE.DoubleSide }),
    stone: std({ color: night ? 0x55565a : 0x8b8984, roughness: 0.95 }),
    dark: std({ color: 0x20352b, roughness: 0.55 }),
    deck: std({ color: night ? 0x5c5e62 : 0x9a9c9d, roughness: 0.8 }),
    glass: std({ map: win, roughness: 0.12, envMapIntensity: 1.2, emissive: night ? 0xffc27a : 0x000000, emissiveMap: night ? win : null, emissiveIntensity: night ? 0.9 : 0 }),
    door: std({ map: door, roughness: 0.5 }),
  };
  return MATS;
}

// one gabled block: walls, gable ends, corner boards, eave + rake trim, a two-slab roof with overhangs and a ridge cap
function block(B, M, w, d, e, pitchDeg, { wallKey = "wall", ov = 0.45, gov = 0.4, base = 0.45 } = {}) {
  const p = THREE.MathUtils.degToRad(pitchDeg), rh = Math.tan(p) * d / 2, W = B[wallKey], uvS = wallKey === "brick" ? 1 / 0.9 : 1 / 2;
  const add = (b, g, m, uv, s) => b.add(g, new THREE.Matrix4().multiplyMatrices(M, m), uv, s);
  add(B.stone, box(w + 0.12, base, d + 0.12), T(0, base / 2, 0), "world", 1);
  add(W, box(w, e - base, d), T(0, base + (e - base) / 2, 0), "world", uvS);
  for (const sx of [1, -1]) {
    const a = [sx * w / 2, e, sx * d / 2], b2 = [sx * w / 2, e, -sx * d / 2], c = [sx * w / 2, e + rh, 0];
    add(W, tri(a, b2, c), T(0, 0, 0), "world", uvS);
    for (const sz of [1, -1]) add(B.trim, box(0.18, e - base + 0.02, 0.18), T(sx * (w / 2 - 0.02), base + (e - base) / 2, sz * (d / 2 - 0.02)));          // corner boards
    for (const sz of [1, -1]) { const L = (d / 2 + ov) / Math.cos(p);                                                                                   // rake boards under the roof edge
      add(B.trim, box(0.07, 0.24, L), T(sx * (w / 2 + gov - 0.04), e + rh / 2 - Math.tan(p) * ov / 2 - 0.1, sz * (d / 2 + ov) / 2, 0, sz * p)); }
  }
  const hs = d / 2 + ov, L = hs / Math.cos(p), th = 0.14;
  for (const sz of [1, -1]) {
    add(B.roof, box(w + 2 * gov, th, L), T(0, e + rh - Math.tan(p) * hs / 2 + th * 0.6, sz * hs / 2, 0, sz * p), "local", 1 / 2);
    add(B.trim, box(w + 2 * gov, 0.2, 0.06), T(0, e - Math.tan(p) * ov - 0.02, sz * (hs - 0.02)));                                                       // fascia
    add(B.trim, box(w + 0.04, 0.26, 0.05), T(0, e - 0.15, sz * (d / 2 + 0.03)));                                                                        // frieze board under the eave
  }
  add(B.roof, box(w + 2 * gov + 0.04, 0.1, 0.34), T(0, e + rh + th * 0.6 + 0.05, 0), "local", 1 / 2);                                                    // ridge cap
  return rh;
}
// a sash window on a wall: face matrix F puts +z out of the wall at the window's centre
function windowAt(B, F, { ww = 0.95, wh = 1.6, shutters = false } = {}) {
  const add = (b, g, m, uv) => b.add(g, new THREE.Matrix4().multiplyMatrices(F, m), uv);
  add(B.glass, new THREE.PlaneGeometry(ww, wh), T(0, 0, 0.035), "own");
  add(B.trim, box(ww + 0.26, 0.13, 0.09), T(0, wh / 2 + 0.065, 0.045)); add(B.trim, box(ww + 0.34, 0.07, 0.2), T(0, -wh / 2 - 0.035, 0.09));
  for (const sx of [1, -1]) { add(B.trim, box(0.13, wh, 0.09), T(sx * (ww / 2 + 0.065), 0, 0.045));
    if (shutters) add(B.dark, box(0.44, wh, 0.05), T(sx * (ww / 2 + 0.13 + 0.23), 0, 0.03)); }
}
const FACE = { f: (x, y, d) => T(x, y, d / 2), b: (x, y, d) => T(x, y, -d / 2, Math.PI), r: (z, y, w) => T(w / 2, y, z, Math.PI / 2), l: (z, y, w) => T(-w / 2, y, z, -Math.PI / 2) };

export function buildCottage({ w, d, e, pitch, kind = 1, night = false }) {
  const mats = materials(night), B = {}; for (const k of Object.keys(mats)) B[k] = new Batch();
  const I = new THREE.Matrix4(), wallKey = kind === 2 ? "brick" : "wall";
  const rh = block(B, I, w, d, e, pitch, { wallKey });
  const rows = e > 6 ? 2 : 1, sillY = (r) => 1.95 + r * 3.0, shut = kind === 0;
  const nW = Math.max(1, Math.round(w / 3.4));
  const doorX = kind === 0 ? -w * 0.18 : w * 0.22;
  for (let r = 0; r < rows; r++) for (let i = 0; i < nW; i++) {
    const x = -w / 2 + (i + 0.5) * (w / nW);
    if (!(r === 0 && Math.abs(x - doorX) < 1.3) && !(kind === 0 && Math.abs(x - w * 0.18) < 3.1)) windowAt(B, FACE.f(x, sillY(r), d), { shutters: shut });
    windowAt(B, FACE.b(x, sillY(r), d), { shutters: shut });
  }
  for (let r = 0; r < rows; r++) for (const side of ["l", "r"]) for (const z of d > 9 ? [-d * 0.22, d * 0.22] : [0]) windowAt(B, FACE[side](z, sillY(r), w), { shutters: shut });
  if (rh > 3.2) for (const side of ["l", "r"]) windowAt(B, FACE[side](0, e + rh * 0.38, w), { ww: 0.8, wh: 1.2 });          // attic window in the gable
  // front door: frame, panelled door, a stone step
  { const F = FACE.f(doorX, 0.45 + 1.05, d), add = (b, g, m, uv) => b.add(g, new THREE.Matrix4().multiplyMatrices(F, m), uv);
    add(B.door, new THREE.PlaneGeometry(1.0, 2.1), T(0, 0, 0.04), "own"); add(B.trim, box(1.3, 0.16, 0.1), T(0, 1.13, 0.05));
    for (const sx of [1, -1]) add(B.trim, box(0.15, 2.1, 0.1), T(sx * 0.575, 0, 0.05));
    if (kind !== 0) B.stone.add(box(1.6, 0.4, 0.9), T(doorX, 0.2, d / 2 + 0.45)); }
  if (kind === 0) {
    // the keeper's house: a gabled front bay, three brick chimneys, a covered porch with posts, rails and steps
    const bayM = T(w * 0.18, 0, d / 2 + 0.9, Math.PI / 2);
    block(B, bayM, 3.0, 6.0, e, pitch, { gov: 0.35 });
    for (let r = 0; r < rows; r++) for (const z of [-1.4, 1.4]) windowAt(B, new THREE.Matrix4().multiplyMatrices(bayM, FACE.l(z, sillY(r), 3.0)), { shutters: true });   // (the bay's local -x faces the front)
    for (const cx of [-w * 0.32, w * 0.05, w * 0.36]) { B.brick.add(box(0.95, 3.4, 0.95), T(cx, e + rh * 0.72 + 1.0, -d * 0.12), "world", 1 / 0.9); B.stone.add(box(1.15, 0.14, 1.15), T(cx, e + rh * 0.72 + 2.75, -d * 0.12)); }
    const pw = w * 0.5, px = -w * 0.2, pd = 2.4, pz = d / 2 + pd / 2, py = 0.45;
    B.deck.add(box(pw, 0.14, pd), T(px, py, pz)); B.stone.add(box(pw - 0.2, py - 0.07, pd - 0.2), T(px, (py - 0.07) / 2, pz));
    const nP = 5; for (let i = 0; i < nP; i++) { const x = px - pw / 2 + 0.12 + i * (pw - 0.24) / (nP - 1);
      B.trim.add(box(0.15, 2.45, 0.15), T(x, py + 1.29, d / 2 + pd - 0.12)); B.trim.add(box(0.24, 0.1, 0.24), T(x, py + 2.47, d / 2 + pd - 0.12)); }
    for (const hy of [0.95, 0.2]) B.trim.add(box(pw - 0.24, 0.07, 0.07), T(px, py + hy, d / 2 + pd - 0.12));
    for (let i = 0; i < Math.floor(pw / 0.16); i++) { const x = px - pw / 2 + 0.2 + i * 0.16; if (Math.abs(x - doorX) < 0.9) continue; B.trim.add(box(0.035, 0.75, 0.035), T(x, py + 0.57, d / 2 + pd - 0.12)); }   // balusters
    for (const sx of [1, -1]) for (const hy of [0.95, 0.2]) B.trim.add(box(0.07, 0.07, pd - 0.2), T(px + sx * (pw / 2 - 0.12), py + hy, pz));
    const pr = THREE.MathUtils.degToRad(14), pL = (pd + 0.35) / Math.cos(pr);
    B.roof.add(box(pw + 0.5, 0.1, pL), T(px, py + 2.62 + Math.tan(pr) * (pd + 0.35) / 2, d / 2 + (pd + 0.35) / 2, 0, pr), "local", 1 / 2);
    B.trim.add(box(pw + 0.5, 0.22, 0.06), T(px, py + 2.52, d / 2 + pd + 0.3));
    for (let s = 0; s < 2; s++) B.stone.add(box(1.8, 0.2, 0.36), T(doorX, 0.1 + s * 0.2, d / 2 + pd + 0.55 - s * 0.36));
  } else if (kind === 1 && w > 8.5) { B.brick.add(box(0.7, 1.9, 0.7), T(-w * 0.25, e + rh * 0.8 + 0.4, 0), "world", 1 / 0.9); B.stone.add(box(0.86, 0.12, 0.86), T(-w * 0.25, e + rh * 0.8 + 1.4, 0)); }
  const g = new THREE.Group();
  for (const k of Object.keys(B)) { const m = B[k].mesh(mats[k]); if (m) { if (k === "glass" || k === "door") m.castShadow = false; g.add(m); } }
  return g;
}
