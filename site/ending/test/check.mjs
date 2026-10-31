// Playwright check of the ending prototype: plates by time, hover -> glow + scribe label, tap flow.
// node site/ending/test/check.mjs  (server: python3 -m http.server 8765 in site/)
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL("./", import.meta.url).pathname;
const BASE = "http://127.0.0.1:8765/ending/";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => m.type() === "error" && errs.push(m.text()));

const results = {};
for (const t of ["12:00", "19:30", "23:00"]) {
  await page.goto(BASE + "?time=" + t); await page.waitForTimeout(1200);
  results[t] = await page.evaluate(() => ({
    A: document.getElementById("plateA").src.split("/").pop(), B: document.getElementById("plateB").src.split("/").pop(),
    op: document.getElementById("plateB").style.opacity, clock: document.getElementById("clock").textContent }));
}
await page.goto(BASE + "?time=12:00"); await page.waitForTimeout(1200);
const spots = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".hotspots a")].map((a) => {
  const r = a.getBoundingClientRect(); return [a.dataset.id, { x: r.x + r.width / 2, y: r.y + r.height * 0.6, w: r.width, h: r.height }]; })));
results.spots = spots;
results.hover = {};
for (const id of ["tree", "bush", "rock", "building"]) {
  const s = spots[id];
  await page.mouse.move(5, 5); await page.waitForTimeout(300);
  await page.mouse.move(s.x, s.y); await page.waitForTimeout(450);
  if (id === "tree") await page.screenshot({ path: OUT + "hover_tree_mid.png" });
  await page.waitForTimeout(900);
  await page.waitForTimeout(900);
  results.hover[id] = await page.evaluate(() => {
    const gs = [...document.querySelectorAll("#scribe > g[mask]")];
    const paths = gs.flatMap((g) => [...g.querySelectorAll("path")]);
    const bb = gs[0] && gs[0].getBoundingClientRect();
    const undrawn = paths.filter((p) => parseFloat(p.style.strokeDashoffset) > 0.6).length;
    return { box: bb && [bb.x|0, bb.y|0, bb.width|0, bb.height|0], groups: gs.length, paths: paths.length, undrawn, ink: gs[0] && gs[0].firstChild.getAttribute("stroke"),
             glowEl: !!document.getElementById("glow"), pointer: document.getElementById("stage").classList.contains("pointer") }; });
  await page.screenshot({ path: OUT + `hover_${id}.png` });
}
await page.mouse.move(640, 30); await page.waitForTimeout(250);
results.erasing = await page.evaluate(() => document.querySelectorAll("#scribe > g:not([mask])").length);   // eraser visible
await page.waitForTimeout(2200);
results.afterErase = await page.evaluate(() => document.querySelectorAll("#scribe > g").length);
await page.goto(BASE + "?time=23:00"); await page.waitForTimeout(1200);
await page.mouse.move(spots.tree.x, spots.tree.y); await page.waitForTimeout(400);
results.nightInk = await page.evaluate(() => document.querySelector("#scribe > g[mask]")?.firstChild.getAttribute("stroke"));
await page.mouse.move(spots.building.x, spots.building.y); await page.waitForTimeout(400);
await page.mouse.click(spots.building.x, spots.building.y); await page.waitForTimeout(200);
results.clickHash = await page.evaluate(() => location.hash);
results.errors = errs;
console.log(JSON.stringify(results, null, 1));
await browser.close();
