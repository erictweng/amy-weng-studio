// chat widget check: opens, drags (incl. past the edge), minimises/reopens from the launcher, remembers position
import { createRequire } from "module";
import fs from "node:fs";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const TOKEN = fs.readFileSync(new URL("../.token", import.meta.url), "utf8").trim();
const OUT = process.env.OUT || "/Users/aibert/.hermes/cache/scratch/amy/w";
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 820 } });
const p = await ctx.newPage();
const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
await p.goto(`http://127.0.0.1:4512/?token=${TOKEN}`);
await p.evaluate(() => localStorage.removeItem("studio.chat")); await p.reload();
await p.waitForTimeout(5000);
const st = () => p.evaluate(() => { const r = document.getElementById("side").getBoundingClientRect(); const cs = getComputedStyle(document.getElementById("side"));
  return { open: document.getElementById("side").classList.contains("open"), vis: cs.visibility, op: +cs.opacity, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; });
const res = {};
res.initial = await st(); await p.screenshot({ path: `${OUT}1_open.png` });
// drag by the header
const h = await p.locator("#drag .tt").boundingBox();
await p.mouse.move(h.x + 40, h.y + 10); await p.mouse.down();
for (let i = 1; i <= 20; i++) await p.mouse.move(h.x + 40 - 45 * i, h.y + 10 - 18 * i);
res.mid = await st(); await p.mouse.up(); await p.waitForTimeout(400);
res.dragged = await st(); await p.screenshot({ path: `${OUT}2_dragged.png` });
// past the left/top edge: rubber-bands while held, snaps inside on release
const h2 = await p.locator("#drag .tt").boundingBox();
await p.mouse.move(h2.x + 40, h2.y + 10); await p.mouse.down();
for (let i = 1; i <= 10; i++) await p.mouse.move(h2.x + 40 - 80 * i, h2.y + 10 - 60 * i);
res.pastEdgeHeld = await st(); await p.mouse.up(); await p.waitForTimeout(400);
res.pastEdgeReleased = await st();
// minimise with the launcher, then with the header button after reopening
await p.click("#launch"); await p.waitForTimeout(400);
res.minimised = await st(); await p.screenshot({ path: `${OUT}3_min.png` });
await p.click("#launch"); await p.waitForTimeout(400);
res.reopened = await st();
await p.click("#min"); await p.waitForTimeout(400); res.minByHeader = await st();
await p.click("#launch"); await p.waitForTimeout(400);
// frozen frames of the pop-in (from the launcher)
await p.click("#launch"); await p.waitForTimeout(400);           // closed
await p.click("#launch"); await p.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
const frames = [];
for (const t of [0, 60, 120, 220]) {
  await p.evaluate((t) => document.getAnimations().forEach((a) => { a.currentTime = t; }), t);
  const f = `${OUT}pop_${t}.png`; await p.screenshot({ path: f }); frames.push(f);
}
await p.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
// remembered after reload
await p.reload(); await p.waitForTimeout(3000); res.afterReload = await st();
await p.screenshot({ path: `${OUT}4_reload.png` });
console.log(JSON.stringify(res, null, 0)); console.log("errors", errs.length, errs.join(" | "));
await b.close();
