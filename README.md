<p align="left">
  <a href="https://hieplehoainghia.github.io/deciboard/">
    <img src="https://raw.githubusercontent.com/HiepLeHoaiNghia/deciboard/main/docs/assets/deciboard-logo.svg" width="68" height="68" alt="Deciboard logo" />
  </a>
</p>

# deciboard

[![Deciboard MCP server](https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard/badges/score.svg)](https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard)
[![npm version](https://img.shields.io/npm/v/deciboard.svg)](https://www.npmjs.com/package/deciboard)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> **Visual Decision Board for AI Coding Agents.**
> Stop answering endless multiple-choice polls in your terminal — preview live UI changes, compare architecture & schema diagrams side by side, and send your answers back to the agent in one click.

<p>
  <a href="https://hieplehoainghia.github.io/deciboard/"><strong>Try in browser (no install)</strong></a> &nbsp;·&nbsp;
  <a href="#install-under-1-minute">Install</a> &nbsp;·&nbsp;
  <a href="#1-live-ui--dom-preview--on-your-real-running-app">Live UI Preview</a> &nbsp;·&nbsp;
  <a href="#2-architecture--database-diagrams--visual-diff-compare-options">Diagram Diff</a> &nbsp;·&nbsp;
  <a href="https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard">Glama MCP</a>
</p>

<p>
  <sub>
    <strong>English</strong> &nbsp;·&nbsp;
    <a href="docs/readme/README.zh-CN.md">简体中文</a> &nbsp;·&nbsp;
    <a href="docs/readme/README.ja.md">日本語</a> &nbsp;·&nbsp;
    <a href="docs/readme/README.vi.md">Tiếng Việt</a>
  </sub>
</p>

Works out of the box with **Claude Code**, **Codex**, **Gemini CLI**, **Cursor**, and **omp** (via MCP tool or blocking CLI).

![Live UI mockup side-by-side with Deciboard: Show me outlines the target, options mutate the live page, and Submit sends decisions back to the agent](https://raw.githubusercontent.com/HiepLeHoaiNghia/deciboard/main/docs/assets/demo-ui-live.gif)

> **Why I built this:** When using Claude Code and Cursor on real apps, every design turn turned into a wall of numbered text options (`1A, 2B, 3C`) where I had to imagine UI changes and schema trade-offs in my head. I wanted my agent to show changes on my actual running page and diff architecture diagrams before writing a single line of code.

---

## Install (Under 1 Minute)

Requires **Node.js 22+**. Pick **npm** (fastest) or **GitHub source**:

### Option 1: Install from npm (recommended)

```sh
npm install -g deciboard
deciboard setup           # checks every AI agent on this machine, asks once, configures rules + skill + MCP
```

Or run once without a global install: `npx deciboard setup`.

**Upgrade** to the latest version (npm page: [npmjs.com/package/deciboard](https://www.npmjs.com/package/deciboard)), then run `setup` again so the rules and the skill that your agents read are brought up to date (it changes nothing that is already current):

```sh
npm install -g deciboard@latest
deciboard --version       # the version you have
deciboard setup
```

With `npx`, the newest version is fetched for you: `npx deciboard@latest setup`. The list of versions and what changed is on the [npm page](https://www.npmjs.com/package/deciboard?activeTab=versions) and in [CHANGELOG.md](CHANGELOG.md).

<!-- living-docs-exempt — this repo has no docs/features; this file is the living doc. -->
### Quick start: from install to a link you can send (3 commands)

```sh
npm install -g deciboard
deciboard doctor          # checks Node, the build, your agents, and tells you the one command for anything missing
deciboard example ui > round.json
deciboard open round.json --target http://127.0.0.1:3000 --share
```

The last command opens the board next to your running app, starts a temporary tunnel and prints a line like `Share: https://….trycloudflare.com/s/<token>`: that **view-only link (7 days)** is what you send to your PM. The tunnel ends when you stop the board (also when you close the terminal).

**What to expect, from a clean machine** (needs **Node.js 22 or newer**; checked on a clean Windows, Ubuntu and macOS machine, see the *Install check* workflow):

1. The first `--share` asks `Proceed? [y/N]` before it downloads anything (about 20–55 MB, see below). Answer `y`.
2. It prints the `Board:`, `Public:` and `Share:` lines. Without the link, the public address answers **401** (closed); with the link the PM gets the board, view only.
3. **A new address can take a minute or two to open** for the person you send it to (DNS of a fresh `trycloudflare.com` name): if the link does not open at once, wait and try again. After it opened once, it keeps working while the board runs.

- **No account and no domain, on Linux, macOS and Windows.** The first `--share` needs `cloudflared`. If it is not on your PATH, Deciboard **asks first**, then downloads one pinned release (`2026.12.0`: about 20 MB on macOS, 38–40 MB on Linux, 56 MB on Windows) straight from Cloudflare's GitHub releases into `~/.deciboard/bin`, **checks its sha256** against the value written in the code (a file that differs is thrown away), and uses that copy. No `sudo`, no package manager, nothing outside `~/.deciboard`. No terminal to ask on (an agent, a script), or you answer no: nothing is downloaded. A machine with no pinned download (32-bit, BSD) is told what to do instead. You can also install it yourself (`brew install cloudflared`, `winget install --id Cloudflare.cloudflared -e`).
- **Works behind networks that block UDP.** The tunnel runs over http2 (TCP), not cloudflared's default QUIC (UDP), because on a network that drops UDP the address is printed but never connects.
- **Prefer another tunnel?** `--share-cmd "<your command with {port}>"` (ssh, bore, frp, sish, ngrok, your own relay): no cloudflared involved.
- **No tunnel at all?** `deciboard share round.json --answerable` writes **one HTML file**: the whole board with the round inside. Send it by email or chat. The other person opens it from their disk (no internet, no account, nothing to install), chooses, presses Submit and sends back a small reply file; `deciboard receive reply.json round.json` then `deciboard ask round.json --reuse` give you the decisions. Nothing depends on a tunnel or a service, so it cannot stop working. It cannot show a live page (`--target`): use `--share` for those. Tested in Chromium and WebKit with the network off; see [docs/sharing.md](docs/sharing.md).
- **Let your agent do it.** After `deciboard setup`, say *"show this to my PM with Deciboard"*: the agent calls the MCP tools; making a link asks you to press **Allow** on the board first.
- **Limits, honestly.** The link works only while the board runs on your machine, and a temporary address changes every run. Cloudflare limits how many quick tunnels one address can open in a row (HTTP 429: wait a few minutes, or use `--share-cmd`). For one address that never changes you need a domain of your own: see [docs/sharing.md](docs/sharing.md).

### Option 2: Install from GitHub source

```sh
git clone https://github.com/HiepLeHoaiNghia/deciboard && cd deciboard
pnpm install && pnpm run build
npm link                  # puts `deciboard` and `deciboard-mcp` on your PATH (or: pnpm link --global)
deciboard setup
```

### Or ask your AI agent

Open any coding agent that can run commands and say:

> Install and set up Deciboard from https://github.com/HiepLeHoaiNghia/deciboard (read its `.agents/skills/deciboard-setup/SKILL.md` and follow it).

Already cloned the repo? Open your agent in this folder and say **"Set up Deciboard on this machine."**

`deciboard setup` adds only its own marked block to each detected agent's rule file without touching settings you already have (`--check` previews, `--yes` skips the prompt, `--no-mcp` skips MCP). From then on, in **any project**, say *"use Deciboard to compare these two options"* or *"mock this UI change with Deciboard"*. For team repos or Cursor, run `deciboard enable` inside the project (`deciboard disable` removes it).

---

## What Deciboard Does

### 1. Live UI & DOM Preview — on Your Real Running App

No wireframes or throwaway mockups. Point Deciboard at your local dev server (`--target http://127.0.0.1:3000`):

- **Show me** outlines the exact target element(s) on your live page.
- Clicking an option applies live DOM mutations (`setText`, `setAttr`, `addClass`, `removeClass`, `insert`, `hide`, `show`, `reorder`, `replaceWith`) in place — even when React re-renders.
- Works behind login (`--cookie`, `--header`, `--inject-cookie`) and behind a tunnel (`--public-url`, `--public-frame-url`).
- Reports any `unmatched` CSS selectors back to the agent automatically so broken selectors are fixed before code is written.

### 2. Architecture & Database Diagrams + Visual Diff (`Compare options`)

Give each option its own diagram (`flow` or `er`) and click **Compare options** to inspect the exact structural diff (`+` added, `−` removed, `~` changed) before your agent writes a single line of migration or service code:

![Comparing architecture flow and database ERD options with visual diff badges in Deciboard](https://raw.githubusercontent.com/HiepLeHoaiNghia/deciboard/main/docs/assets/demo-diagram-compare.gif)

- **Flow & ERD DSL** with focal highlights (`*Node`), DB/decision shapes (`[(Redis)]`, `{Choice}`), and animated trace edges (`=>`).
- **One-click Compare** widens the stage and marks added, removed, and changed nodes, edges, and table columns.
- **Item rail & keyboard navigation** (`j` / `k`, *Unanswered only* filter) for large multi-group rounds.

### 3. Conflict Guards, Revision Requests & Audit Trail

When two choices contradict each other, Deciboard blocks the final button until the conflict is resolved. When a decision needs a note or a change, use the verdict bar on its card; change requests are held as drafts and go back to the agent only when you press the final button:

![Conflict guard blocking Submit alongside the per-decision verdict bar in Deciboard](https://raw.githubusercontent.com/HiepLeHoaiNghia/deciboard/main/docs/assets/demo-conflict-revision.png)

- **Conflict detection** highlights both conflicting items in red and keeps Submit disabled until fixed.
- **Per-decision verdict**: every card has `✓ Decided`, `✎ Decided + note` (a note the agent must apply) and `↻ Request change` (reasons optional). A change request is a draft until you press the final button, which then reads `Send N change requests: the agent will NOT build`; with none it reads `Confirm all: the agent will build`. The result tags each decision with an `intent`; `status: "revision-requested"` (exit code `6`) means build nothing and revise only the flagged items.
- **Draft auto-save & audit trail** records every change in `<round>.answers.json`, viewable across projects via `deciboard hub`, `deciboard history`, `deciboard export` (Markdown / HTML), and `deciboard share`.

---

## Try It Locally in 30 Seconds

```sh
# 1. Generate a valid starter round (architecture | database | ui)
npx deciboard example architecture > round.json

# 2. Validate schema and quality checks
npx deciboard validate round.json --strict

# 3. Open the interactive board
npx deciboard open round.json --port 0 --open
```

When an AI agent runs it, it uses **one blocking command** (or the MCP tool `deciboard_present_round`) instead:

```sh
npx deciboard ask round.json --target http://127.0.0.1:3000
```

`ask` prints `Board: <url>` on stderr, waits until every item is decided with zero conflicts and you press **Submit decisions**, then prints one clean JSON document on stdout and exits `0`.

---

## Reference

<details>
<summary><strong>Sample <code>round.json</code> &amp; Live DOM <code>ops</code></strong></summary>

Output of `npx deciboard example architecture`:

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
  "language": "en",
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
          "recommended": true,
          "diagram": "flow [LR]\nHandler -> Logger: emit event\nLogger -> *Sink: write one JSON line"
        },
        {
          "value": "winston",
          "label": "winston (flexible transports, slower)",
          "diagram": "flow [LR]\nHandler -> Logger: emit event\nLogger -> Transport: format\nTransport -> *Sink: write one JSON line"
        }
      ]
    }
  ]
}
```

#### Supported UI `ops`

- `setText`: sets `textContent` of matching elements.
- `setAttr`: updates an attribute (`aria-expanded`, `href`, `style`, etc.).
- `addClass` / `removeClass`: toggles CSS classes without reloading.
- `insert`: inserts HTML `before`, `after`, `prepend`, or `append` relative to each match (`{ "op": "insert", "selector": ".product-grid", "where": "before", "html": "<div class=\"promo\">Free shipping</div>" }`).
- `hide` / `show` / `reorder`: hides/shows elements or orders siblings by a numeric attribute.
- `replaceWith`: swaps an element with custom HTML (least faithful — prefer the ops above).

`target` may match multiple selectors (`"#opt-a, #opt-b"`). Operations automatically re-apply when frameworks such as React re-render the page.

</details>

<details>
<summary><strong>Agent Contract: Exit Codes &amp; Selector Checking</strong></summary>

| Exit code | Meaning | What the agent does |
|---|---|---|
| `0` | Every item answered and Submit pressed | Read `decisions` from stdout |
| `1` | Round refused or unreadable | Fix what stderr lists and re-run |
| `2` | Bad CLI arguments | Read usage on stderr |
| `3` | `--timeout` elapsed (default 8h) | Read partial `decisions` and follow up |
| `4` | Round is **already answered** | Pass `--reuse` to read old decisions or `--fresh` to ask again; never assume ([docs/stale-answers.md](docs/stale-answers.md)) |
| `5` | Another `ask` holds the lock on this round | Wait for it or remove the stale lock file named on stderr |
| `6` | Person requested a **revision** (`status: "revision-requested"`) | Revise only the items named in `feedback` and present again ([docs/revision-requests.md](docs/revision-requests.md)) |
| `130` / `143` | Ctrl+C / SIGTERM | Stop; board closes and draft answers are kept |

**Selector checking:** With `--target`, Deciboard verifies every `target` and `op` selector on the live page and includes `selectorsChecked` and `unmatched` in the JSON output (`ask`, `open --wait`, and MCP `deciboard_present_round`). Non-empty `unmatched` tells the agent to fix its selectors from source and re-present before coding. An `insert` whose selector matched more than one element (it adds a copy to every match) is listed in `multiple` with the count, e.g. `{ "item": "UI-2", "option": "c", "selector": ".row", "matched": 3 }`; the field is absent when no insert matched many. <!-- living-docs-exempt — this is the living doc itself -->

</details>

<details>
<summary><strong>Full CLI Commands &amp; Flags</strong></summary>

```sh
# Agent blocking flow (one JSON document on stdout)
deciboard ask <round.json> [--target <url>] [--no-inject] [--public-url <origin>] [--public-frame-url <origin>] [--header "K: V"] [--cookie "k=v"] [--inject-cookie "k=v"] [--no-open] [--timeout 30s|5m|2h|0] [--reuse | --fresh]

# Open board interactively (non-blocking unless --wait)
deciboard open <round.json> [--target <url>] [--port N] [--no-inject] [--public-url <origin>] [--public-frame-url <origin>] [--open] [--watch] [--wait]

# Validate, schema, and starters
deciboard validate <round.json> [--strict]
deciboard validate --list-rules
deciboard shoot <round.json> --target <url> --device "iPhone 13" [--write]   # pictures as a device shows the page; needs your own Playwright, see docs/page-device.md
deciboard schema
deciboard example [architecture|database|ui]

# Setup, hub, history, export & sharing
deciboard setup [--check] [--yes] [--no-mcp]
deciboard enable / disable
deciboard skill install
deciboard hub                 # dashboard at 127.0.0.1:4700 for all running boards (docs/hub.md)
deciboard history             # search & inspect past decisions (docs/history.md, docs/audit-trail.md)
deciboard export              # --format md|html, --section ID, -o FILE (docs/export.md)
deciboard share               # read-only HTML snapshot; --gist publishes a secret gist (docs/sharing.md)
deciboard ps
deciboard stop <board id>     # or: deciboard stop --stale [--older-than 12h]
```

#### Key flags

- `--target <url>`: reverse-proxies a live web app beside the board.
- `--port N`: binds `127.0.0.1:N` (default `4747`; `0` picks a free port; `ask` always uses a free port).
- `--watch`: polls `--target` every second and reloads only the preview frame when the app changes, keeping scroll position and answers.
- `--no-inject`: frames `--target` directly without proxy script injection.
- `--public-url <origin>` (MCP: `publicUrl`): opt-in public origin (e.g. Cloudflare tunnel) when sharing a board remotely; with `--target` and no `--public-frame-url`, serves both board and proxy on one origin (see [SECURITY.md](SECURITY.md)).
- `--public-frame-url <origin>` (MCP: `publicFrameUrl`): second public origin pointing to the `Proxy:` port to keep two-origin isolation across two tunnels.
- `--header "Name: value"` / `--cookie "a=b"` (MCP: `headers` / `cookie`): forwards auth headers and server-side cookies upstream without emitting `Set-Cookie` to the browser (ideal for HttpOnly SSR sessions). Use short-lived dev tokens only; never saved to answers/history.
- `--inject-cookie "name=value"` (MCP: `injectCookie`): opt-in non-HttpOnly `Set-Cookie` injection on proxied HTML responses for client-side SPAs that read auth cookies via `document.cookie`. Use a short-lived dev session only.
- `--open` / `--no-open`, `--wait`, `--timeout T`, `--reuse` / `--fresh`: lifecycle controls for `open` and `ask`.

Further docs: [architecture](docs/architecture.md) · [diagram compare](docs/diagram-compare.md) · [round quality](docs/round-quality.md) · [round meta](docs/round-meta.md) · [responsive & i18n (`en`/`vi`)](docs/responsive-language.md) · [page as a device](docs/page-device.md) · [item steps](docs/item-steps.md) · [security setup](docs/security-setup.md). <!-- living-docs-exempt — README docs index line -->

</details>

<details>
<summary><strong>Programmatic Usage (React Component)</strong></summary>

Deciboard exports its standalone React UI for dashboards, Storybook, or custom tools:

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

</details>

<details>
<summary><strong>Development, Testing &amp; Agent Eval Harness</strong></summary>

Built with **TypeScript**, **React 19**, **Vite**, and **pnpm**.

```sh
pnpm install
pnpm run build        # builds all 5 targets: page script, library, board UI, CLI, MCP server
pnpm run typecheck    # tsc --noEmit
pnpm run test         # unit tests (Vitest, headless)
pnpm run test:e2e && pnpm run test:mcp && pnpm run test:ask && pnpm run test:hub && pnpm run test:eval
```

#### Measuring whether real agents use Deciboard

`pnpm run eval:agents` is a **manual, paid** evaluation harness (never part of `pnpm test`) that scores real agents in isolated sandboxes (`--deny` excludes folders; `pnpm run test:eval` runs scripted fake agents for free). See [docs/agent-eval.md](docs/agent-eval.md) for methodology, containment rules, and baseline numbers.

```sh
pnpm run eval:agents -- --agent omp,claude --runs 3                                  # dry-run plan
pnpm run eval:agents -- --agent omp,claude --runs 3 --yes --budget-usd 10 --deny ~/other-notes
pnpm run eval:agents -- --rescore <results folder>
```

</details>

---

## MCP Directory & Glama Listing

Deciboard is published in the [Official MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.HiepLeHoaiNghia%2Fdeciboard/versions/latest) (`io.github.HiepLeHoaiNghia/deciboard`) and listed on [Glama](https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard), where you can:

- browse the server's MCP tools and check its quality score
- test the server online using [MCP Inspector](https://glama.ai/mcp/inspector)

<a href="https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard/badge" alt="Deciboard MCP server" />
</a>

---

## Pro Packs & Commercial Workflows (Optional)

Deciboard itself is **100% free and MIT-licensed forever**. Need 15 production-ready Architecture, Database, and Live UI `round.json` templates plus a zero-dependency quality grader? Check out **[Deciboard Pro Packs ($14)](https://buy.polar.sh/polar_cl_QWmcvPDOe1RZBDPvF554qhP8mMdTri6DJVllC25JamD)** or the **[AI Pro Skills All-Access Bundle ($29)](https://buy.polar.sh/polar_cl_Y5S4infxMZ1Xvbi5OB5AODKtoaKRoluxeTh7x120tmn)** (includes private repo updates).

---

## License

MIT © [HiepLeHoaiNghia](https://github.com/HiepLeHoaiNghia). See [LICENSE](LICENSE).

Contributing: [CONTRIBUTING.md](CONTRIBUTING.md) · Security: [SECURITY.md](SECURITY.md) · Conduct: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
