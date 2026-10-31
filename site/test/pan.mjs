// Phone pan QA: 390x844. Hand-off framing match, swipe pans film+plates+labels together, tap still works.
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
await p.goto("http://127.0.0.1:4510/?time=13:15");
await p.waitForFunction(() => document.getElementById("film").readyState >= 2);
const goto = async (f) => { await p.evaluate((f) => scrollTo(0, (document.getElementById("track").offsetHeight - innerHeight) * f), f);
  await p.waitForTimeout(300); await p.waitForFunction(() => !document.getElementById("film").seeking); await p.waitForTimeout(150); };
const vis = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll(".hotspots a")].map((a) => { const r = a.getBoundingClientRect(); return [a.dataset.id, r.right > 0 && r.left < innerWidth]; })));
const r = {};
await goto(0.5); await p.screenshot({ path: OUT + "pan_film.png" });
await goto(0.919); await p.screenshot({ path: OUT + "pan_a.png" });            // film's final frame (no ending yet)
await goto(1); await p.screenshot({ path: OUT + "pan_b.png" });                // live ending, auto pan
r.autoVisible = await vis();
r.panX0 = await p.evaluate(() => window.ENDING_CFG.panX);
// swipe left (drag finger right-to-left) to look right, towards the tree
await p.mouse.move(300, 420); await p.mouse.down(); await p.mouse.move(40, 420, { steps: 12 }); await p.mouse.up();
await p.waitForTimeout(200);
r.panX1 = await p.evaluate(() => window.ENDING_CFG.panX);
r.afterSwipeVisible = await vis();
r.labelAfterSwipe = await p.evaluate(() => document.querySelectorAll("#scribe > g[mask] path").length);
await p.screenshot({ path: OUT + "pan_c.png" });
// keep swiping to the far right, then compare the film and the live layer at the same pan
for (let i = 0; i < 3; i++) { await p.mouse.move(360, 420); await p.mouse.down(); await p.mouse.move(30, 420, { steps: 12 }); await p.mouse.up(); await p.waitForTimeout(150); }
r.panX2 = await p.evaluate(() => window.ENDING_CFG.panX);
r.rightVisible = await vis();
await p.screenshot({ path: OUT + "pan_e.png" });
await p.evaluate(() => (document.getElementById("stage").style.visibility = "hidden")); await p.waitForTimeout(100);
await p.screenshot({ path: OUT + "pan_e_film.png" });
await p.evaluate(() => (document.getElementById("stage").style.visibility = "")); await p.waitForTimeout(100);
// tap the tree: first tap writes the label
const t = await p.evaluate(() => { const a = document.querySelector('.hotspots a[data-id="tree"]').getBoundingClientRect(); return { x: Math.min(380, Math.max(10, a.x + a.width / 2)), y: a.y + a.height * 0.6 }; });
await p.mouse.click(t.x, t.y); await p.waitForTimeout(900);
r.labelAfterTap = await p.evaluate(() => document.querySelectorAll("#scribe > g[mask] path").length);
r.hash1 = await p.evaluate(() => location.hash);
await p.mouse.click(t.x, t.y); await p.waitForTimeout(300);
r.hash2 = await p.evaluate(() => location.hash);
await p.screenshot({ path: OUT + "pan_d.png" });
await goto(0.5); r.resetPan = await p.evaluate(() => window.ENDING_CFG.panX);
r.errors = errors;
console.log(JSON.stringify(r));
await b.close();
