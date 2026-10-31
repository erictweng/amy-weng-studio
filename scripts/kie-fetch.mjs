#!/usr/bin/env node
// Download the result of an already-paid kie.ai task by id (e.g. after the waiting process died).
//   node scripts/kie-fetch.mjs <taskId> <out>
import fs from "node:fs";
import path from "node:path";
const [id, out] = process.argv.slice(2);
const env = path.join(process.env.HOME, ".hermes/.env");
const KEY = process.env.KIE_AI_API_KEY || (fs.readFileSync(env, "utf8").match(/^KIE_AI_API_KEY=(.+)$/m) || [])[1];
const d = (await (await fetch(`https://api.kie.ai/api/v1/jobs/recordInfo?taskId=${id}`, { headers: { Authorization: `Bearer ${KEY}` } })).json()).data || {};
if (d.state !== "success") { console.error("state:", d.state, d.failMsg || ""); process.exit(2); }
let r = d.resultJson; if (typeof r === "string") r = JSON.parse(r);
const url = (r.resultUrls || r.result_urls || [])[0];
fs.writeFileSync(out, Buffer.from(await (await fetch(url)).arrayBuffer()));
console.log("OK", out);
