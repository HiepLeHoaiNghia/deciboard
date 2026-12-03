# deciboard

> **Universal Interactive Decision Board for AI Coding Agents.**
> Visualizing System Architecture, Database Schema, and Live DOM preview for seamless human-in-the-loop approvals.

Deciboard turns complex agent proposals into an interactive visual review board. Instead of asking endless multiple-choice questions in a text terminal, agents formulate a **Decision Round** (JSON), and Deciboard serves a local or remote interactive board where humans inspect tradeoffs, preview live changes, resolve conflicts, and submit answers back to the agent in one click.

---

## 🚀 Set up (first time)

**The short way: ask your agent.** Open any AI agent that can run commands (Claude Code, Codex, Gemini CLI, omp, Cursor) and say:

> Install and set up Deciboard from https://github.com/HiepLeHoaiNghia/deciboard. Read its `.agents/skills/deciboard-setup/SKILL.md` and follow it.

The `deciboard-setup` skill makes the agent build it, run `deciboard setup --check`, tell you exactly which files it will write, ask you once, and apply it, **without changing what you already have** (it only adds its own marked block or entry, never edits your other settings, and reports anything that needs you). After that the skill is installed, so "set up Deciboard", "check Deciboard" or "update Deciboard" works in any agent. The steps below are what it does.

**Already cloned it?** Open your agent in the cloned folder and say just: **"Set up Deciboard on this machine."** The `AGENTS.md`, `CLAUDE.md` and `GEMINI.md` at the root of this repository send the agent straight to the `deciboard-setup` skill, so it does not have to read the rest of the repository.

Deciboard is **not on npm yet** (`npm view deciboard` answers 404), so `npx deciboard` only works on a machine that has built it. Until it is published, build it once from a clone and put its two commands on your `PATH`:

```sh
git clone https://github.com/HiepLeHoaiNghia/deciboard && cd deciboard
pnpm install && pnpm run build
npm link        # `deciboard` and `deciboard-mcp` on your PATH (or: pnpm link --global)
```

Then, **once per machine**:

```sh
deciboard setup           # lists what it will do for every AI agent that is here, asks, then does it
```

`deciboard setup` covers every provider it finds (Claude Code, Codex, Gemini CLI, omp, Cursor) in one step: the user-level **rule file** of each (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, `~/.gemini/GEMINI.md`, `~/.omp/agent/AGENTS.md`; where `CLAUDE_CONFIG_DIR` or `CODEX_HOME` moves the folder it follows), the **skill**, and the **MCP tool** registered with each provider's own command or config file. A step that fails is reported with the line to run by hand. It is safe to run again (it changes only what is missing), `--check` only reports (exit 1 when something is missing), `--yes` answers the question for an agent or a script, and `--no-mcp` leaves the MCP tool alone. From then on, in **any project**, say "use Deciboard to choose between two options" or "mock this UI with Deciboard" and the agent opens a board.

Per project (optional, for a team that shares the repo, and for Cursor, which has no user-level rule file):

```sh
cd your-project
deciboard enable          # CLAUDE.md, AGENTS.md (Codex, omp and others), GEMINI.md, .cursor/rules in this folder; prints the MCP registration by hand
```

`enable` replaces only its own marked block in a file you already have. The MCP server tells the client by itself when to call it, so a provider that has the tool works even without a rule file; without the tool, the rule makes the agent run `deciboard ask`, which does the same through a shell. When a rule file is older than your build, `ask` warns `rules-outdated`: run `deciboard setup` (or `deciboard enable` in that project) again. Take a project's rule away with `deciboard disable`.

## 🚀 Quick Start (Under 1 Minute)

Once it is set up (above):
```sh
# 1. Start from a round that is already right (architecture | database | ui)
npx deciboard example architecture > round.json

# 2. Edit it for your decision, then check it: nothing to fix and no warning
npx deciboard validate round.json --strict

# 3. Serve the interactive board (an agent runs `npx deciboard ask round.json` instead, which waits for the answers)
npx deciboard open round.json --port 0 --open
```

This is the round `example architecture` prints. Copy its pattern: two options, one recommended, one short reason, a diagram where the kind needs one (`database` and `ui` starters are the same shape):

```json
{
  "id": "logging",
  "title": "Pick a logging library",
  "how": "Choose one option.",
  "noPreference": "No preference (the agent decides)",
  "groups": [
    {
      "id": "log",
      "label": "1. Logging",
      "how": "Choose the library for the service."
    }
  ],
  "conflicts": [],
  "items": [
    {
      "id": "LOG-1",
      "kind": "architecture",
      "group": "log",
      "question": "Which logging library should the service use?",
      "why": "The service must emit structured logs that the platform can index.",
      "where": "The shared logger module used by every request handler.",
      "example": "pino writes one JSON line per event; winston formats through pluggable transports.",
      "onScreen": "Two options; the recommended one is marked.",
      "diagram": "flow [LR]\nHandler -> Logger: emit event\nLogger -> *Sink: write one JSON line",
      "options": [
        {
          "value": "pino",
          "label": "pino (fast, JSON by default)",
          "recommended": true
        },
        {
          "value": "winston",
          "label": "winston (flexible transports, slower)"
        }
      ]
    }
  ]
}
```

If you are reviewing live UI alongside a running web server:
```sh
npx deciboard open round.json --target http://127.0.0.1:3000/page.html --open
```

Answers are automatically saved to `<round>.answers.json` next to your round file as you click, as a draft. Nothing goes to your AI agent until you press **Submit decisions** on the board: it is enabled when every item is decided and no conflict remains, you can change any choice before that, and changing one after it asks you to submit again. After Submit, status turns to `"answered"` (and `"submitted": true`) and your AI agent continues coding. A file written by an earlier version has no `submitted` key and counts as submitted.

### For an AI agent: `deciboard ask`

Instead of asking a multiple-choice question in the terminal, an agent writes a `round.json` and runs **one blocking command**:

```sh
npx deciboard ask round.json
```

It opens the board on a free port, waits until the person has decided every item and pressed **Submit decisions** (choosing the last item is not enough), prints **one JSON document on stdout** (`status`, `url`, `roundId`, `title`, `decisions`, `answered`, `total`) and exits. Progress goes to stderr; its first line is `Board: <url>`, so the agent can tell the person where to look. `deciboard enable` writes this instruction into `CLAUDE.md`, `AGENTS.md` and `.cursor/rules` for you, together with a small valid round to copy the shape from (the same one `deciboard example` prints; rules written by an earlier version do not have it, so run `deciboard enable` again to update them).

**Selectors that match nothing.** With `--target`, the board also counts, on the real page, how many elements each selector of the round finds (the `target` of every item and the selector of every operation of every option, not only of the option the person chose). When it has done so, the JSON adds `selectorsChecked` and `unmatched`, for example `[{ "item": "UI-1", "option": "b", "selector": ".btn-primary", "kind": "op" }]` (`kind` is `op` for an operation, `target` for the `target` of the item). An empty `unmatched` says every selector matched; no `unmatched` says the board never saw the page (no `--target`, `--no-inject`, or a diagram on the stage so the page was not loaded). The agent is told to fix those selectors from the app source and present the round again. `open --wait` and the MCP tool return the same fields.

An agent that has the MCP tool `deciboard_present_round` uses that instead; it blocks the same way. Both refuse a round that is already answered (see [docs/stale-answers.md](docs/stale-answers.md)); the tool takes `reuse` or `fresh`, `open --wait` takes `--reuse` or `--fresh`.

| Exit code | Meaning | What the agent does |
|---|---|---|
| `0` | every item answered and the person pressed Submit | read `decisions` from stdout |
| `1` | the round was refused or cannot be read | fix what stderr lists, run again |
| `2` | bad arguments | read the usage on stderr |
| `3` | `--timeout` ran out (default 8 hours) | read `decisions` (what was chosen so far, submitted or not), ask the person again |
| `4` | the round file is **already answered** | add `--reuse` to read the old decisions, or `--fresh` to keep the old file and ask again; never assume |
| `5` | another `ask` is already waiting on this round | wait for it, or delete the lock file named on stderr if that process is gone |
| `6` | the person did not answer: they asked for an item to be **revised** (JSON `status: "revision-requested"`, `feedback` lists what and why; `open --wait` too, the MCP tool returns the same JSON) | revise only the items in `feedback`, in the round file, then present it again; see [docs/revision-requests.md](docs/revision-requests.md) |
| `130` / `143` | Ctrl+C / SIGTERM | stop; the board is closed and the answers file is kept |

---

## 🎯 What Deciboard Does

Deciboard standardizes four distinct decision domains for AI coding agents:

| Domain | Visual Representation | Interactive Capabilities |
|---|---|---|
| **System Architecture** | Flow diagrams & tradeoff comparisons (Pros/Cons) | Human picks preferred architecture pattern (e.g. REST vs GraphQL, Redis vs In-Memory). |
| **Database & Schema** | Entity tables (ERD), column diffs, types & keys | Human reviews table structures, migrations, PK/FK relationships before execution. |
| **Live UI & DOM** | Side-by-side proxy of real web pages | Clicking option A or B mutates the live DOM (`setText`, `addClass`, `replaceWith`) in place. |
| **API & Policy** | Endpoint contracts & auth choices | Human approves security and configuration boundaries. |

---

## 🛠️ CLI Reference

```sh
# Put decisions on a board and wait for the person (what an agent runs)
deciboard ask <round.json> [--target <url>] [--no-inject] [--public-url <origin>] [--public-frame-url <origin>] [--no-open] [--timeout 30s|5m|2h|0] [--reuse | --fresh]

# Open the interactive board (returns at once; for people)
deciboard open <round.json> [--target <url>] [--port N] [--no-inject] [--public-url <origin>] [--public-frame-url <origin>] [--open] [--watch] [--wait]

# Check round validity, then its quality warnings (see docs/round-quality.md); --strict exits 1 on any warning
deciboard validate <round.json> [--strict]
deciboard validate --list-rules

# Print standard JSON Schema (a round may carry an optional `meta`, see docs/round-meta.md; an item may carry a one-line `summary`, see docs/item-summary.md); the diagram fills the stage and two options can be compared, see docs/diagram-compare.md; `language` (`en` or `vi`) sets the words of the board, and the narrow layout and the text size are in docs/responsive-language.md
deciboard schema

# Print a starter round of a kind (architecture by default): copy it, edit it, then ask. The quality checks have nothing to say about it
deciboard example [architecture|database|ui]

# See every running board in one place (each board keeps its own port), list and stop them
deciboard hub            # a page on 127.0.0.1:4700: boards by project, waiting first (docs/hub.md)
deciboard history        # decisions kept when a round was answered: list, --search, show <id>, purge (docs/history.md)
                         # a changed answer, a reopened round and `meta.supersedes`: docs/audit-trail.md
deciboard export         # a decision record to read: --format md|html, --section ID, -o FILE (docs/export.md)
deciboard share          # a read-only HTML snapshot to send; --gist publishes it as a secret gist after asking (docs/sharing.md)
deciboard skill install   # put the agent skill (SKILL.md) into .claude/skills and .agents/skills (docs/skill.md)
deciboard ps
deciboard stop <board id>   # or: deciboard stop --stale [--older-than 12h]
```

### CLI Flags
- `--target <url>`: URL of the web page to reverse-proxy and review side-by-side.
- `--port N`: Port on `127.0.0.1` (default `4747`; `0` picks an ephemeral free port).
- `--open`: Automatically opens the board in your default web browser.
- `--watch`: Polls `--target` once a second; when the source page changes, reloads only the preview frame while keeping your scroll position and selected answers.
- `--no-inject`: Frames `--target` directly without proxy script injection.
- `--public-url <origin>` (`ask`, `open`; MCP: `publicUrl`): Opt-in public origin (e.g. `https://board.trycloudflare.com`) when sharing the local `127.0.0.1` board behind a tunnel or reverse proxy you control. With `--target` and without `--public-frame-url`, serves both `/__rb/*` and the proxied page on the board port (single-origin mode) so a single tunnel works; see [SECURITY.md](SECURITY.md) for trade-offs.
- `--public-frame-url <origin>` (`ask`, `open`; MCP: `publicFrameUrl`; requires `--public-url` and `--target` without `--no-inject`): Second public origin pointing at the local proxy port (`Proxy:` printed on startup), preserving two-origin isolation between the board and the page under review across two tunnels.
- `--header "Name: value"` / `--cookie "a=b"` (`ask`, `open`; repeatable; need `--target` and the proxy, so not `--no-inject`): headers and server-side cookies the board adds to every upstream request it sends to the page under review, including the `--watch` poll and the dev server's reload socket, for a page behind a login (`--cookie` never emits `Set-Cookie` to the browser, keeping HttpOnly SSR sessions safe). A cookie you give goes before the ones the browser holds, so a session the page sets itself is kept. They are never written to the answers file, the registry or the history. **A secret on the command line shows in the process list**: use a short-lived dev token or session. The MCP tool takes `headers` (an object) and `cookie` (a string).
- `--inject-cookie "name=value"` (`ask`, `open`; repeatable; semicolon-separated pairs allowed; needs `--target` and the proxy, so not `--no-inject`): opt-in browser cookie injection for client-side SPAs that read auth cookies from `document.cookie`. Emits non-HttpOnly `Set-Cookie: name=value; Path=/; SameSite=Lax` on proxied HTML responses (so `<head>` scripts see it immediately without violating CSP) and forwards it upstream (replacing any browser cookie of the same name). Use a short-lived dev session only and prefer `--cookie` for HttpOnly SSR sessions. The MCP tool takes `injectCookie` (a string).
- `--wait` (`open` only): keeps running until every item is decided and the person pressed Submit, then prints the decisions as JSON. `ask` is the same idea with a stable output and exit-code contract; prefer it for agents.
- `--no-open` (`ask`): does not open a browser; the address is still printed on stderr.
- `--timeout T` (`ask`): gives up after `T` (`30s`, `5m`, `2h`; default `8h`; `0` never) and exits `3`.
- `--reuse` / `--fresh` (`ask`, and `open --wait`): what to do when the round is already answered (see exit code `4`).

`ask` always uses a free port, so several agents in several projects never collide. It supports macOS and Linux.

---

## 📋 The Round Contract (`round.json`)

A round is a plain JSON file conforming to `deciboard schema`:

```json
{
  "id": "auth-decision",
  "title": "Authentication Architecture & UI Round",
  "how": "Select an option for each item; changes update the diagram and preview live.",
  "noPreference": "No preference (Agent decides)",
  "groups": [
    {
      "id": "arch",
      "label": "1. System Architecture",
      "how": "Choose token mechanism and session storage strategy."
    },
    {
      "id": "ui",
      "label": "2. Login Button UI",
      "how": "Options mutate the real page DOM in place."
    }
  ],
  "items": [
    {
      "id": "ARCH-1",
      "group": "arch",
      "question": "Which authentication mechanism should we implement?",
      "why": "System expects 10,000 req/s with distributed microservices.",
      "where": "API Gateway",
      "options": [
        { "value": "jwt", "label": "Stateless JWT (EdDSA)", "recommended": true },
        { "value": "session", "label": "Redis-backed Session", "needsNote": true }
      ]
    },
    {
      "id": "UI-1",
      "group": "ui",
      "question": "What text should the primary CTA button display?",
      "where": "Header CTA button",
      "target": "#btn-auth",
      "options": [
        {
          "value": "signin",
          "label": "Sign In",
          "recommended": true,
          "ops": [{ "op": "setText", "selector": "#btn-auth", "text": "Sign In" }]
        },
        {
          "value": "start",
          "label": "Get Started",
          "ops": [{ "op": "setText", "selector": "#btn-auth", "text": "Get Started" }]
        }
      ]
    }
  ],
  "conflicts": [
    {
      "left": { "itemId": "ARCH-1", "value": "jwt" },
      "right": { "itemId": "UI-1", "value": "start" },
      "reason": "Stateless JWT cannot be used with immediate onboarding state tracking."
    }
  ]
}
```

`target` is a CSS selector and may match several elements (`"target": "#opt-a, #opt-b"` compares two regions). **Show me** outlines every match, brings them all into view when they fit in the window together, and otherwise centres the first one: a match that runs past the window edge keeps its outline open there (it reads as "continues"), and a marker at the edge ("↓ 1 more") scrolls to the next one that is out of sight.

### ⚡ Live DOM Manipulation (`ops`)
For UI reviews, options can include zero-dependency DOM mutations:
- `setText`: Sets `textContent` of selector.
- `setAttr`: Updates an attribute (e.g. `aria-expanded`, `href`, `style`).
- `addClass` / `removeClass`: Modifies CSS classes without reloading.
- `replaceWith`: Replaces target with custom mockup HTML (the least faithful: the HTML is yours, not the app's).
- `insert`: Adds HTML the page does not have yet, `before`, `after`, `prepend` or `append` relative to each match (`{ "op": "insert", "selector": ".product-list", "where": "before", "html": "<div class=\"promo\">Free shipping</div>" }`). Every match gets its own copy, and the undo takes them away.
- `hide` / `show` / `reorder`: hide or show elements, or order siblings by a numeric attribute.

The operations survive the page re-rendering itself: when React (or any framework) re-mounts or rewrites the markup, the board lays them on again on what the page has now (checked on a real React app by `pnpm run test:fidelity`, which also covers a page behind a login).

---

## 📦 Programmatic Usage (React Component)

Deciboard also exports its pure UI component for embedding into dashboards, Storybook, or custom tools:

```tsx
import { ReviewBoard, type Round } from 'deciboard';
import 'deciboard/board/board.css';

export function MyReviewDashboard({ round, initialAnswers, onSave }) {
  return (
    <ReviewBoard
      round={round}
      target="/preview.html"
      initialAnswers={initialAnswers}
      onAnswers={onSave}
      theme="dark"
    />
  );
}
```

---

## 💻 Development & Contributing

Deciboard is built with **TypeScript**, **React 19**, **Vite**, and **pnpm** (Zero Nx monorepo baggage).

```sh
# Install dependencies
pnpm install

# Build all 5 targets (page script, library, board UI, CLI, MCP server)
pnpm run build

# Run the unit tests (1800+ tests)
pnpm run test

# Run the end-to-end checks against the build (needs `pnpm run build`)
pnpm run test:e2e && pnpm run test:mcp && pnpm run test:ask && pnpm run test:hub && pnpm run test:eval

# Typecheck
pnpm run typecheck
```

### Measuring whether agents use Deciboard

`pnpm run eval:agents` is a **manual, paid** harness (never part of `pnpm test`): it gives a coding agent a casual request in a clean folder with the rules `deciboard enable` writes, answers the board as a simulated person, and scores what the agent did (did it run `deciboard ask`, was the round valid, did it write code before the answer, did it report the chosen option, did it wrongly use the board for a factual question).

```sh
# prints the plan (runs, scenarios, budget) and runs nothing
pnpm run eval:agents -- --agent omp,claude --runs 3
# runs it; the agent cannot read the repo, the results folder, the sandbox base, what your home folder holds about the product, or the --deny folders (macOS: sandbox-exec)
pnpm run eval:agents -- --agent omp,claude --runs 3 --yes --budget-usd 10 --deny ~/other-notes
# scores saved runs again with the current scorer, without running an agent
pnpm run eval:agents -- --rescore <results folder>
```

The report states `k/n` per scenario and agent, with the model and version of each. Three runs per cell is a baseline, not a rate: a difference of one run is noise. `pnpm run test:eval` tests the harness itself with scripted fake agents at no cost. Details, limits and the first baseline are in [docs/agent-eval.md](docs/agent-eval.md).

**Containment is "allow by default, deny a list":** an agent can read anything you can read that the list does not name. Pass `--deny` for every folder that holds your own results, scripts or work files (for example `--deny /tmp/my-eval-work`), and before trusting a number, scan the saved transcripts of every run for paths outside the run's own folder (the folder, home, `/tmp` and the harness's own file names); drop a run that touched one. A real agent did find and read the harness's leftovers, earlier results and the product's own skill in this way.

---

## 📄 License

MIT © [HiepLeHoaiNghia](https://github.com/HiepLeHoaiNghia). See [LICENSE](LICENSE).

Contributing: [CONTRIBUTING.md](CONTRIBUTING.md) · Security: [SECURITY.md](SECURITY.md) · Conduct: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
