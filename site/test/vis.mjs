import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
await p.goto("http://127.0.0.1:4510/?time=13:15"); await p.waitForTimeout(1500);
console.log(JSON.stringify(await p.evaluate(() => [...document.querySelectorAll(".hotspots a")].map((a) => { const r = a.getBoundingClientRect(); return [a.dataset.id, Math.round(r.left), Math.round(r.right), r.right > 0 && r.left < innerWidth]; }))));
await b.close();
