// Record a short demo of the hover lettering: move over each object, frames -> mp4.
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL("./frames/", import.meta.url).pathname;
import fs from "fs"; fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const t = process.argv[2] || "12:00";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: OUT, size: { width: 1280, height: 720 } } });
const page = await ctx.newPage();
await page.goto("http://127.0.0.1:4510/ending/?time=" + t); await page.waitForTimeout(1200);
const spots = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".hotspots a")].map((a) => {
  const r = a.getBoundingClientRect(); return [a.dataset.id, { x: r.x + r.width / 2, y: r.y + r.height * 0.6 }]; })));
let n = 0;
const shoot = (ms) => page.waitForTimeout(ms);
await shoot(500);
for (const id of ["building", "tree", "bush", "rock"]) {
  await page.mouse.move(spots[id].x, spots[id].y, { steps: 4 }); await shoot(2300);
  await page.mouse.move(640, 40, { steps: 2 }); await shoot(1900);
}
const v = page.video(); await ctx.close(); fs.copyFileSync(await v.path(), new URL("./hover_demo.webm", import.meta.url).pathname); console.log("video ok");
await browser.close();
