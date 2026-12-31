# AGENTS.md — Deciboard

> Universal Interactive Decision Board for AI Coding Agents.

## 0. Asked to install, set up, check, update, remove or use Deciboard? Read this first.

This repository **is** Deciboard. If the person asks you to install it, set it up, check it, update it, remove it, or to use it on this machine, in any words or any language: read `.agents/skills/deciboard-setup/SKILL.md` and follow it. It is short and complete, and you do not need the rest of this repository for it. In short: build it once (`pnpm install && pnpm run build`, then `npm link`), run `deciboard setup --check`, tell the person which files it will write, ask once, then `deciboard setup --yes`. It never changes what they already have; do not edit their settings by hand. Answer in the person's own language. Sections 1 to 3 are for people who change Deciboard's own code.

## 1. Commands

| Command | What it does |
|---|---|
| `pnpm install` | Install dependencies |
| `pnpm run dev` | Watch-mode build |
| `pnpm run build` | Build every target (`lib`, `page`, `board`, `cli`, `mcp`) |
| `pnpm run typecheck` | TypeScript check (`tsc --noEmit`) |
| `pnpm run test` | Unit tests (Vitest) |
| `pnpm run verify` | Test, typecheck and build, in that order |
| `node dist/cli.mjs open <round.json>` | Try the CLI |

## 2. Repository architecture

- A standalone TypeScript package built with `pnpm`, `Vite` and `tsup`.
- `src/core/`: pure business logic (Zod schema, validation, types). No React, DOM or Node imports.
- `src/cli/`: the command line and `setup`.
- `src/host/`: the local `node:http` server for one board (binds `127.0.0.1`).
- `src/board/`: the React board.
- `src/page/`: the script injected into the page being reviewed.
- `src/mcp/`: the MCP server.
- `src/eval/`: the harness that measures how real agents use Deciboard.
- Details: `docs/architecture.md` and `.claude/rules/development-rules.md`. How to contribute: `CONTRIBUTING.md`.

## 3. Tests must run headless

- **Never open a browser window or a desktop notification** when running tests, smoke tests or evals. It takes over the screen of the person working.
- Playwright: always `launch({ headless: true })`. No `headless: false`, no `--headed`, no `PWDEBUG`.
- Every process a test starts carries `DECIBOARD_HEADLESS=1`: `deciboard open/ask`, the MCP server and the hub must not call `open`, `xdg-open` or `osascript`. Vitest (`vite.config.ts`), `e2e/e2e-kit.mjs` and `src/eval/runner.ts` already set it.
- Only `src/host/open-url.ts` may open a window (through `openUrl`); `src/host/open-url.spec.ts` keeps it so: every `.launch(` must have `headless: true`.
- When you run `deciboard` by hand to try it, set `DECIBOARD_HEADLESS=1`. `deciboard open` opens a browser only with `--open`; `deciboard ask` opens one unless you pass `--no-open`.
- To see the interface, take a screenshot with headless Playwright and open the image; do not open a real browser.
- Tests never touch the real configuration of the machine: isolate `HOME`, `CODEX_HOME` and `CLAUDE_CONFIG_DIR` (Claude Code ignores `HOME` when `CLAUDE_CONFIG_DIR` is set).
