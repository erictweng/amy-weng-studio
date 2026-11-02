// Mock-up of the three stops with placeholder text (Eric's review). Renders gen/m8/stop{1,2,3}.png
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
import fs from "fs";
const R = "/Users/aibert/projects/scroll-video-sites/";
const V = R + "3d/out/variants/day/";
const css = `
  *{margin:0;box-sizing:border-box} body{width:1280px;height:720px;overflow:hidden;background:#000;
  font-family:"Avenir Next","Helvetica Neue",Helvetica,Arial,sans-serif;color:#fff}
  img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .t{position:absolute;top:50%;transform:translateY(-50%);max-width:34%}
  .l{left:7%} .r{right:7%}
  h1{font-weight:500;font-size:84px;letter-spacing:-0.02em;line-height:1}
  .k{margin-top:18px;font-size:14px;letter-spacing:.32em;text-transform:uppercase;opacity:.65}
  h2{font-weight:500;font-size:15px;letter-spacing:.32em;text-transform:uppercase;opacity:.65;margin-bottom:18px}
  p{font-size:21px;line-height:1.55;font-weight:400;opacity:.9}
  .hint{position:absolute;bottom:28px;left:50%;transform:translateX(-50%);font-size:12px;letter-spacing:.3em;opacity:.5;text-transform:uppercase}`;
const stops = [
  ["stop1", "0144.jpg", `<div class="t l"><h1>Amy Weng</h1><div class="k">Architecture &amp; Design</div></div><div class="hint">Scroll</div>`],
  ["stop2", "0264.jpg", `<div class="t r"><h2>About</h2><p>Placeholder bio. Two or three sentences about Amy, where she studied, and the kind of spaces she loves to design.</p></div><div class="hint">Scroll to enter the work</div>`],
  ["stop3", "0600.jpg", ``],
];
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
for (const [name, img, html] of stops) {
  await p.setContent(`<style>${css}</style><img src="data:image/jpeg;base64,${fs.readFileSync(V + img).toString("base64")}">${html}`);
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${R}gen/m8/${name}.png` });
}
await b.close();
console.log("ok");
