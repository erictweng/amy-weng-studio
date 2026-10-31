// Interactive ending prototype (E2): time-of-day plates + hover "scribe" lettering.
// Data comes from Blender (3d/scripts/ending_plates.py): plates/manifest.json + passes/id.png.
// Test overrides:  ?time=19:30   ?speed=60 (clock runs 60 min per second)
(() => {
  const ASSETS = "assets/";
  const W = 960, H = 540;                       // render size of plates and passes
  const TZ = "America/Los_Angeles";             // Monterey
  const LABELS = {                              // Eric's mapping
    building: { text: "Projects", href: "#/projects" },
    tree:     { text: "Bio",      href: "#/bio" },       // contact info, form, ...
    bush:     { text: "Blog",     href: "#/blog" },
    rock:     { text: "Hobbies",  href: "#/hobbies" },
  };

  const $ = (id) => document.getElementById(id);
  const stage = $("stage"), plateA = $("plateA"), plateB = $("plateB");
  const glow = $("glow"), svg = $("scribe"), clock = $("clock");
  const q = new URLSearchParams(location.search);

  let ids = null;            // Uint8Array W*H of object index (0 = none)
  const names = ["", ...Object.keys(LABELS)];
  const boxes = {};          // name -> {x0,y0,x1,y1} in render pixels
  const glowImgs = {};       // name -> canvas with that object's glow
  let hovered = "", tapped = "";

  // ------------------------------------------------------------ load
  Promise.all([
    fetch(ASSETS + "plates/manifest.json").then((r) => r.json()),
    fetch(ASSETS + "passes/passes.json").then((r) => r.json()),
    loadImg(ASSETS + "passes/id.png"),
    document.fonts.load('64px "Kalam"'),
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
      // glow = warm rim light OUTSIDE the silhouette (object keeps its own colours) + a faint warm tint
      const gl = document.createElement("canvas"); gl.width = W; gl.height = H;
      const gx = gl.getContext("2d");
      gx.filter = "blur(6px)"; gx.drawImage(m, 0, 0); gx.drawImage(m, 0, 0); gx.filter = "none";
      gx.globalCompositeOperation = "destination-out"; gx.drawImage(m, 0, 0);          // halo only outside
      gx.globalCompositeOperation = "source-in"; gx.fillStyle = "rgba(255,226,170,0.95)"; gx.fillRect(0, 0, W, H);
      gx.globalCompositeOperation = "source-over";
      const tint = document.createElement("canvas"); tint.width = W; tint.height = H;
      const tx = tint.getContext("2d"); tx.drawImage(m, 0, 0);
      tx.globalCompositeOperation = "source-in"; tx.fillStyle = "rgba(255,200,130,0.10)"; tx.fillRect(0, 0, W, H);
      gx.drawImage(tint, 0, 0);
      glowImgs[names[k]] = gl;
    }
    glow.width = W; glow.height = H;
  }

  // ------------------------------------------------------------ screen <-> render coords (object-fit: cover)
  function fit() {
    const r = stage.getBoundingClientRect();
    const s = Math.max(r.width / W, r.height / H);
    return { s, ox: (r.width - W * s) / 2, oy: (r.height - H * s) / 2 };
  }
  function toRender(ev) {
    const r = stage.getBoundingClientRect(), f = fit();
    return [Math.floor((ev.clientX - r.left - f.ox) / f.s), Math.floor((ev.clientY - r.top - f.oy) / f.s)];
  }
  function layout() {
    const f = fit();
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
  function onClick(ev) {
    const id = idAt(ev);
    if (!id) { setHover(""); tapped = ""; return; }
    // touch: first tap previews, second tap on the same object opens it
    if (ev.pointerType !== "mouse" && tapped !== id) { tapped = id; setHover(id); return; }
    location.href = LABELS[id].href;
  }
  function setHover(id) {
    if (id === hovered) return;
    hovered = id;
    stage.classList.toggle("pointer", !!id);
    const g = glow.getContext("2d"); g.clearRect(0, 0, W, H);
    if (id) { g.drawImage(glowImgs[id], 0, 0); glow.classList.add("on"); } else glow.classList.remove("on");
    [...svg.querySelectorAll("text.write")].forEach((t) => { t.classList.replace("write", "erase"); setTimeout(() => t.remove(), 220); });
    if (id) write(id);
  }

  // scribe: outline traced (stroke dash) while a pen-wipe mask reveals left -> right, then ink fills
  let maskN = 0;
  function write(id) {
    const b = boxes[id], label = LABELS[id].text;
    const size = Math.max(34, Math.min(62, (b.x1 - b.x0) * 0.42));
    let cx = (b.x0 + b.x1) / 2;
    // y is the text BASELINE: lift it by the descender (the "j" in Projects) + the slant so the gap is real
    let y = b.y0 - 30 - size * 0.32;
    let anchor = "middle";
    if (y - size < 8) {
      // no room above (the building's spire nearly reaches the frame top): write it BESIDE the top of
      // the object instead, starting just right of the silhouette at that height
      y = b.y0 + size * 1.1;
      let edge = b.x0;
      for (let yy = Math.max(0, Math.floor(y - size)); yy < Math.min(H, y + 4); yy++)
        for (let x = b.x1; x >= b.x0; x--) if (ids[yy * W + x] === names.indexOf(id)) { edge = Math.max(edge, x); break; }
      cx = edge + 22; anchor = "start";
    }
    const ns = "http://www.w3.org/2000/svg";
    const mid = "pen" + ++maskN;
    const mask = document.createElementNS(ns, "mask"); mask.id = mid;
    const rect = document.createElementNS(ns, "rect");
    rect.setAttribute("y", y - size * 1.3); rect.setAttribute("height", size * 1.8); rect.setAttribute("fill", "#fff");
    mask.appendChild(rect);
    const defs = svg.querySelector("defs") || svg.appendChild(document.createElementNS(ns, "defs"));
    defs.appendChild(mask);
    const t = document.createElementNS(ns, "text");
    t.textContent = label;
    t.setAttribute("x", cx); t.setAttribute("y", y); t.setAttribute("text-anchor", anchor);
    t.setAttribute("font-size", size);
    t.setAttribute("transform", `rotate(-4 ${cx} ${y})`);                 // a slight hand-written slant
    t.setAttribute("mask", `url(#${mid})`);
    t.style.setProperty("--len", 420); t.style.strokeDasharray = 420;
    svg.appendChild(t);
    let bb = t.getBBox();
    const SAFE = 56;                                     // keep labels inside a safe margin
    const shift = Math.max(0, SAFE - bb.x) - Math.max(0, bb.x + bb.width - (W - SAFE));
    if (shift) { cx += shift; t.setAttribute("x", cx); t.setAttribute("transform", `rotate(-4 ${cx} ${y})`); bb = t.getBBox(); }
    const x0 = bb.x - 6, w = bb.width + 12, T = 900;
    rect.setAttribute("x", x0); rect.setAttribute("width", 0);
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / T);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;      // ease in-out like a hand
      rect.setAttribute("width", w * e);
      if (k < 1 && t.isConnected) requestAnimationFrame(step); else if (!t.isConnected) mask.remove();
    };
    requestAnimationFrame(step);
    t.classList.add("write");
    t.addEventListener("animationend", () => {}, { once: true });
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
