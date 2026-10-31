// Phone framing QA (touch): film follows the building; swipes settle on whole objects; tap previews.
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const p = await ctx.newPage(); const c = await ctx.newCDPSession(p);
const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
await p.goto("http://127.0.0.1:4510/?v=day");
await p.waitForFunction(() => document.getElementById("film").readyState >= 2);
const goto = async (f) => { await p.evaluate((f) => scrollTo(0, (document.getElementById("track").offsetHeight - innerHeight) * f), f);
  await p.waitForTimeout(350); await p.waitForFunction(() => !document.getElementById("film").seeking); await p.waitForTimeout(200); };
const r = { film: [] , stops: [] };
for (const f of [0.05, 0.25, 0.45, 0.65, 0.85]) { await goto(f); await p.screenshot({ path: `${OUT}pf_${Math.round(f * 100)}.png` }); r.film.push(+(await p.evaluate(() => window.ENDING_CFG.panX)).toFixed(3)); }
await goto(1); await p.waitForTimeout(400);
const vis = () => p.evaluate(() => [...document.querySelectorAll(".hotspots a")].filter((a) => { const r = a.getBoundingClientRect(); return r.left >= -2 && r.right <= innerWidth + 2; }).map((a) => a.dataset.id));
r.end = { pan: +(await p.evaluate(() => window.ENDING_CFG.panX)).toFixed(3), whole: await vis() };
await p.screenshot({ path: `${OUT}ps_0.png` });
const swipe = async (x0, x1, y = 420) => {
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y }] });
  for (let i = 1; i <= 10; i++) { await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + ((x1 - x0) * i) / 10, y }] }); await p.waitForTimeout(16); }
  await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await p.waitForTimeout(700);
};
for (let i = 1; i <= 4; i++) { await swipe(300, 160); await p.screenshot({ path: `${OUT}ps_${i}.png` });
  r.stops.push({ pan: +(await p.evaluate(() => window.ENDING_CFG.panX)).toFixed(3), whole: await vis(),
    centred: await p.evaluate(() => { const c = [...document.querySelectorAll(".hotspots a")].map((a) => { const r = a.getBoundingClientRect(); return [a.dataset.id, Math.abs(r.left + r.width / 2 - innerWidth / 2)]; }).sort((a, b) => a[1] - b[1])[0]; return c[0] + " off " + Math.round(c[1]) + "px"; }) }); }
const t = await p.evaluate(() => { const a = document.querySelector('.hotspots a[data-id="tree"]').getBoundingClientRect(); return { x: a.x + a.width / 2, y: a.y + a.height * 0.6 }; });
const before = await p.evaluate(() => window.ENDING_CFG.panX);
await p.touchscreen.tap(t.x, t.y); await p.waitForTimeout(900);
r.tap = { panUnchanged: before === (await p.evaluate(() => window.ENDING_CFG.panX)), label: await p.evaluate(() => document.querySelectorAll("#scribe > g[mask] path").length > 0), hash: await p.evaluate(() => location.hash) };
await p.screenshot({ path: `${OUT}ps_tap.png` });
r.clockHidden = await p.evaluate(() => getComputedStyle(document.getElementById("clock")).display === "none");
r.errors = errors; console.log(JSON.stringify(r)); await b.close();
