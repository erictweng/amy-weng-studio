// what the model page downloads + a hub screenshot: QS="?scroll=0" OUT=name node site/model/test/net.mjs
import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
const cdp = await p.context().newCDPSession(p); await cdp.send("Network.enable"); await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
const got = new Map(), urls = new Map();
cdp.on("Network.responseReceived", (e) => urls.set(e.requestId, e.response.url));
cdp.on("Network.loadingFinished", (e) => got.set(e.requestId, e.encodedDataLength));
const t0 = Date.now();
await p.goto(`http://127.0.0.1:4510/model/${process.env.QS || "?scroll=0"}`);
await p.waitForFunction(() => window.__model, null, { timeout: 90000 });
const tReady = Date.now() - t0;
await p.waitForTimeout(3000);
if (process.env.OUT) await p.screenshot({ path: `${OUT}${process.env.OUT}.png` });
const rows = [...got].map(([id, n]) => [urls.get(id) || id, n]).sort((a, c) => c[1] - a[1]);
let tot = 0; for (const [u, n] of rows) { tot += n; if (n > 20000) console.log((n / 1e6).toFixed(2).padStart(6), "MB", u.replace(/^http:\/\/127.0.0.1:4510/, "")); }
console.log("total", (tot / 1e6).toFixed(2), "MB in", rows.length, "files; ready in", tReady, "ms (local); fps", await p.evaluate(() => window.__model.fps()), "errors", errs.length, errs.slice(0, 3).join(" | "));
await b.close();
