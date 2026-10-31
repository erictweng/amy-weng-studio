import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const c = await p.context().newCDPSession(p); await c.send("Performance.enable");
let bytes = 0; p.on("response", async (r) => { try { bytes += (await r.body()).length; } catch {} });
await p.goto("http://127.0.0.1:4510/?time=18:40"); await p.waitForTimeout(2000);
for (let f = 0; f <= 1.0001; f += 0.02) { await p.evaluate((f) => scrollTo(0, (document.getElementById("track").offsetHeight - innerHeight) * f), f); await p.waitForTimeout(60); }
await p.waitForTimeout(1500);
const m = Object.fromEntries((await c.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
console.log(JSON.stringify({ downloadedMB: (bytes / 1e6).toFixed(1), jsHeapMB: (m.JSHeapUsedSize / 1e6).toFixed(1) }));
await b.close();
