// intro check: frames at several scroll positions + a recorded scroll-through
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL(".", import.meta.url).pathname;
const REC = process.env.REC;
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, ...(REC ? { recordVideo: { dir: REC, size: { width: 1280, height: 720 } } } : {}) });
const p = await ctx.newPage();
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.goto(`http://127.0.0.1:4510/model/${process.env.QS || ""}`);
await p.waitForFunction(() => window.__model, null, { timeout: 60000 });
await p.waitForTimeout(2600);
const H = await p.evaluate(() => document.getElementById("track").offsetHeight - innerHeight);
if (REC) {
  for (let i = 0; i <= 420; i++) { await p.evaluate((y) => scrollTo(0, y), H * Math.min(1, i / 380)); await p.waitForTimeout(33); }
  await p.waitForTimeout(800); await p.mouse.move(290, 330, { steps: 20 }); await p.waitForTimeout(2200); await p.mouse.move(800, 600, { steps: 15 }); await p.waitForTimeout(800);
} else for (const f of (process.env.F ? JSON.parse(process.env.F) : [0, 0.3, 0.45, 0.7, 0.85, 1])) {
  await p.evaluate((y) => scrollTo(0, y), H * f); await p.waitForTimeout(1800);
  await p.screenshot({ path: `${OUT}scroll_${String(f * 100).padStart(3, "0")}.png` });
}
console.log("fps", await p.evaluate(() => window.__model.fps()), "errors", errs.length, errs.slice(0, 3).join(" | "));
await ctx.close(); await b.close();
