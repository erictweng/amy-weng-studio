#!/usr/bin/env node
// Budget-guarded kie.ai generation.
//   node scripts/gen.mjs <model-id> <input.json> <out> --est <usd> [--note "text"]
// 1. Sums this month's spend in costs.csv; refuses if spend + estimate > MONTHLY_CAP_USD.
// 2. Reads kie credit before and after, runs scroll-craft's kie-job.mjs, and logs the
//    ACTUAL cost (credit delta x $0.005) to costs.csv. Failed tasks are not billed by kie.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const CAP_OVERRIDES = { "2026-11": 30 }; // Eric raised November 2026 to $30 ("We can raise the budget for now")
const USD_PER_CREDIT = 0.005; // kie.ai/pricing: "1 credit ≈ $0.005"
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const CSV = path.join(ROOT, "costs.csv");
const JOB = path.join(process.env.HOME, ".hermes/skills/creative/scroll-craft/scripts/kie-job.mjs");

const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf(k); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const est = Number(flag("--est"));
const note = flag("--note") || "";
const [model, input, out] = args;
if (!model || !input || !out || !Number.isFinite(est)) {
  console.error('usage: gen.mjs <model-id> <input.json> <out> --est <usd> [--note "..."]');
  process.exit(1);
}

const envFile = path.join(process.env.HOME, ".hermes/.env");
const KEY = process.env.KIE_AI_API_KEY ||
  (fs.readFileSync(envFile, "utf8").match(/^KIE_AI_API_KEY=(.+)$/m) || [])[1];
const credit = async () => {
  const j = await (await fetch("https://api.kie.ai/api/v1/chat/credit", { headers: { Authorization: `Bearer ${KEY}` } })).json();
  if (typeof j.data !== "number") throw new Error("credit probe failed: " + JSON.stringify(j));
  return j.data;
};

if (!fs.existsSync(CSV)) fs.writeFileSync(CSV, "date,model,input,out,credits,usd,note\n");
const month = new Date().toISOString().slice(0, 7);
const MONTHLY_CAP_USD = Number(process.env.SVS_MONTHLY_CAP_USD || CAP_OVERRIDES[month] || 25);
const spent = fs.readFileSync(CSV, "utf8").trim().split("\n").slice(1)
  .filter((l) => l.startsWith(month)).reduce((s, l) => s + Number(l.split(",")[5] || 0), 0);
console.error(`budget ${month}: spent $${spent.toFixed(2)} of $${MONTHLY_CAP_USD}, this job est $${est.toFixed(2)}`);
if (spent + est > MONTHLY_CAP_USD) {
  console.error("REFUSED: would exceed the monthly cap. Raise SVS_MONTHLY_CAP_USD only with Eric's OK.");
  process.exit(4);
}

const before = await credit();
// stderr is captured so the task id lands in gen/jobs.log the moment kie returns it. If this
// process dies mid-wait (a tool timeout did, and a paid result was lost), fetch it later with
// scripts/kie-fetch.mjs <taskId> <out>.
const r = spawnSync("node", [JOB, model, input, out], { stdio: ["inherit", "inherit", "pipe"], encoding: "utf8" });
process.stderr.write(r.stderr || "");
fs.mkdirSync(path.join(ROOT, "gen"), { recursive: true });
fs.appendFileSync(path.join(ROOT, "gen", "jobs.log"), `${new Date().toISOString()} ${model} ${out} ${(r.stderr || "").match(/task (\w+)/)?.[1] || "?"} exit=${r.status}\n`);
await new Promise((res) => setTimeout(res, 3000)); // let billing settle
const used = Math.max(0, before - (await credit()));
const usd = used * USD_PER_CREDIT;
const clean = (s) => String(s).replace(/[,\n]/g, ";");
fs.appendFileSync(CSV, [new Date().toISOString(), model, clean(input), clean(out), used.toFixed(1), usd.toFixed(3), clean(r.status === 0 ? note : `FAILED ${note}`)].join(",") + "\n");
console.error(`logged: ${used.toFixed(1)} credits = $${usd.toFixed(3)} (month now $${(spent + usd).toFixed(2)})`);
process.exit(r.status ?? 1);
