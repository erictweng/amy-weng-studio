// Scroll page: scrolling scrubs the film, then hands off to the live ending.
//  - Version: one of five lighting versions of the film, picked by Monterey's sun altitude right now
//    (same rig as the ending plates, so the film's last frame == that version's plate).
//  - Hand-off (last HANDOFF of the scroll): the live ending (plates for the exact current time)
//    fades in over the film's final frame. Same camera and crop, so only the light moves.
//  - Hover labels only turn on at the very bottom; scrolling back up turns them off and rewinds.
// Test overrides (shared with ending.js): ?time=HH:MM   ?v=dawn|day|golden|dusk|night
(() => {
  const VERSIONS = ["dawn", "day", "golden", "dusk", "night"];
  const HANDOFF = 0.08;          // fraction of the scroll used for the hand-off
  const TZ = "America/Los_Angeles";
  const q = new URLSearchParams(location.search);
  const film = document.getElementById("film");
  const stage = document.getElementById("stage");
  const track = document.getElementById("track");
  const links = [...document.querySelectorAll(".hotspots a")];
  const RW = 960, RH = 540;       // render aspect of film + plates
  // narrow screens: during the film the view follows the building (per-frame track from Blender,
  // 3d/scripts/focus_track.py), so the subject never drifts out of a portrait crop
  let FOCUS = null;
  fetch("focus.json").then((r) => r.json()).then((d) => {
    const c = d.x.map(([a, b]) => (a + b) / 2), K = 12;            // smoothed centre per frame
    FOCUS = c.map((_, i) => { let s = 0, n = 0; for (let j = i - K; j <= i + K; j++) if (c[j] != null) { s += c[j]; n++; } return s / n; });
  });
  if (["time", "v", "debug"].some((k) => q.has(k))) document.documentElement.classList.add("debug");

  // ------------------------------------------------------------ phones: swipe to pan the final scene
  // The film is wide; a portrait phone sees about a quarter of it. During the hand-off the view glides
  // from centre to PHONE_PAN; once live, a sideways swipe pans across the whole scene.
  let pan = 0.5, userPan = null, panGoal = null, drag = null, dragged = false;
  const view = () => { const r = stage.getBoundingClientRect(); const s = Math.max(r.width / RW, r.height / RH); return { vf: r.width / (RW * s), slack: Math.max(0, RW * s - r.width) }; };
  const slack = () => view().slack;
  // pan value that centres render-x fraction c (0..1) on screen
  const panFor = (c) => { const { vf } = view(); return vf >= 1 ? 0.5 : Math.min(1, Math.max(0, (c - vf / 2) / (1 - vf))); };
  // swipe stops: each object centred (sorted left to right)
  const stops = () => { const B = window.ENDING ? window.ENDING.boxes() : {}; const W0 = window.ENDING ? window.ENDING.W : RW;
    return Object.values(B).map((b) => panFor((b.x0 + b.x1) / 2 / W0)).sort((a, b) => a - b); };
  stage.addEventListener("pointerdown", (e) => { if (live && slack() > 0) { drag = { x: e.clientX, p: pan }; dragged = false; } });
  addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 8) dragged = true;
    if (dragged) { userPan = Math.min(1, Math.max(0, drag.p - dx / slack())); panGoal = null; }
  });
  addEventListener("pointerup", () => {
    if (drag && dragged && userPan != null) {
      // settle on the nearest object in the swipe's direction, so a stop always frames a whole object
      const st = stops(), dir = Math.sign(userPan - drag.p);
      const ahead = st.filter((s) => (dir >= 0 ? s >= userPan - 0.02 : s <= userPan + 0.02));
      const pool = ahead.length ? ahead : st;
      panGoal = { to: pool.reduce((a, s) => (Math.abs(s - userPan) < Math.abs(a - userPan) ? s : a), pool[0]) };
    }
    drag = null;
  });
  addEventListener("pointercancel", () => (drag = null));
  // a swipe is not a tap: swallow the click that follows it (capture phase, before ending.js sees it)
  stage.addEventListener("click", (e) => { if (dragged) { e.stopImmediatePropagation(); dragged = false; } }, true);
  function applyPan(p) {
    if (Math.abs(p - pan) < 1e-4 && film.dataset.pan) return;
    pan = p; film.dataset.pan = "1";
    film.style.objectPosition = `${(p * 100).toFixed(2)}% 50%`;
    window.ENDING_CFG.panX = p;
    window.ENDING && window.ENDING.layout();
  }

  // ------------------------------------------------------------ which version
  function nowMinutes() {
    if (q.get("time")) { const [h, m] = q.get("time").split(":").map(Number); return h * 60 + m; }
    const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date());
    return +p.find((x) => x.type === "hour").value * 60 + +p.find((x) => x.type === "minute").value;
  }
  function sunAlt(plates, m) {
    // interpolate the plate manifest (sun altitude every 15 min); outside it the sun is well down
    const day = plates.filter((p) => p.time !== "night").map((p) => ({ m: hm(p.time), alt: p.alt }));
    if (m <= day[0].m) return day[0].alt - (day[0].m - m) * 0.2;
    if (m >= day[day.length - 1].m) return day[day.length - 1].alt - (m - day[day.length - 1].m) * 0.2;
    for (let i = 0; i < day.length - 1; i++)
      if (m <= day[i + 1].m) { const k = (m - day[i].m) / (day[i + 1].m - day[i].m); return day[i].alt + k * (day[i + 1].alt - day[i].alt); }
  }
  function versionFor(alt, m) {
    const evening = m >= 13 * 60;
    if (alt < -7) return "night";
    if (!evening) return alt < 4 ? "dawn" : "day";
    if (alt < -1) return "dusk";
    if (alt < 12) return "golden";
    return "day";
  }
  const hm = (s) => { const [h, mm] = s.split(":").map(Number); return h * 60 + mm; };

  fetch("ending/assets/plates/manifest.json").then((r) => r.json()).then((man) => {
    const m = nowMinutes();
    // ?ai=1: test the AI-generated film (Kling, day only so far) and its realistic ending
    const ai = q.get("ai") === "1";
    const v = ai ? "day" : VERSIONS.includes(q.get("v")) ? q.get("v") : versionFor(sunAlt(man.plates, m), m);
    document.documentElement.dataset.version = v;
    film.src = ai ? `film/ai_${v}.mp4` : `film/${v}.mp4`;
    film.load();
  });

  // ------------------------------------------------------------ scroll -> film time
  let target = 0, shown = -1, live = false;
  const progress = () => {
    const max = track.offsetHeight - innerHeight;
    return max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
  };
  function frame() {
    const p = progress();
    const filmP = Math.min(1, p / (1 - HANDOFF));
    const dur = film.duration || 0;
    // the last frame is held during the hand-off (a hair before the end: some decoders show black at duration)
    target = dur ? Math.min(dur - 0.02, filmP * dur) : 0;
    if (dur && !film.seeking && Math.abs(film.currentTime - target) > 0.01) film.currentTime = target;

    // hand-off: the live ending fades in over the final frame
    const h = Math.max(0, Math.min(1, (p - (1 - HANDOFF)) / (HANDOFF * 0.75)));
    if (h !== shown) { stage.style.opacity = h.toFixed(3); shown = h; }
    // pan: centred during the film, glides to PHONE_PAN in the hand-off (wide screens have no slack,
    // so this is a no-op there), then follows the user's swipe
    const narrow = slack() > 0;
    let autoPan = 0.5;
    if (narrow && FOCUS && dur) autoPan = panFor(FOCUS[Math.min(FOCUS.length - 1, Math.round((target / dur) * (FOCUS.length - 1)))]);
    if (live && panGoal != null && !drag) {
      // time-based settle (~0.3 s, ease-out): lands on the stop regardless of frame rate
      if (panGoal.t0 == null) Object.assign(panGoal, { t0: performance.now(), from: userPan });
      const u = Math.min(1, (performance.now() - panGoal.t0) / 300), e = 1 - Math.pow(1 - u, 3);
      userPan = panGoal.from + (panGoal.to - panGoal.from) * e;
      if (u >= 1) { userPan = panGoal.to; panGoal = null; }
    }
    applyPan(live && userPan != null ? userPan : autoPan);
    const nowLive = p > 0.995;
    if (nowLive !== live) {
      live = nowLive;
      window.ENDING_CFG.active = live;
      stage.classList.toggle("live", live);
      links.forEach((a) => (a.tabIndex = live ? 0 : -1));
      if (!live) { stage.dispatchEvent(new PointerEvent("pointerleave")); userPan = null; panGoal = null; }   // rub out any label; pan resets
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
