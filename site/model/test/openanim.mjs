// building open/close: rest pose vs before, frames through the opening (hub view + close view), a real click test
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = process.env.OUT || new URL(".", import.meta.url).pathname + "open_";
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.goto(`http://127.0.0.1:${process.env.PORT || 4510}/model/?scroll=0&_=${Date.now()}`);
await p.waitForFunction(() => window.__model, null, { timeout: 90000 }); await p.waitForTimeout(2500);
const res = { rest: await p.evaluate(() => window.__model.bldBox()) };
for (const t of [0, 0.25, 0.5, 0.75, 1]) { await p.evaluate((t) => window.__model.setOpenT(t), t); await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}hub_${t * 100}.png` }); }
res.open = await p.evaluate(() => window.__model.bldBox());
// real click: close it again by clicking the building (centre of its screen box), wait the animation out
await p.evaluate(() => window.__model.setOpenT(0)); await p.waitForTimeout(500);
const xy = await p.evaluate(async () => { const THREE = await import("three"); const m = window.__model; const [a, b] = m.bldBox();
  const v = new THREE.Vector3((a[0] + b[0]) / 2, a[1] + (b[1] - a[1]) * 0.45, (a[2] + b[2]) / 2).project(m.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
await p.mouse.move(xy[0], xy[1]); await p.waitForTimeout(300); await p.mouse.down(); await p.mouse.up();
await p.waitForTimeout(1200); res.midClick = await p.evaluate(() => window.__model.openState());
await p.waitForTimeout(2000); res.afterClick = await p.evaluate(() => window.__model.openState());
await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(3000); res.afterSecondClick = await p.evaluate(() => window.__model.openState());
console.log(JSON.stringify(res)); console.log("fps", await p.evaluate(() => window.__model.fps()), "errors", errs.length, errs.slice(0, 3).join(" | "));
await b.close();
