// 3D apple tree check: screenshots (full + crop), 2 frames apart, stats, errors.
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL(".", import.meta.url).pathname;
const qs = process.argv[2] || "proj=1&time=13:15&tree3d=1";
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.goto(`http://127.0.0.1:4510/live/?${qs}&hud=1`);
await p.waitForFunction(() => window.__live, null, { timeout: 60000 }).catch((e) => errs.push(String(e)));
await p.waitForTimeout(2500);
await p.screenshot({ path: `${OUT}tree_a.png` });
await p.waitForTimeout(700);
await p.screenshot({ path: `${OUT}tree_b.png` });
console.log(JSON.stringify(await p.evaluate(() => ({ tree: window.__tree && window.__tree.stats, fps: window.__live && window.__live.fps(), info: window.__live && window.__live.info() }))), "errors", errs.length, errs.slice(0, 3).join(" | "));
await b.close();
