// Weather QA: forced rain / wind on the live ending; stills + a short clip; live Open-Meteo reading.
//   node site/ending/test/weather.mjs
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const res = {};
for (const [name, qs] of [["calm", "time=13:15&rain=0&wind=0"], ["live", "time=13:15"], ["rain_day", "time=13:15&rain=1&wind=0.7"],
                          ["rain_dusk", "time=19:30&rain=0.8&wind=0.5"], ["rain_night", "time=23:00&rain=1&wind=0.6"], ["wind_only", "time=16:00&rain=0&wind=1"]]) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = []; p.on("pageerror", (e) => errors.push(String(e))); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.goto(`http://127.0.0.1:4510/ending/?${qs}`); await p.waitForTimeout(2500);
  res[name] = { fx: await p.evaluate(() => !!document.querySelector("#fx.on")), weather: await p.evaluate(() => window.WEATHER), errors: errors.filter((e) => !/favicon|404/.test(e)) };
  await p.screenshot({ path: `${OUT}w_${name}.png` });
  await p.close();
}
// clip: rain + wind at dusk, then hover the tree
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: OUT, size: { width: 1280, height: 720 } } });
const p = await ctx.newPage();
await p.goto("http://127.0.0.1:4510/ending/?time=18:45&rain=0.9&wind=0.8"); await p.waitForTimeout(4000);
const s = await p.evaluate(() => { const r = document.querySelector('.hotspots a[data-id="tree"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height * .6 }; });
await p.mouse.move(s.x, s.y, { steps: 5 }); await p.waitForTimeout(2500);
const vid = await p.video().path(); await ctx.close();
res.clip = vid;
console.log(JSON.stringify(res, null, 1));
await b.close();
