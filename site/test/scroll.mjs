// Scroll page QA: version pick, scrub positions, hand-off match, hover gating, reverse.
//   node site/test/scroll.mjs [time=13:15] [w=1280] [h=720]
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const time = process.argv[2] || "13:15", W = +(process.argv[3] || 1280), H = +(process.argv[4] || 720);
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: W, height: H } });
const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await p.goto(`http://127.0.0.1:4510/?time=${time}${process.env.Q || ""}`);
await p.waitForFunction(() => document.getElementById("film").readyState >= 2, null, { timeout: 15000 });
const res = { time, version: await p.evaluate(() => document.documentElement.dataset.version), shots: [] };
const goto = async (frac) => {
  await p.evaluate((f) => scrollTo(0, (document.getElementById("track").offsetHeight - innerHeight) * f), frac);
  await p.waitForTimeout(250);
  await p.waitForFunction(() => !document.getElementById("film").seeking, null, { timeout: 5000 });
  await p.waitForTimeout(150);
};
for (const f of [0, 0.2, 0.45, 0.6, 0.75, 0.9, 0.92, 0.96, 1]) {
  await goto(f);
  const st = await p.evaluate(() => ({ t: +document.getElementById("film").currentTime.toFixed(2),
    stage: +getComputedStyle(document.getElementById("stage")).opacity, live: window.ENDING_CFG.active }));
  const file = `${OUT}scroll_${String(Math.round(f * 100)).padStart(3, "0")}.png`;
  await p.screenshot({ path: file });
  res.shots.push({ f, ...st });
}
// hover only at the bottom
const spot = await p.evaluate(() => { const r = document.querySelector('.hotspots a[data-id="tree"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height * .6 }; });
await p.mouse.move(spot.x, spot.y); await p.waitForTimeout(1200);
res.hoverAtEnd = await p.evaluate(() => document.querySelectorAll("#scribe > g[mask] path").length > 0);
await p.screenshot({ path: `${OUT}scroll_hover.png` });
await goto(0.7); await p.mouse.move(spot.x + 2, spot.y); await p.waitForTimeout(1200);
res.hoverMidFilm = await p.evaluate(() => document.querySelectorAll("#scribe > g[mask] path").length > 0);
await goto(0.3);
res.reverseT = await p.evaluate(() => +document.getElementById("film").currentTime.toFixed(2));
res.errors = errors.filter((e) => !/favicon/.test(e));
console.log(JSON.stringify(res, null, 1));
await b.close();
