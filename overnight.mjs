// Overnight launcher: one pass every INTERVAL_MIN minutes for HOURS hours.
// Honest timestamps only: every line in runs/overnight.jsonl is written when
// the pass actually happens. Defaults satisfy the >=6h unattended log rule.
import { appendFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const hours = Number(process.env.HOURS || 6.5);
const intervalMin = Number(process.env.INTERVAL_MIN || 10);
const target = process.argv[2] || "sample-service";
mkdirSync("runs", { recursive: true });
const log = (e) => appendFileSync("runs/overnight.jsonl", JSON.stringify({ at: new Date().toISOString(), ...e }) + "\n");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const started = Date.now();
log({ event: "overnight_start", hours, intervalMin, target });
let pass = 0;
while (Date.now() - started < hours * 3600_000) {
  pass += 1;
  const runId = `pass-${String(pass).padStart(3, "0")}`;
  log({ event: "pass_start", runId });
  const r = spawnSync(process.execPath, ["shift.mjs", "start", runId, target], { encoding: "utf8", timeout: 300_000 });
  log({ event: "pass_finished", runId, exitCode: r.status, ok: r.status === 0 });
  const remaining = hours * 3600_000 - (Date.now() - started);
  if (remaining <= 0) break;
  await sleep(Math.min(intervalMin * 60_000, remaining));
}
log({ event: "overnight_finished", passes: pass, elapsedHours: (Date.now() - started) / 3600_000 });
console.log(`overnight finished: ${pass} passes`);
