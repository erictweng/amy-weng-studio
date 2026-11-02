// Interactive ending prototype (E2): time-of-day plates + hover "scribe" lettering.
// Data comes from Blender (3d/scripts/ending_plates.py): plates/manifest.json + passes/id.png.
// Test overrides:  ?time=19:30   ?speed=60 (clock runs 60 min per second)
(() => {
  // Embeddable: the scroll page sets window.ENDING_CFG = { base: "ending/", active: false } and flips
  // .active when the film has handed off (hover stays off while the film is playing).
  const CFG = window.ENDING_CFG || { base: "", active: true };
  const ASSETS = CFG.base + "assets/";
  const W = 960, H = 540;                       // render size of plates and passes
  const TZ = "America/Los_Angeles";             // Monterey
  const LABELS = {                              // Eric's mapping
    // Eric: all lower case, informal
    building: { text: "projects",     href: "#/projects" },
    tree:     { text: "me",           href: "#/bio" },       // bio: contact info, form, ...
    bush:     { text: "blog",         href: "#/blog" },
    rock:     { text: "-> fun stuff", href: "#/hobbies" },
  };

  const $ = (id) => document.getElementById(id);
  const stage = $("stage"), plateA = $("plateA"), plateB = $("plateB");
  const svg = $("scribe"), clock = $("clock");
  const q = new URLSearchParams(location.search);
  const AI = q.get("ai") === "1";
  window.ENDING = { layout: () => layout(), boxes: () => boxes, W, H };

  let ids = null;            // Uint8Array W*H of object index (0 = none)
  const names = ["", ...Object.keys(LABELS)];
  const boxes = {};          // name -> {x0,y0,x1,y1} in render pixels
  let hovered = "", tapped = "";

  // ------------------------------------------------------------ load
  Promise.all([
    fetch(ASSETS + "plates/manifest.json").then((r) => r.json()),
    fetch(ASSETS + "passes/passes.json").then((r) => r.json()),
    loadImg(ASSETS + "passes/id.png"),
  ]).then(([man, passes, idImg]) => {
    buildIds(idImg, passes.id_colours);
    startClock(man.plates);
    layout();
    addEventListener("resize", layout);
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerleave", () => setHover(""));
    stage.addEventListener("click", onClick);
    document.querySelectorAll(".hotspots a").forEach((a) => {
      a.addEventListener("focus", () => setHover(a.dataset.id));
      a.addEventListener("blur", () => setHover(""));
    });
  });

  function loadImg(src) {
    return new Promise((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = err; i.src = src; });
  }

  // ------------------------------------------------------------ id mask -> lookup, boxes, glows
  function buildIds(img, colours) {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, W, H).data;
    ids = new Uint8Array(W * H);
    const pal = names.slice(1).map((n) => colours[n]);
    for (let i = 0; i < W * H; i++) {
      const r = px[i * 4], gg = px[i * 4 + 1], b = px[i * 4 + 2];
      for (let k = 0; k < pal.length; k++) {
        const p = pal[k];
        if (Math.abs(r - p[0]) < 40 && Math.abs(gg - p[1]) < 40 && Math.abs(b - p[2]) < 40) { ids[i] = k + 1; break; }
      }
    }
    for (let k = 1; k < names.length; k++) {
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      const m = document.createElement("canvas"); m.width = W; m.height = H;
      const mg = m.getContext("2d"); const md = mg.createImageData(W, H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (ids[y * W + x] !== k) continue;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        const o = (y * W + x) * 4; md.data[o] = md.data[o + 1] = md.data[o + 2] = 255; md.data[o + 3] = 255;
      }
      mg.putImageData(md, 0, 0);
      boxes[names[k]] = { x0, y0, x1, y1 };

    }
  }

  // ------------------------------------------------------------ screen <-> render coords (object-fit: cover)
  function fit() {
    const r = stage.getBoundingClientRect();
    const s = Math.max(r.width / W, r.height / H);
    // panX: 0 = left edge of the render in view, 1 = right edge (phones swipe to pan; 0.5 = centred)
    const px = CFG.panX == null ? 0.5 : CFG.panX;
    return { s, ox: (r.width - W * s) * px, oy: (r.height - H * s) / 2 };
  }
  function toRender(ev) {
    const r = stage.getBoundingClientRect(), f = fit();
    return [Math.floor((ev.clientX - r.left - f.ox) / f.s), Math.floor((ev.clientY - r.top - f.oy) / f.s)];
  }
  function layout() {
    const f = fit();
    // plates + calligraphy are placed as one render-sized box, so panning moves them together
    const box = { inset: "auto", left: f.ox + "px", top: f.oy + "px", width: W * f.s + "px", height: H * f.s + "px" };
    Object.assign(plateA.style, box); Object.assign(plateB.style, box); Object.assign(svg.style, box);
    const fx = document.getElementById("fx"); if (fx) Object.assign(fx.style, box);   // weather layer
    svg.setAttribute("preserveAspectRatio", "none");
    document.querySelectorAll(".hotspots a").forEach((a) => {
      const b = boxes[a.dataset.id]; if (!b) return;
      Object.assign(a.style, {
        left: f.ox + b.x0 * f.s + "px", top: f.oy + b.y0 * f.s + "px",
        width: (b.x1 - b.x0) * f.s + "px", height: (b.y1 - b.y0) * f.s + "px",
      });
    });
  }

  // ------------------------------------------------------------ hover
  function idAt(ev) {
    const [x, y] = toRender(ev);
    if (x < 0 || y < 0 || x >= W || y >= H) return "";
    return names[ids[y * W + x]];
  }
  function onMove(ev) { if (ev.pointerType === "mouse") setHover(idAt(ev)); }
  let lastDown = "mouse";
  addEventListener("pointerdown", (e) => (lastDown = e.pointerType || "mouse"), true);
  function onClick(ev) {
    const id = CFG.active ? idAt(ev) : "";
    if (!id) { setHover(""); tapped = ""; return; }
    // touch: first tap previews, second tap on the same object opens it
    // the click's own pointerType is unreliable for taps in some browsers: use the pointerdown's
    if ((ev.pointerType || lastDown) !== "mouse" && lastDown !== "mouse" && tapped !== id) { ev.preventDefault(); tapped = id; setHover(id); return; }   // the <a> overlay must not open on the first tap
    location.href = LABELS[id].href;
  }
  function setHover(id) {
    if (!CFG.active) id = "";
    if (id === hovered) return;
    hovered = id;
    stage.classList.toggle("pointer", !!id);
    // Eric: no glow at all; the calligraphy is the only indicator
    for (const k of [...live.keys()]) if (k !== id) erase(k);
    if (id) write(id);
  }

  // ------------------------------------------------------------ calligraphy (written on, then erased)
  // Single-line pen strokes come from a Vara-format script font (Satisfy). Each stroke is drawn
  // several times along a 45-degree offset -> a broad-nib look: thick down-strokes, hairline cross-strokes.
  // Strokes are revealed in writing order, at a hand's pace; erasing scrubs an eraser across the words.
  const NS = "http://www.w3.org/2000/svg";
  let FONT = null;
  fetch(CFG.base + "vendor/SatisfySL.json").then((r) => r.json()).then((f) => (FONT = f));
  const NIB = { copies: 9, width: 2.3, angle: -40, stroke: 0.5 };    // in font units: heavier down-strokes
  const SPEED = 95;                                                   // font units per second of pen travel
  const live = new Map();                                             // id -> {g, mask, alive}
  let uid = 0;

  function inkFor(x0, y0, x1, y1) {
    // dark sepia on light backgrounds, warm cream on dark (night) ones; sampled from the plates on screen
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(plateA, 0, 0, W, H);
    g.globalAlpha = +plateB.style.opacity || 0; g.drawImage(plateB, 0, 0, W, H);
    const d = g.getImageData(Math.max(0, x0 | 0), Math.max(0, y0 | 0), Math.max(1, (x1 - x0) | 0), Math.max(1, (y1 - y0) | 0)).data;
    let L = 0; for (let i = 0; i < d.length; i += 4) L += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return L / (d.length / 4) > 105 ? "#3b2414" : "#f4e7cf";
  }

  function layoutText(text) {
    // like Vara: each glyph is placed by its real ink box and advanced by its ink width, so script
    // letters join up instead of floating apart. Returns strokes in font units (baseline y = 0).
    const probe = document.createElementNS(NS, "g"); svg.appendChild(probe);
    const out = []; let x = 0, prev = "";
    for (const ch of text) {
      if (ch === " ") { x += FONT.p.space * 0.8; continue; }
      const gl = FONT.c[ch.charCodeAt(0)]; if (!gl) continue;
      if (ch === ">" && prev === "-") x -= 1.6;          // kern the arrow: shaft meets its head
      prev = ch;
      const g = document.createElementNS(NS, "g"); probe.appendChild(g);
      gl.paths.forEach((p) => { const e = document.createElementNS(NS, "path"); e.setAttribute("d", p.d);
        e.setAttribute("transform", `translate(${p.mx} ${-p.my})`); g.appendChild(e); });
      // place by the letter BODY (ink at or above the baseline), not the full box: descender loops of
      // p / j / g / f swing far left and would push the letter away from its neighbour ("pro jects")
      let lo = Infinity, hi = -Infinity;
      for (const e of g.children) {
        const L = e.getTotalLength(), m = e.transform.baseVal.consolidate()?.matrix;
        for (let i = 0; i <= 40; i++) {
          const pt = e.getPointAtLength((L * i) / 40), px = pt.x + (m ? m.e : 0), py = pt.y + (m ? m.f : 0);
          if (py <= 1.5) { lo = Math.min(lo, px); hi = Math.max(hi, px); }
        }
      }
      if (!isFinite(lo)) { const bb = g.getBBox(); lo = bb.x; hi = bb.x + bb.width; }
      for (const p of gl.paths) out.push({ d: p.d, x: x - lo + p.mx, y: -p.my });
      x += hi - lo + 0.6;
    }
    probe.remove();
    return { strokes: out, width: x };
  }

  function write(id) {
    if (!FONT) return;
    const prev = live.get(id); if (prev) { prev.alive = false; prev.g.remove(); prev.mask.remove(); }
    const b = boxes[id], label = LABELS[id].text;
    const size = 0.6 * 0.75 * Math.max(34, Math.min(62, (b.x1 - b.x0) * 0.42));   // Eric: 25% smaller than v1, then 40% smaller
    const k = size / FONT.p.lh * 1.15;                                         // font units -> render px
    const { strokes, width } = layoutText(label);
    const wpx = width * k, asc = 22 * k, desc = (/[gjpqyf]/.test(label) ? 10 : 2) * k;
    // placement: centred a clear gap above the object (measured from the descenders); beside the top if
    // there is no comfortable room above (the building's spire); the rock's label goes BELOW it, over
    // the calm water, instead of over the busy cliff
    let x = (b.x0 + b.x1) / 2 - wpx / 2, y = b.y0 - 12 - desc;
    if (id === "rock") { y = b.y1 + 26 + asc; x = b.x0 + 4; }
    else if (y - asc < 40) {
      y = b.y0 + asc + 6;
      let edge = b.x0; const kk = names.indexOf(id);
      for (let yy = Math.max(0, (y - asc) | 0); yy < Math.min(H, y + 4); yy++)
        for (let xx = b.x1; xx >= b.x0; xx--) if (ids[yy * W + xx] === kk) { edge = Math.max(edge, xx); break; }
      x = edge + 20;
    }
    x = Math.max(56, Math.min(W - 56 - wpx, x));
    const ink = inkFor(x, y - asc, x + wpx, y + 6 * k);

    const n = ++uid;
    const mask = document.createElementNS(NS, "mask"); mask.id = "erase" + n;
    mask.setAttribute("maskUnits", "userSpaceOnUse");
    const bg = document.createElementNS(NS, "rect");
    Object.entries({ x: x - 20, y: y - asc - 20, width: wpx + 40, height: asc + 40 + 10 * k, fill: "#fff" }).forEach(([a, v]) => bg.setAttribute(a, v));
    mask.appendChild(bg);
    (svg.querySelector("defs") || svg.appendChild(document.createElementNS(NS, "defs"))).appendChild(mask);

    // the mask must sit on an UNtransformed group: mask userSpace = the referencing element's own space
    const outer = document.createElementNS(NS, "g");
    outer.setAttribute("mask", `url(#${mask.id})`);
    const g = document.createElementNS(NS, "g");
    g.setAttribute("transform", `translate(${x} ${y}) scale(${k}) rotate(-3)`);
    g.setAttribute("fill", "none"); g.setAttribute("stroke", ink);
    g.setAttribute("stroke-linecap", "round"); g.setAttribute("stroke-linejoin", "round");
    g.setAttribute("stroke-width", NIB.stroke);
    outer.appendChild(g); svg.appendChild(outer);
    const rad = (NIB.angle * Math.PI) / 180;
    const seq = strokes.map((st) => {
      const copies = [];
      for (let c = 0; c < NIB.copies; c++) {
        const t = (c / (NIB.copies - 1) - 0.5) * NIB.width;
        const p = document.createElementNS(NS, "path");
        p.setAttribute("d", st.d);
        p.setAttribute("transform", `translate(${st.x + Math.cos(rad) * t} ${st.y + Math.sin(rad) * t})`);
        g.appendChild(p); copies.push(p);
      }
      const len = copies[0].getTotalLength();
      copies.forEach((p) => { p.style.strokeDasharray = len + 0.5; p.style.strokeDashoffset = len + 0.5; });
      return { copies, len };
    });
    // the eraser follows the REAL ink box (descender loops and the arrow can reach past the layout box)
    const ib = outer.getBBox();
    bg.setAttribute("x", ib.x - 30); bg.setAttribute("y", ib.y - 30); bg.setAttribute("width", ib.width + 60); bg.setAttribute("height", ib.height + 60);
    const entry = { g: outer, mask, alive: true, x, y, wpx, asc, k, ib };
    live.set(id, entry);

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      seq.forEach((s) => s.copies.forEach((p) => (p.style.strokeDashoffset = 0))); return;
    }
    const total = seq.reduce((a, s) => a + s.len, 0);
    const SIZE0 = 0.75 * Math.max(34, Math.min(62, (b.x1 - b.x0) * 0.42)) / FONT.p.lh * 1.15;   // pace of the previous size
    const dur = Math.max(650, Math.min(1700, ((total * SIZE0 / k) / SPEED) * 1000)) / 2;          // Eric: 2x faster
    const t0 = performance.now();
    const step = (now) => {
      if (!entry.alive) return;
      // ease: the hand starts and finishes a little slower
      let u = Math.min(1, (now - t0) / dur); u = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      let pen = u * total;
      for (const s of seq) {
        const d = Math.max(0, Math.min(s.len, pen)); pen -= s.len;
        const off = s.len + 0.5 - d;
        s.copies.forEach((p) => (p.style.strokeDashoffset = off));
      }
      if (u < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function erase(id) {
    const e = live.get(id); if (!e || !e.alive) return;
    live.delete(id); e.alive = false;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { e.g.remove(); e.mask.remove(); return; }
    // Eric: keep the erasing motion, no eraser drawn: the ink is rubbed out along a scrubbing path
    const T = Math.max(900, Math.min(1600, (e.ib.width / 0.6) * 9)) / 2;   // Eric: 2x faster (pace of the previous size)
    const x0 = e.ib.x - 4, x1 = e.ib.x + e.ib.width + 4;
    const r = Math.max(8, e.ib.height * 0.3);
    const yTop = e.ib.y + r * 0.55, yBot = e.ib.y + e.ib.height - r * 0.55;     // scrub covers the whole ink box
    const strokesN = Math.max(4, Math.ceil((x1 - x0) / (r * 1.2)));   // each up/down pass overlaps the last
    let lastU = null;
    const t0 = performance.now();
    const step = (now) => {
      const u = Math.min(1, (now - t0) / T);
      const at = (v) => [x0 + (x1 - x0) * v, yTop + (yBot - yTop) * (0.5 - 0.5 * Math.cos(v * strokesN * Math.PI * 2))];
      const [px, py] = at(u);
      // rub out along the TRUE zig-zag since the last frame (sampled finely, so slow frames can't cut corners)
      const from = lastU == null ? u : lastU;
      const n = Math.max(1, Math.ceil(((u - from) * strokesN * 2 * (yBot - yTop + (x1 - x0) / strokesN)) / (r * 0.4)));
      for (let i = lastU == null ? 0 : 1; i <= n; i++) {
        const [cx, cy] = at(from + ((u - from) * i) / n);
        const c = document.createElementNS(NS, "circle");
        c.setAttribute("cx", cx); c.setAttribute("cy", cy); c.setAttribute("r", r); c.setAttribute("fill", "#000");
        e.mask.appendChild(c);
      }
      lastU = u;
      if (u < 1) return requestAnimationFrame(step);
      if (q.has("debug")) {          // QA: count ink samples the eraser never touched
        const cs = [...e.mask.querySelectorAll("circle")].map((c) => [+c.getAttribute("cx"), +c.getAttribute("cy")]);
        const svgM = svg.getScreenCTM().inverse(); let miss = 0, tot = 0;
        e.g.querySelectorAll("path").forEach((p, i) => {
          if (i % NIB.copies) return;
          const L = p.getTotalLength(), M = svgM.multiply(p.getScreenCTM());
          for (let j = 0; j <= 20; j++) {
            const pt = p.getPointAtLength((L * j) / 20), x = M.a * pt.x + M.c * pt.y + M.e, y = M.b * pt.x + M.d * pt.y + M.f; tot++;
            if (!cs.some(([cx, cy]) => (cx - x) ** 2 + (cy - y) ** 2 <= r * r)) miss++;
          }
        });
        console.log(`ERASE ${id} missed ${miss}/${tot}`);
      }
      e.g.remove(); e.mask.remove();
    };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------ time of day
  function startClock(plates) {
    const day = plates.filter((p) => p.time !== "night").map((p) => ({ ...p, m: hm(p.time) }));
    const night = plates.find((p) => p.time === "night");
    const fixed = q.get("time"), speed = +q.get("speed") || 0;
    const start = fixed ? hm(fixed) : nowMinutes();
    const t0 = performance.now();
    let last = "";
    const tick = () => {
      let m = speed ? (start + ((performance.now() - t0) / 1000) * speed) % 1440 : fixed ? start : nowMinutes();
      const [a, b, k] = pick(day, night, m);
      if (AI) {                    // ?ai=1 test: one realistic plate = the AI film's last frame
        if (plateA.dataset.f !== "ai") { plateA.src = ASSETS + "plates_ai/day.jpg"; plateA.dataset.f = "ai"; }
        plateB.style.opacity = "0"; setTimeout(tick, 20000); return;
      }
      if (plateA.dataset.f !== a.file) { plateA.src = ASSETS + "plates/" + a.file; plateA.dataset.f = a.file; }
      if (plateB.dataset.f !== b.file) { plateB.src = ASSETS + "plates/" + b.file; plateB.dataset.f = b.file; }
      plateB.style.opacity = k.toFixed(3);
      const label = `Monterey ${fmt(m)}${fixed || speed ? " (override)" : ""}`;
      if (label !== last) { clock.textContent = label; last = label; }
      setTimeout(tick, speed ? 50 : 20000);
    };
    tick();
  }
  // returns [plate under, plate over, opacity of the over plate]
  function pick(day, night, m) {
    const first = day[0], lastP = day[day.length - 1], FADE = 30;
    if (m < first.m - FADE || m > lastP.m + FADE) return [night, night, 0];
    if (m < first.m) return [night, first, (m - (first.m - FADE)) / FADE];
    if (m > lastP.m) return [lastP, night, (m - lastP.m) / FADE];
    for (let i = 0; i < day.length - 1; i++) {
      if (m >= day[i].m && m <= day[i + 1].m) return [day[i], day[i + 1], (m - day[i].m) / (day[i + 1].m - day[i].m)];
    }
    return [lastP, lastP, 0];
  }
  function hm(s) { const [h, mm] = s.split(":").map(Number); return h * 60 + mm; }
  function fmt(m) { m = Math.floor(m); return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
  function nowMinutes() {
    const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date());
    return +p.find((x) => x.type === "hour").value * 60 + +p.find((x) => x.type === "minute").value;
  }
})();
