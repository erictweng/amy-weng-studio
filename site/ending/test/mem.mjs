import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const c = await p.context().newCDPSession(p); await c.send("Performance.enable");
let bytes = 0; p.on("response", async (r) => { try { bytes += (await r.body()).length; } catch {} });
await p.goto("http://127.0.0.1:8765/ending/?speed=600"); await p.waitForTimeout(8000);
for (const id of ["building","tree","bush","rock"]) { const s = await p.evaluate((id)=>{const r=document.querySelector(`.hotspots a[data-id="${id}"]`).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height*.6}},id); await p.mouse.move(s.x,s.y); await p.waitForTimeout(900); await p.mouse.move(900,20); await p.waitForTimeout(700); }
const m = Object.fromEntries((await c.send("Performance.getMetrics")).metrics.map(x=>[x.name,x.value]));
console.log(JSON.stringify({downloadedMB:(bytes/1e6).toFixed(1), jsHeapMB:(m.JSHeapUsedSize/1e6).toFixed(1), nodes:m.Nodes}));
await b.close();
