// Time-of-day QA for the projection hub: screenshot at fixed times, report the still state + errors.
//   node site/live/test/tod.mjs
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
for (const t of ["06:00", "07:10", "08:20", "13:15", "17:40", "18:45", "19:45", "22:00"]) {
  await p.goto(`http://127.0.0.1:4510/live/?proj=1&time=${t}`);
  await p.waitForFunction(() => window.__tod && window.__live, null, { timeout: 60000 });
  await p.waitForTimeout(1200);
  await p.screenshot({ path: `${OUT}tod_${t.replace(":", "")}.png` });
  console.log(t, JSON.stringify(await p.evaluate(() => window.__tod.state)), "fps", await p.evaluate(() => window.__live.fps()));
}
console.log("errors", errs.length, errs.slice(0, 3).join(" | "));
await b.close();
