// NightShift Repo Crew: two Omega agents on one overnight chore.
//
//   node shift.mjs start <run-id> [target-dir]   run one pass
//   node shift.mjs resume <run-id>               resume after a crash/kill
//
// PAUSE_FOR_DRILL=1 pauses 60s after the inspector checkpoint so you can
// kill the process (the pull-the-plug test) and resume without re-running
// the inspector. Every event is appended to runs/<run-id>.jsonl with a real
// timestamp; the morning report lands in runs/<run-id>.md.
//
// Model: keyless scripted replies by default (disclosed in the report).
// Set NIGHT_MODEL=ollama:qwen2.5:3b (local Ollama) or another Omega live
// model spec to run the same workflow on a real model.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry,
  agentStep, defineWorkflow, inputStep, outputStep, tool, toolStep
} from "@future-agi/omega-core";
import { liveOrScripted } from "@future-agi/omega-core/testing";
import { factsLine, scanRepo } from "./src/scan.mjs";

const runsDir = resolve("runs");
mkdirSync(runsDir, { recursive: true });
const stamp = () => new Date().toISOString();
const log = (runId, event) =>
  appendFileSync(join(runsDir, `${runId}.jsonl`), JSON.stringify({ at: stamp(), ...event }) + "\n");

// Scripted replies are derived from the facts in the prompt, never invented.
const inspectorTurn = (request) => {
  const facts = request.messages.findLast((m) => m.role === "user").content;
  return { content: `Inspector findings (from deterministic scan):\n${facts}` };
};
const reviewerTurn = (request) => {
  const text = request.messages.findLast((m) => m.role === "user").content;
  const missing = /Missing scripts: ([^\n]+)/.exec(text)?.[1] || "none";
  const verdict = missing === "none"
    ? "Reviewer verdict: README commands match package.json. No action needed."
    : `Reviewer verdict: confirmed. README tells readers to run missing script(s): ${missing}. Fix the README or restore the script before the next release.`;
  return { content: verdict };
};

export function createModel() {
  if (process.env.NIGHT_MODEL) {
    return liveOrScripted({ scripted: { id: "unused", turns: [] }, live: process.env.NIGHT_MODEL });
  }
  return liveOrScripted({
    scripted: { id: "scripted-night-crew", turns: [(req) => (JSON.stringify(req.messages).includes("Inspector note:") ? reviewerTurn(req) : inspectorTurn(req)), reviewerTurn] },
    maxCalls: 2
  });
}

const inspectorSpec = (model) => ({
  id: "inspector", name: "Inspector",
  instructions: "Explain the deterministic scan facts you are given. Do not add findings that are not in the facts.",
  model: model.id, tools: []
});
const reviewerSpec = (model) => ({
  id: "reviewer", name: "Reviewer",
  instructions: "Check the inspector note against the original scan facts and give one verdict line plus the fix.",
  model: model.id, tools: []
});

export function crewWorkflow(model) {
  return defineWorkflow({
    id: "nightshift-repo-crew",
    name: "NightShift Repo Crew",
    steps: [
      inputStep(),
      toolStep("scan", "scan_repo", { arguments: { dir: "{{input.target}}" } }),
      agentStep("inspect", inspectorSpec(model), {
        input: "Scan facts for {{input.target}}:\n{{nodes.scan.content.facts}}"
      }),
      agentStep("review", reviewerSpec(model), {
        input: "Original scan facts:\n{{nodes.scan.content.facts}}\n\nInspector note:\n{{nodes.inspect.content}}"
      }),
      outputStep("final", { inputFrom: "nodes.review.content" })
    ]
  }).workflow;
}

function checkpointSaver(runId) {
  return async (event) => {
    if (event.kind !== "workflow.checkpointed") return;
    const file = join(runsDir, `${runId}.checkpoint.json`);
    writeFileSync(`${file}.tmp`, JSON.stringify({ workflowRunId: event.workflowRunId, checkpoint: event.checkpoint }));
    renameSync(`${file}.tmp`, file);
    log(runId, { event: "checkpoint", phase: event.checkpoint.phase, superstep: event.checkpoint.superstep, next: event.checkpoint.nextNodeIds });
    if (process.env.PAUSE_FOR_DRILL === "1" && event.checkpoint.nextNodeIds.includes("review")) {
      log(runId, { event: "drill_pause", note: "inspector done, review next; kill me now" });
      console.log("drill_pause: inspector checkpoint saved, review is next. Kill this process, then resume.");
      await new Promise((r) => setTimeout(r, 60_000));
    }
  };
}

function createRunner(runId, model) {
  const tools = new ToolRegistry();
  tools.register(tool({
    name: "scan_repo",
    description: "Deterministically scan a repo README against package.json, links and TODO markers.",
    inputSchema: { dir: "string" },
    execute: ({ dir }) => {
      const scan = scanRepo(dir);
      log(runId, { event: "scan", missingScripts: scan.missingScripts, brokenLinks: scan.brokenLinks, todoCount: scan.todoCount });
      return { ...scan, facts: factsLine(scan) };
    }
  }));
  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });
  return new AgentWorkflowRunner({ runtime, agents: [inspectorSpec(model), reviewerSpec(model)], onEvent: checkpointSaver(runId) });
}

function writeReport(runId, result, target) {
  const scan = result.steps.find((s) => s.nodeId === "scan")?.output?.content;
  const inspect = result.steps.find((s) => s.nodeId === "inspect")?.output?.content;
  const review = result.steps.find((s) => s.nodeId === "review")?.output?.content;
  const modelNote = process.env.NIGHT_MODEL
    ? `Model: ${process.env.NIGHT_MODEL}`
    : "Model: keyless scripted replies derived from scan facts (set NIGHT_MODEL for a live/local model)";
  const md = [
    `# Morning report — ${runId}`, "",
    `- Finished: ${stamp()}`,
    `- Target: ${target}`,
    `- Status: ${result.status}`,
    `- ${modelNote}`, "",
    "## Scan facts", "", "```", scan?.facts || "(scan step restored from checkpoint)", "```", "",
    "## Inspector", "", String(inspect || ""), "",
    "## Reviewer", "", String(review || result.output || ""), ""
  ].join("\n");
  writeFileSync(join(runsDir, `${runId}.md`), md);
  return md;
}

const [cmd, runId, targetArg] = process.argv.slice(2);
if (cmd === "start" && runId) {
  const target = resolve(targetArg || "sample-service");
  const model = createModel();
  log(runId, { event: "start", target, model: process.env.NIGHT_MODEL || "scripted" });
  const result = await createRunner(runId, model).run(crewWorkflow(model), { input: { target } });
  log(runId, { event: "finished", status: result.status });
  console.log(writeReport(runId, result, target));
} else if (cmd === "resume" && runId) {
  const saved = JSON.parse(readFileSync(join(runsDir, `${runId}.checkpoint.json`), "utf8"));
  const model = createModel();
  log(runId, { event: "resume", fromSuperstep: saved.checkpoint.superstep, next: saved.checkpoint.nextNodeIds });
  const result = await createRunner(runId, model).resume(
    crewWorkflow(model), { input: saved.checkpoint.state.input }, { checkpoint: saved.checkpoint });
  log(runId, { event: "finished", status: result.status, resumed: true });
  console.log(writeReport(runId, result, saved.checkpoint.state.input.target));
} else {
  console.error("usage: node shift.mjs start <run-id> [target-dir] | node shift.mjs resume <run-id>");
  process.exit(2);
}
