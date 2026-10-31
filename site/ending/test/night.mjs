import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto("http://127.0.0.1:8765/ending/?time=23:00"); await p.waitForTimeout(1200);
const s = await p.evaluate(() => { const r = document.querySelector('.hotspots a[data-id="tree"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height * .6 }; });
await p.mouse.move(s.x, s.y); await p.waitForTimeout(1500); await p.screenshot({ path: "hover_tree_night.png" }); await b.close();
