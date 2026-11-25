// attach a picture through the chat (file picker + a pasted one), send, wait for the agent, screenshot the chat
import { createRequire } from "module";
import fs from "node:fs";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const TOKEN = fs.readFileSync(new URL("../.token", import.meta.url), "utf8").trim();
const IMG = process.env.IMG, TEXT = process.env.TEXT, OUT = process.env.OUT || "/Users/aibert/.hermes/cache/scratch/amy/pics";
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1440, height: 860 } });
const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
await p.goto(`http://127.0.0.1:4512/?token=${TOKEN}`);
await p.evaluate(() => localStorage.removeItem("studio.chat")); await p.reload(); await p.waitForTimeout(2500);
await p.setInputFiles("#file", IMG);
await p.waitForFunction(() => document.querySelectorAll("#thumbs .th:not(.busy)").length === 1);
// a second picture by paste, then remove it with its ×
await p.evaluate(async () => {
  const c = document.createElement("canvas"); c.width = c.height = 50; c.getContext("2d").fillRect(0, 0, 50, 50);
  const blob = await new Promise((r) => c.toBlob(r, "image/png")); const dt = new DataTransfer(); dt.items.add(new File([blob], "pasted.png", { type: "image/png" }));
  document.getElementById("txt").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
});
await p.waitForFunction(() => document.querySelectorAll("#thumbs .th:not(.busy)").length === 2);
const thumbsAfterPaste = await p.locator("#thumbs .th").count();
await p.fill("#txt", TEXT);
await p.screenshot({ path: `${OUT}_1_attached.png` });
await p.locator("#thumbs .th").nth(1).locator("button").click();
const thumbsAfterRemove = await p.locator("#thumbs .th").count();
await p.click("#send");
await p.waitForTimeout(2000);
await p.waitForFunction(() => !document.body.classList.contains("busy"), null, { timeout: 600000, polling: 2000 });
await p.waitForTimeout(2500);
await p.screenshot({ path: `${OUT}_2_done.png` });
const log = await p.evaluate(() => [...document.querySelectorAll("#log .m")].map((m) => m.className.replace("m ", "") + ": " + m.textContent.trim().slice(0, 300) + (m.querySelector("img") ? ` [${m.querySelectorAll("img").length} img, loaded ${[...m.querySelectorAll("img")].every((i) => i.naturalWidth > 0)}]` : "")));
console.log(JSON.stringify({ thumbsAfterPaste, thumbsAfterRemove, thumbsAfterSend: await p.locator("#thumbs .th").count() }));
console.log(log.join("\n")); console.log("errors", errs.length, errs.join(" | "));
await b.close();
