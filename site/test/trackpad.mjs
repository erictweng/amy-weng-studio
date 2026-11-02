// Realistic input QA for stops mode: macOS trackpad swipes (many small wheel events + inertia tail),
// a quick second swipe during inertia, mouse wheel notches, and back. node site/test/trackpad.mjs
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto("http://127.0.0.1:4510/?ai=1&time=13:15");
const st = () => p.evaluate(() => window.STOPS_STATE && window.STOPS_STATE());
const idle = async (ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await st(); if (s && !s.moving && s.stop > 0) return s; await p.waitForTimeout(100); } return st(); };
await p.mouse.move(640, 360);
// trackpad swipe: ramp up, decay, then a long inertia tail of tiny deltas (~1.3 s total at 60 Hz)
const swipe = async (dir, scale = 1) => {
  const d = [1, 3, 7, 14, 24, 32, 30, 26, 21, 17, 14, 11, 9, 7, 6, 5, 4, 3, 3, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
  // in-page at a real 16 ms cadence (driving it from Playwright made the gaps 60-290 ms)
  await p.evaluate(([d, k]) => new Promise((res) => { let i = 0; const id = setInterval(() => {
    if (i >= d.length) { clearInterval(id); return res(); }
    dispatchEvent(new WheelEvent("wheel", { deltaY: d[i++] * k, cancelable: true }));
  }, 16); }), [d, dir * scale]);
};
// slow delivery (busy page): same swipe with 60-280 ms gaps, the case that double-stepped
const slowSwipe = async (dir) => { for (const v of [1, 3, 7, 14, 24, 32, 30, 26, 21, 17, 14, 11, 9, 7, 6, 5, 4, 3, 3, 2, 2, 2, ...Array(40).fill(1)]) { await p.mouse.wheel(0, dir * v); await p.waitForTimeout(16); } };
const log = [];
const check = async (label, want) => { const s = await idle(); log.push(`${s.stop === want ? "PASS" : "FAIL"} ${label}: stop ${s.stop} (want ${want})`); };
await idle(12000); log.push(`load-in -> stop ${(await st()).stop}`);
await swipe(1); await check("trackpad swipe down", 2);
await swipe(1); await check("trackpad swipe down again", 3);
await swipe(-1); await check("trackpad swipe up", 2);
// two swipes in a row, the second during the first's inertia: should go 2 -> 1 -> (queued) stays 1? down then down: 2->3 then nothing
await swipe(-1); await p.waitForTimeout(300); await swipe(-1, 1); await check("swipe up, then up again during inertia (top stop)", 1);
await slowSwipe(1); await check("slow-delivered swipe down", 2);
await slowSwipe(-1); await check("slow-delivered swipe up", 1);
await swipe(1); await p.waitForTimeout(500); await swipe(1); await check("two quick swipes down (second during the first move)", 3);
await swipe(-1); await check("swipe up", 2); await swipe(-1); await check("swipe up", 1);
for (const v of [100, 100]) { await p.mouse.wheel(0, v); await p.waitForTimeout(2600); }
await check("mouse wheel 2 notches", 3);
await p.keyboard.press("ArrowUp"); await check("arrow up", 2);
console.log(log.join("\n"));
await b.close();
