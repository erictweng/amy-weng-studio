// "Photographed model" pass: what turns the clean render into a photo of a physical model on a table.
//   materials  paper fibre + bump on the card tops, foam-core speckle on the cut edges, flocked trees
//              (velvety sheen + speckled flock), glossy resin
//   light      studio environment (soft bounce/reflections), contact AO (GTAO)
//   camera     tilt-shift focus band (miniature DOF), lens vignette, fine film grain
// Everything here is optional: ?real=0 switches it off for comparison.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

export const NOISE_GLSL = `
  float rh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(rh(i), rh(i + vec2(1, 0)), f.x), mix(rh(i + vec2(0, 1)), rh(i + vec2(1, 1)), f.x), f.y); }
  float paper(vec2 p, float ang){                      // fibres along a per-sheet direction + soft cloud
    vec2 d = vec2(cos(ang), sin(ang)), q = vec2(dot(p, d), dot(p, vec2(-d.y, d.x)));
    return .55 * vn(q * vec2(3., 22.)) + .3 * vn(p * 2.3) + .15 * vn(p * 9.); }`;

// card tops: paper fibre colour + bump; card edges: foam-core bubbles
export function cardRealism(sh, kind) {
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", "#include <common>\n" + NOISE_GLSL)
    .replace("#include <color_fragment>", `#include <color_fragment>
      ${kind === "top" ? `
        float sheet = floor((vWp.y - uLvl0) / uStep + .5);
        float pf = paper(vWp.xz * .9, lh(sheet) * 6.28);
        diffuseColor.rgb *= .955 + .07 * pf;
        diffuseColor.rgb *= 1. - .05 * smoothstep(.62, .9, vn(vWp.xz * .07 + sheet));   // faint handling marks
        diffuseColor.rgb += .03 * step(.9985, rh(floor(vWp.xz * 6.)));                 // dust`
      : `
        float bub = vn(vec2(dot(vWp.xz, vec2(.707)), vWp.y) * 14.);
        diffuseColor.rgb *= .965 + .05 * bub;`}`)
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      ${kind === "top" ? `{
        float sheet = floor((vWp.y - uLvl0) / uStep + .5), a = lh(sheet) * 6.28, e = .04;
        float h0 = paper(vWp.xz * .9, a), hx = paper((vWp.xz + vec2(e, 0)) * .9, a), hz = paper((vWp.xz + vec2(0, e)) * .9, a);
        vec3 nw = normalize(vec3(-(hx - h0) / e * .045, 1., -(hz - h0) / e * .045));
        normal = normalize((viewMatrix * vec4(nw, 0.)).xyz);
      }` : ""}`);
}

// model-maker trees: flocked foam (speckled greens + velvet sheen); trunks stay plain
export function flockMaterial(base, isTrunk) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 1, metalness: 0,
    sheen: isTrunk ? 0 : 1, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xeef2dc) });
  m.userData.flock = !isTrunk;
  return m;
}
export function flockShader(sh) {
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLp;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLp = position * vec3(18., 18., 18.);");
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vLp;\n" + NOISE_GLSL + `
      float vn3(vec3 p){ return mix(vn(p.xy + floor(p.z) * 17.1), vn(p.xy + (floor(p.z) + 1.) * 17.1), fract(p.z)); }`)
    .replace("#include <color_fragment>", `#include <color_fragment>
      float fl = vn3(vLp * 2.6), fl2 = vn3(vLp * .7 + 3.);
      diffuseColor.rgb *= .8 + .32 * fl;                              // flock clumps
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.06, .78), smoothstep(.55, .85, fl2) * .5);   // yellower flecks`)
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      { float e = .35, h0 = vn3(vLp * 2.6), hx = vn3((vLp + vec3(e, 0, 0)) * 2.6), hy = vn3((vLp + vec3(0, e, 0)) * 2.6), hz = vn3((vLp + vec3(0, 0, e)) * 2.6);
        vec3 g = vec3(hx - h0, hy - h0, hz - h0) / e;
        normal = normalize(normal - (viewMatrix * vec4(g, 0.)).xyz * .35); }`);
}

// tilt-shift + vignette + grain, after tone mapping
const LensShader = {
  uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2() }, focusY: { value: 0.42 }, band: { value: 0.16 },
              maxR: { value: 5 }, time: { value: 0 }, grain: { value: 0.035 }, vig: { value: 0.28 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 res; uniform float focusY, band, maxR, time, grain, vig; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      float d = max(abs(vUv.y - focusY) - band, 0.);
      float r = maxR * smoothstep(0., .45, d) * (1. + .25 * smoothstep(.4, 1., abs(vUv.x - .5) * 2.));
      vec3 acc = texture2D(tDiffuse, vUv).rgb; float w = 1.;
      if (r > .3) {
        float rot = h(gl_FragCoord.xy) * 6.28;                         // per-pixel rotation hides the tap pattern
        for (int i = 1; i < 24; i++) {
          float fi = float(i), rr = sqrt(fi / 24.) * r, a = fi * 2.39996 + rot;
          vec3 c = texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * rr / res).rgb;
          float lw = 1. + 2. * smoothstep(.75, 1., dot(c, vec3(.33)));  // bright bits bloom into bokeh a little
          acc += c * lw; w += lw;
        }
      }
      vec3 col = acc / w;
      col = mix(col, col * col * (3. - 2. * col), .35);              // print contrast
      vec2 v = vUv - .5; col *= 1. - vig * smoothstep(.25, .85, dot(v, v) * 2.2);
      col += (h(vUv * res + fract(time) * 91.7) - .5) * grain;
      gl_FragColor = vec4(col, 1.);
    }`,
};

export function setupRealism({ renderer, scene, camera, night, phone, skipInAO = [] }) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = night ? 0.04 : 0.16;

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: phone ? 0 : 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
  ao.updateGtaoMaterial({ radius: 1.4, distanceExponent: 1.6, thickness: 1.5, distanceFallOff: 0.6, scale: 1.0, samples: phone ? 8 : 16 });
  // the AO pass re-renders the scene for normals/depth: keep the mirror lake (its own scene render) and the sky out of it
  const aoRender = ao.render.bind(ao);
  ao.render = (...a) => { const v = skipInAO.map((o) => o.visible); skipInAO.forEach((o) => (o.visible = false)); aoRender(...a); skipInAO.forEach((o, i) => (o.visible = v[i])); };
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  ao.blendIntensity = night ? 0.5 : 0.75;
  composer.addPass(ao);
  composer.addPass(new OutputPass());
  const lens = new ShaderPass(LensShader);
  composer.addPass(lens);
  const size = () => {
    const pr = renderer.getPixelRatio();
    composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
    lens.uniforms.res.value.set(innerWidth * pr, innerHeight * pr);
    lens.uniforms.maxR.value = 5 * pr * Math.min(1.4, innerWidth / 1280);
  };
  addEventListener("resize", size); size();
  return {
    composer, ao, lens,
    focusOn(world, band) { if (band) lens.uniforms.band.value = band; const p = world.clone().project(camera); lens.uniforms.focusY.value = p.y * 0.5 + 0.5; },
    render(t) { lens.uniforms.time.value = t; composer.render(); },
  };
}
