# Sharing a decision

There are **two supported ways** to share a decision with someone who does not run Deciboard. Both share a **read-only snapshot**, never the live board.

```
deciboard share <round.json | history id> [--section ID] [-o FILE] [--revision N] [--gist [--yes]]
```

## 1. Send the file

`deciboard share round.json` writes `decision-record.html` (or the file after `-o`) and says where. It is the HTML record of [export.md](export.md): one file, no script, no web address, no way to reach the host. It carries `<meta name="deciboard-snapshot" content="read-only">` and a line at the foot that says it is a copy and cannot change the decisions. Attach it to a ticket, an email or a chat.

## 2. A secret gist

`deciboard share round.json --gist` makes the same file, then asks:

> Publish decision-record.html as a SECRET gist on github.com for the account "octo"? Anyone who has the link can read it, and the notes in the file may be sensitive: read the file before you publish it. Proceed? [y/N]

Only `y` or `yes` publishes. It runs `gh gist create <file> --desc ...` with **no** `--public` (a gist from `gh` is secret by default), so the GitHub CLI must be installed and logged in (`gh auth login`); the account name comes from `gh api user`.

- Nothing is published without `--gist`.
- Without a terminal (a script, an agent) `--gist` refuses unless you add `--yes`; it does not even call `gh` then.
- `--yes` only answers that question and is an error without `--gist`.
- **A secret gist is not private.** Anyone who gets the link can read it; GitHub does not ask them to sign in. Do not publish notes you would not post as a link.

## Why not a link to the live board

The live board is a local server on `127.0.0.1`. It **accepts answers** (`POST /__rb/answers`) and writes the answers file of your project. It answers only to the `Host` and `Origin` of `127.0.0.1` and `localhost` and refuses everything else with 403 (checked in `host/server.spec.ts`). A public tunnel to it (ngrok, cloudflared, `ssh -R`) puts that write path on the internet with no login: a stranger who finds the address could change your decisions, and the board names no user who could be blamed. For the same reason the URL hash that carries answers only opens on your machine while the process runs.

So Deciboard has no command, flag or option that exposes the live board, and none should be added without authentication that the board does not have. If you need others to *decide*, run `deciboard ask` on a machine they can reach over a network you already trust (a VPN), or send them the round file and take their answers file.
