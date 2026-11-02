// A real 3D apple tree for the live hub (replaces the projected-photo tree, which swayed like a picture).
// EZ-Tree (MIT, vendor/ez-tree.es.js) builds trunk, branches and thousands of leaf cards; this file
// swaps its materials for ones that (1) bend the whole tree from the trunk base with gusts, (2) flutter
// every leaf on its own from its stem, and (3) hang apples that ride the same bend. Colours are tuned
// to the AI still's tree (sampled crown sRGB ~ 0.25, 0.25, 0.15 olive green).
import * as THREE from "three";
import { Tree } from "./vendor/ez-tree.es.js";

export const APPLE_PRESET = {
  seed: 4127, type: "deciduous",
  bark: { type: "oak", tint: 0xb9a48e, flatShading: false, textured: true, textureScale: { x: 0.6, y: 3 } },
  branch: {
    levels: 3,
    angle: { 1: 48, 2: 50, 3: 50 },
    children: { 0: 7, 1: 5, 2: 4 },
    force: { direction: { x: 0, y: 1, z: 0 }, strength: 0.012 },
    gnarliness: { 0: 0.08, 1: 0.22, 2: 0.25, 3: 0.12 },
    length: { 0: 22, 1: 17, 2: 8, 3: 3.4 },
    radius: { 0: 1.35, 1: 0.6, 2: 0.66, 3: 0.65 },
    sections: { 0: 10, 1: 8, 2: 6, 3: 4 },
    segments: { 0: 10, 1: 6, 2: 4, 3: 3 },
    start: { 1: 0.45, 2: 0.2, 3: 0.1 },
    taper: { 0: 0.68, 1: 0.7, 2: 0.7, 3: 0.7 },
    twist: { 0: 0.05, 1: 0.05, 2: 0, 3: 0 },
  },
  leaves: { type: "aspen", billboard: "double", angle: 40, count: 20, start: 0.05, size: 2.3, sizeVariance: 0.5,
            tint: 0xffffff, alphaTest: 0.5 },
  trellis: { enabled: false },
};

// GLSL: whole-tree bend (h = height fraction, squared so the trunk base is still) + per-leaf flutter
const BEND = `
  uniform float uTime, uWind, uTreeH; uniform vec3 uTreeBase;
  vec3 treeBend(vec3 wp){
    float h = clamp((wp.y - uTreeBase.y) / uTreeH, 0., 1.); h *= h;
    float ph = uTreeBase.x * .05 + uTreeBase.z * .03;
    float gust = .55 + .45 * sin(uTime * .37 + ph) * sin(uTime * .23 + ph + 1.3);
    float b = (sin(uTime * 1.1 + ph) + .35 * sin(uTime * 2.3 + ph * 1.9)) * gust;
    // branch-level wobble: neighbouring parts of the crown move slightly out of step
    float w = sin(uTime * 2.9 + wp.x * .45 + wp.z * .38) * .25 * h;
    return vec3(.42 * b + w, -.04 * abs(b) * h, .2 * b + w * .6) * h * uWind;
  }`;

function windify(mat, U, kind) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\n" + BEND)
      .replace("#include <project_vertex>", `
        vec4 wp0 = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wp0 = instanceMatrix * wp0;
        #endif
        wp0 = modelMatrix * wp0;
        vec3 off = treeBend(wp0.xyz);
        ${kind === "leaf" ? `
        // leaf flutter: the tip (uv.y = 1) swings around the stem, each leaf on its own phase
        float lp = dot(wp0.xyz, vec3(1.7, 2.3, 1.1));
        off += vec3(sin(uTime * 6.1 + lp), sin(uTime * 4.7 + lp * 1.3) * .6, cos(uTime * 5.3 + lp * .7)) * .09 * uv.y * uWind;` : ""}
        mat4 invM = inverse(modelMatrix);
        transformed += (invM * vec4(off, 0.)).xyz;
        #include <project_vertex>`);
  };
  mat.customProgramCacheKey = () => "treewind_" + kind;
}

/**
 * @param {object} o  { base: Vector3 (trunk foot, metres), height: metres, yaw, U: shared {uTime, uWind} }
 * @returns {THREE.Group} with userData.parts = [bark, leaves, apples]
 */
export function buildAppleTree(o) {
  const t = new Tree();
  const preset = structuredClone(APPLE_PRESET);
  if (o.leafType) preset.leaves.type = o.leafType;
  t.loadFromJson(preset);
  t.generate();
  // EZ-Tree units -> metres: scale so the tree's height matches the scene's tree
  const box = new THREE.Box3().setFromObject(t);
  const k = o.height / (box.max.y - box.min.y);
  const g = new THREE.Group();
  g.add(t);
  t.scale.setScalar(k);
  t.position.y = -box.min.y * k;
  g.rotation.y = o.yaw || 0;
  g.position.copy(o.base);
  g.updateMatrixWorld(true);

  const U = { ...o.U, uTreeH: { value: o.height }, uTreeBase: { value: o.base.clone() } };
  // bark: keep EZ-Tree's textures, physically lit
  const ob = t.branchesMesh.material;
  const bark = new THREE.MeshStandardMaterial({ map: ob.map, normalMap: ob.normalMap, aoMap: ob.aoMap,
    roughnessMap: ob.roughnessMap, color: ob.color, roughness: 1, metalness: 0 });
  windify(bark, U, "bark");
  t.branchesMesh.material = bark;
  // leaves: alpha-tested cards, double sided, translucent-ish (light from behind still lifts them)
  const ol = t.leavesMesh.material;
  const leaf = new THREE.MeshStandardMaterial({ map: ol.map, alphaTest: 0.5, side: THREE.DoubleSide,
    color: new THREE.Color(o.leafTint || 0x5f8f3c), roughness: 0.7, metalness: 0,
    emissive: new THREE.Color(o.leafGlow || 0x081203) });
  windify(leaf, U, "leaf");
  t.leavesMesh.material = leaf;
  // shadow passes must bend too, or the shadows stand still under a moving tree
  for (const [mesh, kind] of [[t.branchesMesh, "bark"], [t.leavesMesh, "leaf"]]) {
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: kind === "leaf" ? ol.map : null, alphaTest: kind === "leaf" ? 0.5 : 0 });
    windify(dm, U, kind); mesh.customDepthMaterial = dm;
    mesh.castShadow = true; mesh.receiveShadow = true;
  }

  // apples: small red spheres at a random subset of leaf stems on the OUTER crown
  const pos = t.leavesMesh.geometry.attributes.position, uv = t.leavesMesh.geometry.attributes.uv;
  const crown = new THREE.Box3().setFromBufferAttribute(pos); const cc = crown.getCenter(new THREE.Vector3());
  const rx = (crown.max.x - crown.min.x) / 2, rz = (crown.max.z - crown.min.z) / 2;
  const stems = [];
  for (let i = 0; i < pos.count; i += 8) {               // one per leaf card (8 verts with double billboard)
    const j = i + 1;                                     // v1 = stem (uv.y = 0)
    if (uv.getY(j) !== 0) continue;
    const p = new THREE.Vector3().fromBufferAttribute(pos, j);
    const outer = Math.hypot((p.x - cc.x) / rx, (p.z - cc.z) / rz);
    if (outer > 0.55 && p.y > crown.min.y + 0.25 * (crown.max.y - crown.min.y)) stems.push(p);
  }
  const rng = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(91);
  const N = Math.min(o.apples || 60, stems.length);
  const appleR = (o.appleRadius || 0.038) / k;               // ~real apple; reads as a red dot at 10 m like the still            // in tree units (inside the scaled group)
  const apples = new THREE.InstancedMesh(new THREE.SphereGeometry(appleR, 12, 8),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(o.appleColor || 0x9a2418), roughness: 0.6, metalness: 0 }), N);
  windify(apples.material, U, "apple");
  const m = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    const p = stems[Math.floor(rng() * stems.length)];
    m.makeTranslation(p.x, p.y - appleR * 1.2, p.z);
    apples.setMatrixAt(i, m);
  }
  apples.castShadow = true;
  t.add(apples);
  g.userData.parts = [t.branchesMesh, t.leavesMesh, apples];
  g.userData.stats = { leafCards: pos.count / 4, apples: N, scale: k };
  return g;
}
