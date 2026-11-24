import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto("http://127.0.0.1:4510/model/?scroll=0&v=" + Date.now());
await p.waitForFunction(() => window.__model, null, { timeout: 90000 });
console.log(JSON.stringify(await p.evaluate(() => window.__model.baseProbe())));
await b.close();
