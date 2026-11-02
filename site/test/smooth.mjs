// Smoothness of stop transitions: frames presented per second while moving (headed Chrome GPU path off,
// so real hardware is at least this good). node site/test/smooth.mjs
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto("http://127.0.0.1:4510/?ai=1&time=13:15");
const wait = (s) => p.waitForFunction((s) => { const st = window.STOPS_STATE && window.STOPS_STATE(); return st && st.stop === s && !st.moving; }, s, { timeout: 30000 });
await wait(1); await p.waitForTimeout(800);
const out = [];
for (const [dir, to, label] of [[1, 2, "name->bio"], [1, 3, "bio->world"], [-1, 2, "world->bio"], [-1, 1, "bio->name"]]) {
  const f0 = await p.evaluate(() => (window.STOPS_FRAMES() + window.STOPS_CLIP_FRAMES())); const t0 = Date.now();
  await p.mouse.move(640, 360); await p.mouse.wheel(0, dir * 120);
  await wait(to); const secs = (Date.now() - t0) / 1000;
  const n = (await p.evaluate(() => (window.STOPS_FRAMES() + window.STOPS_CLIP_FRAMES()))) - f0;
  out.push(`${label}: ${secs.toFixed(2)} s, ${n} frames, ${(n / secs).toFixed(0)} fps`);
  await p.waitForTimeout(700);
}
console.log(out.join("\n"));
await b.close();
