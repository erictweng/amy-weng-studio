import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
for (const [tag, qs] of (process.env.SET ? JSON.parse(process.env.SET) : [["bld_day", ""], ["bld_night", "night=1"]])) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(`http://127.0.0.1:4510/model/?${qs}`);
  await p.waitForFunction(() => window.__model, null, { timeout: 60000 });
  const info = await p.evaluate(() => { window.__model.setHover(true); return window.__model.frameBuilding(); });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${OUT}${tag}.png` });
  console.log(tag, JSON.stringify(info), "errors", errs.length, errs.slice(0, 2).join(" | "));
  await p.close();
}
await b.close();
