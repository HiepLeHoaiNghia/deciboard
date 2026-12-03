---
name: deciboard-setup
description: Use when the person asks to install, set up, check, repair, update or remove Deciboard (the decision board for AI agents), or when the `deciboard` command or its MCP tool is missing, or a Deciboard rule looks out of date. Checks what is already there, then sets Deciboard up for every AI agent on the machine without changing the settings the person already has, and reports what needs them.
---

# Set up Deciboard: check, install, report

You do this for the person, and you change nothing of theirs that you were not asked to change. Talk to them in their language, in short sentences.

## The steps

1. **Check.** Run `deciboard setup --check`. It only reads; it changes nothing.
   - `command not found`: Deciboard is not installed on this machine yet. Go to "Install it" below.
   - Exit 0: everything that is here is set up. Say so, and stop (offer step 6).
   - Exit 1: it printed "to do" lines. Go on.
2. **Say what it will do**, from that output, in one short list: which rule files it will write (and whether the file already exists: it then only adds or replaces its own marked block), the skills, and which providers it will register the MCP tool with. Name the real paths.
3. **Ask once.** Wait for a yes. Do not run anything that writes before it.
4. **Apply.** Run `deciboard setup --yes`. It is safe to run again: it changes only what is missing.
5. **Report.** Read its output.
   - Lines under `Needs you:` are things it could not do or would not do (a file someone edited, a program that refused, a config that is not valid JSON). Tell the person each one, with the command it prints for doing it by hand. Do not run those yourself unless they ask.
   - Run `deciboard setup --check` again. Exit 0 means done.
   - Tell them to **restart the agents that are already open**: rules and MCP tools are read when a session starts.
6. **Offer a try.** "Say `use Deciboard to choose between two options`, or `mock this UI with Deciboard`, in any project."

## Install it (only when `deciboard` is not found)

Install puts `deciboard` and `deciboard-mcp` on the machine, so ask first. Prefer npm; use GitHub source if offline, if the person wants `main`, or if they already cloned the repo.

Option 1 — npm (recommended, Node 22+):

```sh
npm install -g deciboard
```

Option 2 — GitHub source (Node 22+ and pnpm):

```sh
git clone https://github.com/HiepLeHoaiNghia/deciboard
cd deciboard && pnpm install && pnpm run build
npm link            # puts `deciboard` and `deciboard-mcp` on the PATH (or: pnpm link --global)
```

If global `npm install -g` or `npm link` fails (permissions), do not use `sudo`: tell the person, or link `dist/cli.mjs` as `deciboard` and `dist/mcp.mjs` as `deciboard-mcp` into a folder that is already on their `PATH` (for example `~/.local/bin`), with their agreement. Then go back to step 1.

## What it changes, so you can promise this

- **Rule files** (the `AGENTS.md`-style file of each provider): `~/.claude/CLAUDE.md` (or `$CLAUDE_CONFIG_DIR/CLAUDE.md`), `~/.codex/AGENTS.md` (or `$CODEX_HOME/AGENTS.md`), `~/.gemini/GEMINI.md`, `~/.omp/agent/AGENTS.md`. Only for a provider that is on the machine. It adds one block between `[deciboard-managed-rule: start]` and `[deciboard-managed-rule: end]`, or replaces that block when it is older; every other line of the file stays as it is.
- **Skills**: `deciboard` and `deciboard-setup` into `~/.agents/skills`, and into the Claude Code folder when Claude Code is here. A skill file someone edited is left alone and reported.
- **MCP tool**: registered with `claude mcp add --scope user`, `codex mcp add`, `gemini mcp add --scope user`, and as an entry in `~/.omp/agent/mcp.json` and `~/.cursor/mcp.json`. An entry called `deciboard` that already exists is never changed. A JSON config is merged next to the other servers, a copy of the old file is kept once as `<file>.bak`, and a file that is not valid JSON is never overwritten.
- Nothing else: no provider settings, no models, no permissions, no keys. Never put a token or a password on a command line.

Cursor has no user-level rule file. For Cursor, in a project the person wants it for, run `deciboard enable` (it writes `.cursor/rules/deciboard.mdc`, and `CLAUDE.md`, `AGENTS.md`, `GEMINI.md` there too); the MCP tool already works in every project.

## Check on a project, or update

- A project that has its own rules (`deciboard enable` was run there): `ask` warns `rules-outdated` when they are older than the build. Run `deciboard enable` in that project to refresh only the marked block.
- After the person pulls and rebuilds Deciboard (`git pull && pnpm run build` in the clone), run `deciboard setup --check`, then step 2 onward if it lists "to do".

## Undo (only when asked)

- Rule files: `deciboard disable --global` removes only the marked block, and deletes a file only if nothing else was in it. In a project, `deciboard disable`.
- Skills: delete the folders `deciboard` and `deciboard-setup` under `~/.agents/skills` and under the Claude Code skills folder.
- MCP: `claude mcp remove deciboard -s user`, `codex mcp remove deciboard`, `gemini mcp remove --scope user deciboard`; for omp and Cursor, remove the `deciboard` key from their `mcp.json` (the `.bak` next to it is the file as it was).

## Do not

- Do not run `deciboard setup --yes` before the person said yes.
- Do not edit, move or delete their rule files, settings or MCP configs by hand. If `setup` reports a skill file that "is not this version of the skill" (an older copy, or one they edited), tell them and ask; only on their yes run `deciboard skill install --global --force`, which writes the new text and keeps the old file next to it as `SKILL.md.bak`.
- Do not turn a decision into a chat question because Deciboard is missing: tell them in one sentence what to do.
