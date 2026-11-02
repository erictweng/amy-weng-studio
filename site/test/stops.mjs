// Stops-mode QA (?ai=1): load-in reaches stop 1, wheel -> stop 2 -> stop 3 (live), back -> stop 2,
// text visibility per stop, hover live at the end. Screens: stops_<w>_<n>.png
//   node site/test/stops.mjs [w=1280] [h=720] [touch=0]
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const W = +(process.argv[2] || 1280), H = +(process.argv[3] || 720), TOUCH = process.argv[4] === "1";
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: W, height: H }, hasTouch: TOUCH, isMobile: TOUCH });
const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await p.goto(`http://127.0.0.1:4510/?ai=1&time=13:15`);
const state = () => p.evaluate(() => ({ ...window.STOPS_STATE(),
  name: getComputedStyle(document.getElementById("t-name")).opacity,
  bio: getComputedStyle(document.getElementById("t-bio")).opacity,
  stage: +getComputedStyle(document.getElementById("stage")).opacity, live: window.ENDING_CFG.active }));
const settle = async (stop) => {
  await p.waitForFunction((s) => { const st = window.STOPS_STATE && window.STOPS_STATE(); return st && st.stop === s && !st.moving; }, stop, { timeout: 30000 });
  await p.waitForTimeout(1300);
};
const cdp = TOUCH ? await p.context().newCDPSession(p) : null;
const next = async (dir) => {
  if (TOUCH) {
    const x = W / 2, y0 = dir > 0 ? H * 0.75 : H * 0.25, y1 = dir > 0 ? H * 0.25 : H * 0.75;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
    for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + (y1 - y0) * i / 6 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else { await p.mouse.move(W / 2, H / 2); await p.mouse.wheel(0, dir * 120); }
};
const res = { W, H, TOUCH, steps: [] };
const shot = async (n) => { await p.screenshot({ path: `${OUT}stops_${W}_${n}.png` }); res.steps.push({ n, ...(await state()) }); };
await settle(1); await shot("1name");
await next(1); await p.waitForTimeout(1500); res.mid = await state(); await settle(2); await shot("2bio");
await next(1); await p.waitForTimeout(4000); await shot("2to3mid"); await settle(3); await shot("3world");
if (!TOUCH) {
  const spot = await p.evaluate(() => { const r = document.querySelector('.hotspots a[data-id="tree"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height * .6 }; });
  await p.mouse.move(spot.x, spot.y); await p.waitForTimeout(1200);
  res.hover = await p.evaluate(() => document.querySelectorAll("#scribe > g[mask] path").length > 0);
  await shot("3hover");
}
await next(-1); await settle(2); await shot("back2");
res.errors = errors.filter((e) => !/favicon/.test(e));
console.log(JSON.stringify(res));
await b.close();
