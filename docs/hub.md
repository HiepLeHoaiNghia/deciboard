# The hub, `ps` and `stop`: one place to see every running board

Each `deciboard open`, `deciboard ask` and MCP `deciboard_present_round` runs its own board on its own port. That keeps boards apart: a page under review in one project can never reach another round's answers, and one crashing board takes no other down. The price is that with several agents running you had to know every port, and forgotten boards stayed alive.

Deciboard now writes each running board down and gives you three commands. **The boards themselves do not change**: they still run on their own ports, and the hub only lists them and links to them (it never proxies a board).

## The registry

`$DECIBOARD_HOME` (default `~/.deciboard`) holds `boards/<id>.json`, one small file per running board: id, round id, title, project, round path, process id, port, address, start and last update time, answered and total. Each process writes only its own file (written beside it and renamed into place), so there is no shared file to corrupt and no lock.

- A board's status is worked out when it is read, not stored: **stopped** if its process is gone (a board killed with `kill -9` writes nothing, and still shows as stopped), **answered** if every item is answered, otherwise **waiting**.
- The **project** is the git checkout that holds the round (a worktree counts), or else the folder that holds the round. Two projects with the same name are told apart by their full folder. This will use the round's own metadata when #12 lands.
- If the registry cannot be written (a folder the system denies, a full disk) the board runs exactly as before and is just not listed. The registry is a convenience, never a gate on a decision.

## `deciboard hub [--port 4700] [--open] [--notify]`

Serves a page on `127.0.0.1` (default port 4700): the number waiting for you, then the boards grouped by project, waiting first, each with a link to its own board. It refreshes every 2 seconds; stopped boards are greyed and not linked. `/api/boards` returns the same list as JSON. Like a board, it answers only to `127.0.0.1` and `localhost` on its own port.

While a hub runs, `open` and `ask` print its address too: `ask` on **stderr**, after the `Board:` line (stdout is still exactly one JSON document), `open` next to the board address.

`--notify` shows a desktop notification when a board that starts waiting registers after the hub started (macOS `osascript`, Linux `notify-send`; nothing elsewhere). It is **off by default**. The title of a round is written by an agent, so it is passed to the notifier as an argument, never inside a script.

## `deciboard ps` and `deciboard stop`

```sh
deciboard ps                       # id, project, status, age, a "stale" mark, title
deciboard stop b-1a2b3c4d          # stop one board by the id ps shows
deciboard stop --stale             # stop every stale board, clear the files of boards that are gone
deciboard stop --stale --older-than 12h
```

A board is **stale** when it has waited for more than 12 hours (`--older-than` changes this), or when it has all its answers and is still running 15 minutes later.

`stop` signals a process only when all three agree: the id is in the registry, the process lives, and the port the board recorded answers `GET /__rb/identity` with that same id. A process id that was reused by something else never answers as the board, so an unrelated process is never signalled. Stopping the process of an `ask` that is still waiting ends that `ask` with exit code 143, as a SIGTERM always did.

## Not in this version

The link from an answered row to a history record (#13), project metadata inside the round (#12), and a single port for all boards (decided against: boards keep their own origin; see the project decision of 2026-11-08).

## Tests

Unit: `src/registry/*.spec.ts`, `src/host/registry-host.spec.ts`, `src/cli/{hub-args,admin-run,ask-hub}.spec.ts`. End to end with real processes: `pnpm run test:hub` (`e2e/hub-smoke.mjs`, on a throwaway `DECIBOARD_HOME`).
