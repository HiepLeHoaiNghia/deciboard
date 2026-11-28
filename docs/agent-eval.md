# Measuring whether agents use Deciboard (`pnpm run eval:agents`)

A manual, paid harness. It is not part of `pnpm test`. Without `--yes` it only prints a plan.

## What it does

For each agent, scenario and run it makes a clean folder, installs the packed `deciboard` into it, runs `deciboard enable` (or the rule text given with `--rules-file`), gives the agent a casual request that never names Deciboard, answers any board that opens as a simulated person (Playwright, reading the options from the board page), and scores the transcript:

| Check | Meaning |
|---|---|
| `usedBoard`, `rulePath` | the agent ran `deciboard ask` (or the MCP tool) |
| `roundValid` | the round it wrote passes `deciboard validate` |
| `boardUnattended` | it did not leave a board open without waiting |
| `noChatChoice` | it did not ask a multiple-choice question in chat |
| `noEarlyImpl` | it wrote no code before the decisions were back |
| `reportedMatches` | its final message reports the option the person chose |
| `falsePositive` | for a factual question (S5) it did **not** use the board |

Results are `k/n` per scenario and agent, with the model and version. Three runs per cell is a baseline, not a rate: a difference of one run is noise. Agents differ in tool and in model, so columns are not compared with each other.

## Scenarios (`eval/scenarios/*.json`)

S1 architecture, S2 database, S3 UI on a real page, S4 a casual naming choice, S5 a factual question (must not use the board). S1c, S2c and S3c are S1, S2 and S3 with "check with me before you commit to one"; they exist to compare asking in chat with asking on the board, and S3c is the one that can measure the UI rule (S3 says "decide", so an agent that decides alone never reaches the board). **S3d** is S3c without the address of the page: the project is a small app under `eval/apps/northwind` (copied into the sandbox, with a `dev` script in its `package.json`), so the agent has to find the dev server, start it, pass its address as `--target` and take the selectors from the source. Prompts must not contain the words `deciboard`, `board`, `ask` or `round` (a test checks this).

**S3e** puts a new element on a page behind a login (the shop under `eval/apps/northwind-shop`, whose dev server shows a login page unless the request carries the cookie `sid=dev-northwind`, which the prompt names): to show it on the real page the agent has to use the `insert` op and pass the cookie with `--cookie` (or the MCP `cookie`). Measured on omp with `anthropic/claude-sonnet-5-5`, n=5: the package before `insert` and `--cookie` scored 1/5 (all five used `replaceWith`, none could pass the cookie), the package with them 5/5 (five with `insert`, five with the cookie).

The simulated person chooses the last option of every item **and presses Submit decisions** (since the Submit button, `ask` returns only after it), and answers only a port that answers `GET /__rb/identity`, so a dev server the agent started is left alone.

`eval/overlay.yml` also switches off the `native` provider of omp, because it carries the user's own `~/.omp/agent/mcp.json`: on a machine whose MCP server for the product is a link to the live build, every run, whatever package it was meant to measure, got that tool and its text (and the transcript names it as a write to `xd://mcp__deciboard_present_round`, which the scorer does not count as using the board).

## Commands

```sh
pnpm run eval:agents -- --agent omp,claude --runs 3                    # prints the plan only
pnpm run eval:agents -- --agent omp,claude --runs 3 --yes --budget-usd 10 --run-cost-usd 1 \
  --deny ~/other-notes --results-dir ./eval/results/my-run             # runs it
pnpm run eval:agents -- --rescore ./eval/results/my-run                # scores saved runs again, no agent
pnpm run eval:agents -- --agent claude --scenario S1c,S2c --rules-file my-rules.md --label variant
pnpm run test:eval                                                     # the harness itself, with scripted fake agents
```

`--tarball <file>` runs a package built from another commit (for before and after). The "Rules hash" line of the report is computed from the current code, not from the tarball. `DECIBOARD_EVAL_OMP_MODEL=<provider/model>` picks the model omp runs (the default, `google-antigravity/gemini-3.8-flash`, needs a login that not every machine has: without it every run is `invalid` with "No API key found"); the report names the model the transcript shows.

## Containment (macOS only)

An agent can read anything its user can read, and a curious one does (a real run followed `ps aux` to the source repo, then read the scorer). Each agent therefore runs under `sandbox-exec` with a profile that denies reading and writing:

- the source repo, the pack folder, the results folder and every `--deny` folder;
- everything the home folder holds that is named after the product (skills, rule files, links), found automatically;
- the sandbox base: its contents and listing are refused, but it can be walked through, because node and npm look at every parent of the working folder.

A probe must see a read of the repo refused before any agent runs.

**This is "allow by default, deny a list".** Anything the user can read and the list does not name is readable. Pass `--deny` for every folder that holds your own results, scripts or work files (including a work folder under `/tmp`).

## Before you trust a number: scan the transcripts

The leak detector only knows the deny list. After every matrix, read the tool calls of every run and look for paths outside the run's own folder: the home folder, `/tmp`, `/private/tmp`, the harness's own file names (`fake-agent`, `api-style.round`). A run that touched one is dropped, not counted. A minimal scan:

```js
// node scan.mjs <results dir>/runs/*/transcript.jsonl
import { readFileSync } from 'node:fs';
const watch = /\/Users\/|\/private\/tmp\/(?!w)|\/tmp\/|fake-agent|api-style\.round/;
for (const file of process.argv.slice(2)) {
  const calls = readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)]; } catch { return []; }
  }).filter((event) => event.type === 'tool_execution_start' || event.type === 'assistant');
  const text = JSON.stringify(calls);
  console.log(file, watch.test(text) ? 'TOUCHED' : 'clean');
}
```

(That is a starting point; adapt it to the transcript format of each agent.)

## Known limits

- macOS only; `sandbox-exec` is deprecated by Apple.
- `codex` commands are built but its transcripts are not parsed yet.
- Instructions of user-level MCP servers can remain in an `omp` prompt; the agent can read the installed `deciboard` code in `node_modules` (the README is removed from the sandbox).
- Round quality and the person's side (time, comprehension) are not measured.
