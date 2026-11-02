// QA for site/live: loads the hub, waits, screenshots desktop + phone, reports errors / tris / calls.
//   node site/live/test/live.mjs [url]
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const URL_ = process.argv[2] || "http://127.0.0.1:4510/live/?hud=1";
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ channel: "chrome", headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const [tag, vp, mobile] of [["desk", { width: 1280, height: 720 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const p = await b.newPage({ viewport: vp, isMobile: mobile, hasTouch: mobile });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(URL_);
  await p.waitForFunction(() => window.__live, null, { timeout: 120000 }).catch((e) => errs.push("no __live: " + e.message));
  await p.waitForTimeout(2500);
  const info = await p.evaluate(() => window.__live && { ...window.__live.info(), nodes: Object.keys(window.__live.nodes), hot: window.__live.hot.map((o) => o.userData.hub_id) }).catch(() => null);
  await p.screenshot({ path: `${OUT}live_${tag}_a.png` });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${OUT}live_${tag}_b.png` });
  console.log(tag, JSON.stringify(info), "errors:", errs.length, errs.slice(0, 5).join(" | "));
  await p.close();
}
await b.close();
