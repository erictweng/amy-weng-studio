// studio end-to-end: prompt -> wait -> screenshot the studio -> (optional) keep/undo
//   STEP=prompt TEXT="..." | STEP=shot | STEP=keep | STEP=undo  node studio/test/e2e.mjs
import { createRequire } from "module";
import fs from "node:fs";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const TOKEN = fs.readFileSync(new URL("../.token", import.meta.url), "utf8").trim();
const BASE = "http://127.0.0.1:4512";
const H = { "Content-Type": "application/json", "X-Studio-Token": TOKEN };
const api = async (p, body) => { const r = await fetch(BASE + p, body ? { method: "POST", headers: H, body: JSON.stringify(body) } : { headers: H }); return [r.status, await r.json()]; };
const STEP = process.env.STEP;
if (STEP === "prompt") {
  console.log(await api("/api/prompt", { text: process.env.TEXT }));
  const t0 = Date.now();
  for (;;) { await new Promise((r) => setTimeout(r, 3000)); const [, s] = await api("/api/state"); if (!s.busy) break; if (Date.now() - t0 > 600000) throw new Error("timeout"); }
  const [, s] = await api("/api/state");
  for (const e of s.events) console.log(e.kind, (e.text || e.name || "") + (e.target ? " " + e.target : ""), e.files || "");
  console.log("pending", JSON.stringify(s.pending && s.pending.files));
  if (s.pending) console.log(s.pending.diff.slice(0, 3000));
} else if (STEP === "keep" || STEP === "undo" || STEP === "new") console.log(await api("/api/" + STEP, {}));
else if (STEP === "revert") console.log(await api("/api/revert", { sha: process.env.SHA }));
if (STEP === "shot" || process.env.SHOT) {
  const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
  const p = await b.newPage({ viewport: { width: 1600, height: 820 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(`${BASE}/?token=${TOKEN}`);
  await p.waitForTimeout(+(process.env.WAIT || 9000));
  await p.screenshot({ path: process.env.OUT || "/Users/aibert/.hermes/cache/scratch/amy/studio.png" });
  const frames = await Promise.all(p.frames().slice(1).map(async (f) => ({ url: f.url().replace(/token=[^&]+/, "token=…"), ok: await f.evaluate(() => !!window.__model).catch(() => false) })));
  console.log("frames", JSON.stringify(frames), "page errors", errs.length, errs.slice(0, 2).join(" | "));
  await b.close();
}
