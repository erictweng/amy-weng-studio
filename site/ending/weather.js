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
// rain streaks: one layer. Columns get their own phase + speed and cells are jittered, so no rows or
// grid show; the whole layer leans with the wind (tan of 5..25 deg).
float streaks(vec2 px, float width, float len, float speed, float dens, float seed){
  float slope = dir * tan(radians(5. + 20. * wind));
  vec2 g = vec2(width * 6., len * 2.6);
  vec2 p = px; p.x += p.y * slope;
  float col = floor(p.x / g.x);
  float hc = h(vec2(col, seed));
  p.y += hc * g.y * 13. + t * speed * (0.75 + 0.5 * hc) * (1. - still);
  vec2 c = vec2(col, floor(p.y / g.y)), f = fract(p / g);
  float r = h(c + seed); if (r > dens) return 0.;
  float cx = 0.2 + 0.6 * h(c + seed + 7.);
  float x = abs(f.x - cx) * g.x;
  float L = (0.45 + 0.5 * h(c + seed + 3.)) * len / g.y;
  float y0 = 0.5 * h(c + seed + 5.) * (1. - L);
  float y = f.y - y0;
  float a = smoothstep(width * 0.5, 0., x) * smoothstep(0., L * 0.25, y) * smoothstep(L, L * 0.55, y);
  return a * (0.55 + 0.45 * h(c + seed + 9.));
}
uniform float DROPS;
float ripples(vec2 px){
  // sparse drops on a jittered grid: each ring has its own size, start and short life, and is
  // flattened (the lake is seen at a low angle). Near water (lower on screen) gets bigger rings.
  float v = 0.;
  float nearK = 0.6 + 0.8 * smoothstep(0.45, 0.95, px.y / RES.y);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 g = vec2(46., 15.) * (1. + fi * 0.5) * nearK;
    vec2 pp = px + vec2(fi * 17., fi * 7.);
    vec2 c = floor(pp / g), f = fract(pp / g) - 0.5;
    float life = 0.7 + 0.8 * h(c + fi * 5.3);
    float ph = fract(t / life + h(c + fi * 3.1));
    float on = step(h(c + fi * 11.7 + floor(t / life + h(c + fi * 3.1))), DROPS);   // share of cells with a drop
    vec2 o = (vec2(h(c + 1.), h(c + 2.)) - 0.5) * 0.5;
    float R = (0.25 + 0.2 * h(c + 4.)) * ph;
    float d = length((f - o) * vec2(1., g.y / g.x * 2.8));
    v += on * smoothstep(0.035, 0.0, abs(d - R)) * pow(1. - ph, 2.);
  }
  return min(v, 1.);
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
  // soft shore: average the lake mask around the pixel so rings fade out before the bank
  float shore = 0.;
  for (int i = 0; i < 4; i++) { vec2 d4 = vec2(i == 0 ? 5. : i == 1 ? -5. : 0., i == 2 ? 3. : i == 3 ? -3. : 0.) / RES; shore += texture2D(Wt, uv + d4).r; }
  shore = smoothstep(0.5, 1., shore * 0.25) * wat;
  float far = 1. - smoothstep(0.45, 0.9, uv.y);                 // far water: fainter rings
  float rp = rain * shore * ripples(px) * (1. - 0.6 * far);
  q.y += rp * 2.5 / RES.y;
  vec3 col = plate(q);
  // rain: overcast and wet. Darken gently (less in low light so dusk/night don't go muddy) and pull
  // a little of the sky's colour into everything, as overcast light does.
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  // sky colour above this pixel, averaged over a wide patch (a single texel picked up stars at night
  // and drew a full-height bright line under each one)
  vec3 sky = vec3(0.);
  for (int i = 0; i < 5; i++) for (int j = 0; j < 3; j++)
    sky += plate(vec2(clamp(uv.x + (float(i) - 2.) * 0.03, 0.01, 0.99), 0.05 + float(j) * 0.05));
  sky /= 15.;
  float skyL = dot(sky, vec3(0.333));
  col = mix(col, vec3(lum), 0.18 * rain) * (1. - rain * (0.06 + 0.12 * smoothstep(0.15, 0.6, lum)));
  col = mix(col, col * (0.6 + 0.8 * sky / max(skyL, 0.05)), 0.12 * rain);
  // wet sheen: up-facing ground reflects the sky, more on far ground (grazing view)
  float up = texture2D(U, uv).r * (1. - wat);
  // wet surfaces: darker albedo plus a sky reflection, stronger at grazing angles (far ground)
  float wet = rain * up * (0.18 + 0.22 * smoothstep(0.65, 0.45, uv.y));
  col = mix(col * (1. - 0.12 * rain * up), sky, wet);
  // ripples: bright sky-coloured rings on the lake
  col += (sky * 0.4 + 0.03) * rp;
  // streaks at three distances, hidden where something nearer covers the pixel.
  // far: thin, short, faint. near: long, bright, sparse.
  float dm = texture2D(D, uv).r * 400.;
  float heavy = 0.55 + 0.75 * rain;                               // more, longer drops in heavy rain
  float r3 = streaks(px, 1.1, 9. * heavy, 600., min(0.85, 0.5 * heavy), 1.) * step(150., dm) * 0.28
           + streaks(px, 1.7, 18. * heavy, 950., min(0.6, 0.32 * heavy), 2.) * step(40., dm) * 0.5
           + streaks(px, 2.6, 40. * heavy, 1500., min(0.25, 0.12 * heavy), 3.) * step(10., dm) * 0.85;
  col += r3 * rain * (0.24 + 0.5 * skyL);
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
        gl.uniform1f(U("rain"), W.rain); gl.uniform1f(U("DROPS"), 0.25 + 0.5 * W.rain); gl.uniform1f(U("wind"), W.wind); gl.uniform1f(U("dir"), W.dir);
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
