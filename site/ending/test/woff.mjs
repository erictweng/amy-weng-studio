import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto("http://127.0.0.1:4510/ending/?time=" + (process.argv[2]||"13:15") + "&weather=off"); await p.waitForTimeout(2000);
await p.screenshot({ path: "w_off.png" }); await b.close();
