# The Deciboard skill for agents

`.agents/skills/deciboard/SKILL.md` teaches an agent when to use Deciboard and how: never ask a multiple-choice question in chat; start from `deciboard example <architecture|database|ui>`, edit it, check it with `validate --strict`, then one blocking `deciboard ask`; what the exit codes mean; what a good round looks like. For a **UI** decision it says to show it on the person's real app, without being asked: `ask --target <running app>`, the real selectors read from the app source, and `ops` on them, never a diagram or a made-up page; and to fix and present again when the result lists `unmatched` selectors (see the README). `deciboard enable` puts the same instruction in `CLAUDE.md`, `AGENTS.md` and `.cursor/rules` (run it again to update older rules).

## Install

```sh
npx deciboard skill install            # into .claude/skills/deciboard and .agents/skills/deciboard of this folder
npx deciboard skill install --global   # into your home folder
```

- It writes the same `SKILL.md` that is in this repository (the command carries a copy made at build time; a test checks they are equal).
- A file that is already this skill is left alone (`unchanged`). **A file that is there and is not this skill is never overwritten** unless you add `--force`; with `--force` the old file is kept next to it as `SKILL.md.bak` (once). `--global` goes where `deciboard setup` goes: Claude Code's folder follows `CLAUDE_CONFIG_DIR`.
- Claude Code reads `.claude/skills/<name>/SKILL.md` (project) and `~/.claude/skills/` (user); `.agents/skills/` is the shared place other agents use. **Cursor and Aider do not read skills**: use `npx deciboard enable`, which writes the rules into `CLAUDE.md`, `AGENTS.md` and `.cursor/rules`.
- The npm package ships the file (`files` in `package.json`).

## Kept honest

Every `npx deciboard ...` line in a code block of the skill must be a command line that the real parser accepts (`skill.spec.ts`), so the skill cannot drift from the CLI. The three starter rounds it points to are checked by the quality rules (`starters.spec.ts`).

Not tested: that an agent that reads the skill behaves better. That needs the measurement of [agent-eval.md](agent-eval.md), which has not been repeated.
