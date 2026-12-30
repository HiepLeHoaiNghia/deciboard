# Contributing to Deciboard

Thanks for helping. This is the short version: what to run, and what a pull request has to show.

## Set up

```sh
git clone https://github.com/HiepLeHoaiNghia/deciboard && cd deciboard
pnpm install
pnpm run build
```

Needs Node 22 or newer and pnpm 10.

## Before you open a pull request

Branch from `main` and open the pull request against `main`. Run `pnpm run verify` and put the result in the description. It runs the three checks, in this order: tests, typecheck, build.

```sh
pnpm run verify
```

- **Commit messages** follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`...). A pull request is squash-merged, so its title is the message that counts. Releases are cut from these messages by release-please.
- **One intent per pull request.** Do not reformat or rename code that the change does not need.
- **A new behavior comes with a test** that would fail without it. A bug fix comes with a test that reproduces the bug. Do not add tests that only repeat the code.
- **Smoke tests** (`pnpm run test:e2e`, `test:setup`, `test:mcp` and the others in `package.json`) drive a real browser or real agent CLIs. Run the one that matches the area you changed; CI runs the unit tests.

## Rules the code follows

- `src/core/` is pure TypeScript: no React, DOM or Node imports.
- No web framework or database daemon: the board is served by `node:http` on `127.0.0.1`.
- A source file is at most 250 lines (spec files are exempt). A test checks this.
- Tests run **headless** and never touch your real configuration: isolate `HOME`, `CODEX_HOME` and `CLAUDE_CONFIG_DIR`. See `AGENTS.md` section 3.
- `deciboard setup` and `enable` must never change what a person already has: they add a marked block or an entry and report the rest. Keep it so, and keep its tests (`src/cli/setup.spec.ts`, T10).

## Where things are

`docs/architecture.md` explains the layers. Each feature has a short page in `docs/` (for example `docs/round-quality.md` for the rules a round is checked against, `docs/skill.md` for the agent skill).

## Using an AI agent

Agents are welcome as helpers. Read `AGENTS.md` first; the same rules apply, and the person who opens the pull request answers for it.

## Reporting a security problem

Do not open a public issue. See `SECURITY.md`.

By contributing you agree that your work is released under the MIT license of this repository.
