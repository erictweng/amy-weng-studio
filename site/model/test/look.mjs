// Look-test screenshots for the model world: day + night (hovered building), errors, fps.
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
for (const [tag, qs, hover] of (process.env.SET ? JSON.parse(process.env.SET) : [["day", "", false], ["night", "night=1", false], ["night_hover", "night=1", true]])) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(`http://127.0.0.1:4510/model/?hud=1&${qs}`);
  await p.waitForFunction(() => window.__model, null, { timeout: 60000 }).catch((e) => errs.push(String(e)));
  if (hover) await p.evaluate(() => window.__model.setHover(true));
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${OUT}look_${tag}.png` });
  console.log(tag, JSON.stringify(await p.evaluate(() => window.__model && { fps: window.__model.fps(), ...window.__model.info(), trees: window.__model.trees, layers: window.__model.layers }).catch(() => null)), "errors", errs.length, errs.slice(0, 3).join(" | "));
  await p.close();
}
await b.close();
