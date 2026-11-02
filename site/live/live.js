// Live hub prototype: the film's final world as a real-time three.js scene (steps 1-3 of the plan:
// export + wind on plants + moving water). Built by 3d/scripts/export_live.py -> assets/world.glb +
// assets/scene.json. three.js works in metres (the GLB is in Blender units = 100 m, root x100).
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/meshopt_decoder.module.js";
import { Reflector } from "three/addons/Reflector.js";

const canvas = document.getElementById("c");
const PHONE = Math.min(screen.width, screen.height) < 600 || matchMedia("(pointer: coarse)").matches;
const Q = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, PHONE ? 1.75 : 2));
renderer.toneMapping = THREE.AgXToneMapping;            // the film used Blender's AgX
renderer.toneMappingExposure = +(Q.get("exp") || 1.0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const S = await (await fetch("assets/scene.json")).json();
const scene = new THREE.Scene();
const lin = (c) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace);
const HOR = lin(S.sky.horizon), ZEN = lin(S.sky.zenith);
scene.fog = new THREE.Fog(HOR, 600, 16000);               // the film's distance haze

// ---- camera: the film's final view (lens + horizontal lens shift, "cover" like the 16:9 film)
const C = S.camera;
const camera = new THREE.PerspectiveCamera(C.vfov_16x9, 16 / 9, 0.5, 60000);
const EYE = new THREE.Vector3(...C.pos), FWD = new THREE.Vector3(...C.fwd).normalize(), UP = new THREE.Vector3(...C.up);
camera.position.copy(EYE); camera.up.copy(UP); camera.lookAt(EYE.clone().add(FWD));
const BASE_Q = camera.quaternion.clone();
const HFOV = 2 * Math.atan(C.sensor_w_mm / 2 / C.lens_mm);       // Blender sensor fit: horizontal
function fitCamera() {
  const w = innerWidth, h = innerHeight, a = w / h;
  renderer.setSize(w, h, false);
  camera.aspect = a;
  // cover the 16:9 frame: wide screens keep the horizontal FOV, narrow ones keep the 16:9 vertical FOV
  const vfov = a >= 16 / 9 ? 2 * Math.atan(Math.tan(HFOV / 2) / a) : THREE.MathUtils.degToRad(C.vfov_16x9);
  camera.fov = THREE.MathUtils.radToDeg(vfov);
  camera.updateProjectionMatrix();
  // lens shift (fraction of the 16:9 frame width). Portrait phones: shift less so the building stays in view.
  const frameW = a >= 16 / 9 ? 1 : (16 / 9) / a;                // 16:9 frame width in visible widths
  const shift = C.shift_x * (a < 1 ? 0.35 : 1) * frameW;
  camera.projectionMatrix.elements[8] += 2 * shift;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
addEventListener("resize", fitCamera); fitCamera();

// ---- sky dome: horizon -> zenith gradient + soft sun glow
const SUN_DIR = new THREE.Vector3(...S.sun.dir).normalize();
const sky = new THREE.Mesh(new THREE.SphereGeometry(45000, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { hor: { value: HOR }, zen: { value: ZEN }, sun: { value: SUN_DIR } },
  vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`,
  fragmentShader: `uniform vec3 hor, zen, sun; varying vec3 vD;
    void main(){ float y = max(vD.y, 0.); vec3 c = mix(hor, zen, pow(smoothstep(0., .6, y), .7));
      c += vec3(1., .95, .85) * pow(max(dot(normalize(vD), sun), 0.), 64.) * .35;
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));
sky.renderOrder = -1; sky.frustumCulled = false;
scene.add(sky);

// ---- lights: day sun (13:15 plate) + sky fill
const sunL = new THREE.DirectionalLight(lin(S.sun.color), +(Q.get("sun") || 4.2));
sunL.castShadow = true;
sunL.shadow.mapSize.setScalar(PHONE ? 2048 : 4096);
sunL.shadow.bias = -0.0004; sunL.shadow.normalBias = 0.6;
scene.add(sunL, sunL.target);
const hemi = new THREE.HemisphereLight(lin(S.sky.horizon), new THREE.Color(0.06, 0.07, 0.04), +(Q.get("fill") || 1.4));
scene.add(hemi);

// ---- wind: plants bend with height (aSway: 0 at the base .. 1 at the top), gusts ride a slow swell
const U = { uTime: { value: 0 }, uWind: { value: +(Q.get("wind") || 1) } };
const WIND_GLSL = `
  float sw = abs(aSway); float s = sw * sw;
  vec3 wp = (modelMatrix * vec4(transformed, 1.)).xyz;          // metres
  float ph = wp.x * .035 + wp.z * .028;
  float gust = .55 + .45 * sin(uTime * .37 + wp.x * .004) * sin(uTime * .23 + wp.z * .005 + 1.3);
  float bend = (sin(uTime * 1.25 + ph) + .35 * sin(uTime * 2.6 + ph * 1.9)) * gust;
  float flutter = sin(uTime * 7.3 + wp.x * 2.1 + wp.y * 1.7 + wp.z * 1.3) * .07 * sw;   // leaves rustle
  vec3 off = vec3(.32 * bend + flutter, -.03 * abs(bend) * s, .16 * bend + flutter * .6) * s * uWind;   // ~0.4 m at a 10 m crown top: a breeze
  transformed += off / uRootScale;                               // back to Blender units
`;
// Leafy surface: decimation smooths the crowns' small lumps away, so put them back as a procedural
// bump (3D value noise in world space, surface-gradient method) on foliage only (aSway above the trunk).
const LEAF_FRAG = `
  float lh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float ln3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(mix(lh(i), lh(i+vec3(1,0,0)), f.x), mix(lh(i+vec3(0,1,0)), lh(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(lh(i+vec3(0,0,1)), lh(i+vec3(1,0,1)), f.x), mix(lh(i+vec3(0,1,1)), lh(i+vec3(1,1,1)), f.x), f.y), f.z); }
  vec3 leafBump(vec3 N, vec3 pos, vec3 wp, float amt){
    float hgt = ln3(wp * 1.3) * .65 + ln3(wp * 3.1) * .35;
    vec3 dpx = dFdx(pos), dpy = dFdy(pos);
    float dhx = dFdx(hgt), dhy = dFdy(hgt);
    vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
    return normalize(abs(det) * N - amt * grad);
  }`;
function addWind(mat, rootScale) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { uRootScale: { value: rootScale } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aSway; uniform float uTime, uWind, uRootScale; varying vec3 vWP; varying float vSway;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + WIND_GLSL + "\nvWP = wp; vSway = aSway;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying float vSway;\n" + LEAF_FRAG)
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = leafBump(normal, -vViewPosition, vWP, 2.2 * smoothstep(.3, .55, vSway));");
  };
  mat.customProgramCacheKey = () => "wind";
}

// ---- water: a real mirror of the cliff, building and sky (Reflector), broken up by drifting ripples,
// mixed with the film's dark blue body by Fresnel, plus sun glints
const WATER_SHADER = {
  name: "HubWater",
  uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
    uTime: { value: 0 }, hor: { value: HOR }, zen: { value: ZEN }, sun: { value: SUN_DIR },
    deep: { value: new THREE.Color().setRGB(0.014, 0.035, 0.05, THREE.LinearSRGBColorSpace) } }]),
  vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
    #include <fog_pars_vertex>
    void main(){ vUv = textureMatrix * vec4(position, 1.); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz;
      vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform vec3 hor, zen, sun, deep;
    varying vec4 vUv; varying vec3 vW;
    #include <fog_pars_fragment>
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
    vec2 grad(vec2 p){ float e = .15; vec2 g = vec2(0.);
      g += .55 * cos(p.x * .21 + p.y * .07 + uTime * .9) * vec2(.21, .07);
      g += .35 * cos(-p.x * .11 + p.y * .29 + uTime * 1.3) * vec2(-.11, .29);
      g += .25 * cos(p.x * .43 - p.y * .37 + uTime * 1.9) * vec2(.43, -.37);
      vec2 q = p * .6 + vec2(uTime * .25, uTime * .17);
      g += .25 * vec2(n(q + vec2(e,0)) - n(q - vec2(e,0)), n(q + vec2(0,e)) - n(q - vec2(0,e))) / (2.*e);
      return g; }
    void main(){
      vec3 V = normalize(cameraPosition - vW);
      vec2 g = grad(vW.xz);
      vec3 N = normalize(vec3(-g.x * .9, 1., -g.y * .9));
      vec4 uv = vUv; uv.xy += g * uv.w * .022;                      // ripples break up the mirror
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;
      float F = .2 + .8 * pow(1. - max(dot(N, V), 0.), 5.);
      vec3 c = mix(deep, refl * .62, clamp(F, .18, .55));
      vec3 R = reflect(-V, N);
      c += vec3(1., .95, .85) * pow(max(dot(R, sun), 0.), 220.) * 2.5;
      c *= .92 + .16 * n(vW.xz * .05 + uTime * .02);
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
};
function makeWater(src) {
  const box = new THREE.Box3().setFromObject(src), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const dpr = renderer.getPixelRatio();
  const w = new Reflector(new THREE.PlaneGeometry(size.x, size.z), {
    shader: WATER_SHADER, clipBias: 0.003, multisample: PHONE ? 0 : 4,
    textureWidth: Math.round(innerWidth * dpr * 0.5), textureHeight: Math.round(innerHeight * dpr * 0.5) });
  w.material.fog = true;
  w.rotation.x = -Math.PI / 2; w.position.set(c.x, box.max.y, c.z);
  addEventListener("resize", () => w.getRenderTarget().setSize(Math.round(innerWidth * dpr * .5), Math.round(innerHeight * dpr * .5)));
  return w;
}

// ---- ?proj=day: "camera projection". The realistic AI still of this exact view (gen/m6, 2720x1530,
// aligned to the Blender plate) is projected from the film camera onto the 3D geometry, unlit. The
// world then looks like the video, yet plants still sway (texture rides the vertices from their rest
// position) and the lake still mirrors it. Works near the film camera only (parallax of a few degrees).
const PROJ = Q.get("proj");
let projU = null;
if (PROJ) {
  const tex = await new THREE.TextureLoader().loadAsync(`assets/proj/${PROJ}.jpg`);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const pc = new THREE.PerspectiveCamera(C.vfov_16x9, 16 / 9, 0.5, 60000);
  pc.position.copy(EYE); pc.quaternion.copy(BASE_Q); pc.updateMatrixWorld(true); pc.updateProjectionMatrix();
  pc.projectionMatrix.elements[8] += 2 * C.shift_x;
  projU = { uProjTex: { value: tex }, uProjVP: { value: new THREE.Matrix4().multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse) } };
}
function projMaterial(withWind) {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, projU, { uRootScale: { value: 100 } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform mat4 uProjVP; varying vec4 vProj;" + (withWind ? "\nattribute float aSway; uniform float uTime, uWind, uRootScale;" : ""))
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvProj = uProjVP * modelMatrix * vec4(position, 1.);" + (withWind ? "\n" + WIND_GLSL : ""));
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uProjTex; varying vec4 vProj;")
      .replace("#include <map_fragment>", "vec2 puv = clamp(vProj.xy / vProj.w * .5 + .5, 0., 1.); diffuseColor.rgb = texture2D(uProjTex, puv).rgb;");
  };
  m.customProgramCacheKey = () => "proj" + (withWind ? "w" : "");
  return m;
}

// ---- load the world
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("assets/world.glb");
const root = gltf.scene;
root.scale.setScalar(100);
scene.add(root);
root.updateMatrixWorld(true);
const nodes = {}, hot = [];
root.traverse((o) => {
  if (!o.isMesh) return;
  const ud = o.userData.hub_id ? o.userData : (o.parent && o.parent.userData) || {};
  const name = o.name.replace(/_\d+$/, "");
  nodes[name] = o;
  o.receiveShadow = true;
  o.castShadow = name !== "mountains" && name !== "water" && name !== "terrain_far";
  if (name === "water") { o.visible = false; return; }
  const m = o.material;
  m.vertexColors = !!o.geometry.attributes.color;
  m.envMapIntensity = 0; m.metalness = 0;
  if (o.geometry.attributes._sway && (o.userData.sway || ud.sway)) {
    o.geometry.setAttribute("aSway", o.geometry.attributes._sway);
    addWind(m, 100);
  }
  if (ud.hub_id) { o.userData.hub_id = ud.hub_id; hot.push(o); }
  if (PROJ) { o.material = projMaterial(!!o.geometry.attributes.aSway); o.castShadow = false; }
  if (name === "mountains") o.receiveShadow = false;
});

if (PROJ) { sky.material = projMaterial(false); sky.material.side = THREE.BackSide; sky.material.depthWrite = false; }
let water = null;
if (nodes.water && !PROJ) { water = makeWater(nodes.water); scene.add(water); }
if (nodes.water && PROJ) {
  // projection mode: the still already shows the lake (with its reflections), so ripple THAT: offset the
  // projected lookup by the wave slope, only where the image is water (bluer than green), plus glints
  const box = new THREE.Box3().setFromObject(nodes.water), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  water = new THREE.Mesh(new THREE.PlaneGeometry(size.x, size.z), new THREE.ShaderMaterial({
    uniforms: { ...projU, uTime: { value: 0 }, sun: { value: SUN_DIR } }, toneMapped: false,
    vertexShader: `uniform mat4 uProjVP; varying vec4 vProj; varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vProj = uProjVP * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D uProjTex; uniform float uTime; uniform vec3 sun; varying vec4 vProj; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      vec2 grad(vec2 p){ float e = .15; vec2 g = vec2(0.);
        g += .55 * cos(p.x * .21 + p.y * .07 + uTime * .9) * vec2(.21, .07);
        g += .35 * cos(-p.x * .11 + p.y * .29 + uTime * 1.3) * vec2(-.11, .29);
        g += .25 * cos(p.x * .43 - p.y * .37 + uTime * 1.9) * vec2(.43, -.37);
        vec2 q = p * .6 + vec2(uTime * .25, uTime * .17);
        g += .25 * vec2(n(q + vec2(e,0)) - n(q - vec2(e,0)), n(q + vec2(0,e)) - n(q - vec2(0,e))) / (2.*e);
        return g; }
      void main(){
        vec2 uv0 = clamp(vProj.xy / vProj.w * .5 + .5, 0., 1.);
        vec3 base = texture2D(uProjTex, uv0).rgb;
        float wet = smoothstep(-.035, .01, base.b - base.g) * step(uv0.y, .33);   // the image's lake (bluer than green, lower third), not the grass
        vec2 g = grad(vW.xz);
        vec2 uv = clamp(uv0 + vec2(g.x, g.y * 1.6) * .009 * wet, 0., 1.);
        vec3 c = mix(base, texture2D(uProjTex, uv).rgb, wet);
        vec3 V = normalize(cameraPosition - vW), N = normalize(vec3(-g.x * .9, 1., -g.y * .9));
        c += wet * vec3(1., .96, .88) * pow(max(dot(reflect(-V, N), sun), 0.), 220.) * 1.5;
        c *= 1. + wet * .06 * (n(vW.xz * .9 + uTime * .6) - .5);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  }));
  water.rotation.x = -Math.PI / 2; water.position.set(c.x, box.max.y + 0.02, c.z);
  scene.add(water);
}

// shadow frustum around the building / cliff (the part of the world the camera sees up close)
const focus = new THREE.Box3().setFromObject(nodes.building || root).getCenter(new THREE.Vector3());
const R = 420;
Object.assign(sunL.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 4000 });
sunL.shadow.camera.updateProjectionMatrix();
sunL.target.position.copy(focus);
sunL.position.copy(focus).addScaledVector(SUN_DIR, 2000);

// ---- pointer: slight parallax look + hover / click on the four clickables
const LINKS = { building: ["projects", "../#/projects"], tree: ["me", "../#/bio"], bush: ["blog", "../#/blog"], rock: ["fun stuff", "../#/hobbies"] };
const tip = document.getElementById("tip");
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), look = new THREE.Vector2(), lookT = new THREE.Vector2();
let hovered = null, needPick = false, lastXY = [0, 0];
addEventListener("pointermove", (e) => {
  ptr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  if (e.pointerType === "mouse") lookT.copy(ptr);
  lastXY = [e.clientX, e.clientY]; needPick = true;
});
addEventListener("click", () => { if (hovered) location.href = LINKS[hovered.userData.hub_id][1]; });
function pick() {
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(hot.concat(nodes.terrain ? [nodes.terrain] : []), false)[0];
  const h = hit && hit.object.userData.hub_id ? hit.object : null;
  if (h !== hovered) {
    if (hovered) (hovered.material.emissive || hovered.material.color).setScalar(PROJ ? 1 : 0);
    hovered = h;
    if (h) PROJ ? h.material.color.setRGB(1.18, 1.18, 1.12) : h.material.emissive.setRGB(0.10, 0.10, 0.08);
    canvas.style.cursor = h ? "pointer" : "";
    tip.classList.toggle("on", !!h);
    if (h) tip.textContent = LINKS[h.userData.hub_id][0];
  }
  if (h) { tip.style.left = lastXY[0] + "px"; tip.style.top = lastXY[1] + "px"; }
}

// ---- loop
const hud = document.getElementById("hud"), clock = new THREE.Clock();
let frames = 0, fpsT = 0, fps = 0;
const yawAx = new THREE.Vector3(0, 1, 0), qTmp = new THREE.Quaternion(), qP = new THREE.Quaternion();
const right = new THREE.Vector3();
function tick() {
  const dt = Math.min(clock.getDelta(), 0.1);
  U.uTime.value += dt;
  if (water) water.material.uniforms.uTime.value = U.uTime.value;
  look.lerp(lookT, 1 - Math.exp(-dt * 2.5));
  // parallax: up to ~1.2 deg of yaw / 0.6 deg of pitch toward the pointer
  right.set(1, 0, 0).applyQuaternion(BASE_Q);
  qTmp.setFromAxisAngle(yawAx, -look.x * 0.021);
  qP.setFromAxisAngle(right, look.y * 0.010);
  camera.quaternion.copy(BASE_Q).premultiply(qP).premultiply(qTmp);
  if (needPick) { needPick = false; pick(); }
  renderer.render(scene, camera);
  frames++; fpsT += dt;
  if (fpsT > 1) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; if (Q.has("hud")) hud.textContent = `${fps} fps · ${renderer.info.render.triangles} tris · ${renderer.info.render.calls} calls`; }
  requestAnimationFrame(tick);
}
tick();
document.getElementById("load").classList.add("done");
window.__live = { scene, camera, renderer, nodes, hot, U, fps: () => fps, info: () => ({ ...renderer.info.render }) };
