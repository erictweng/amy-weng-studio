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
  const STOPS = q.get("ai") === "1";
  // phones / small screens: 720p film and clips (1080p 60 fps is a heavy decode + download there)
  const PHONE = Math.min(screen.width, screen.height) < 600 || matchMedia("(pointer: coarse)").matches;   // stop-by-stop intro + AI world build (see "stops" below)
  if (STOPS) document.documentElement.classList.add("stops");
  fetch(STOPS ? "focus_stops.json" : "focus.json").then((r) => r.json()).then((d) => {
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
  // The film and the transition clips sit in one .reel box sized like object-fit: cover, and the pan
  // moves that box with a GPU transform (re-positioning the <video>s' object-position every frame
  // made phones stutter). Same maths as object-position p% 50%: offset = -p * horizontal slack.
  const reel = document.getElementById("reel");
  let reelKey = "";
  function layoutReel() {
    const r = stage.getBoundingClientRect(), s = Math.max(r.width / RW, r.height / RH);
    const key = `${r.width}x${r.height}`; if (key === reelKey) return; reelKey = key;
    reel.style.width = `${RW * s}px`; reel.style.height = `${RH * s}px`;
    reel.style.top = `${(r.height - RH * s) / 2}px`;
  }
  function applyPan(p) {
    layoutReel();
    if (Math.abs(p - pan) < 1e-4 && film.dataset.pan) return;
    pan = p; film.dataset.pan = "1";
    reel.style.transform = `translate3d(${(-p * slack()).toFixed(2)}px,0,0)`;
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
    film.src = ai ? `film/ai_${v}${PHONE ? "_m" : ""}.mp4` : `film/${v}.mp4`;
    film.load();
  });

  // ------------------------------------------------------------ scroll -> film time
  let target = 0, shown = -1, live = false;
  const progress = () => {
    const max = track.offsetHeight - innerHeight;
    return max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
  };
  function frame() {
    const dur = film.duration || 0;
    let h, wantLive;
    if (STOPS) {
      const s = stopsTick(dur); target = s.t; h = s.h; wantLive = s.live;
    } else {
      const p = progress();
      const filmP = Math.min(1, p / (1 - HANDOFF));
      // the last frame is held during the hand-off (a hair before the end: some decoders show black at duration)
      target = dur ? Math.min(dur - 0.02, filmP * dur) : 0;
      if (dur && !film.seeking && Math.abs(film.currentTime - target) > 0.01) film.currentTime = target;
      // hand-off: the live ending fades in over the final frame
      h = Math.max(0, Math.min(1, (p - (1 - HANDOFF)) / (HANDOFF * 0.75)));
      wantLive = p > 0.995;
    }
    if (h !== shown) { stage.style.opacity = h.toFixed(3); shown = h; }
    // pan: centred during the film, glides to PHONE_PAN in the hand-off (wide screens have no slack,
    // so this is a no-op there), then follows the user's swipe
    const narrow = slack() > 0;
    let autoPan = 0.5;
    if (narrow && FOCUS && dur) autoPan = panFor(focusAt(target, dur));
    if (live && panGoal != null && !drag) {
      // time-based settle (~0.3 s, ease-out): lands on the stop regardless of frame rate
      if (panGoal.t0 == null) Object.assign(panGoal, { t0: performance.now(), from: userPan });
      const u = Math.min(1, (performance.now() - panGoal.t0) / 300), e = 1 - Math.pow(1 - u, 3);
      userPan = panGoal.from + (panGoal.to - panGoal.from) * e;
      if (u >= 1) { userPan = panGoal.to; panGoal = null; }
    }
    applyPan(live && userPan != null ? userPan : autoPan);
    const nowLive = wantLive;
    if (nowLive !== live) {
      live = nowLive;
      window.ENDING_CFG.active = live;
      stage.classList.toggle("live", live);
      links.forEach((a) => (a.tabIndex = live ? 0 : -1));
      if (!live) { stage.dispatchEvent(new PointerEvent("pointerleave")); userPan = null; panGoal = null; }   // rub out any label; pan resets
    }
    requestAnimationFrame(frame);
  }
  function focusAt(t, dur) {
    if (!STOPS) return FOCUS[Math.min(FOCUS.length - 1, Math.round((t / dur) * (FOCUS.length - 1)))];
    // frames 1-264 are Blender (track is exact); the AI build after that glides to the end framing
    const fr = Math.round(t * 24);
    if (fr < BL_FRAMES) return FOCUS[Math.max(0, fr)];
    const k = Math.min(1, (fr - (BL_FRAMES - 1)) / (FOCUS.length - BL_FRAMES));
    return FOCUS[BL_FRAMES - 1] + (FOCUS[FOCUS.length - 1] - FOCUS[BL_FRAMES - 1]) * k;
  }

  // ------------------------------------------------------------ stops (?ai=1)
  // One scroll / swipe / key = play the film to the next stop and hold; back = play it in reverse.
  //   stop 1 (frame 144): building on the right, name on the left   (reached by itself on load)
  //   stop 2 (frame 264): building on the left, bio on the right      (last Blender frame)
  //   stop 3 (end): the AI world build lands on the live ending       (hand-off fades in on arrival)
  // The camera is at rest in the film at every stop, so playing linearly keeps the film's own easing.
  const BL_FRAMES = 264;
  const STOP_T = (dur) => [0, 143 / 24, 263 / 24, dur - 0.02];
  // seconds of motion for stop i -> i+1 (reverse: same). Eric: page-to-page 3x faster (was 3.6 / 10 s);
  // the load-in orbit to the name keeps its 5 s.
  const SEG_S = [5.0, 1.2, 3.33];
  const texts = [null, document.getElementById("t-name"), document.getElementById("t-bio"), null];
  let stopIdx = 0, anim = null, arrivedAt = 0, queued = 0;
  function go(dir) {
    if (!STOPS || !film.duration) return;
    if (anim) { if (anim.idx > 0 && anim.idx + dir >= 1 && anim.idx + dir <= 3) queued = dir; return; }   // one step queued while moving
    const to = stopIdx + dir;
    if (to < 1 || to > 3) return;              // stop 0 is only the load-in
    startAnim(to);
  }
  // Page-to-page moves play pre-rendered 60 fps clips at normal speed (film/t/<v>_<from><to>.mp4,
  // made from the film by ffmpeg: sped up, and reversed for going back). Playing the 24 fps film at
  // 4x or seeking it backwards per frame drew only 8-16 fps. Each clip starts and ends on the exact
  // stop frames, so swapping between it and the held film frame is invisible.
  const CLIPS = {};
  function clipFor(from, to) {
    const k = `${from}${to}`;
    if (!CLIPS[k]) {
      const c = document.createElement("video");
      Object.assign(c, { muted: true, playsInline: true, preload: "auto" });
      c.className = "tclip"; c.setAttribute("aria-hidden", "true");
      c.src = `film/t/${document.documentElement.dataset.version || "day"}_${k}${PHONE ? "_m" : ""}.mp4`;
      reel.appendChild(c); CLIPS[k] = c;
    }
    return CLIPS[k];
  }
  function preloadClips() { [[1, 2], [2, 1], [2, 3], [3, 2]].forEach(([a, b]) => clipFor(a, b)); }
  function startAnim(to) {
    const T = STOP_T(film.duration), from = stopIdx, fwd = to > from;
    const secs = fwd ? SEG_S[from] : SEG_S[to];
    anim = { from: T[from], to: T[to], idx: to, t0: performance.now(), secs, fwd };
    texts.forEach((el) => el && el.classList.remove("on"));
    if (from === 0) { film.currentTime = 0; film.play().catch(() => {}); return; }   // load-in: the film itself, 1x
    const c = clipFor(from, to); anim.clip = c;
    c.currentTime = 0;
    const a = anim;
    c.play().then(() => { if (anim === a) { a.playing = true; a.p0 = performance.now(); } }).catch(() => { if (anim === a) a.seek = true; });
    setTimeout(() => { if (anim === a && !a.playing) a.seek = true; }, 700);   // clip can't play (phone power saving...): animate the film by seeking
  }
  const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
  function stopsTick(dur) {
    if (!dur) return { t: 0, h: 0, live: false };
    const T = STOP_T(dur);
    if (!anim && stopIdx === 0 && film.readyState >= 2) startAnim(1);   // load-in: orbit to the name
    let t = T[stopIdx];
    if (anim && anim.seek) {                                   // fallback: seek the film (no clip / no autoplay)
      if (anim.clip) anim.clip.classList.remove("on"), anim.clip.pause();
      if (!anim.s0) { anim.s0 = performance.now(); film.pause(); }
      const u = Math.min(1, (performance.now() - anim.s0) / (anim.secs * 1000));
      t = anim.from + (anim.to - anim.from) * ease(u);
      if (!film.seeking && Math.abs(film.currentTime - t) > 0.01) film.currentTime = t;
      if (u >= 1) { t = anim.to; film.currentTime = t; arrive(); }
    } else if (anim && !anim.clip) {                            // load-in on the film
      if (!film.paused && !anim.started) { anim.started = true; anim.p0 = performance.now() - film.currentTime * 1000; }
      t = anim.started ? Math.min(anim.to, (performance.now() - anim.p0) / 1000) : film.currentTime;
      if (!anim.started && performance.now() - anim.t0 > 1500) anim.seek = true;   // autoplay blocked
      if (t >= anim.to - 0.01 || film.ended) { film.pause(); t = anim.to; film.currentTime = t; arrive(); }
    } else if (anim) {
      const c = anim.clip;
      if (!anim.playing) return { t: anim.from, h: 0, live: false };          // clip not started yet: hold the current frame
      if (!anim.parked) { c.classList.add("on"); film.currentTime = anim.to; anim.parked = true; }   // clip on top; film waits on the destination frame
      // progress from the wall clock (iPhones update currentTime in coarse steps -> jerky pan)
      const u = Math.min(1, (performance.now() - anim.p0) / (anim.secs * 1000));
      t = anim.from + (anim.to - anim.from) * u;               // film time the clip is showing (pan, hand-off)
      if (c.ended || u >= 1) { t = anim.to; const cc = c; arrive(); requestAnimationFrame(() => cc.classList.remove("on")); }
    }
    const h = Math.max(0, Math.min(1, (t - (dur - 0.7)) / 0.6));        // live ending fades in over the last frames
    return { t, h, live: !anim && stopIdx === 3 };
  }
  function arrive() {
    stopIdx = anim.idx; anim = null; arrivedAt = performance.now();
    const el = texts[stopIdx]; if (el) el.classList.add("on");
    document.documentElement.dataset.stop = stopIdx;
    if (queued) { const d = queued; queued = 0; setTimeout(() => go(d), 60); }
  }
  if (STOPS) {
    // wheel: ONE gesture = ONE stop. A trackpad swipe is a stream of small events followed by a
    // momentum tail that keeps firing for 1-2 s (longer than a 1.2 s move), so: a gesture ends only
    // after a 250 ms silence, it triggers once (after 25 px), and its tail is ignored. A fresh swipe
    // during the tail shows up as the deltas jumping back up, which starts a new gesture.
    let g = null;
    addEventListener("wheel", (e) => {
      e.preventDefault();
      const now = performance.now();
      let d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1);
      const a = Math.abs(d);
      const fresh = !g || now - g.last > 300 || Math.sign(d) !== g.dir && a > 6 ||
        (g.fired && a > 12 && a > g.recent * 2.5 && now - g.firedAt > 180);
      if (fresh) g = { sum: 0, fired: false, dir: Math.sign(d), recent: a, firedAt: 0 };
      g.last = now; g.recent = g.recent * 0.6 + a * 0.4;
      if (a >= 4) g.sum += d;              // momentum tails trickle 1-3 px events: never enough to step
      if (!g.fired && Math.abs(g.sum) >= 25) { g.fired = true; g.firedAt = now; go(g.sum > 0 ? 1 : -1); }
    }, { passive: false });
    addEventListener("keydown", (e) => {
      if (["ArrowDown", "PageDown", " "].includes(e.key)) { e.preventDefault(); go(1); }
      if (["ArrowUp", "PageUp"].includes(e.key)) { e.preventDefault(); go(-1); }
    });
    let ty = null, tx = null;
    addEventListener("touchstart", (e) => { ty = e.touches[0].clientY; tx = e.touches[0].clientX; }, { passive: true });
    // stop the phone's own vertical scrolling (bounce / pull-to-refresh) before the live scene; sideways pan stays
    addEventListener("touchmove", (e) => { if (!live && e.cancelable) e.preventDefault(); }, { passive: false });
    addEventListener("touchend", (e) => {
      if (ty == null) return;
      const dy = ty - e.changedTouches[0].clientY, dx = tx - e.changedTouches[0].clientX; ty = null;
      if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx) * 1.3) go(dy > 0 ? 1 : -1);   // sideways = pan
    }, { passive: true });
    let vf = 0; const cnt = () => { vf++; film.requestVideoFrameCallback(cnt); };
    if (film.requestVideoFrameCallback) film.requestVideoFrameCallback(cnt);
    window.STOPS_FRAMES = () => vf;
    film.addEventListener("loadeddata", preloadClips, { once: true });
    window.STOPS_CLIP_FRAMES = () => Object.values(CLIPS).reduce((s, c) => s + (c.getVideoPlaybackQuality ? c.getVideoPlaybackQuality().totalVideoFrames : 0), 0);
    window.STOPS_STATE = () => ({ stop: stopIdx, moving: !!anim, t: +film.currentTime.toFixed(2) });
  }
  requestAnimationFrame(frame);
})();
