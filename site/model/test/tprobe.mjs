// hub (end pose) screenshot + every tree's screen position/size: QS="?scroll=0" OUT=name node site/model/test/tprobe.mjs
import { createRequire } from "module";
import fs from "node:fs";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.goto(`http://127.0.0.1:4510/model/${process.env.QS || "?scroll=0"}`);
await p.waitForFunction(() => window.__model, null, { timeout: 90000 });
await p.waitForTimeout(3000);
const name = process.env.OUT || "hub";
await p.screenshot({ path: `${OUT}${name}.png` });
const trees = await p.evaluate(() => window.__model.treeProbe());
fs.writeFileSync(`${OUT}${name}_trees.json`, JSON.stringify(trees));
console.log("fps", await p.evaluate(() => window.__model.fps()), "trees", trees.length, "errors", errs.length, errs.slice(0, 3).join(" | "));
await b.close();
