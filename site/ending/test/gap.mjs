import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto("http://127.0.0.1:4510/ending/?time=12:00"); await p.waitForTimeout(1200);
const out = {};
for (const id of ["building","tree","bush","rock"]) {
  const s = await p.evaluate((id) => { const r = document.querySelector(`.hotspots a[data-id="${id}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height * .6, top: r.y }; }, id);
  await p.mouse.move(5,5); await p.waitForTimeout(250); await p.mouse.move(s.x, s.y); await p.waitForTimeout(1300);
  out[id] = await p.evaluate((top) => { const t = document.querySelector("#scribe text.write"); const r = t.getBoundingClientRect(); return { textBottom: Math.round(r.bottom), objTop: Math.round(top), gap: Math.round(top - r.bottom) }; }, s.top);
}
console.log(JSON.stringify(out)); await b.close();
