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
    const v = VERSIONS.includes(q.get("v")) ? q.get("v") : versionFor(sunAlt(man.plates, m), m);
    document.documentElement.dataset.version = v;
    film.src = `film/${v}.mp4`;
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
    const nowLive = p > 0.995;
    if (nowLive !== live) {
      live = nowLive;
      window.ENDING_CFG.active = live;
      stage.classList.toggle("live", live);
      links.forEach((a) => (a.tabIndex = live ? 0 : -1));
      if (!live) stage.dispatchEvent(new PointerEvent("pointerleave"));   // rub out any label
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
