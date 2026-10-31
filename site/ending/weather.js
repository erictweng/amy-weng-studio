// Live weather on the final scene: rain + wind, from Monterey's current weather (Open-Meteo, no key).
// One WebGL layer redraws the current plate mix with:
//   - wind: tree and bush sway (sway.png = height within the plant, 0 at the base .. 1 at the top)
//   - rain: wet, darker ground with a sheen on up-facing surfaces (up.png), ripples on the lake
//     (water.png), and three layers of rain streaks that pass BEHIND nearer objects (depth.png)
// Demo / test overrides:  ?rain=1 (forced rain; 0..1 = intensity)  ?wind=0..1  ?weather=off
// If WebGL is missing, or the visitor asks for reduced motion, the plates show as they are.
(() => {
  const CFG = window.ENDING_CFG || { base: "" };
  const P = CFG.base + "assets/passes/";
  const q = new URLSearchParams(location.search);
  const LAT = 36.6002, LON = -121.8947;                    // Monterey
  if (q.get("weather") === "off") return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const plateA = document.getElementById("plateA"), plateB = document.getElementById("plateB");
  const cv = document.createElement("canvas");
  cv.id = "fx"; cv.className = "fx"; cv.width = 960; cv.height = 540; cv.setAttribute("aria-hidden", "true");
  plateB.after(cv);
  window.ENDING && window.ENDING.layout();
  const gl = cv.getContext("webgl", { premultipliedAlpha: false, alpha: true });
  if (!gl) { cv.remove(); return; }

  // ------------------------------------------------------------ weather state
  const W = { rain: 0, wind: 0.15, dir: 1, source: "default" };   // dir: +1 blows to the right on screen
  const forced = { rain: q.get("rain"), wind: q.get("wind") };
  function apply(live) {
    if (live) Object.assign(W, live);
    if (forced.rain != null) W.rain = Math.min(1, Math.max(0, +forced.rain || 0)), W.source = "override";
    if (forced.wind != null) W.wind = Math.min(1, Math.max(0, +forced.wind || 0)), W.source = "override";
    window.WEATHER = { ...W };
  }
  async function fetchWeather() {
    try {
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
        `&current=precipitation,rain,showers,wind_speed_10m,wind_gusts_10m,wind_direction_10m&wind_speed_unit=kmh`;
      const c = (await (await fetch(u)).json()).current;
      const mm = Math.max(c.precipitation || 0, (c.rain || 0) + (c.showers || 0));         // mm/h
      // the camera looks roughly north-west: wind FROM the west/south-west blows to the right on screen
      // screen-right points north-east (45 deg); wind blows TOWARDS from+180, so its rightward part is cos(from + 135)
      const dirScreen = Math.cos(((c.wind_direction_10m + 135) * Math.PI) / 180) >= 0 ? 1 : -1;
      apply({ rain: mm <= 0 ? 0 : Math.min(1, 0.25 + mm / 4), wind: Math.min(1, (c.wind_speed_10m * 0.7 + c.wind_gusts_10m * 0.3) / 45),
              dir: dirScreen, source: "open-meteo" });
    } catch { apply(); }
  }
  apply(); fetchWeather(); setInterval(fetchWeather, 10 * 60 * 1000);

  // ------------------------------------------------------------ GL setup
  const vs = `attribute vec2 p; varying vec2 uv; void main(){ uv = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0,1); }`;
  const fs = `
precision highp float;
varying vec2 uv;
uniform sampler2D A, B, D, U, Wt, S;
uniform float k, t, rain, wind, dir, still;
const vec2 RES = vec2(960., 540.);
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 plate(vec2 q){ return mix(texture2D(A, q).rgb, texture2D(B, q).rgb, k); }
// rain streaks: one layer at a given distance (m), size in px and speed; masked by the scene depth
float streaks(vec2 px, float dist, float size, float speed, float dens){
  vec2 g = vec2(size * 0.9, size * 9.);                       // cell: narrow and tall
  vec2 p = px; p.x += p.y * 0.18 * dir * (0.3 + wind);         // slant with the wind
  p.y += t * speed * (1. - still);
  vec2 c = floor(p / g), f = fract(p / g);
  float r = h(c); if (r > dens) return 0.;
  float x = abs(f.x - (0.3 + 0.4 * h(c + 7.))) * g.x;          // distance from the streak's line, px
  float len = 0.35 + 0.4 * h(c + 3.);
  float y = f.y;
  return smoothstep(size * 0.18, 0., x) * smoothstep(0., 0.08, y) * smoothstep(len, len - 0.15, y);
}
float ripples(vec2 px){
  // expanding rings from drops on a jittered grid
  float v = 0.;
  for (int i = 0; i < 2; i++) {
    vec2 g = vec2(26., 12.) * (1. + float(i) * 0.6);
    vec2 c = floor(px / g), f = fract(px / g) - 0.5;
    float ph = fract(t * 0.9 + h(c + float(i)));
    vec2 o = vec2(h(c + 1.), h(c + 2.)) - 0.5;
    float d = length((f - o * 0.6) * vec2(1., 2.4));          // flattened: seen at a low angle
    v += smoothstep(0.06, 0., abs(d - ph * 0.45)) * (1. - ph);
  }
  return v;
}
void main(){
  vec2 px = uv * RES;
  // wind sway: tree/bush pixels shift with height; gusts ride on a slow swell
  float s = texture2D(S, uv).r;
  float gust = 0.55 + 0.45 * sin(t * 0.7) * sin(t * 1.9 + 1.3);
  float sway = s * s * wind * gust * (1. - still);
  vec2 off = vec2(dir * sway * (2.5 + 1.5 * sin(t * 2.3 + px.y * 0.05)), sway * 0.6 * sin(t * 3.1 + px.x * 0.07)) / RES;
  vec2 q = uv - off;
  float wat = texture2D(Wt, uv).r;
  // ripples bend the lake's reflection a little
  float rp = rain * wat * ripples(px);
  q.y += rp * 1.5 / RES.y;
  vec3 col = plate(q);
  // rain: overcast and wet
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, vec3(lum), 0.25 * rain) * (1. - 0.18 * rain);
  float up = texture2D(U, uv).r * (1. - wat);
  vec3 sky = plate(vec2(uv.x, 0.04));
  col = mix(col, col * 0.82 + sky * 0.16, rain * up * 0.6);    // darker soaked ground with a sky sheen
  col += sky * rp * 0.35;
  // streaks at three distances; hidden where something nearer than the layer covers the pixel
  float dm = texture2D(D, uv).r * 400.;                         // scene depth, m (sky = far)
  float r3 = streaks(px, 150., 2.2, 520., 0.55) * step(150., dm) * 0.35
           + streaks(px + 37., 40., 3.5, 820., 0.35) * step(40., dm) * 0.55
           + streaks(px + 91., 10., 6., 1300., 0.18) * step(10., dm) * 0.8;
  float skyL = dot(sky, vec3(0.333));
  col += r3 * rain * (0.18 + 0.5 * skyL);
  gl_FragColor = vec4(col, 1.);
}`;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr); gl.useProgram(pr);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(pr, n);
  const tex = (unit, name) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    gl.uniform1i(U(name), unit); return t; };
  const T = { A: tex(0, "A"), B: tex(1, "B"), D: tex(2, "D"), U: tex(3, "U"), Wt: tex(4, "Wt"), S: tex(5, "S") };
  const upload = (unit, t, img) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img); };
  const load = (src) => new Promise((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = err; i.src = src; });

  Promise.all(["depth", "up", "water", "sway"].map((n) => load(P + n + ".png"))).then(([d, u, w, s]) => {
    upload(2, T.D, d); upload(3, T.U, u); upload(4, T.Wt, w); upload(5, T.S, s);
    let srcA = "", srcB = "", t0 = performance.now();
    const frame = (now) => {
      // follow the plates ending.js picked (it swaps src and sets plateB's opacity)
      if (plateA.complete && plateA.naturalWidth && plateA.currentSrc !== srcA) { upload(0, T.A, plateA); srcA = plateA.currentSrc; }
      if (plateB.complete && plateB.naturalWidth && plateB.currentSrc !== srcB) { upload(1, T.B, plateB); srcB = plateB.currentSrc; }
      if (srcA && srcB) {
        gl.uniform1f(U("k"), +plateB.style.opacity || 0);
        gl.uniform1f(U("t"), (now - t0) / 1000);
        gl.uniform1f(U("rain"), W.rain); gl.uniform1f(U("wind"), W.wind); gl.uniform1f(U("dir"), W.dir);
        gl.uniform1f(U("still"), reduce ? 1 : 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        cv.classList.add("on");
      }
      // nothing moves when it is calm and still: draw on plate changes only
      if (!document.hidden && (W.rain > 0 || W.wind > 0.02) && !reduce) requestAnimationFrame(frame);
      else setTimeout(() => requestAnimationFrame(frame), 500);
    };
    requestAnimationFrame(frame);
  }).catch(() => cv.remove());
})();
