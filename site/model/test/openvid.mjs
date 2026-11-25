// video of the building opening then closing, from a closer 3/4 view (frames posed by t, so it's smooth)
import { createRequire } from "module";
import fs from "node:fs";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const DIR = process.env.DIR || "/Users/aibert/.hermes/cache/scratch/amy/openvid"; fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto(`http://127.0.0.1:4510/model/?scroll=0&_=${Date.now()}`);
await p.waitForFunction(() => window.__model, null, { timeout: 90000 }); await p.waitForTimeout(2500);
await p.evaluate(() => window.__model.holdCam(JSON.parse('[[28,34,44],[3,12,-1]]')[0], JSON.parse('[[28,34,44],[3,12,-1]]')[1]));
const ease = (x) => x;                     // the page eases each hinge itself; t runs linearly like in the page
const seq = []; const N = Math.round(0.97 * 60);   // 0.97 s each way at 60 fps
for (let i = 0; i < 24; i++) seq.push(0);
for (let i = 0; i <= N; i++) seq.push(ease(i / N));
for (let i = 0; i < 48; i++) seq.push(1);
for (let i = N; i >= 0; i--) seq.push(i / N);
for (let i = 0; i < 24; i++) seq.push(0);
let k = 0;
for (const t of seq) { await p.evaluate((t) => window.__model.setOpenT(t), t); await p.waitForTimeout(90); await p.screenshot({ path: `${DIR}/f${String(k++).padStart(4, "0")}.png` }); }
console.log("frames", k);
await b.close();
