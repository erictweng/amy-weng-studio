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
              maxR: { value: 5 }, time: { value: 0 }, grain: { value: 0.035 }, vig: { value: 0.28 }, soft: { value: 0 }, grade: { value: 0 }, aa: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 res; uniform float focusY, band, maxR, time, grain, vig, soft, grade, aa; varying vec2 vUv;
    float lm(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
    vec3 fxaa(vec2 uv){                                                // compact FXAA (Lottes): blur along the local edge
      vec2 px = 1. / res; vec3 m = texture2D(tDiffuse, uv).rgb;
      float nw = lm(texture2D(tDiffuse, uv + vec2(-1., -1.) * px).rgb), ne = lm(texture2D(tDiffuse, uv + vec2(1., -1.) * px).rgb),
            sw = lm(texture2D(tDiffuse, uv + vec2(-1., 1.) * px).rgb), se = lm(texture2D(tDiffuse, uv + vec2(1., 1.) * px).rgb), lM = lm(m);
      float lo = min(lM, min(min(nw, ne), min(sw, se))), hi = max(lM, max(max(nw, ne), max(sw, se)));
      if (hi - lo < max(.03, hi * .12)) return m;
      vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
      float red = max((nw + ne + sw + se) * .03125, .0078125), rcp = 1. / (min(abs(dir.x), abs(dir.y)) + red);
      dir = clamp(dir * rcp, -8., 8.) * px;
      vec3 a = .5 * (texture2D(tDiffuse, uv + dir * (1. / 3. - .5)).rgb + texture2D(tDiffuse, uv + dir * (2. / 3. - .5)).rgb);
      vec3 b = a * .5 + .25 * (texture2D(tDiffuse, uv - dir * .5).rgb + texture2D(tDiffuse, uv + dir * .5).rgb);
      float lb = lm(b); return (lb < lo || lb > hi) ? a : b; }
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      float d = max(abs(vUv.y - focusY) - band, 0.);
      float r = maxR * (1. - .7 * soft) * smoothstep(0., .45, d) * (1. + .25 * smoothstep(.4, 1., abs(vUv.x - .5) * 2.));   // less miniature blur once painted
      vec3 acc = aa > .5 ? fxaa(vUv) : texture2D(tDiffuse, vUv).rgb; float w = 1.;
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
      col = mix(col, col * col * (3. - 2. * col), .35 * (1. - soft));   // print contrast (none once painted)
      if (grade > .001) {                                               // headland: graded like Eric's evening photo (cool deep shadows, warm lights, steel-blue sea, a little less saturated)
        float l = dot(col, vec3(.299, .587, .114));
        vec3 g = mix(vec3(l), col, .9);
        g *= mix(vec3(.9, .98, 1.1), vec3(1.05, 1.0, .93), smoothstep(.12, .75, l));        // split tone
        g = mix(g, g * g * (3. - 2. * g), .3);                                              // contrast
        g = g * 1.03 + vec3(.004, .006, .012);                                              // lifted blue blacks
        col = mix(col, g, clamp(grade, 0., 1.5));
      }
      vec2 v = vUv - .5; col *= 1. - vig * smoothstep(.25, .85, dot(v, v) * 2.2);
      col += (h(vUv * res + fract(time) * 91.7) - .5) * grain;
      gl_FragColor = vec4(col, 1.);
    }`,
};

// ---- painted look (Eric: once the world is generated, everything turns soft paint like chloeyan.me: soft brush,
// gentle shading, warm pastel washes, paper grain). One full-screen pass, faded in by uPaint (0 = the white
// "photographed model" intro, 1 = painted):
//   brush    a 4-sector Kuwahara filter: flattens detail into soft strokes but keeps shapes' edges
//   wobble   low-frequency noise bends the sampling so straight edges waver like a hand-painted line
//   pigment  darker rims where colour changes (watercolour pools at a wash's edge) + blotchy wash density
//   palette  colours pulled toward Chloe's: cream lights, peach/mauve shadows, olive-sage greens, low contrast
//   light    a warm golden glow from the lower left, paler cooler air top right (her gradient sky)
//   paper    cold-press grain + fibres over everything
const PaintShader = {
  uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2() }, uPaint: { value: 0 }, uStep: { value: 1.5 },
              uNight: { value: 0 }, uTime: { value: 0 }, uPaper: { value: null }, uHasPaper: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse, uPaper; uniform vec2 res; uniform float uPaint, uStep, uNight, uTime, uHasPaper; varying vec2 vUv;
    ${NOISE_GLSL}
    float lum(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
    // one Kuwahara sector: mean + variance of a 3x3 block offset into one quadrant
    void sector(vec2 uv, vec2 dir, vec2 px, inout vec3 acc, inout float wsum){
      vec3 m = vec3(0.), m2 = vec3(0.);
      for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) {
        vec3 c = texture2D(tDiffuse, uv + vec2(float(i), float(j)) * dir * px).rgb; m += c; m2 += c * c; }
      m /= 9.; vec3 v = m2 / 9. - m * m; float s = v.r + v.g + v.b;
      float w = 1. / pow(1. + s * 180., 3.);                           // smooth Kuwahara: blend sectors, calmest wins most
      acc += m * w; wsum += w;
    }
    void main(){
      vec3 src = texture2D(tDiffuse, vUv).rgb;
      if (uPaint < .002) { gl_FragColor = vec4(src, 1.); return; }
      vec2 px = uStep / res;
      vec2 sp = vUv * res / uStep;                                     // screen position in "brush" units
      vec2 wob = vec2(vn(sp / 38.) - .5, vn(sp / 38. + 17.3) - .5) * 2.6 * px;   // hand-drawn waver
      vec2 uv = vUv + wob * uPaint;
      vec3 bm = vec3(0.); float bv = 0.;
      sector(uv, vec2(-1., -1.), px, bm, bv); sector(uv, vec2(1., -1.), px, bm, bv);
      sector(uv, vec2(-1., 1.), px, bm, bv);  sector(uv, vec2(1., 1.), px, bm, bv);
      vec3 col = bm / max(bv, 1e-6);
      // pigment pooling: darker rim where the wash changes
      float lx = lum(texture2D(tDiffuse, uv + vec2(2., 0.) * px).rgb) - lum(texture2D(tDiffuse, uv - vec2(2., 0.) * px).rgb);
      float ly = lum(texture2D(tDiffuse, uv + vec2(0., 2.) * px).rgb) - lum(texture2D(tDiffuse, uv - vec2(0., 2.) * px).rgb);
      float edge = smoothstep(.04, .22, length(vec2(lx, ly)));
      col *= 1. - .14 * edge;
      // uneven wash density (soft blotches at two scales) + the odd brush drag
      float blot = vn(sp / 120.) * .6 + vn(sp / 34.) * .4;
      col *= .94 + .12 * blot;
      // palette: map black..white onto mauve-brown..cream (low contrast, darks never go black), keep colour lively
      vec3 shade = mix(vec3(.34, .25, .27), vec3(.10, .11, .20), uNight), light = mix(vec3(1., .962, .905), vec3(.70, .74, .86), uNight);
      float l = lum(col);
      vec3 c2 = mix(vec3(l), col, 1.08);                                // a touch more colour (the wash flattens it)
      c2 = shade + clamp(c2, 0., 1.) * (light - shade);
      c2 *= mix(vec3(1.015, .995, .965), vec3(.96, .98, 1.04), uNight);   // warm paper white balance
      // greens toward her olive/sage-yellow
      float gr2 = smoothstep(.0, .12, c2.g - max(c2.r, c2.b) + .03);
      c2 = mix(c2, c2 * vec3(1.06, 1.02, .82), gr2 * .6 * (1. - uNight));
      // her light: warm golden glow low-left, cooler paler air top-right
      vec2 q = vUv - vec2(.02, .1);
      c2 += vec3(.11, .075, .015) * smoothstep(.95, .0, length(q * vec2(1., 1.25))) * (1. - .75 * uNight);
      c2 = mix(c2, light, .16 * smoothstep(.45, 1.1, vUv.y + .35 * vUv.x));
      // paper: grain + fibres (+ a scanned paper texture when there is one)
      float fib = paper(sp / 7., .6), gr = rh(floor(vUv * res) + floor(uTime * 12.));
      float pap = (fib - .5) * .07 + (gr - .5) * .05;
      if (uHasPaper > .5) pap += (texture2D(uPaper, vUv * res / 900.).r - .5) * .12;
      c2 *= 1. + pap;
      gl_FragColor = vec4(mix(src, c2, uPaint), 1.);
    }`,
};

export function setupRealism({ renderer, scene, camera, night, phone, skipInAO = [], aoScale = 1, aoSamples = 16, msaa = 4 }) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = night ? 0.04 : 0.16;

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: phone ? 0 : msaa }));
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
  if (aoScale !== 1) { const ss = ao.setSize.bind(ao); ao.setSize = (w, h) => ss(Math.max(2, Math.round(w * aoScale)), Math.max(2, Math.round(h * aoScale))); }   // AO worked out on a smaller buffer (perf)
  ao.updateGtaoMaterial({ radius: 1.4, distanceExponent: 1.6, thickness: 1.5, distanceFallOff: 0.6, scale: 1.0, samples: phone ? 8 : aoSamples });
  // the AO pass re-renders the scene for normals/depth: keep the mirror lake (its own scene render) and the sky out of it
  const aoRender = ao.render.bind(ao);
  ao.render = (...a) => { const v = skipInAO.map((o) => o.visible); skipInAO.forEach((o) => (o.visible = false)); aoRender(...a); skipInAO.forEach((o, i) => (o.visible = v[i])); };
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  ao.blendIntensity = night ? 0.5 : 0.75;
  composer.addPass(ao);
  composer.addPass(new OutputPass());
  const paint = new ShaderPass(PaintShader);
  paint.uniforms.uNight.value = night ? 1 : 0;
  composer.addPass(paint);
  const lens = new ShaderPass(LensShader); lens.uniforms.aa.value = !phone && msaa === 0 ? 1 : 0;
  composer.addPass(lens);
  const size = () => {
    const pr = renderer.getPixelRatio();
    composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
    lens.uniforms.res.value.set(innerWidth * pr, innerHeight * pr);
    paint.uniforms.res.value.set(innerWidth * pr, innerHeight * pr); paint.uniforms.uStep.value = 2.2 * pr;
    lens.uniforms.maxR.value = 5 * pr * Math.min(1.4, innerWidth / 1280);
  };
  addEventListener("resize", size); size();
  return {
    composer, ao, lens, paint,
    setPaint(v) {                                                   // 0 white model .. 1 painted; the camera effects ease off
      paint.uniforms.uPaint.value = v; paint.enabled = v > 0.002;
      lens.uniforms.grain.value = 0.035 * (1 - v); lens.uniforms.vig.value = 0.28 * (1 - 0.6 * v);
      lens.uniforms.soft.value = v;
    },
    focusOn(world, band) { if (band) lens.uniforms.band.value = band; const p = world.clone().project(camera); lens.uniforms.focusY.value = p.y * 0.5 + 0.5; },
    render(t) { lens.uniforms.time.value = t; paint.uniforms.uTime.value = t; composer.render(); },
  };
}
