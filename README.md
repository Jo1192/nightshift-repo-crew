# NightShift Repo Crew

Two [Omega](https://github.com/future-agi/omega) agents that take one boring
developer chore off your plate overnight: **keeping a repo's README honest**.

Every pass, an **inspector** agent explains a deterministic scan of the target
repo (README `npm run` commands vs `package.json` scripts, broken relative
links, TODO/FIXME markers, README/LICENSE presence) and a **reviewer** agent
checks that note against the original facts and leaves one verdict. You wake up
to a morning report in `runs/` that says exactly what to fix — or that nothing
needs fixing. Findings come from the scan, never from the model, so every line
is traceable.

Built for the WeMakeDevs **Night Shift Hackathon** (17–23 Dec 2026): built
with Tirion (Sonar), agents run on Omega (Future AGI), quality gate on
SonarQube Cloud. AI coding assistance disclosed.

## How it works

```
input ──▶ scan_repo (tool, deterministic) ──▶ inspector (agent)
        ──▶ reviewer (agent) ──▶ morning report (runs/<run-id>.md)
```

- The workflow is an Omega `AgentWorkflowRunner` graph
  (`@future-agi/omega-core`): one tool step, two agent steps, one output step.
- After every superstep a checkpoint is written to
  `runs/<run-id>.checkpoint.json` (temp file + rename, so a kill mid-write
  keeps the previous checkpoint). Every event is appended with a real
  timestamp to `runs/<run-id>.jsonl`.
- **Pull-the-plug:** kill the process mid-run and `resume` continues from the
  last checkpoint. Completed steps (scan, inspector) do not run again.
- Agents are offered no tools (`tools: []`), so they can only explain and
  review facts — they cannot touch the repo.

## Run it

Requires Node.js 22.18+.

```bash
npm install
npm test                              # scan tests
npm start                             # one pass over sample-service/
node shift.mjs start my-repo /path/to/your/node-project
cat runs/my-repo.md                   # morning report
```

`sample-service/` is a deliberately broken demo target: its README says
`npm run demo`, but `package.json` only defines `demo:local`, and it links to
a missing `docs/guide.md`. A correct pass reports `Missing scripts: demo`.

### Model

Keyless by default: scripted replies derived from the scan facts, disclosed in
every report. For a real model, set `NIGHT_MODEL` to an Omega live model spec,
for example a free local model via Ollama:

```bash
ollama pull qwen2.5:3b
export NIGHT_MODEL=ollama:qwen2.5:3b
node shift.mjs start local-model
```

### Pull-the-plug test

```bash
PAUSE_FOR_DRILL=1 node shift.mjs start drill   # pauses after inspector
# kill it (Ctrl+C or kill -9) when you see drill_pause
node shift.mjs resume drill                    # resumes at review
cat runs/drill.jsonl                           # one scan event, then resume
```

### Overnight run (6+ hours)

```bash
npm run overnight          # a pass every 10 min for 6.5 h, target sample-service
HOURS=8 INTERVAL_MIN=15 node overnight.mjs /path/to/your/repo
```

Each pass gets its own run id and report; `runs/overnight.jsonl` holds the
start/finish timestamps of every pass. Timestamps are written when events
actually happen — no backdating.

## Layout

- `shift.mjs` — Omega workflow, checkpoint saver, start/resume CLI
- `overnight.mjs` — unattended launcher for the 6-hour log
- `src/scan.mjs` — deterministic README/package.json/link/TODO checks
- `sample-service/` — broken demo target
- `tests/scan.test.mjs` — scan tests
- `runs/` — checkpoints, JSONL logs, morning reports

## License

MIT
