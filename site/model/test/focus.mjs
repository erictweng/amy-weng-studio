// hover opens (brief hover: open, hold 0.97 s, close); click flies to the front + zooms; click elsewhere flies back
import { createRequire } from "module";
import fs from "node:fs";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = process.env.OUT || "/Users/aibert/.hermes/cache/scratch/amy/focus";
const REC = process.env.REC;
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, ...(REC ? { recordVideo: { dir: REC, size: { width: 1280, height: 720 } } } : {}) });
const p = await ctx.newPage();
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.goto(`http://127.0.0.1:${process.env.PORT || 4510}/model/?scroll=0&_=${Date.now()}`);
await p.waitForFunction(() => window.__model, null, { timeout: 90000 }); await p.waitForTimeout(2500);
const st = () => p.evaluate(() => window.__model.openState());
const bxy = await p.evaluate(async () => { const THREE = await import("three"); const m = window.__model; const [a, b] = m.bldBox();
  const v = new THREE.Vector3((a[0] + b[0]) / 2 - 4, a[1] + (b[1] - a[1]) * 0.45, (a[2] + b[2]) / 2).project(m.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
const R = {};
await p.screenshot({ path: `${OUT}/0_hub.png` });
// 1) brief hover (0.3 s) then leave
await p.mouse.move(bxy[0], bxy[1], { steps: 4 }); await p.waitForTimeout(300); R.hover = await st();
await p.mouse.move(60, 650, { steps: 4 });
await p.waitForTimeout(2700); R.afterLeave2_7 = await st(); await p.screenshot({ path: `${OUT}/1_opened_by_hover.png` });
await p.waitForTimeout(2000); R.holding = await st();
await p.waitForTimeout(3700); R.closed = await st();
// 2) hover and stay: stays open
await p.mouse.move(bxy[0], bxy[1], { steps: 4 }); await p.waitForTimeout(6500); R.hoverStay = await st();
// 3) click: focus
await p.mouse.down(); await p.mouse.up();
await p.waitForTimeout(800); await p.screenshot({ path: `${OUT}/2_flying.png` }); R.flying = await st();
await p.waitForTimeout(1800); await p.screenshot({ path: `${OUT}/3_focused.png` }); R.focused = await st();
R.camFocused = await p.evaluate(() => window.__model.camera.position.toArray().map((v) => +v.toFixed(1)));
await p.waitForTimeout(4000); R.focusedLater = await st();
// 4) click empty sky/ground: fly back, then hold 0.97 s and close
await p.mouse.move(40, 40); await p.mouse.down(); await p.mouse.up();
await p.waitForTimeout(1800); await p.screenshot({ path: `${OUT}/4_back.png` }); R.back = await st();
await p.waitForTimeout(6000); R.backClosed = await st();
console.log(JSON.stringify(R, null, 0));
console.log("fps", await p.evaluate(() => window.__model.fps()), "errors", errs.length, errs.slice(0, 3).join(" | "));
await ctx.close(); await b.close();
