// close-up sheet of each tree type: a temporary camera near a group of trees
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
for (const type of ["foam", "lichen", "wire", "mix"]) {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(`http://127.0.0.1:4510/model/?${type === "mix" ? "" : "trees=" + type}`);
  await p.waitForFunction(() => window.__model, null, { timeout: 60000 }).catch((e) => errs.push(String(e)));
  await p.evaluate(() => window.__model.frameTree(+(new URLSearchParams(location.search).get("n") || 3)));
  await p.waitForTimeout(2000);
  await p.screenshot({ path: `${OUT}tree_${type}.png` });
  console.log(type, "errors", errs.length, errs.slice(0, 2).join(" | "));
  await p.close();
}
await b.close();
