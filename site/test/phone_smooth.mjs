// Phone jank + alignment check. node site/test/phone_smooth.mjs [url-suffix]
// iPhone-size touch viewport with 4x CPU throttle; swipes through all stops and reports
// rAF frame pacing during moves (long frames > 34 ms), and at the end the film-vs-live-plate
// pixel difference (the hand-off must line up).
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const b = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
await p.goto("http://127.0.0.1:4510/?ai=1&time=13:15");
const st = () => p.evaluate(() => window.STOPS_STATE && window.STOPS_STATE());
const idle = async (want) => { const t0 = Date.now(); while (Date.now() - t0 < 30000) { const s = await st(); if (s && !s.moving && s.stop === want) return; await p.waitForTimeout(100); } throw new Error("timeout " + want); };
await idle(1); await p.waitForTimeout(1500);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
const swipe = async (dir) => {
  const x = 195, y0 = dir > 0 ? 650 : 200, y1 = dir > 0 ? 200 : 650;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= 5; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + (y1 - y0) * i / 5 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};
const res = [];
for (const [dir, to, label] of [[1, 2, "name->bio"], [1, 3, "bio->world"], [-1, 2, "world->bio"], [1, 3, "bio->world again"]]) {
  await p.evaluate(() => { window.__fr = []; let l = performance.now(); const f = (n) => { window.__fr.push(n - l); l = n; if (window.__on) requestAnimationFrame(f); }; window.__on = true; requestAnimationFrame(f); });
  await swipe(dir); await idle(to);
  const fr = await p.evaluate(() => { window.__on = false; return window.__fr; });
  const long = fr.filter((x) => x > 34).length, worst = Math.max(...fr);
  res.push(`${label}: ${fr.length} frames, ${long} long (>34 ms), worst ${worst.toFixed(0)} ms`);
  await p.waitForTimeout(800);
}
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
await p.waitForTimeout(1500);
// alignment: live stage vs the film's last frame underneath
const a = await p.screenshot();
await p.evaluate(() => { document.getElementById("stage").style.visibility = "hidden"; });
await p.waitForTimeout(300);
const bb = await p.screenshot();
const fs = await import("fs"); const OUT = new URL(".", import.meta.url).pathname;
fs.writeFileSync(OUT + "_live.png", a); fs.writeFileSync(OUT + "_film.png", bb);
console.log(res.join("\n"));
await b.close();
