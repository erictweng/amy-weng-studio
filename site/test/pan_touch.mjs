// Real touch emulation (CDP touch events, hasTouch): swipe pans, first tap writes, second tap opens.
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const p = await ctx.newPage(); const c = await ctx.newCDPSession(p);
const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
await p.goto("http://127.0.0.1:4510/?time=13:15");
await p.waitForFunction(() => document.getElementById("film").readyState >= 2);
await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(800);
const swipe = async (x0, x1, y = 420) => {
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y }] });
  for (let i = 1; i <= 12; i++) { await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + ((x1 - x0) * i) / 12, y }] }); await p.waitForTimeout(16); }
  await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await p.waitForTimeout(150);
};
const r = { live: await p.evaluate(() => window.ENDING_CFG.active), pan0: await p.evaluate(() => window.ENDING_CFG.panX) };
const y0 = await p.evaluate(() => scrollY);
await swipe(340, 40); r.pan1 = await p.evaluate(() => window.ENDING_CFG.panX);
await swipe(340, 40); await swipe(340, 40); r.pan2 = await p.evaluate(() => window.ENDING_CFG.panX);
r.scrollMovedBySwipe = (await p.evaluate(() => scrollY)) !== y0;
const t = await p.evaluate(() => { const a = document.querySelector('.hotspots a[data-id="tree"]').getBoundingClientRect(); return { x: Math.min(380, Math.max(10, a.x + a.width / 2)), y: a.y + a.height * 0.6 }; });
await p.touchscreen.tap(t.x, t.y); await p.waitForTimeout(900);
r.label = await p.evaluate(() => document.querySelectorAll("#scribe > g[mask] path").length); r.hashAfter1 = await p.evaluate(() => location.hash);
await p.screenshot({ path: OUT + "touch_label.png" });
await p.touchscreen.tap(t.x, t.y); await p.waitForTimeout(300); r.hashAfter2 = await p.evaluate(() => location.hash);
r.errors = errors; console.log(JSON.stringify(r)); await b.close();
